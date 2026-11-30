"""Audit actual source texts and the reader's book/chapter navigation offline."""
from __future__ import annotations

import argparse
import collections
import contextlib
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from studio import library
from tools.build_scripture_library import records


def audit(edition):
    ident=edition['id']
    meta=edition['metadata']
    path,origin=library.locate(ident)
    catalog=library.catalog(ident)
    empty=[];checked=0;boundaries=0
    expected={}
    xml=ROOT/'scriptures/sources'/(ident+'.xml.gz')
    if xml.exists():
        expected={(b,str(c),str(v)):t for b,c,v,t in records(gzip.decompress(xml.read_bytes())) if t.strip()}
    elif origin=='bundled':
        source=ROOT/'data'/('romanian-source.jsonl.gz' if ident=='ronbl' else 'reader-source.jsonl.gz')
        with gzip.open(source,'rt',encoding='utf-8') as stream:
            for line in stream:
                row=json.loads(line)
                if row['edition']==ident:expected[(row['book'],str(row['chapter']),str(row['verse']))]=row['text']
    with contextlib.closing(library.open_readonly(path)) as db:
        assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
        assert not db.execute('SELECT 1 FROM Verse WHERE edition=? GROUP BY book,chapter,verse HAVING COUNT(*)>1 LIMIT 1',(ident,)).fetchone()
        metadata=json.loads(db.execute('SELECT metadata_json FROM Edition WHERE id=?',(ident,)).fetchone()[0])
        for book,chapter,verse,text,digest in db.execute('SELECT book,chapter,verse,text,text_sha256 FROM Verse WHERE edition=?',(ident,)):
            key=book,str(chapter),str(verse)
            if origin=='bundled':assert expected.pop(key)==text,(ident,key)
            assert hashlib.sha256(text.encode()).hexdigest()==digest,(ident,key)
            checked+=1
            if not text.strip():empty.append('.'.join(key)+' (empty source row)')
        assert not expected
        has_sort=any(r[1]=='sort_order' for r in db.execute('PRAGMA table_info(Verse)'))
        order='sort_order' if has_sort else 'verse'
        for book in catalog['books']:
            labels=book['chapter_labels']
            assert labels
            for chapter in dict.fromkeys([labels[0],labels[-1]]):
                data=library.chapter(ident,book['id'],chapter)['verses']
                assert data
                for verse,direction in [(data[0],'ASC'),(data[-1],'DESC')]:
                    first=db.execute('SELECT verse,text FROM Verse WHERE edition=? AND book=? AND chapter=? ORDER BY '+order+' '+direction+' LIMIT 1',(ident,book['id'],chapter)).fetchone()
                    assert [str(first[0]),first[1]]==[verse['label'],verse['text']]
                    boundaries+=1
        assert checked-len(empty)==meta['verse_count']
    missing=metadata.get('missing',[])+empty
    if ident=='ronbl':missing.insert(0,'Draft New Testament only; Old Testament absent.')
    elif meta.get('limited_scope'):missing.insert(0,'Limited to '+meta['canon']+' collection.')
    return dict(id=ident,name=edition['name'],language=edition['language'],script=meta['script'],canon=meta['canon'],
                year=meta.get('year'),source=edition['source'],license=edition['license'],books=len(catalog['books']),
                chapters=sum(len(b['chapter_labels']) for b in catalog['books']),verses=checked-len(empty),
                stored_rows=checked,coverage=meta['completeness'],missing=missing,reader_boundary_checks=boundaries,
                distribution=meta.get('distribution','publisher' if origin=='publisher' else 'standard'))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--publisher',action='store_true')
    args=parser.parse_args()
    editions=[audit(e) for e in library.list_editions() if e['origin']=='bundled' or (args.publisher and e['origin']=='publisher')]
    result={'version':__import__('free_bible_reader').__version__,'scope':'Verified readable verse records. Native verse ranges count once. Empty source labels are excluded.',
            'editions':editions,'totals':{k:sum(e[k] for e in editions) for k in ('books','chapters','verses','stored_rows','reader_boundary_checks')}}
    args.output.parent.mkdir(exist_ok=True,parents=True)
    args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n','utf-8')
    print(result['totals'])


if __name__=='__main__':main()
