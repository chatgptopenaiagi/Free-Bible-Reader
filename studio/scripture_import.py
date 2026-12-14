"""Verse-preserving readers for supported XML and USFM source dialects."""
from __future__ import annotations

import io
import re
import xml.etree.ElementTree as ET
import zipfile

from .scripture import UBS, OT, NT


def xml_rows(payload):
    if len(payload)>64*1024**2 or b'<!DOCTYPE' in payload.replace(b'\0',b'').upper():
        raise ValueError('XML_DTD_OR_SIZE_UNSUPPORTED')
    root=ET.fromstring(payload)
    for node in root.iter():
        node.tag=node.tag.split('}')[-1]
    def content(node):
        parts=[node.text or '']
        for child in node:
            if child.tag not in ('note','NOTE','title','XREF','RF'):
                parts.append(content(child))
            parts.append(child.tail or '')
        return ''.join(parts)
    if root.tag=='verseFile':
        for node in root.findall('v'):
            yield UBS.get(node.attrib['b'],node.attrib['b']),node.attrib['c'],node.attrib['v'],content(node)
    elif root.tag=='XMLBIBLE':
        for book in root.findall('BIBLEBOOK'):
            name=book.get('bname') or book.get('bsname') or book.attrib['bnumber']
            # Zefania numbers 1–66 designate standard books; other books keep source names.
            n=int(book.get('bnumber','0'))
            key=(OT+NT)[n-1] if 1<=n<=66 else name
            for chapter in book.findall('CHAPTER'):
                for verse in chapter.findall('VERS'):
                    yield key,chapter.attrib['cnumber'],verse.attrib['vnumber'],content(verse)
    elif root.tag=='osis':
        for verse in root.iter('verse'):
            if verse.get('sID') or verse.get('eID'):
                raise ValueError('OSIS_MILESTONE_VERSES_UNSUPPORTED_USE_VPL')
            locator=verse.attrib['osisID'].split('.')
            if len(locator)!=3 or ' ' in verse.attrib['osisID']:
                raise ValueError('UNSUPPORTED_OSIS_LOCATOR')
            yield (*locator,content(verse))
    else:
        raise ValueError('EXPECTED_VPL_ZEFANIA_OR_OSIS_XML')


def usfm_rows(payload):
    """Read ordinary chapter/verse USFM; fail explicitly on unsupported inline markup."""
    value=payload.decode('utf-8-sig')
    value=re.sub(r'\\(f|x|fe)\s.*?\\\1\*','',value,flags=re.S)
    key=chapter=verse=None
    text=[]
    for line in value.splitlines():
        marker=re.match(r'^\\([a-z0-9]+)\s*(.*)$',line.strip())
        tag,body=marker.groups() if marker else ('',line.strip())
        if tag in ('id','c','v'):
            if verse is not None:
                yield key,chapter,verse,' '.join(text)
                verse=None
            if tag=='id':
                code=body.split()[0]
                key=UBS.get(code,code)
            elif tag=='c':
                chapter=body.split()[0]
            else:
                if not key or not chapter:raise ValueError('USFM_BOOK_AND_CHAPTER_REQUIRED')
                verse,_,body=body.partition(' ')
                text=[]
        elif tag and not re.fullmatch(r'(p|m|q\d*|pi\d*|li\d*|nb|b|pc|pr|mi|pm|qr|qc)',tag):
            if re.fullmatch(r'(usfm|ide|h\d*|toc\d+|mt\d*|s\d*|ms\d*|r|d|sp|rem|cl|cp|mr|is\d*|ip)',tag):
                continue
            raise ValueError('UNSUPPORTED_USFM_MARKER: '+tag)
        if verse is not None and body:
            body=re.sub(r'\\w\s+([^|\\]+)(?:\|[^\\]*)?\\w\*',r'\1',body)
            body=re.sub(r'\\(?:add|nd|wj|it|bd|em|sc|bk|qt)(?:\*|\s+)', '',body)
            if '\\' in body:raise ValueError('UNSUPPORTED_INLINE_USFM_MARKUP')
            text.append(body)
    if verse is not None:yield key,chapter,verse,' '.join(text)


def rows(path, fmt):
    if fmt=='usfm-collection':
        with zipfile.ZipFile(path) as archive:
            for member in sorted(archive.namelist()):
                if member.lower().endswith(('.sfm','.usfm')):
                    yield from usfm_rows(archive.read(member))
    else:
        parser=xml_rows if fmt=='xml' else usfm_rows
        yield from parser(path.read_bytes())
