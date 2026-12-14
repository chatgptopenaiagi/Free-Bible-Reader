"""Resumable downloads of explicitly selected, fingerprinted catalogue assets."""
from __future__ import annotations

from contextlib import contextmanager
import hashlib
import os
from pathlib import Path
import re
import urllib.request


@contextmanager
def exclusive(directory: Path, ident: str):
    """Keep separate app processes from writing the same partial file."""
    if not re.fullmatch(r'[A-Za-z0-9_-]+', ident):
        raise ValueError('Invalid pack identifier')
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / ('.' + ident + '.lock')).open('a+b') as handle:
        handle.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise ValueError('Pack operation already in progress') from exc
        yield  # Closing the descriptor releases the lock, including on process exit.


def fetch(record, partial: Path, event, progress):
    """Leave a resumable prefix on interruption. Only return fully verified bytes."""
    url, size, expected = (record[k] for k in ('download_url', 'bytes', 'sha256'))
    if not url.startswith('https://') or size < 1 or not re.fullmatch('[0-9a-f]{64}', expected):
        raise ValueError('Incomplete pack descriptor')
    partial.parent.mkdir(parents=True, exist_ok=True)
    offset = partial.stat().st_size if partial.exists() else 0
    if offset > size:
        partial.unlink()
        offset = 0
    if event.is_set():
        raise ValueError('DOWNLOAD_PAUSED')
    if offset < size:
        headers = {'User-Agent': 'Free-Bible-Reader/0.4', 'Accept-Encoding': 'identity'}
        if offset:
            headers['Range'] = f'bytes={offset}-'
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30) as source:
            if not source.geturl().startswith('https://'):
                raise ValueError('HTTPS required for download')
            if source.status == 206:
                if source.headers.get('Content-Range') != f'bytes {offset}-{size - 1}/{size}':
                    raise ValueError('Download returned an unexpected byte range')
            elif source.status == 200:
                offset = 0  # Server ignored Range. Replace the old prefix.
            else:
                raise ValueError(f'Unexpected HTTP status {source.status}')
            with partial.open('ab' if offset else 'wb') as out:
                while True:
                    if event.is_set():
                        raise ValueError('DOWNLOAD_PAUSED')
                    chunk = source.read(128 * 1024)
                    if not chunk:
                        break
                    if out.tell() + len(chunk) > size:
                        raise ValueError('Download exceeds catalogue size')
                    out.write(chunk)
                    progress(downloaded_bytes=out.tell(), total_bytes=size)
    if partial.stat().st_size != size:
        raise ValueError('Download interrupted; resume to continue')
    with partial.open('rb') as stream:
        valid = hashlib.file_digest(stream, 'sha256').hexdigest() == expected
    if not valid:
        partial.unlink()
        raise ValueError('Edition download fingerprint differs')
    return partial
