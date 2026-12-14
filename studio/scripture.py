"""Shared SIL/UBS book identities and immutable searchable Scripture pack schema."""
from __future__ import annotations

import collections
import hashlib
import json
import re

OT = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal'.split()
NT = 'Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split()
DC = 'Tob Jdt Wis Sir Bar 1Macc 2Macc AddEsth EpJer PrAzar Sus Bel 1Esd 2Esd PrMan 3Macc 4Macc Ps151 DanGr EsthGr Odes PssSol'.split()
UBS = dict(zip(('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL '
                'MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV '
                'TOB JDT WIS SIR BAR 1MA 2MA ADE LJE S3Y SUS BEL 1ES 2ES MAN 3MA 4MA PS2 DAG ESG ODA PSS').split(), OT + NT + DC, strict=True))


def testament(book):
    return 'OT' if book in OT else 'NT' if book in NT else 'DC' if book in DC else 'other'


SCHEMA = """
CREATE TABLE Edition(id TEXT PRIMARY KEY, name TEXT, language TEXT, source TEXT, license TEXT, metadata_json TEXT);
CREATE TABLE Book(edition TEXT, id TEXT, name TEXT, sort_order INTEGER, chapters_json TEXT, PRIMARY KEY(edition,id));
CREATE TABLE Verse(edition TEXT, book TEXT, chapter TEXT, verse TEXT, text TEXT NOT NULL, text_sha256 TEXT NOT NULL, sort_order INTEGER NOT NULL, UNIQUE(edition,book,chapter,verse));
CREATE INDEX VerseReference ON Verse(edition,book,chapter,sort_order);
CREATE VIRTUAL TABLE VerseSearch USING fts5(text,content='Verse',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2');
"""


def add_edition(db, meta, records):
    """Keep source order, original nonempty text and native verse labels including bridges."""
    chapters = collections.defaultdict(dict)
    missing = list(meta.get('missing', []))
    db_count = 0
    seen = set()
    for ordinal, (book, chapter, verse, text) in enumerate(records):
        chapter, verse = str(chapter), str(verse)
        key = (book, chapter, verse)
        if key in seen:
            raise ValueError(f'Duplicate locator {key}')
        seen.add(key)
        if not text.strip():
            missing.append('.'.join(key) + ' (empty source row)')
            continue
        db.execute('INSERT INTO Verse VALUES(?,?,?,?,?,?,?)',
                   (meta['id'], book, chapter, verse, text, hashlib.sha256(text.encode()).hexdigest(), ordinal))
        chapters[book].setdefault(chapter, []).append(verse)
        db_count += 1
    if not db_count:
        raise ValueError('Empty edition')
    for order, (book, labels) in enumerate(chapters.items()):
        db.execute('INSERT INTO Book VALUES(?,?,?,?,?)',
                   (meta['id'], book, meta.get('book_names', {}).get(book, book), order, json.dumps(list(labels))))
        numeric = [int(c) for c in labels if c.isdecimal()]
        for c in sorted(set(range(1, max(numeric, default=0) + 1)).difference(numeric)):
            missing.append(f'{book}.{c} (chapter absent)')
        for chapter, verses in labels.items():
            points = set()
            for v in verses:
                match = re.fullmatch(r'(\d+)[a-z]?(?:[-–](\d+)[a-z]?)?', v)
                if match:
                    points.update(range(int(match[1]), int(match[2] or match[1]) + 1))
            for n in sorted(set(range(1, max(points, default=0) + 1)).difference(points)):
                if (book, chapter, str(n)) not in seen:
                    missing.append(f'{book}.{chapter}.{n} (source numbering gap)')
    meta.update(book_count=len(chapters), chapter_count=sum(map(len, chapters.values())), verse_count=db_count,
                missing=missing, source_units=len(seen))
    expected = meta.get('provider_counts')
    if expected and [len(chapters), meta['chapter_count'], len(seen)] != expected:
        missing.append('Provider catalog counts differ from VPL rows: ' + str(expected))
    meta['completeness'] = 'partial' if missing or meta.get('limited_scope') else 'complete'
    db.execute('INSERT INTO Edition VALUES(?,?,?,?,?,?)',
               tuple(meta[k] for k in ('id','name','language','source','license')) + (json.dumps(meta, ensure_ascii=False),))
    return meta


def finish(db):
    db.execute("INSERT INTO VerseSearch(VerseSearch) VALUES('rebuild')")
    db.execute("INSERT INTO VerseSearch(VerseSearch,rank) VALUES('integrity-check',1)")
    if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
        raise ValueError('Scripture pack integrity failure')
    db.commit()
