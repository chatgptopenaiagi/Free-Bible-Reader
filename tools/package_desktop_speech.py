"""Repackage the three pinned desktop speech sources with this version's integration code."""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path
import zipfile


ROOT = Path(__file__).resolve().parents[1]
PINS = json.loads((ROOT/'licenses/TTS-SOURCES.json').read_bytes())
VERSION = PINS['application_version']
URL = 'https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v'+VERSION
SOURCE_FILES = (
    'LICENSE', 'THIRD-PARTY-NOTICES.md', 'app.py', 'pyproject.toml', 'requirements-build.txt',
    'requirements-tts.txt', 'requirements-linux.txt', 'docs/DEVELOPMENT.md', 'docs/VOICE-INSTALLATION.md',
    'installer/FreeBibleReader.iss', 'studio/api.py', 'studio/audio.py', 'studio/piper_worker.py',
    'studio/piper_session.py', 'studio/voice_models.py', 'studio/voice_manifest.json', 'studio/windows_speech.ps1',
    'workbench/studio/audio.js', 'workbench/studio/voice-center.js', 'workbench/studio/voice-catalog.js',
    'workbench/studio/audiobooks.js', 'tools/build_windows.ps1', 'tools/package_windows_portable.py',
    'tools/build_python.py', 'tools/build_linux.py', 'tools/verify_linux.py', 'tools/package_desktop_speech.py',
)


def check(name, data, item):
    if len(data) != item['bytes'] or sha256(data).hexdigest() != item['sha256']:
        raise ValueError('Mismatch in '+name)


def verify(path):
    if path.name != PINS['release_source_bundle']['name']:
        raise ValueError('Incorrect archive name')
    with zipfile.ZipFile(path) as src:
        if len(set(src.namelist())) != len(src.namelist()) or src.testzip():
            raise ValueError('Duplicated or corrupted entries')
        for component in PINS['components']:
            file = component['archive']
            check(file, src.read('upstream/'+file), component)
        for file in SOURCE_FILES:
            if src.read('reader/'+file) != (ROOT/file).read_bytes():
                raise ValueError('Stale integration file '+file)


def package(base, out):
    out.mkdir(exist_ok=True, parents=True)
    artifact = out/PINS['release_source_bundle']['name']
    files = [ROOT/name for name in SOURCE_FILES]
    files.extend(p for p in (ROOT/'licenses').rglob('*') if p.is_file())
    for name in ('Romanian.isl', 'INNO-LICENSE.txt'):
        if (ROOT/'installer'/name).is_file():
            files.append(ROOT/'installer'/name)
    with zipfile.ZipFile(artifact, 'x', zipfile.ZIP_DEFLATED, compresslevel=6) as result:
        for component in PINS['components']:
            name = component['archive']
            if base.is_dir():
                data = (base/name).read_bytes()
            else:
                with zipfile.ZipFile(base) as previous:
                    data = previous.read('upstream/'+name)
            check(name, data, component)
            result.writestr('upstream/'+name, data, compress_type=zipfile.ZIP_STORED)
        for p in sorted(files):
            if p.is_symlink() or not p.resolve().is_relative_to(ROOT) or p.suffix.lower() in (
                    '.exe', '.dll', '.zip', '.onnx', '.sqlite', '.key', '.pem', '.wav'):
                raise ValueError('Unexpected source file '+p.name)
            result.write(p, 'reader/'+p.relative_to(ROOT).as_posix())
        result.writestr('README.md', f"""# Desktop speech sources for Free Bible Reader {VERSION}

The upstream folder contains the original sources and build scripts for Piper 1.8.0,
eSpeak NG 1.52.0 and the precise eSpeak NG revision embedded in Piper. Check each
tarball against reader/licenses/TTS-SOURCES.json. Windows includes standalone
eSpeak NG and Piper. Linux uses Piper with its embedded phonemizer.

The reader folder contains the corresponding application integration, packaging
scripts, dependency pins, redistribution notices and licenses. The complete reader
source, build instructions and the Android JNI companion are in [release v{VERSION}]({URL}).
Windows supplies its own system voices. No trained narration voices are included.
""")
    verify(artifact)
    print(json.dumps(dict(name=artifact.name, bytes=artifact.stat().st_size,
                          sha256=sha256(artifact.read_bytes()).hexdigest())))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--base', required=True, type=Path, help='Directory of pinned tarballs or prior companion ZIP')
    cli.add_argument('--out', required=True, type=Path)
    opt = cli.parse_args()
    package(opt.base, opt.out)
