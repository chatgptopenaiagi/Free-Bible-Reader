"""Rebuild a local, SHA-256 verified speech companion and compare it to both APKs."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import struct
import subprocess
import sys
import zipfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sections(data):
    if not data.startswith(b'\x7fELF\x02\x01'):
        raise ValueError('Expected a 64-bit little-endian ELF')
    offset, = struct.unpack_from('<Q', data, 40)
    size, count, name_id = struct.unpack_from('<HHH', data, 58)
    table = [struct.unpack_from('<IIQQQQIIQQ', data, offset + i*size) for i in range(count)]
    names = table[name_id]
    strings = data[names[4]:names[4]+names[5]]
    result = {}
    for row in table:
        name = strings[row[0]:strings.find(b'\0', row[0])].decode()
        if name in {'.text', '.rodata', '.note.gnu.build-id'}:
            result[name] = digest(data[row[4]:row[4]+row[5]])
    if not {'.text', '.rodata'} <= result.keys():
        raise ValueError('Missing code or read-only data')
    return result


def verify(args):
    with args.archive.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != args.sha256:
            raise ValueError('Unexpected source archive')
    target = args.directory.resolve()
    target.mkdir(parents=True, exist_ok=False)
    names = set()
    with zipfile.ZipFile(args.archive) as source:
        for entry in source.infolist():
            if entry.is_dir():
                continue
            relative = PurePosixPath(entry.filename)
            path = (target / relative).resolve()
            if ('..' in relative.parts or relative.is_absolute() or '\\' in entry.filename
                    or ':' in entry.filename or not path.is_relative_to(target)
                    or stat.S_ISLNK(entry.external_attr >> 16) or path in names
                    or relative.suffix.lower() in {'.onnx', '.pt', '.ckpt', '.apk', '.dll', '.exe', '.so', '.bin'}):
                raise ValueError('Unexpected companion member '+entry.filename)
            names.add(path)
            path.parent.mkdir(parents=True, exist_ok=True)
            with source.open(entry) as src, path.open('xb') as out:
                shutil.copyfileobj(src, out)
    # The included build recipe verifies the pinned input AAR before using it.
    if args.aar:
        shutil.copyfile(args.aar, target/'build-support/android-speech/onnxruntime-android-1.22.0.aar')
    subprocess.run([sys.executable, str(target/'android/speech/build_release_native.py'),
                    '--sdk', str(args.sdk)], cwd=target, check=True)
    report = {'source_sha256': args.sha256, 'source_files': len(names), 'abi': {}}
    with zipfile.ZipFile(args.universal) as universal, zipfile.ZipFile(args.arm64) as arm:
        for abi in ('arm64-v8a', 'x86_64'):
            file = 'lib/'+abi+'/libpiper_jni.so'
            shipped = universal.read(file)
            if abi == 'arm64-v8a' and shipped != arm.read(file):
                raise ValueError('Different ARM64 speech libraries in the two APKs')
            if abi == 'x86_64' and file in arm.namelist():
                raise ValueError('Unexpected x86_64 library in ARM64 package')
            local = (target/'android/app/build/piperInputs/jniLibs'/abi/'libpiper_jni.so').read_bytes()
            a, b = sections(shipped), sections(local)
            if any(a[k] != b[k] for k in ('.text', '.rodata')):
                raise ValueError('Code or read-only data mismatch in '+abi)
            report['abi'][abi] = {'release': a, 'rebuilt': b, 'identical_file': local == shipped,
                                  'matching_text': True, 'matching_rodata': True}
    return report


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('archive', type=Path)
    cli.add_argument('--sha256', required=True)
    cli.add_argument('--directory', type=Path, required=True, help='New isolated working directory')
    cli.add_argument('--aar', type=Path)
    cli.add_argument('--sdk', type=Path, default=os.environ.get('ANDROID_HOME'), required=not os.environ.get('ANDROID_HOME'))
    cli.add_argument('--universal', type=Path, required=True)
    cli.add_argument('--arm64', type=Path, required=True)
    cli.add_argument('--report', type=Path, required=True)
    args = cli.parse_args()
    result = json.dumps(verify(args), indent=2)
    args.report.write_text(result+'\n', encoding='utf-8')
    print(result)
