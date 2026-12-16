"""Disposable, profile-local per-edition accelerators for Scripture Search.

Every candidate is checked against the original Verse table. Nothing here opens
a Scripture database for writing. The optional FTS table contains only terms.
A normalized column also supports literal substrings without an FTS extension.
"""
from __future__ import annotations

from contextlib import closing
from functools import lru_cache
import hashlib
import json
import re
import shutil
import sqlite3
import time
import unicodedata

from . import library, pack_transfer
from .search_terms import fold

VERSION = 'fbr-index-1/' + unicodedata.unidata_version
_SEPARATOR = re.compile(r'[^\w]+')


def editions(selection):
    available = {e['id']: e for e in library.list_editions()}
    if selection in ('all', '*'):
        return list(available.values())
    ids = selection if isinstance(selection, list) else [selection]
    if not ids or len(ids) > 200 or any(not isinstance(i, str) or i not in available for i in ids):
        raise ValueError('UNSUPPORTED_EDITION')
    return [available[i] for i in dict.fromkeys(ids)]


def _paths(edition):
    root = library.data_root().resolve()
    directory = root / 'search-index'
    if directory.is_symlink() or directory.resolve().parent != root:
        raise ValueError('UNSAFE_INDEX_DIRECTORY')
    key = hashlib.sha256(edition['id'].encode()).hexdigest()
    return directory / (key + '.sqlite'), directory / (key + '.json')


def allowed(edition):
    meta = edition['metadata']
    return meta.get('export_allowed') is True and meta.get('index_allowed', True) is True


def _stamp(path):
    s = path.stat()
    return s.st_size, s.st_mtime_ns, s.st_ctime_ns, s.st_ino


def _digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


@lru_cache(maxsize=256)
def _cached_digest(path, stamp):
    return _digest(path)


def _fingerprint(path, verify=False):
    return _digest(path) if verify else _cached_digest(path, _stamp(path))


def _status(edition, source, verify=False):
    target, receipt = _paths(edition)
    state = dict(edition=edition['id'], status='MISSING', bytes=0, rows=0, fts=False)
    if not allowed(edition):
        return dict(state, status='SCAN_ONLY')
    if not target.is_file() and not receipt.exists():
        return state
    try:
        if (target.is_symlink() or receipt.is_symlink() or receipt.stat().st_size > 8192):
            raise ValueError('Invalid receipt')
        meta = json.loads(receipt.read_bytes())
        state['bytes'] = target.stat().st_size
        if (meta['edition'] != edition['id'] or _fingerprint(target, verify) != meta['sha256']):
            raise ValueError('Damaged index')
        if meta['version'] != VERSION:
            return dict(state, status='OBSOLETE')
        state.update(rows=meta['rows'], fts=meta['fts'], sha256=meta['sha256'],
                     source_sha256=meta['source_sha256'], built=meta['built'])
        if verify:
            with closing(library.open_readonly(target)) as db:
                if (db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or
                        db.execute('SELECT count(*) FROM normalized').fetchone()[0] != meta['rows']):
                    raise ValueError('Index verification failed')
        current = _fingerprint(source, verify) == meta['source_sha256']
        return dict(state, status='READY' if current else 'STALE')
    except (OSError, sqlite3.Error, ValueError, KeyError, TypeError):
        return dict(state, status='CORRUPT')


def lookup(edition, source):
    """Callers must retain a direct scan on any failure, including missing FTS."""
    try:
        status = _status(edition, source)
        if status['status'] == 'READY':
            return _paths(edition)[0], status['fts']
    except (OSError, ValueError):
        pass
    return None


def _create(db, enable_fts):
    db.execute('CREATE TABLE normalized(id INTEGER PRIMARY KEY, value TEXT NOT NULL)')
    if enable_fts:
        try:
            db.execute("CREATE VIRTUAL TABLE tokens USING fts5(value, content='', "
                       "tokenize='ascii', detail=none, columnsize=0)")
            return True
        except sqlite3.OperationalError as error:
            if 'no such module' not in str(error):
                raise
    return False


def _tokens(text):
    return _SEPARATOR.sub(' ', text)


def _remove_row(db, ident, old, fts):
    if fts:
        db.execute("INSERT INTO tokens(tokens,rowid,value) VALUES('delete',?,?)", (ident, _tokens(old)))
    db.execute('DELETE FROM normalized WHERE id=?', (ident,))


