"""Round trips of genuine excerpts through the release library, imports and export formats."""
import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import zipfile

from reader import service
from studio import documents, importers, library, pdf_library
from studio.scripture_import import xml_rows


class LibraryReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.profile=Path(self.temp.name)
        env=patch.dict(os.environ,{'FBR_STUDIO_DIR':str(self.profile)})
        env.start()
        self.addCleanup(env.stop)
        self.verse=service.chapter('ronbl','John',3)['verses'][15]['text']

    def import_rows(self,path,member=None):
        info=importers.inspect_source(path,member=member)
        mapping=dict(table='rows',book='book',chapter='chapter',verse='verse',text='text')
        preview=importers.preview_import(info['inspection_id'],mapping)
        self.assertTrue(preview['valid'])
        job=library.create_import(info['inspection_id'],mapping,{'name':path.stem,'language':'ro'},True)
        job=library.run_import(job['id'])
        self.assertEqual(job['status'],'COMPLETE')
        self.assertEqual(service.chapter(job['edition_id'],'John',3)['verses'][0]['text'],self.verse.strip() if path.suffix=='.zip' else self.verse)
        return preview

    def test_xml_and_usfm_collection_import(self):
        from xml.sax.saxutils import escape
        xml=self.profile/'Bible.xml'
        xml.write_text('<XMLBIBLE><BIBLEBOOK bnumber="43"><CHAPTER cnumber="3"><VERS vnumber="16">'+escape(self.verse)+'</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>',encoding='utf-8')
        self.assertEqual(self.import_rows(xml)['counts'],dict(books=1,chapters=1,verses=1))
        archive=self.profile/'books.zip'
        with zipfile.ZipFile(archive,'w') as z:
            z.writestr('43-JHN.usfm','\\id JHN\n\\c 3\n\\v 16 '+self.verse)
            z.writestr('01-GEN.usfm','\\id GEN\n\\c 1\n\\v 1 '+service.chapter('web','Gen',1)['verses'][0]['text'])
        self.assertEqual(self.import_rows(archive,'[USFM collection]')['counts']['books'],2)

    def test_genuine_document_round_trip(self):
        from docx import Document
        from pypdf import PdfReader
        for fmt in ('pdf','docx','txt'):
            value=documents.create_export(dict(format=fmt,shape='selection',title='Ioan',blocks=[dict(text=self.verse,reference='John.3.16')]))
            path=documents.artifact_file(value['artifact_id'])
            if fmt=='txt':self.assertIn(self.verse,path.read_text('utf-8'))
            elif fmt=='docx':self.assertIn(self.verse,[p.text for p in Document(path).paragraphs])
            else:
                self.assertIn(self.verse.split()[0],PdfReader(path).pages[0].extract_text())
                info=importers.inspect_source(path)
                saved=pdf_library.add(info['inspection_id'],'Ioan.pdf')
                self.assertEqual(pdf_library.file(saved['id']).read_bytes(),path.read_bytes())
                self.assertEqual(pdf_library.documents()[0]['name'],'Ioan.pdf')
                self.assertEqual(len(info['tables']),0)

    def test_catholic_book_and_folded_romanian_search(self):
        if not any(e['id']=='engDRA' for e in library.list_editions()):self.skipTest('Build release Scripture packs first')
        self.assertEqual(next(b['testament'] for b in library.catalog('engDRA')['books'] if b['id']=='Tob'),'DC')
        self.assertTrue(service.chapter('engDRA','Tob',1)['verses'])
        result=service.search('inceput','ronbl','John')
        self.assertGreater(result['total'],0)
        self.assertTrue(any('început' in r['text'].lower() for r in result['results']))

    def test_quick_fts_on_every_installed_pack(self):
        import re
        for edition in library.list_editions():
            path,origin=library.locate(edition['id'])
            if path.parent.name not in ('standard','extended','modules'):continue
            with self.subTest(edition=edition['id']),contextlib.closing(library.open_readonly(path)) as db:
                book,text=db.execute('SELECT book,text FROM Verse ORDER BY rowid LIMIT 1').fetchone()
                term=re.search(r'[^\W\d_]+',text)[0]
                result=service.search(term,edition['id'],book)
                self.assertGreater(result['total'],0)
                self.assertTrue(result['results'][0]['text'])
