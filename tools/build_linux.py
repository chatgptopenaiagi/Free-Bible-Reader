"""Freeze a verified, installed Complete wheel on Ubuntu x86_64 in a clean environment.

Copy this file and app.py to a new directory outside the repository. Install the
release wheel, the Linux freeze requirements and system Python, Tk and binutils.
Run python build_linux.py app.py OUTPUT. The caller supplies an empty directory.
"""
from __future__ import annotations

import argparse
import hashlib
from importlib import metadata
import json
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def validate(assets):
    manifest = json.loads((assets/'PUBLIC-ASSET-MANIFEST.json').read_bytes())
    pins = {entry['path']: entry for entry in manifest['assets']}
    expected = set(pins) | {'PUBLIC-ASSET-MANIFEST.json'}
    actual = {p.relative_to(assets).as_posix() for p in assets.rglob('*') if p.is_file()}
    if expected != actual or manifest['database_count'] != 24:
        raise ValueError('Unexpected public wheel resources')
    for key, entry in pins.items():
        p = assets/key
        if p.is_symlink() or entry['bytes'] != p.stat().st_size or entry['sha256'] != digest(p):
            raise ValueError('Changed public asset '+key)
    return pins


def notices(bundle):
    """Retain runtime package notices, including the licenses of bundled system libraries."""
    root = bundle/'notices'
    for name in ('piper-tts', 'onnxruntime', 'numpy', 'python-docx', 'reportlab', 'pillow',
                 'lxml', 'typing_extensions', 'packaging', 'flatbuffers', 'protobuf',
                 'charset-normalizer', 'pathvalidate', 'pyinstaller'):
        dist = metadata.distribution(name)
        dest = root/(name+'-'+dist.version)
        dest.mkdir(parents=True)
        for relative in dist.files:
            filename = relative.name.lower()
            if not (filename.startswith(('license','copying','notice','thirdpartynotices')) or
                    filename in ('metadata','copyright','authors')):
                continue
            path = Path(dist.locate_file(relative))
            if path.is_file() and path.stat().st_size < 5_000_000 and '..' not in relative.parts:
                out = dest/relative
                out.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(path, out)
    system = root/'ubuntu'
    system.mkdir()
    packages = {'python3.12', 'python3-tk', 'tcl8.6', 'tk8.6'}
    packages_by_file = {}
    for entry in sorted((bundle/'_internal').rglob('*.so*')):
        if entry.is_symlink() or not entry.is_file():
            continue
        paths = [Path('/usr/lib/x86_64-linux-gnu')/entry.name,
                 Path('/usr/lib/python3.12/lib-dynload')/entry.name]
        for p in paths:
            if p.exists() and digest(p) == digest(entry):
                result = subprocess.run(['dpkg-query','-S',str(p)], text=True, capture_output=True)
                if result.returncode == 0:
                    package = result.stdout.split(':',1)[0].split(',')[0]
                    packages.add(package)
                    packages_by_file[entry.name] = package
                    break
    versions = {}
    for package in sorted(packages):
        license_file = Path('/usr/share/doc')/package/'copyright'
        if license_file.is_file():
            shutil.copyfile(license_file, system/(package+'.copyright'))
            versions[package] = subprocess.check_output(
                ['dpkg-query','-W','-f','${Version}',package],text=True).strip()
    for name in ['GPL-2','GPL-3','LGPL-2','LGPL-2.1','LGPL-3','Apache-2.0','GFDL-1.3']:
        file = Path('/usr/share/common-licenses')/name
        if file.is_file():
            shutil.copyfile(file, system/name)
    (system/'components.json').write_text(json.dumps({'packages':versions,'libraries':packages_by_file},
                                                    indent=2)+'\n',encoding='utf-8')


def build(app, out):
    if sys.platform != 'linux' or platform.machine() != 'x86_64':
        raise ValueError('Build on Linux x86_64')
    from free_bible_reader.resources import asset_root
    version = metadata.version('free-bible-reader')
    if not re.fullmatch(r'\d+\.\d+\.\d+', version) or f"VERSION='{version}'" not in app.read_text():
        raise ValueError('Launcher and wheel version mismatch')
    assets = asset_root()
    if 'site-packages' not in assets.parts:
        raise ValueError('Install the verified wheel and run outside the source tree')
    pins = validate(assets)
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise FileExistsError('Refusing to overwrite an existing output')
    arguments = [sys.executable,'-m','PyInstaller','--noupx','--onedir','--name','FreeBibleReader',
                 '--distpath',str(out),'--workpath',str(out/'work'),'--specpath',str(out/'spec'),
                 '--add-data',str(assets)+':.','--copy-metadata','piper-tts',
                 '--exclude-module','readline']
    for module in ('studio.piper_worker','engines.visual.engine','engines.visual.layout',
                   'engines.aggregate.engine','engines.phrase.engine'):
        arguments += ['--hidden-import',module]
    for package in ('piper','onnxruntime','docx','reportlab'):
        arguments += ['--collect-all',package]
    subprocess.run(arguments+[str(app)],cwd=app.parent,check=True)
    bundle = out/'FreeBibleReader'
    for relative, pin in pins.items():
        if relative.endswith('.sqlite') and digest(bundle/'_internal'/relative) != pin['sha256']:
            raise ValueError('Database changed '+relative)
    for name in ('LICENSE','THIRD-PARTY-NOTICES.md'):
        shutil.copyfile(assets/name,bundle/name)
    notices(bundle)
    (bundle/'README.txt').write_text(
        'Free Bible Reader '+version+' | Linux x86_64 | Ubuntu 24.04\n\n'
        'Extract the whole folder and open FreeBibleReader. Leave the launcher open while reading.\n'
        'Extrage întregul dosar și deschide FreeBibleReader. Lasă fereastra deschisă în timpul lecturii.\n'
        'Entpacken Sie den gesamten Ordner und öffnen Sie FreeBibleReader. Lassen Sie das Startfenster geöffnet.\n'
        'Voice Center / Centrul vocilor / Stimmenzentrum → Piper\n'
        'https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v'+version+'\n',
        encoding='utf-8')
    subprocess.run([str(bundle/'FreeBibleReader'),'--self-test'],cwd=out,check=True)
    archive = out/f'Free-Bible-Reader-{version}-linux-x86_64.tar.gz'
    def clean(info):
        if info.issym() and not (out/info.name).resolve().is_relative_to(bundle):
            raise ValueError('External link '+info.name)
        info.uid = info.gid = 0
        info.uname = info.gname = ''
        return info
    with tarfile.open(archive, 'x:gz', compresslevel=6) as tar:
        tar.add(bundle, arcname='FreeBibleReader', filter=clean)
    print(json.dumps({'file':archive.name,'bytes':archive.stat().st_size,'sha256':digest(archive)}))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('app', type=Path)
    cli.add_argument('output', type=Path)
    args = cli.parse_args()
    build(args.app.resolve(),args.output.resolve())
