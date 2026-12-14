"""Audit the distributable Scripture and research records, without emitting verse text."""
from __future__ import annotations

import argparse
import contextlib
import gzip
import hashlib
import json
import mmap
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
LOCATOR = r'[1-4]?[A-Za-z]+\.\d+\.\d+'
REFERENCE = re.compile(LOCATOR + '(?:-' + LOCATOR + ')?')
SOULIBERTY = re.compile(r'[A-Z0-9]{2,6} +\d+ +\d+(?:-\d+)?')
VISUAL_RECORD = re.compile(f'{LOCATOR}\t{REFERENCE.pattern}\t-?\\d+\\s*')
RAW_ANCHOR_FIELDS = {'verse_id', 'sort', 'bsb', 'refs'}


def require(condition, label):
    if not condition:
        raise ValueError(f'Rights audit failed: {label}')


def connect(path):
    return contextlib.closing(sqlite3.connect(path.resolve().as_uri() + '?mode=ro&immutable=1', uri=True))


def reader(data):
    with gzip.open(data / 'reader-source.jsonl.gz', 'rt', encoding='utf8') as stream:
        source = {}
        for line in stream:
            row = json.loads(line)
            key = row['edition'], row['book'], row['chapter'], row['verse']
            require(key not in source, 'duplicate reader source')
            source[key] = row['text']
    require({k[0] for k in source} == {'web', 'bsb'}, 'reader source editions')
    bsb = {}
    with connect(data / 'reader.sqlite') as db:
        require(set(db.execute('SELECT id FROM Edition')) == {('web',), ('bsb',)}, 'reader editions')
        for edition, book, chapter, verse, text, digest in db.execute('SELECT * FROM Verse'):
            require(source.pop((edition, book, chapter, verse)) == text, 'reader source mismatch')
            require(hashlib.sha256(text.encode()).hexdigest() == digest, 'reader hash')
            if edition == 'bsb':
                bsb[f'{book}.{chapter}.{verse}'] = text
        require(not source and len(bsb) == 31102, 'complete WEB and BSB reader source')
    return bsb


def phrase(db, bsb):
    require(set(db.execute('SELECT code FROM PhraseEdition')) == {('BSB',)}, 'phrase editions')
    require(set(db.execute('SELECT source_edition_code,target_edition_id FROM PhraseMapping')) == {('BSB','crossreferences:BSB')}, 'phrase mappings')
    count = 0
    for edition, reference, text, fragments in db.execute('SELECT edition_code,reference,native_text,source_fragments_json FROM PhraseVerse'):
        require(edition == 'BSB' and bsb.pop(reference) == text, 'phrase native text')
        parts = json.loads(fragments)
        require(all(set(v) == {'source_id','native_sort','native_text'} and isinstance(v['source_id'],int) and isinstance(v['native_sort'],int) for v in parts), 'phrase source fragment fields')
        require(' '.join(v['native_text'] for v in parts) == text, 'phrase source fragment text')
        count += 1
    require(not bsb and count == 31102, 'all native BSB verses preserved')
    anchors = 0
    for edition, anchor, source_verse, sort, original in db.execute('SELECT edition_code,anchor_text,source_verse_id,source_sort,original_anchor_json FROM PhraseAnchor'):
        raw = json.loads(original)
        require(edition == 'BSB' and set(raw) == RAW_ANCHOR_FIELDS and raw['bsb'] == anchor, 'raw anchor text')
        require(isinstance(source_verse,int) and raw['verse_id'] == source_verse and isinstance(sort,int) and raw['sort'] == sort, 'raw anchor location')
        require(all(isinstance(g,list) and all(type(v) is int for v in g) for g in raw['refs']), 'raw anchor target groups')
        anchors += 1
    ranges = 0
    for refs, display, ids, printed, unresolved in db.execute('SELECT target_references_json,target_display,raw_member_ids_json,raw_printed_reference,unresolved_parts_json FROM PhraseReferenceRange'):
        require(all(REFERENCE.fullmatch(v) for v in json.loads(refs)), 'range targets')
        require(all(REFERENCE.fullmatch(v) for v in display.split(',')) and printed is None and json.loads(unresolved)==[], 'range display')
        require(all(type(v) is int for v in json.loads(ids)), 'raw target IDs')
        ranges += 1
    return dict(native_bsb_verses=count, source_fragment_groups=count, bsb_anchors=anchors, bsb_reference_groups=ranges)


