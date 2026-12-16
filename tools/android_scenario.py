"""Run one release-test script against a specified disposable x86_64 emulator."""
from __future__ import annotations

import argparse
import base64
import json
from pathlib import Path
import re
import subprocess
import sys

APP = 'com.freebiblereader.complete.regenesis'


def run(device, script, out, shot=False):
    if not re.fullmatch('emulator-[0-9]+', device):
        raise SystemExit('Pass an explicit test emulator ID.')
    command = ['adb', '-s', device]
    def adb(*args, timeout=120):
        return subprocess.run(command+list(args), text=True, capture_output=True, timeout=timeout,
                              encoding='utf-8', errors='replace', check=True).stdout
    if adb('shell', 'getprop', 'ro.product.cpu.abi').strip() != 'x86_64':
        raise SystemExit('This test requires an x86_64 emulator.')
    adb('shell', 'am', 'force-stop', APP)
    args = ['shell', 'am', 'instrument', '-w', '-e', 'inspect', '1']
    if shot:
        args.extend(['-e', 'shot', '1'])
    encoded = base64.b64encode(script.read_bytes()).decode('ascii')
    log = adb(*args, '-e', 'script', encoded, APP+'.test/com.freebiblereader.tests.ReaderAcceptance', timeout=1100)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.with_suffix('.log').write_text(log, encoding='utf-8')
    results = {}
    for line in log.splitlines():
        for key in ('result', 'inspection'):
            prefix = 'INSTRUMENTATION_RESULT: '+key+'='
            if line.startswith(prefix):
                results[key] = json.loads(line[len(prefix):])
    if 'INSTRUMENTATION_CODE: -1' not in log or not results.get('result', {}).get('ok'):
        print(log[-2000:])
        return 1
    if shot:
        adb('pull', '/sdcard/Android/data/'+APP+'/files/reader-acceptance.png', str(out.with_suffix('.png')))
    out.with_suffix('.json').write_text(json.dumps(results,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(script.name, 'PASS', str(results['result']['value'])[:520])
    return 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('emulator')
    parser.add_argument('script', type=Path)
    parser.add_argument('evidence', type=Path)
    parser.add_argument('--shot', action='store_true')
    args=parser.parse_args()
    sys.exit(run(args.emulator,args.script,args.evidence,args.shot))
