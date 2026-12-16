"""Exercise file import using the Android document picker on a disposable emulator.

Run after copying the approved Joe pair or its ZIP to Download. Launch only on
test images with an English Android system and the Romanian application UI.
"""
import argparse
import re
import subprocess
import threading
import time
from pathlib import Path
import xml.etree.ElementTree as ET

from android_scenario import run, APP


def interact(device, files, stopped):
    def shell(*args):
        return subprocess.run(['adb', '-s', device, *args], stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, timeout=14).stdout

    def tap(node):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds', '')))
        print('Choosing', node.get('text') or node.get('content-desc'), flush=True)
        shell('shell', 'input', 'tap', str((x1+x2)//2), str((y1+y2)//2))
        time.sleep(.65)

    deadline = time.monotonic()+210
    while not stopped.is_set() and time.monotonic()<deadline and files:
        raw = shell('exec-out', 'uiautomator', 'dump', '/dev/tty')
        if b'</hierarchy>' not in raw:
            time.sleep(.2)
            continue
        tree = ET.fromstring(raw.split(b'</hierarchy>')[0]+b'</hierarchy>')
        nodes = list(tree.iter('node'))
        message = ' '.join(n.get('text','') for n in nodes if n.get('package') == APP)
        if 'onnx' in message.lower() or 'al doilea fișier' in message or 'second file' in message:
            action = next((n for n in nodes if n.get('text') == 'OK' and n.get('package') == APP), None)
            if action is not None:
                tap(action)
                continue
        docs = [n for n in nodes if n.get('package') in ('com.android.documentsui','com.google.android.documentsui')]
        if not docs:
            continue
        choice = next((n for n in docs if n.get('text') in (files[0], files[0].removesuffix('.zip'))), None)
        if choice is not None:
            tap(choice)
            files.pop(0)
            continue
        print('Document picker', [n.get('text') for n in docs if n.get('text')][:25], flush=True)
        download = next((n for n in docs if n.get('text') == 'Downloads' and n.get('clickable')=='true'),None)
        if download is not None:
            tap(download)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('emulator')
    cli.add_argument('evidence',type=Path)
    cli.add_argument('--pair',action='store_true')
    opt = cli.parse_args()
    if not re.fullmatch('emulator-[0-9]+', opt.emulator):
        raise SystemExit('Specify an isolated emulator')
    names = ['en_US-joe-medium.onnx','en_US-joe-medium.onnx.json'] if opt.pair else ['FBR007-Joe.zip']
    script = Path(__file__).resolve().parents[1]/'android/tests/release/voice-import.js'
    stopped = threading.Event()
    helper = threading.Thread(target=interact, args=(opt.emulator,names,stopped), daemon=True)
    helper.start()
    try:
        raise SystemExit(run(opt.emulator,script,opt.evidence))
    finally:
        stopped.set()
