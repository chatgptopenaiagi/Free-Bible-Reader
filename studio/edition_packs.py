"""Discover, verify and install manifest-described editions in a private profile."""
from __future__ import annotations

from contextlib import closing
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import tempfile

from . import library, pack_transfer


@lru_cache(maxsize=32)
def _read_manifest(path, stamp):
    entries = json.loads(path.read_text('utf-8'))
    records = {}
    seen = set()
    for row in entries:
        ident = row['id']
        if (not re.fullmatch(r'[A-Za-z0-9_-]{1,120}', ident) or ident.casefold() in seen
                or re.fullmatch(r'CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]', ident, re.IGNORECASE)):
            raise ValueError('Invalid or duplicate edition id in ' + path.name)
        seen.add(ident.casefold())
        records[ident] = row
    return records


def records(*, errors=None):
    built_in = library.ROOT / 'scriptures/android-packs.json'
    result = dict(_read_manifest(built_in, library.stamp(built_in))) if built_in.is_file() else {}
    for file in sorted((library.data_root() / 'catalogues').glob('*.json')):
        try:
            local = _read_manifest(file, library.stamp(file))
            reserved = {ident.casefold() for ident in result}
            for ident, record in local.items():
                if ident.casefold() in reserved or 'bundled_file' in record or record.get('adapter') != 'sqlite':
                    raise ValueError('A personal catalogue requires a distinct SQLite pack id')
                required = ('name', 'language', 'source', 'license', 'download_url')
                if (any(not isinstance(record.get(k), str) or not record[k] for k in required)
                        or not record['download_url'].startswith('https://')
                        or not re.fullmatch('[a-f0-9]{64}', record.get('sha256', ''))
                        or type(record.get('bytes')) is not int or record['bytes'] <= 0):
                    raise ValueError('Incomplete edition descriptor')
            result.update(local)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            if errors is not None:
                errors.append({'file':file.name, 'error':str(exc)})
    return result


def _record(ident):
    try:
        return records()[ident]
    except KeyError:
        raise ValueError('Unknown edition') from None


def _paths(record):
    folder = library.data_root() / 'modules'
    ident = record['id']
    return folder / (ident + '.sqlite'), folder / (ident + '.part')


def _installed_path(record):
    if record.get('bundled_file'):
        bundled = library.ROOT / record['bundled_file']
        if bundled.is_file():
            return bundled
    target, _ = _paths(record)
    return target if target.is_file() else None


def _digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


@lru_cache(maxsize=256)
def _valid(path, stamp, ident, expected, text_digest):
    if expected and _digest(path) == expected:
        return True
    if not text_digest:
        return False
    # SQLite's physical image can differ across SQLite releases. Compare the
    # source-ordered coordinates and Unicode text for locally converted packs.
    try:
        with closing(library.open_readonly(path)) as db:
            if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                return False
            if [r[0] for r in db.execute('SELECT id FROM Edition')] != [ident]:
                return False
            digest = hashlib.sha256()
            rows = db.execute('SELECT book,chapter,verse,text,text_sha256 FROM Verse WHERE edition=? ORDER BY sort_order', (ident,))
            for row in rows:
                if hashlib.sha256(row[3].encode()).hexdigest() != row[4]:
                    return False
                digest.update((json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')) + '\n').encode())
            return digest.hexdigest() == text_digest
    except (sqlite3.Error, TypeError, UnicodeError):
        return False


def valid_file(path, record, *, bundled=False):
    canonical = record.get('sha256') if record.get('adapter') == 'sqlite' else None
    # A downloaded SQLite asset must match its exact pinned release bytes.
    text_digest = record.get('text_sha256') if bundled or not canonical else None
    return _valid(path, library.stamp(path), record['id'], canonical, text_digest)


def _status(record):
    installed = _installed_path(record)
    target, part = _paths(record)
    size = part.stat().st_size if part.is_file() else 0
    if installed:
        status = 'installed' if valid_file(installed, record, bundled=installed != target) else 'invalid'
    else:
        status = 'partial' if size else 'available'
    return dict(record, status=status, downloaded_bytes=size,
                removable=target.is_file() or part.is_file(), downloadable=bool(record.get('download_url')))


def catalogue():
    return [_status(r) for r in records().values()]


def verify(ident):
    record = _record(ident)
    path = _installed_path(record)
    _valid.cache_clear()  # An explicit integrity check rereads the file even when its timestamp is unchanged.
    if path is None or not valid_file(path, record, bundled=path != _paths(record)[0]):
        raise ValueError('Edition failed integrity verification')
    return {'edition': ident, 'verified': True, 'bytes': path.stat().st_size}


def _install_sqlite(part, target, record):
    # Even a correctly fingerprinted third-party file must implement the
    # supported adapter schema and declare the advertised edition id.
    with closing(library.open_readonly(part)) as db:
        if [r[0] for r in db.execute('SELECT id FROM Edition')] != [record['id']]:
            raise ValueError('Edition id differs from the catalogue')
        db.execute('SELECT name,language,source,license,metadata_json FROM Edition LIMIT 1')
        db.execute('SELECT id,name,chapters_json,sort_order FROM Book LIMIT 1')
        db.execute('SELECT edition,book,chapter,verse,text,text_sha256,sort_order FROM Verse LIMIT 1')
        db.execute("SELECT rowid FROM VerseSearch WHERE VerseSearch MATCH 'test' LIMIT 1")
        if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
            raise ValueError('SQLite pack integrity failure')
    part.replace(target)


def _install_romcor(part, target, record):
    from . import cornilescu
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as handle:
        tmp = Path(handle.name)
    try:
        cornilescu.convert(part, tmp)
        if not valid_file(tmp, record):
            raise ValueError('Converted Romanian text differs from RomCor 2.1')
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)
    part.unlink(missing_ok=True)


ADAPTERS = {'sqlite': _install_sqlite, 'romcor-ztext': _install_romcor}


def install(ident, event, progress):
    record = _record(ident)
    target, part = _paths(record)
    with pack_transfer.exclusive(target.parent, ident):
        if _installed_path(record):
            return dict(verify(ident), already_installed=True)
        if not record.get('download_url') or record.get('adapter') not in ADAPTERS:
            raise ValueError('This edition has no supported download')
        pack_transfer.fetch(record, part, event, progress)
        if event.is_set():
            raise ValueError('DOWNLOAD_PAUSED')
        ADAPTERS[record['adapter']](part, target, record)
        return verify(ident)


def remove(ident, confirmed=False):
    if confirmed is not True:
        raise ValueError('Edition removal requires confirmation')
    record = _record(ident)
    target, part = _paths(record)
    with pack_transfer.exclusive(target.parent, ident):
        if not target.is_file() and not part.is_file():
            raise ValueError('No private pack to remove')
        target.unlink(missing_ok=True)
        part.unlink(missing_ok=True)
    return {'edition': ident, 'removed': True}
