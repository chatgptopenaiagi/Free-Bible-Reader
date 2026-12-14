"""Install the pinned Latin-script RomCor module directly from its authorized distributor.

The module, XML and converted text live only in the reader's private profile.
The pinned zText book/chapter index uses the SWORD KJV versification.
"""
from __future__ import annotations

import contextlib
import json
import sqlite3
import struct
import threading
import xml.etree.ElementTree as ET
import zipfile
import zlib

from . import library, scripture

URL = 'https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/RomCor.zip'
SHA256 = 'c56f8380a696c9daa9d405dbd1b79b3adfcf13f3860a710800d482df2bf018b5'
NAME = 'Dumitru Cornilescu · ediția SBIR 2014 (RomCor 2.1)'
NOTICE = '© 1924 BFBS. Revised Romanian edition © 2010, 2014 SBIR with BFBS approval. Module distributed by CrossWire.'


def plain(element):
    pieces=[element.text or '']
    for child in element:
        if child.tag not in ('note','title'):
            pieces.append(plain(child))
        pieces.append(child.tail or '')
    return ''.join(pieces)


def verses(archive, books):
    for test, registry in [('ot',books[:39]),('nt',books[39:])]:
        base='modules/texts/ztext/romcor/'+test+'.bz'
        index, blocks, packed = [archive.read(base+ext) for ext in ('v','s','z')]
        slot=2  # module and testament introductions
        for book, chapters in registry:
            block,_,_=struct.unpack_from('<IIH',index,slot*10)
            offset,length,expanded=struct.unpack_from('<III',blocks,block*12)
            raw=zlib.decompress(packed[offset:offset+length])
            if len(raw)!=expanded: raise ValueError('SWORD block length mismatch')
            slot+=1
            for chapter,count in enumerate(chapters,1):
                slot+=1  # chapter introduction
                for verse in range(1,count+1):
                    entry,pos,size=struct.unpack_from('<IIH',index,slot*10)
                    slot+=1
                    if size and (entry!=block or pos+size>len(raw)):
                        raise ValueError('SWORD locator outside its book')
                    fragment=raw[pos:pos+size] if size else b''
                    node=ET.fromstring(b'<root>'+fragment+b'</root>')
                    yield book,chapter,verse,plain(node).strip()
        if slot*10!=len(index):raise ValueError('SWORD versification mismatch')


def convert(archive_path, destination):
    # The complete BSB locator table matches the module's 66-book SWORD chapter lengths.
    with contextlib.closing(library.open_readonly(library.ROOT / 'data/reader.sqlite')) as base:
        books = [(r[0], json.loads(r[1])) for r in base.execute(
            "SELECT id,chapters_json FROM Book WHERE edition='bsb' ORDER BY sort_order")]
    with zipfile.ZipFile(archive_path) as archive, contextlib.closing(sqlite3.connect(destination)) as db:
        meta = dict(id='romcor', name=NAME, language='ro', source=URL, license=NOTICE,
                    script='Latn', year=2014, original_year=1924, revision_year=2014, canon='OT39+NT27',
                    module_sha256=SHA256, module_version='2.1', export_allowed=False)
        db.executescript(scripture.SCHEMA)
        scripture.add_edition(db, meta, verses(archive, books))
        scripture.finish(db)


def install(payload=None):
    """Install the official archive, including a locally supplied copy with the same pin."""
    from . import edition_packs, pack_transfer
    if payload is not None:
        import hashlib
        if hashlib.sha256(payload).hexdigest() != SHA256:
            raise ValueError('CrossWire module checksum differs from the verified RomCor 2.1 release')
        folder = library.data_root() / 'modules'
        with pack_transfer.exclusive(folder, 'romcor'):
            if not (folder / 'romcor.sqlite').is_file():
                (folder / 'romcor.part').write_bytes(payload)
    result = edition_packs.install('romcor', threading.Event(), lambda **_: None)
    return dict(result, books=66, verses=31102)
