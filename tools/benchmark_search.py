"""Measure the actual Complete library in a fresh temporary profile, with no network."""
from __future__ import annotations

import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import platform
import sqlite3
import statistics
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
CASES = [('ronbl', 'words', 'Dumnezeu'), ('ronbl', 'phrase', 'Imparatia lui Dumnezeu'),
         ('web', 'phrase', 'God so loved'), ('all', 'words', 'love'),
         ('all', 'phrase', 'Imparatia lui Dumnezeu'), ('all', 'words', 'God')]


def peak():
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes
        class Memory(ctypes.Structure):
            _fields_ = [('size', wintypes.DWORD), ('faults', wintypes.DWORD),
                        ('peak', ctypes.c_size_t), ('rest', ctypes.c_size_t * 7)]
        info = Memory()
        info.size = ctypes.sizeof(info)
        ctypes.windll.kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        handle = wintypes.HANDLE(ctypes.windll.kernel32.GetCurrentProcess())
        if not ctypes.windll.psapi.GetProcessMemoryInfo(handle, ctypes.byref(info), info.size):
            raise OSError('Process memory measurement failed')
        return info.peak
    import resource
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * (1 if sys.platform == 'darwin' else 1024)


def sample(case):
    from studio.search import search
    edition, mode, query = CASES[case]
    timings = []
    for _ in range(6):
        start = time.perf_counter()
        result = search(query, edition=edition, mode=mode, diacritics='folded', timeout=120)
        timings.append(round((time.perf_counter()-start)*1000, 2))
        if not result['total_exact']:
            raise ValueError('Partial result')
    return dict(edition=edition, mode=mode, query=query, cold_ms=timings[0],
                warm_ms=timings[1:], warm_median_ms=statistics.median(timings[1:]),
                verses=result['stats']['verses'], occurrences=result['stats']['occurrences'],
                peak_bytes=peak(), methods=sorted(set(result['methods'].values())))


def run():
    from studio import library, search_index
    def sources():
        return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p, _ in library.sources()}
    before = sources()
    editions = library.list_editions()
    counts = {}
    for meta in editions:
        with closing(library.open_readonly(library.locate(meta['id'])[0])) as db:
            total, nonempty = db.execute("SELECT COUNT(*), SUM(trim(text)!='') FROM Verse WHERE edition=?",
                                         (meta['id'],)).fetchone()
            counts[meta['id']] = dict(language=meta['language'], total=total, nonempty=nonempty)
    build = search_index.manage('rebuild')
    index_peak = peak()
    verify = search_index.manage('verify')
    if not all(i['status'] == 'READY' for i in verify['indexes']):
        raise ValueError('Index verification failed')
    cases = [json.loads(subprocess.check_output([sys.executable, __file__, '--case', str(case)]))
             for case in range(len(CASES))]
    if before != sources():
        raise ValueError('Source database changed')
    return dict(platform=platform.system(), machine=platform.machine(), python=platform.python_version(),
                sqlite=sqlite3.sqlite_version, editions=len(editions), languages=len({e['language'] for e in editions}),
                total=sum(i['total'] for i in counts.values()), nonempty=sum(i['nonempty'] for i in counts.values()),
                counts=counts, source_sha256=before, unchanged=True, index_ms=build['elapsed_ms'],
                index_bytes=build['bytes'], build_peak_bytes=index_peak, verify_ms=verify['elapsed_ms'],
                cases=cases, cold_definition='First query in a new interpreter after imports. OS file cache retained.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--case', type=int)
    args = parser.parse_args()
    if args.case is not None:
        print(json.dumps(sample(args.case)))
    else:
        with tempfile.TemporaryDirectory() as folder:
            os.environ['FBR_STUDIO_DIR'] = folder
            print(json.dumps(run(), indent=2))
