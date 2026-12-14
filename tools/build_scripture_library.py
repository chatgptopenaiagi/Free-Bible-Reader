"""Build offline public SQLite packs from checked-in, checksum-pinned publisher XML.

--archive-cache verifies freshly downloaded VPL archives against the release pins.
Existing packs are replaced atomically only after all integrity checks pass.
"""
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
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from studio import scripture

LANG = dict(deu='de',fra='fr',ita='it',grc='grc',hbo='hbo',eng='en',ces='cs',rus='ru',spa='es',lat='la',ukr='uk')
YEARS = {'deu1912':1912,'fraLSG':1910,'ita1885':1885,'ita1927':1927,'latVUC':1598,'spaRV1909':1909,'eng-asv':1901,'engDRA':1899,'ces1613':1613,'ukr1871':1905}
SCRIPTS = {'grc':'Grek','hbo':'Hebr','ru':'Cyrl','uk':'Cyrl'}
STANDARD = {'deu1912','engDRA'}


def records(xml):
    root = ET.fromstring(xml)
    if root.tag != 'verseFile':
        raise ValueError('Expected eBible VPL')
    for node in root:
        if node.tag != 'v' or len(node):
            raise ValueError('Unexpected verse markup')
        yield scripture.UBS[node.attrib['b']], node.attrib['c'], node.attrib['v'], node.text or ''


def build(destination, archives=None, download=False):
    source_dir = ROOT/'scriptures/sources'
    manifest = []
    for rec in json.loads((ROOT/'scriptures/sources.json').read_text('utf-8')):
        ident = rec['translationId']
        xml = gzip.decompress((source_dir/(ident+'.xml.gz')).read_bytes())
        if archives:
            archive = archives/(ident+'.zip')
            if download and not archive.exists():
                archives.mkdir(parents=True,exist_ok=True)
                subprocess.run(['curl','-fsSL','--retry','3',rec['source'],'-o',str(archive)],check=True)
            if hashlib.sha256(archive.read_bytes()).hexdigest() != rec['archive_sha256']:
                raise ValueError('Publisher archive has changed: ' + ident)
            with zipfile.ZipFile(archive) as z:
                if z.read(ident+'_vpl.xml') != xml:
                    raise ValueError('Publisher XML has changed: ' + ident)
        if hashlib.sha256(xml).hexdigest() != rec['xml_sha256']:
            raise ValueError('Scripture input hash mismatch: ' + ident)
        language = LANG[rec['languageCode']]
        canon = ('Septuagint' if ident=='grcbrent' else 'Catholic' if int(rec['DCbooks']) else
                 'New Testament' if not int(rec['OTbooks']) else 'Hebrew Bible' if not int(rec['NTbooks']) else 'OT39+NT27')
        meta = dict(id=ident,name=rec['title'],language=language,script=SCRIPTS.get(language,'Latn'),
                    year=YEARS.get(ident),source=rec['source'],license=rec['license'],canon=canon,
                    xml_sha256=rec['xml_sha256'],limited_scope=canon in ('Hebrew Bible','New Testament','Septuagint'),
                    provider_counts=[sum(int(rec[t+s]) for t in ('OT','NT','DC')) for s in ('books','chapters','verses')],
                    distribution='standard' if ident in STANDARD else 'extended')
        if ident=='grctr': meta['name'] += ' · Textus Receptus'
        if ident=='grc-tisch': meta['name'] += ' · Tischendorf'
        folder = destination/meta['distribution']
        folder.mkdir(exist_ok=True,parents=True)
        with tempfile.NamedTemporaryFile(dir=folder,delete=False,suffix='.tmp') as f:
            tmp=Path(f.name)
        try:
            with contextlib.closing(sqlite3.connect(tmp)) as db:
                db.executescript(scripture.SCHEMA)
                scripture.add_edition(db, meta, records(xml))
                scripture.finish(db)
            tmp.replace(folder/(ident+'.sqlite'))
        finally:
            tmp.unlink(missing_ok=True)
        manifest.append(meta)
    return manifest


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,default=ROOT/'data/packs')
    parser.add_argument('--archive-cache',type=Path)
    parser.add_argument('--download',action='store_true',help='Fetch pinned archives into --archive-cache')
    args=parser.parse_args()
    if args.download and not args.archive_cache:parser.error('--download requires --archive-cache')
    result=build(args.output,args.archive_cache,args.download)
    print(f'Built {len(result)} Scripture editions')
