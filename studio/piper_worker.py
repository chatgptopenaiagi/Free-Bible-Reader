"""Bounded CPU-only Piper synthesis for a probe or one desktop playback session."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import wave


def _load(request):
    from piper import PiperVoice
    return PiperVoice.load(request['model_path'], config_path=request['config_path'], use_cuda=False)


def _synthesize(voice, request):
    from piper import SynthesisConfig
    config = SynthesisConfig(length_scale=voice.config.length_scale / request['speed'],
                             volume=request.get('volume', 1.0))
    with wave.open(request['output_path'], 'wb') as output:
        voice.synthesize_wav(request['text'], output, syn_config=config)


def serve():
    voice = key = None
    while True:
        line = sys.stdin.buffer.readline(65537)
        if not line:
            return 0
        if len(line) > 65536:
            return 2
        job = Path(json.loads(line))
        try:
            request = json.loads(job.read_bytes())
            current = (request['voice'], request['model_path'], request['config_path'])
            if key is None:
                voice = _load(request)
                key = current
            if key != current:
                raise ValueError('Different model in the same session')
            _synthesize(voice, request)
        except Exception:
            print(json.dumps({'job': job.name, 'ok': False}), flush=True)
            return 1
        print(json.dumps({'job': job.name, 'ok': True}), flush=True)


def main(request_path=None):
    if request_path is None and sys.argv[1:] == ['--session']:
        return serve()
    request = json.loads(Path(request_path or sys.argv[1]).read_bytes())
    _synthesize(_load(request), request)
    print(json.dumps({'status':'OK','provider':'piper','voice':request['voice'],'device':'CPU'}), flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
