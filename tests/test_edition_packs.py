from contextlib import closing
import hashlib
import io
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest
from unittest.mock import patch

from studio import api, edition_packs, library, scripture


class Reply(io.BytesIO):
    def __init__(self, content, status, headers):
        super().__init__(content)
        self.status = status
        self.headers = headers

    def geturl(self):
        return 'https://example.test/fixture.sqlite'


class EditionPackTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.enterContext(patch.dict(os.environ, {'FBR_STUDIO_DIR': str(self.root)}))
        local = self.root / 'catalogues'
        local.mkdir()
        # Genuine verse content from the included public-domain draft.
        original = library.chapter('ronbl', 'John', 3)['verses'][15]['text']
        db_path = self.root / 'test.sqlite'
        db = sqlite3.connect(db_path)
        try:
            db.executescript(scripture.SCHEMA)
            meta = dict(id='test-local', name='Private fixture', language='ro',
                        license='Public domain excerpt', source='Biblia Liberă')
            scripture.add_edition(db, meta, [('John','3','16', original)])
            scripture.finish(db)
        finally:
            db.close()
        self.content = db_path.read_bytes()
        self.record = dict(id='test-local', name='Fixture', language='ro', year=None,
                           license='Public domain excerpt', source='Biblia Liberă',
                           download_url='https://example.test/fixture.sqlite', adapter='sqlite',
                           bytes=len(self.content), sha256=hashlib.sha256(self.content).hexdigest(),
                           export_allowed=False)
        (local / 'local.json').write_text(json.dumps([self.record]), encoding='utf8')
        self.event = threading.Event()
        self.progress = lambda **changes: None

    def test_partial_resume_verify_reopen_remove(self):
        ident = self.record['id']
        _, part = edition_packs._paths(self.record)
        part.parent.mkdir(parents=True, exist_ok=True)
        part.write_bytes(self.content[:256])
        def resume(request, timeout):
            self.assertEqual(request.get_header('Range'), 'bytes=256-')
            total = len(self.content)
            return Reply(self.content[256:], 206, {'Content-Range':f'bytes 256-{total-1}/{total}'})
        with patch('urllib.request.urlopen', side_effect=resume):
            self.assertTrue(edition_packs.install(ident, self.event, self.progress)['verified'])
        self.assertIn('Dumnezeu', library.chapter(ident, 'John', 3)['verses'][0]['text'])
        self.assertTrue(edition_packs.verify(ident)['verified'])
        with self.assertRaisesRegex(ValueError, 'EXPORT_RESTRICTED'):
            library.export_edition(ident, True)
        target, _ = edition_packs._paths(self.record)
        with target.open('ab') as stream:
            stream.write(b'corrupted')
        self.assertNotIn(ident, [e['id'] for e in library.list_editions()])
        self.assertEqual(next(r['status'] for r in edition_packs.catalogue() if r['id']==ident), 'invalid')
        self.assertTrue(edition_packs.remove(ident, confirmed=True)['removed'])
        self.assertFalse(target.exists())

    def test_pause_resume_without_range_and_bad_digest(self):
        ident = self.record['id']
        _, part = edition_packs._paths(self.record)
        def pause(**changes):
            self.event.set()
        with patch('urllib.request.urlopen', return_value=Reply(self.content, 200, {})):
            with self.assertRaisesRegex(ValueError, 'PAUSED'):
                edition_packs.install(ident, self.event, pause)
        self.assertTrue(part.is_file())
        self.assertNotIn(ident, [e['id'] for e in library.list_editions()])
        part.write_bytes(self.content[:200])
        self.event.clear()
        bad = bytes([self.content[0] ^ 1]) + self.content[1:]
        with patch('urllib.request.urlopen', return_value=Reply(bad, 200, {})):
            with self.assertRaisesRegex(ValueError, 'fingerprint'):
                edition_packs.install(ident, self.event, self.progress)
        self.assertFalse(part.exists())

    def test_malformed_profile_catalogue_leaves_bundled_reader_working(self):
        (self.root / 'catalogues/broken.json').write_text('{"partial":', encoding='utf8')
        self.assertTrue(library.chapter('web', 'Gen', 1)['verses'])
        self.assertIn(self.record['id'], {e['id'] for e in edition_packs.catalogue()})
        errors = api.get('/api/studio/reader/packs', {'errors':['true']})
        self.assertEqual([e['file'] for e in errors], ['broken.json'])

    def test_restricted_reader_snapshot_carries_policy_across_import(self):
        from studio import importers
        db_path = self.root / 'test.sqlite'
        with closing(sqlite3.connect(db_path)) as db, db:
            meta = json.loads(db.execute('SELECT metadata_json FROM Edition').fetchone()[0])
            meta['export_allowed'] = False
            db.execute('UPDATE Edition SET metadata_json=?', (json.dumps(meta),))
        info = importers.inspect_source(db_path)
        mapping = dict(info['source_edition_selector']['mapping_template'], edition_value='test-local')
        job = library.create_import(info['inspection_id'], mapping, {'name':'Renamed', 'export_allowed':True}, True)
        library.run_import(job['id'])
        with self.assertRaisesRegex(ValueError, 'EXPORT_RESTRICTED'):
            library.check_export_allowed(job['edition_id'])
