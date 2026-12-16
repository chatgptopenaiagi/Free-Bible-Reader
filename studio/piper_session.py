"""A private, short-lived Piper worker shared by consecutive desktop clips.

The reader owns the child. Communication uses inherited anonymous pipes only.
No service, listening socket, network call or model is started on import.
"""
from __future__ import annotations

import atexit
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time


class SessionError(RuntimeError):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def command():
    if getattr(sys, 'frozen', False):
        return [sys.executable, '--tts-session']
    return [sys.executable, '-m', 'studio.piper_worker', '--session']


def identity(paths):
    # The caller validates both files against the catalogue before each use.
    def stamp(path):
        s = Path(path).stat()
        return str(path), s.st_size, s.st_mtime_ns, s.st_ctime_ns, s.st_ino
    return tuple(map(stamp, paths))


class PiperSession:
    def __init__(self, idle_seconds=45):
        self._lock = threading.Lock()
        self._process = None
        self._identity = None
        self._idle_seconds = idle_seconds
        self._timer = None

    def _disarm(self):
        if self._timer is not None:
            self._timer.cancel()
            self._timer = None

    def _shutdown(self):
        self._disarm()
        proc, self._process, self._identity = self._process, None, None
        if proc is None:
            return
        try:
            if proc.poll() is None:
                proc.kill()
            proc.wait(timeout=10)
        finally:
            proc.stdin.close()
            proc.stdout.close()

    def close(self):
        with self._lock:
            self._shutdown()

    def _expire(self):
        with self._lock:
            if self._timer is threading.current_thread():
                self._shutdown()

    def _start(self, key, cwd):
        if self._process is not None and (key != self._identity or self._process.poll() is not None):
            self._shutdown()
        if self._process is None:
            env = dict(os.environ, PYTHONPATH='', PYTHONHOME='', NODE_PATH='')
            self._process = subprocess.Popen(
                command(), cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            self._identity = key
        return self._process

    @staticmethod
    def _send(proc, job, cancel, deadline):
        # A thread allows immediate cancellation even during model load or a
        # blocked Windows pipe read. Killing this exact child unblocks the pipe.
        result = []
        done = threading.Event()

        def communicate():
            try:
                proc.stdin.write(json.dumps(str(job)).encode('ascii') + b'\n')
                proc.stdin.flush()
                line = proc.stdout.readline(4097)
                if line and len(line) <= 4096:
                    result.append(json.loads(line))
            except (OSError, ValueError):
                pass
            finally:
                done.set()

        thread = threading.Thread(target=communicate, name='reader-speech-reply', daemon=True)
        thread.start()
        while not done.wait(.075):
            if cancel is not None and cancel.is_set():
                raise SessionError('CANCELLED')
            if time.monotonic() >= deadline:
                raise SessionError('SYNTHESIS_TIMEOUT')
        if not result or not isinstance(result[0], dict) or result[0].get('job') != job.name:
            raise SessionError('SPEECH_WORKER_EXITED')
        if result[0].get('ok') is not True:
            raise SessionError('PROVIDER_FAILED')

    def synthesize(self, job, output, model_files, cwd, cancellation=None, timeout=300):
        key = identity(model_files)
        deadline = time.monotonic() + timeout
        with self._lock:
            self._disarm()
            for attempt in range(2):
                try:
                    if cancellation is not None and cancellation.is_set():
                        raise SessionError('CANCELLED')
                    proc = self._start(key, cwd)
                    self._send(proc, job, cancellation, deadline)
                    if cancellation is not None and cancellation.is_set():
                        raise SessionError('CANCELLED')
                    self._timer = threading.Timer(self._idle_seconds, self._expire)
                    self._timer.daemon = True
                    self._timer.start()
                    return
                except (OSError, SessionError) as error:
                    self._shutdown()
                    # Recover once from a worker which exited between clips. Do
                    # not retry invalid models, cancelled jobs, or timeouts.
                    code = getattr(error, 'code', 'SPEECH_WORKER_EXITED')
                    if attempt or code != 'SPEECH_WORKER_EXITED' or time.monotonic() >= deadline:
                        raise SessionError(code) from None
                    output.unlink(missing_ok=True)
                except BaseException:
                    self._shutdown()
                    raise


session = PiperSession()
atexit.register(session.close)
