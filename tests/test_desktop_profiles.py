"""Each desktop reading profile has an independent, persistent browser origin."""
from contextlib import contextmanager
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def running(profile):
    child = subprocess.Popen([sys.executable, str(ROOT / 'app.py'), '--profile-dir', str(profile),
                              '--headless', '--no-browser'], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if child.poll() is not None:
                raise AssertionError(child.communicate()[1].decode(errors='replace'))
            try:
                state = json.loads((profile / 'runtime.json').read_text('utf-8'))
                with urlopen(state['url'] + 'api/health', timeout=2) as res:
                    health = json.load(res)
                if health['pid'] == state['pid']:
                    yield_state = state
                    break
            except (OSError, ValueError):
                pass
            time.sleep(.1)
        else:
            raise AssertionError('Profile failed to start')
        yield yield_state
    finally:
        child.terminate()
        child.communicate(timeout=10)


class ReadingProfiles(unittest.TestCase):
    def test_conflicting_saved_ports_separate_and_new_origin_is_reused(self):
        with tempfile.TemporaryDirectory() as temp:
            first, second = Path(temp)/'first', Path(temp)/'second'
            with running(first) as a:
                second.mkdir()
                (second/'origin.json').write_text(json.dumps({'port':a['port']}), 'utf-8')
                with running(second) as b:
                    self.assertNotEqual(a['url'], b['url'])
                    self.assertNotEqual(a['pid'], b['pid'])
                with running(second) as restarted:
                    self.assertEqual(b['url'], restarted['url'])
                    self.assertNotEqual(b['pid'], restarted['pid'])
