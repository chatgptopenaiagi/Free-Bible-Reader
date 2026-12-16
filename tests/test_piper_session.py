"""Lifecycle tests use a private pipe fixture. Real synthesis has a separate acceptance run."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from studio import piper_session

FIXTURE = """
import json, os, sys, time
from pathlib import Path
for line in sys.stdin.buffer:
    path = Path(json.loads(line))
    job = json.loads(path.read_bytes())
    output = Path(job['file'])
    if job['do'] == 'crash' and not path.with_suffix('.tried').exists():
        path.with_suffix('.tried').touch()
        output.write_bytes(b'partial')
        sys.exit(3)
    if job['do'] == 'wait':
        time.sleep(20)
    if job['do'] == 'bad':
        print('bad response', flush=True)
        continue
    with output.open('x') as out:
        out.write(str(os.getpid()))
    print(json.dumps({'job':path.name,'ok':job['do']!='reject'}), flush=True)
"""


class SessionTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.job = self.root/'palier românesc.json'
        self.output = self.root/'test.wav'
        self.model = self.root/'model'
        self.model.touch()
        self.session = piper_session.PiperSession(20)
        self.addCleanup(self.session.close)
        worker = patch.object(piper_session, 'command', return_value=[sys.executable, '-c', FIXTURE])
        worker.start()
        self.addCleanup(worker.stop)

    def send(self, operation='normal', **opts):
        self.output.unlink(missing_ok=True)
        self.job.write_text(json.dumps({'do': operation, 'file': str(self.output)}))
        self.session.synthesize(self.job, self.output, [self.model], self.root, **opts)
        return int(self.output.read_text())

    def test_one_worker_until_file_change_or_expiry(self):
        first = self.send()
        self.assertEqual(self.send(), first)
        proc = self.session._process
        self.model.write_bytes(b'new')
        self.session._idle_seconds = .2
        self.assertNotEqual(self.send(), first)
        self.assertIsNotNone(proc.poll())
        idle = self.session._process
        idle.wait(timeout=10)
        self.assertIsNotNone(idle.poll())

    def test_recover_once_after_unexpected_exit_and_discard_partial_clip(self):
        before = self.send()
        after = self.send('crash')
        self.assertNotEqual(before, after)
        self.assertEqual(self.send(), after)

    def test_interrupt_and_timeout_reap_only_the_owned_worker(self):
        for cancelled in (True, False):
            self.send()
            proc = self.session._process
            event = threading.Event()
            if cancelled:
                timer = threading.Timer(.12, event.set)
                timer.start()
            started = time.monotonic()
            with self.assertRaises(piper_session.SessionError) as problem:
                self.send('wait', cancellation=event, timeout=5 if cancelled else .2)
            self.assertLess(time.monotonic()-started, 10)
            self.assertEqual(problem.exception.code, 'CANCELLED' if cancelled else 'SYNTHESIS_TIMEOUT')
            self.assertIsNotNone(proc.poll())
            self.assertIsNone(self.session._process)

    def test_corrupt_response_is_bounded_and_invalid_model_is_not_retried(self):
        for value, expected in [('bad', 'SPEECH_WORKER_EXITED'), ('reject', 'PROVIDER_FAILED')]:
            with patch.object(self.session, '_start', wraps=self.session._start) as start:
                with self.assertRaises(piper_session.SessionError) as problem:
                    self.send(value)
                self.assertEqual(problem.exception.code, expected)
                self.assertEqual(start.call_count, 2 if value == 'bad' else 1)
                self.assertIsNone(self.session._process)