def _build(edition, path, source, prior, event, progress, enable_fts):
    start_hash = _fingerprint(source)
    incremental = prior['status'] == 'STALE' and prior['fts'] == enable_fts
    if incremental:
        shutil.copyfile(_paths(edition)[0], path)
    changed = rows = 0
    with closing(sqlite3.connect(path)) as db, closing(library.open_readonly(source)) as src:
        db.execute('PRAGMA journal_mode=MEMORY')
        db.execute('PRAGMA cache_size=-2048')
        db.execute('PRAGMA trusted_schema=OFF')
        fts = prior['fts'] if incremental else _create(db, enable_fts)
        db.execute('BEGIN')
        cursor = src.execute('SELECT rowid, text FROM Verse WHERE edition=? ORDER BY rowid', (edition['id'],))
        last = None
        while batch := cursor.fetchmany(512):
            if event is not None and event.is_set():
                raise InterruptedError('CANCELLED')
            high = batch[-1][0]
            old = {}
            if incremental:
                old = dict(db.execute('SELECT id,value FROM normalized WHERE (? IS NULL OR id>?) AND id<=?',
                                      (last, last, high)))
            updates = []
            for ident, text in batch:
                value = fold(text, 'folded')
                previous = old.pop(ident, None)
                if previous == value:
                    continue
                if previous is not None:
                    _remove_row(db, ident, previous, fts)
                updates.append((ident, value))
            for ident, previous in old.items():
                _remove_row(db, ident, previous, fts)
            db.executemany('INSERT INTO normalized VALUES(?,?)', updates)
            if fts:
                db.executemany('INSERT INTO tokens(rowid,value) VALUES(?,?)',
                               ((ident, _tokens(value)) for ident, value in updates))
            rows += len(batch)
            changed += len(updates) + len(old)
            last = high
            if progress:
                progress(edition=edition['id'], rows=rows, changed=changed)
        if incremental:
            for ident, value in db.execute('SELECT id,value FROM normalized WHERE ? IS NULL OR id>?', (last, last)):
                _remove_row(db, ident, value, fts)
                changed += 1
        if fts:
            db.execute("INSERT INTO tokens(tokens) VALUES('integrity-check')")
        db.commit()
        if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise ValueError('INVALID_DERIVED_INDEX')
    if _fingerprint(source) != start_hash:
        raise ValueError('SOURCE_CHANGED_DURING_INDEXING')
    return dict(edition=edition['id'], version=VERSION, source_sha256=start_hash,
                rows=rows, fts=fts, built=int(time.time()), sha256=_digest(path)), changed


def _manage_one(action, edition, event, progress, enable_fts):
    source, _ = library.locate(edition['id'])
    if action in ('status', 'verify'):
        return _status(edition, source, action == 'verify')
    target, receipt = _paths(edition)
    stage, temporary = target.with_suffix('.building'), receipt.with_suffix('.pending')
    with pack_transfer.exclusive(target.parent, target.stem):
        # A previous interrupted build never replaces the live index. Remove
        # only this edition's own incomplete sidecars while holding its lock.
        for file in (stage, temporary):
            file.unlink(missing_ok=True)
        if action == 'remove':
            target.unlink(missing_ok=True)
            receipt.unlink(missing_ok=True)
            return _status(edition, source)
        state = _status(edition, source)
        if state['status'] == 'SCAN_ONLY' or (action == 'build' and state['status'] == 'READY'):
            return dict(state, changed=0)
        if action == 'rebuild':
            state['status'] = 'MISSING'
        try:
            meta, changed = _build(edition, stage, source, state, event, progress, enable_fts)
            temporary.write_text(json.dumps(meta), encoding='utf-8')
            if event is not None and event.is_set():
                raise InterruptedError('CANCELLED')
            stage.replace(target)
            temporary.replace(receipt)
            return dict(_status(edition, source), changed=changed)
        finally:
            stage.unlink(missing_ok=True)
            temporary.unlink(missing_ok=True)


def manage(action='status', edition='all', *, event=None, progress=None, enable_fts=True):
    if action not in ('status', 'verify', 'build', 'rebuild', 'remove'):
        raise ValueError('INVALID_INDEX_ACTION')
    started = time.monotonic()
    wanted = editions(edition)
    rows = []
    try:
        for i, current in enumerate(wanted):
            if event is not None and event.is_set():
                raise InterruptedError('CANCELLED')
            if progress:
                progress(completed=i, total=len(wanted), edition=current['id'], rows=0)
            rows.append(_manage_one(action, current, event, progress, enable_fts))
    except InterruptedError:
        return dict(status='CANCELLED', indexes=rows)
    return dict(status='COMPLETE', indexes=rows, bytes=sum(r['bytes'] for r in rows),
                elapsed_ms=round((time.monotonic()-started)*1000, 2))
