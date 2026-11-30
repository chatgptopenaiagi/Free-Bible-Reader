"""Install the pinned Latin-script RomCor module directly from its authorized distributor.

The module, XML and converted text live only in the reader's private profile.
The pinned zText book/chapter index uses the SWORD KJV versification.
"""
from __future__ import annotations

import contextlib
import errno
import hashlib
import io
import json
import os
import sqlite3
import struct
import tempfile
import threading
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path

from . import library, scripture

URL = 'https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/RomCor.zip'
SHA256 = 'c56f8380a696c9daa9d405dbd1b79b3adfcf13f3860a710800d482df2bf018b5'
NAME = 'Dumitru Cornilescu 1924 · ediția SBIR 2014 (RomCor)'
NOTICE = '© 1924 BFBS. Revised Romanian edition © 2010, 2014 SBIR with BFBS approval. Module distributed by CrossWire.'
LOCK = threading.Lock()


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


def publish_module(tmp, target):
    """Make a complete SQLite image visible atomically and preserve existing modules."""
    try:
        os.link(tmp, target)
    except FileExistsError:
        library.locate('romcor')
    except OSError as error:
        if os.name != 'posix' or error.errno not in (errno.EACCES, errno.EPERM, errno.EOPNOTSUPP):
            raise
        # Android app sandboxes can rename their private files but deny hard links.
        # The kernel releases this cross-process lock even if the installer exits.
        import fcntl
        with (target.parent / '.romcor-install.lock').open('a+b') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if target.exists():
                library.locate('romcor')
            else:
                os.replace(tmp, target)


def install(payload=None):
    with LOCK:
        folder=library.data_root()/'modules'
        folder.mkdir(exist_ok=True,parents=True)
        target=folder/'romcor.sqlite'
        if target.is_file():
            library.locate('romcor')
            return {'edition':'romcor','already_installed':True}
        if payload is None:
            request=urllib.request.Request(URL,headers={'User-Agent':'Free-Bible-Reader/0.4.0'})
            with urllib.request.urlopen(request,timeout=60) as response:
                payload=response.read(4_000_001)
        if hashlib.sha256(payload).hexdigest()!=SHA256:
            raise ValueError('CrossWire module checksum differs from the verified RomCor 2.1 release')
        with contextlib.closing(library.open_readonly(library.ROOT/'data/reader.sqlite')) as base:
            books=[(r[0],json.loads(r[1])) for r in base.execute("SELECT id,chapters_json FROM Book WHERE edition='kjv' ORDER BY sort_order")]
        with tempfile.NamedTemporaryFile(dir=folder,delete=False) as handle:
            tmp=Path(handle.name)
        try:
            with zipfile.ZipFile(io.BytesIO(payload)) as archive, contextlib.closing(sqlite3.connect(tmp)) as db:
                meta=dict(id='romcor',name=NAME,language='ro',source=URL,license=NOTICE,script='Latn',year=1924,
                          canon='OT39+NT27',module_sha256=SHA256,module_version='2.1',revision_year=2014)
                db.executescript(scripture.SCHEMA)
                scripture.add_edition(db,meta,verses(archive,books))
                scripture.finish(db)
                if not db.execute("SELECT 1 FROM Verse WHERE book='Gen' AND chapter='1' AND verse='1' AND text LIKE 'La început%'").fetchone():
                    raise ValueError('Latin-script edition verification failed')
            publish_module(tmp, target)
        finally:
            tmp.unlink(missing_ok=True)
        return {'edition':'romcor','books':meta['book_count'],'verses':meta['verse_count']}
