"""Exercise Android's media session on an isolated test AVD, without device accounts."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess
import time
from android_scenario import APP, run


def test(device, destination):
    if not re.fullmatch('emulator-[0-9]+', device):
        raise SystemExit('Specify an isolated x86_64 test emulator.')
    def shell(*args):
        return subprocess.run(['adb', '-s', device, 'shell', *args], text=True,
                              capture_output=True, timeout=30, check=True).stdout.strip()
    if shell('getprop','ro.product.cpu.abi')!='x86_64' or shell('wm','user-rotation')!='free':
        raise SystemExit('Expected test emulator with unlocked rotation.')
    def service():
        return 'PlaybackService' in shell('dumpsys','activity','services',APP)
    def media(key):
        shell('cmd','media_session','dispatch',key)
    def wake():
        shell('input','keyevent','224')
        shell('input','keyevent','82')
    scenario=Path(__file__).resolve().parents[1]/'android/tests/release/transport.js'
    if shell('settings','get','global','airplane_mode_on')!='1':
        raise SystemExit('Run the media session test offline.')
    start=time.monotonic()
    evidence={}
    def step(name):
        evidence[name]=round(time.monotonic()-start,2)
        print(name,evidence[name],flush=True)

    with ThreadPoolExecutor(max_workers=1) as pool:
        future=pool.submit(run,device,scenario,destination)
        try:
            while not future.done() and time.monotonic()-start<70 and not service():
                time.sleep(.6)
            if future.done() or not service():
                raise RuntimeError('No user-initiated foreground playback')
            step('active')
            time.sleep(3)
            assert APP in shell('cmd','media_session','list-sessions')
            assert APP in shell('dumpsys','notification')
            step('notification')
            shell('wm','user-rotation','lock','1')
            time.sleep(2)
            step('rotated')
            media('pause')
            time.sleep(3)
            media('play')
            time.sleep(2)
            media('next')
            time.sleep(3)
            media('previous')
            time.sleep(2)
            shell('input','keyevent','3')
            time.sleep(2)
            shell('am','send-trim-memory',APP,'RUNNING_LOW')
            shell('input','keyevent','223')
            time.sleep(2)
            assert 'mWakefulness=Asleep' in shell('dumpsys','power')
            step('asleep')
            time.sleep(27)
            assert service()
            step('still_active')
            wake()
            shell('wm','user-rotation','free')
            time.sleep(3)
            media('stop')
            step('stop')
            if future.result(timeout=90):
                raise RuntimeError('Android scenario failed')
            result=json.loads(destination.with_suffix('.json').read_bytes())['result']['value']
            assert result['stopped'] and not service()
            events=result['events']
            assert any(row[2]=='paused' for row in events)
            assert len({row[1] for row in events if row[2]=='playing' and row[3]=='hidden' and row[4]>0})>=2
            assert len({width>height for timestamp,width,height in result['layout']})==2
            evidence['passed']=True
        finally:
            wake()
            shell('wm','user-rotation','free')
            if service():
                media('stop')
            destination.with_suffix('.timings.json').write_text(json.dumps(evidence,indent=2)+'\n',encoding='utf-8')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('emulator')
    parser.add_argument('evidence',type=Path)
    args=parser.parse_args()
    test(args.emulator,args.evidence)
