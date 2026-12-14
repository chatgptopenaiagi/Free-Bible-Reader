"""Build the BSB phrase index and numerical graphs from identified local research snapshots.

This one-time projection accepts pinned source files supplied by the operator. Release
consumers restore the resulting verified ZIP. No upstream Scripture is downloaded here.
"""
import argparse
import contextlib
import hashlib
import json
from pathlib import Path
import sqlite3
import shutil
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = '0.4.2-rc.1'
LEGACY = {
    'xref_reference.sqlite': '5ac6d623a04a68bf7a0bf6b1491a8724096f36264dcc3607985394fc78bc828b',
    'xref_phrase.sqlite': '4339c13c50b9e4aab76ea893c6f5070d7a54db8c125a84212199147b13ce6b42',
    'xref_visual.sqlite': '6a6a3bc14076ddf54b6e06116fd330d6b2455e70334bbe6b0dfb7e4d24f96fb9',
    'xref_aggregate.sqlite': 'ecb3469a80fb5d846245d61951b4ae78e4cb415df272076f09eee1aaa15e249f',
}

# These predicates preserve linked records by the selected edition's IDs.
BSB_SELECT = {
    'PhraseVerse': "WHERE edition_code='BSB'",
    'PhraseAnchor': "WHERE edition_code='BSB'",
    'PhraseEdition': "WHERE code='BSB'",
    'PhraseMapping': "WHERE source_edition_code='BSB'",
    'PhraseSource': "WHERE source_id IN ('LICENSE','README.md','json/bible_books.json','json/bible_verses.json','json/cross_references.json')",
    'PhraseLocation': 'WHERE anchor_id IN (SELECT anchor_id FROM main.PhraseAnchor)',
    'PhraseReferenceRange': 'WHERE anchor_id IN (SELECT anchor_id FROM main.PhraseAnchor)',
    'PhraseTargetReference': 'WHERE range_id IN (SELECT range_id FROM main.PhraseReferenceRange)',
}


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def json_file(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


def project(source, output):
    if sha(source) != LEGACY[source.name]:
        raise ValueError(f'Unrecognized input {source.name}')
    # Insert into a new empty file. No excluded rows, old slack or discarded JSON
    # are ever written to its pages, journals, indices, or release archive.
    with contextlib.closing(sqlite3.connect(output, uri=True)) as db:
        db.execute("ATTACH DATABASE ? AS upstream", (source.as_uri() + '?mode=ro&immutable=1',))
        schema = list(db.execute("SELECT type,name,sql FROM upstream.sqlite_master WHERE type IN ('table','index') AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid"))
        for kind, table, ddl in schema:
            if kind != 'table':
                continue
            db.execute(ddl)
            columns = [row[1] for row in db.execute(f'PRAGMA main.table_info("{table}")')]
            selected = columns.copy()
            if table == 'PhraseAnchor':
                # Original records contain every translation's phrase. Construct
                # a new public record using only BSB text and numeric groups.
                selected[columns.index('original_anchor_json')] = """json_object(
                    'verse_id',source_verse_id,'sort',source_sort,'bsb',anchor_text,
                    'refs',json_extract(original_anchor_json,'$.refs'))"""
            if table == 'VisualEditionMapping':
                selected[columns.index('corpus_edition_id')] = "'coordinates:KJV66'"
                selected[columns.index('mapping_id')] = "'coordinates:KJV66:upstream-kjv-66'"
                selected[columns.index('mapping_status')] = "'COORDINATES_ONLY'"
                selected[columns.index('evidence_json')] = """'{"scope":"Public numerical coordinates for the 66-book graph; no reading text or edition equivalence."}'"""
            if table == 'GraphEditionMapping':
                selected[columns.index('edition_id')] = "'coordinates:KJV66'"
            where = BSB_SELECT.get(table, '')
            db.execute(f'INSERT INTO main."{table}" SELECT {",".join(selected)} FROM upstream."{table}" {where} ORDER BY rowid')
        for kind, _, ddl in schema:
            if kind == 'index':
                db.execute(ddl)
        db.commit()
        if db.execute('PRAGMA main.foreign_key_check').fetchone():
            raise ValueError(f'Broken reference in {source.name}')
        if db.execute('PRAGMA main.integrity_check').fetchone() != ('ok',):
            raise ValueError(f'Invalid output {source.name}')
        if db.execute('PRAGMA main.freelist_count').fetchone() != (0,):
            raise ValueError(f'Unexpected free pages in {source.name}')


def build(source_root, destination):
    destination.mkdir(parents=True, exist_ok=True)
    for name in LEGACY:
        target = destination / name
        if target.resolve() == (source_root / name).resolve():
            raise ValueError('Choose a separate output directory')
        with tempfile.TemporaryDirectory(dir=destination) as tmp:
            fresh = Path(tmp) / name
            project(source_root / name, fresh)
            fresh.replace(target)
        print(f'{name} {sha(target)}', flush=True)


def package(directory, archive):
    archive.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=archive.parent) as tmp:
        path = Path(tmp) / archive.name
        with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for name in sorted(LEGACY):
                info = zipfile.ZipInfo('data/' + name)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                with z.open(info, 'w') as dst, (directory / name).open('rb') as src:
                    shutil.copyfileobj(src, dst, 1024 * 1024)
            for notice in sorted((ROOT/'licenses').glob('research-*')):
                info = zipfile.ZipInfo('licenses/' + notice.name)
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                z.writestr(info, notice.read_text(encoding='utf-8-sig').encode('utf-8'), compress_type=zipfile.ZIP_DEFLATED)
        path.replace(archive)
    return {
        'version': VERSION,
        'url': f'https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v{VERSION}/{archive.name}',
        'archive': archive.name, 'bytes': archive.stat().st_size, 'sha256': sha(archive),
        'assets': [dict(name=name, bytes=(directory / name).stat().st_size, sha256=sha(directory / name)) for name in LEGACY],
        'scope': 'Complete BSB native phrase corpus and attributed cross-reference groups; numerical visual, aggregate and reference graphs. No user data.',
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--local-input', required=True, type=Path)
    parser.add_argument('--output', type=Path, required=True, help='Separate build directory')
    args = parser.parse_args()
    build(args.local_input.resolve(), args.output.resolve())
    meta = package(args.output, args.output / f'Free-Bible-Reader-{VERSION}-research-data.zip')
    json_file(args.output / 'research-release.json', meta)
