"""Test the extracted Linux distribution under Xvfb from a separate Python environment.

Requires Python 3.12+, Playwright with Chromium, xdotool and a personal copy of
the approved Mihai ONNX pair. The model stays outside the product and reports.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import platform
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

VOICE = 'ro_RO-mihai-medium'
PHRASE = 'Imparatia lui Dumnezeu'


def require(value, message):
    if not value:
        raise RuntimeError(message)


def wait_for_start(proc, state):
    for _ in range(120):
        require(proc.poll() is None, 'Reader exited at startup')
        try:
            info = json.loads(state.read_bytes())
            visible = subprocess.run(
                ['xdotool', 'search', '--onlyvisible', '--name', '^FREE BIBLE READER$'],
                capture_output=True, check=False)
            if info['pid'] == proc.pid and visible.returncode == 0:
                require(info['bind'] == '127.0.0.1' and not info.get('stopped'), 'Invalid reader state')
                return info
        except (OSError, ValueError):
            pass
        time.sleep(.25)
    raise RuntimeError('No native launcher or runtime state')


def test_browser(browser, base, models, out, restart):
    page = browser.new_page()
    page.set_viewport_size({'width': 1366, 'height': 850})
    errors, external = [], []
    def network(route):
        url = urlsplit(route.request.url)
        if url.scheme == 'http' and url.netloc == urlsplit(base).netloc:
            route.continue_()
        else:
            external.append(url.hostname or url.scheme)
            route.abort()

    page.route('**/*', network)
    page.on('response', lambda r: print(r.status, r.url.split('?')[0], flush=True) if r.status >= 400 or 'voice/' in r.url else None)
    page.on('requestfailed', lambda r: print('failed',r.url, r.failure, flush=True))
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('dialog', lambda d: d.accept())
    page.set_default_timeout(60000)
    page.goto(base)
    page.locator('[data-studio-ready=true]').first.wait_for(state='attached')
    page.locator('.scripture-verse').first.wait_for()
    elem = page.locator
    def until(expression):
        deadline = time.monotonic()+60
        while time.monotonic() < deadline:
            if page.evaluate("() => ("+expression+")"):
                return
            page.wait_for_timeout(150)
        raise TimeoutError(expression)
    if not restart:
        elem('#quick-language').select_option('ro')
        elem('#reader-edition').select_option('ronbl')
    until("document.querySelector('#reader-edition-label').textContent.includes('Liberă')")
    require(elem('#reader-voice-center').text_content() == 'Centrul vocilor', 'Romanian language lost')
    editions = elem('#reader-edition option').count()
    require(editions == 21, f'Expected 21 editions, found {editions}')
    if restart:
        saved = page.evaluate("JSON.parse(localStorage['free-bible-reader.audio.v1']).byLanguage.ro.voice")
        require(saved == VOICE, 'Default voice lost across restart')
    elem('#reader-voice-center').click()
    search = elem('#studio-voice-filter')
    search.fill('Romania')
    default = f'[data-voice-default="{VOICE}"]'
    sample = f'[data-voice-preview="{VOICE}"]'
    elem(sample).wait_for()
    search.fill('Mihai')
    if not restart:
        with page.expect_file_chooser() as picker:
            elem('#studio-voice-import').click()
        picker.value.set_files([models/(VOICE+ext) for ext in ('.onnx', '.onnx.json')])
    try:
        elem(default+':enabled').wait_for(timeout=55000)
    except Exception:
        print(errors, external, elem('#studio-voices-dialog').inner_text()[:2500], flush=True)
        page.screenshot(path=out/'failure.png')
        raise
    if not restart:
        elem(default).click()
    elem(sample).click()
    moving = "document.querySelector('#studio-audio-source').currentTime > .1 && !document.querySelector('#studio-audio-source').paused"
    until(moving)
    elem('#studio-voice-preview-stop').click()
    page.keyboard.press('Escape')
    elem('#reader-bible-query').fill(PHRASE)
    elem('#reader-open-search').click()
    elem('.search-result mark').first.wait_for()
    elem('#studio-search-mode').select_option('phrase')
    elem('#studio-search-submit:enabled').click()
    elem('#studio-search-submit:enabled').wait_for()
    counts = elem('.search-totals [data-stat]').evaluate_all(
        'nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.stat,Number(n.querySelector("dd").textContent)]))')
    require(counts == dict(verses=64, occurrences=65, books=10, chapters=39, translations=1), str(counts))
    require(elem('.search-result mark').first.text_content().lower() == 'împărăția lui dumnezeu', 'Lost original text')
    elem('#studio-search-listen-all').click()
    elem('.search-result.narrating').wait_for()
    until(moving)
    require('Mihai' in elem('#studio-audio-status').text_content(), 'Unexpected narrator')
    page.screenshot(path=out/('restart.png' if restart else 'reader.png'))
    elem('.search-transport [data-studio-key="audio.stop"]').click()
    require(not errors and not external, str((errors, external)))
    return dict(native_window=True, editions=editions, results=counts, restart=restart,
                voice=VOICE, audio_advanced=True, external_requests=len(external))


def verify(archive, models, out):
    out.mkdir(exist_ok=False, parents=True)
    require(sys.platform == 'linux' and platform.machine() == 'x86_64', 'Linux AMD64 required')
    with archive.open('rb') as src:
        sha = hashlib.file_digest(src, 'sha256').hexdigest()
    results = dict(sha256=sha, bytes=archive.stat().st_size, tests=[], os=platform.freedesktop_os_release()['PRETTY_NAME'])
    with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
        root = Path(work)
        with tarfile.open(archive, mode='r:gz') as f:
            f.extractall(root, filter='data')
        launcher = root/'FreeBibleReader/FreeBibleReader'
        subprocess.run([launcher, '--self-test'], cwd=root, check=True, timeout=120)
        profile = root/'profile'
        for restart in (False, True):
            proc = subprocess.Popen([launcher, '--no-browser', '--profile-dir', profile], cwd=root)
            try:
                state = wait_for_start(proc, profile/'runtime.json')
                results['version'] = state['version']
                with pw.chromium.launch_persistent_context(root/'client', headless=True,
                        args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required']) as browser:
                    results['browser'] = browser.browser.version
                    try:
                        results['tests'].append(test_browser(browser, state['url'], models, out, restart))
                    except Exception:
                        page = browser.pages[-1]
                        print(page.locator('body').inner_text()[-700:], flush=True)
                        page.screenshot(path=out/'failure.png')
                        raise
            finally:
                proc.terminate()
                proc.wait(timeout=20)
    (out/'results.json').write_text(json.dumps(results, indent=2)+'\n')
    print(json.dumps(results))


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('archive', type=Path)
    args.add_argument('model_directory', type=Path)
    args.add_argument('evidence', type=Path)
    opt = args.parse_args()
    verify(opt.archive.resolve(), opt.model_directory.resolve(), opt.evidence.resolve())