def aggregate(db):
    count = 0
    for dataset, raw in db.execute('SELECT dataset_id,raw_record_json FROM GraphEdgeSource'):
        record = json.loads(raw)
        if dataset == 'openbible':
            require(set(record) == {'from','to','line','votes'} and type(record['line']) is int and type(record['votes']) is int, 'OpenBible raw graph fields')
            require(all(REFERENCE.fullmatch(record[k]) for k in ('from','to')), 'OpenBible coordinates')
        else:
            require(dataset == 'souliberty' and set(record) == {'verse_id','target_id','v','target'}, 'TSK raw graph fields')
            require(all(str(record[k]).isdecimal() for k in ('verse_id','target_id')) and all(SOULIBERTY.fullmatch(record[k]) for k in ('v','target')), 'TSK coordinates')
        count += 1
    return dict(coordinate_only_json=count)


def visual(db):
    count = 0
    for raw, source, target, remaps in db.execute('SELECT raw_record,raw_source_reference,raw_target_reference,remaps_json FROM VisualEdge'):
        require(VISUAL_RECORD.fullmatch(raw.decode('ascii')) and REFERENCE.fullmatch(source) and REFERENCE.fullmatch(target), 'visual graph TSV')
        for remap in json.loads(remaps):
            require(set(remap) == {'canonical','original','line_number'} and type(remap['line_number']) is int, 'visual remap fields')
            require(REFERENCE.fullmatch(remap['canonical']) and REFERENCE.fullmatch(remap['original']), 'visual remap coordinates')
        count += 1
    return dict(coordinate_only_tsv=count)


def sentinel_scan(data, legacy):
    # These complete native verses are byte probes of database pages including
    # non-live bytes. The field checks above cover all live, text-bearing records.
    references = ('John.3.16','John.3.17','Gen.1.3','Ps.23.4','Rev.22.1','Prov.3.5','Acts.10.31')
    with connect(legacy) as db:
        probes = [text.encode('utf8') for edition in ('AOV','KJV') for ref in references
                  for text, in db.execute('SELECT native_text FROM PhraseVerse WHERE edition_code=? AND reference=?',(edition,ref)) if text and len(text)>35]
    checked = {}
    for path in [data / 'reader.sqlite', *sorted(data.glob('xref_*.sqlite'))]:
        with path.open('rb') as stream, mmap.mmap(stream.fileno(),0,access=mmap.ACCESS_READ) as mapped:
            for probe in probes:
                require(mapped.find(probe)<0, 'restricted whole-verse byte probe in '+path.name)
        checked[path.name] = len(probes)
    return checked


def audit(data, legacy=None):
    bsb = reader(data)
    report = {}
    manifest = json.loads((data / 'research-release.json').read_bytes())
    for item in manifest['assets']:
        path = data/item['name']
        with path.open('rb') as stream:
            require(hashlib.file_digest(stream, 'sha256').hexdigest() == item['sha256'], path.name + ' hash')
        with connect(path) as db:
            require(db.execute('PRAGMA integrity_check').fetchone()==('ok',), 'integrity')
            require(db.execute('PRAGMA freelist_count').fetchone()==(0,), 'unused pages')
            require(db.execute('PRAGMA foreign_key_check').fetchone() is None, 'foreign keys')
            kind = path.stem.removeprefix('xref_')
            if kind=='phrase': fields=phrase(db,bsb)
            elif kind=='aggregate': fields=aggregate(db)
            elif kind=='visual': fields=visual(db)
            else:
                require(kind=='reference','unrecognized research type')
                for table in ('EditionReferenceMap','ReferenceRange','ParserTestCase','ParserResolution'):
                    require(db.execute('SELECT count(*) FROM '+table).fetchone()==(0,), 'personal mapping rows')
                fields={'coordinate_anchors':db.execute('SELECT count(*) FROM ReferenceAnchor').fetchone()[0]}
            report[path.name]=dict(sha256=item['sha256'], freelist_pages=0, **fields)
    if legacy:
        report['restricted_whole_verse_byte_probes_per_database']=sentinel_scan(data, legacy)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data',type=Path, default=ROOT/'data')
    parser.add_argument('--legacy-phrase',type=Path,help='Optional local legacy input for additional raw-page probes')
    parser.add_argument('--output',type=Path)
    args = parser.parse_args()
    result = json.dumps(audit(args.data,args.legacy_phrase),indent=2)+'\n'
    if args.output:
        args.output.parent.mkdir(exist_ok=True,parents=True)
        args.output.write_text(result,encoding='utf8')
    print(result)
