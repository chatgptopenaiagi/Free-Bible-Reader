"""Shared file, license and pairing checks for the curated offline Piper catalogue."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import zipfile

from free_bible_reader.android_voice_policy import canonical_language
from .paths import public_root

SAMPLES = {
    'ro': 'Înțelepciunea este mai de preț decât argintul.',
    'en': 'In the beginning was the Word.',
    'de': 'Am Anfang war das Wort.',
    'es': 'En el principio era el Verbo.',
    'fr': 'Au commencement était la Parole.',
    'cs': 'Na počátku bylo Slovo.',
    'it': 'Nel principio era la Parola.',
    'ru': 'В начале было Слово.',
    'uk': 'На початку було Слово.',
}


class ModelError(ValueError):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def speech_text(text, language):
    if canonical_language(language) == 'ro':
        return text.translate(str.maketrans('ŞşŢţ', 'ȘșȚț'))
    return text


def manifest():
    value = json.loads((public_root() / 'studio/voice_manifest.json').read_text(encoding='utf-8'))
    if value.get('schema_version') != 1 or value.get('provider') != 'piper':
        raise ModelError('INVALID_VOICE_MANIFEST')
    return value


def members(voice):
    return [f for f in voice['files'] if f['name'].endswith(('.onnx', '.onnx.json'))]


def matches(item, size, digest):
    return any(size == p['bytes'] and digest == p['sha256']
               for p in (item, *item.get('compatible', [])))


def check_space(directory, size):
    if shutil.disk_usage(directory).free < size + 8 * 1024 * 1024:
        raise ModelError('VOICE_STORAGE_LOW')


def check_config(directory, voice):
    file = directory / (voice['id'] + '.onnx.json')
    try:
        if not file.is_file() or file.stat().st_size > 1024*1024:
            raise ModelError('VOICE_CONFIG_MISMATCH')
        cfg = json.loads(file.read_bytes())
        rate = cfg['audio']['sample_rate']
        if (rate != voice['sample_rate'] or not 8000 <= rate <= 48000
                or cfg.get('phoneme_type') != 'espeak' or cfg.get('num_speakers') != 1
                or not isinstance(cfg.get('phoneme_id_map'), dict) or not cfg['phoneme_id_map']
                or canonical_language(cfg['espeak']['voice']) != canonical_language(voice['language'])):
            raise ModelError('VOICE_CONFIG_MISMATCH')
    except (OSError, KeyError, TypeError, json.JSONDecodeError, UnicodeError) as error:
        raise ModelError('VOICE_CONFIG_MISMATCH') from error


def _copy(source, stage, voice, event, progress):
    files = members(voice)
    total = sum(item['bytes'] for item in files)
    check_space(stage, total)
    completed = 0
    for item in files:
        dest = stage / item['name']
        digest = hashlib.sha256()
        maximum = max(f['bytes'] for f in [item, *item.get('compatible', [])])
        with source(item['name']) as src, dest.open('xb') as out:
            while block := src.read(128 * 1024):
                if event is not None and event.is_set():
                    raise ModelError('CANCELLED')
                if out.tell() + len(block) > maximum:
                    raise ModelError('VOICE_IMPORT_INTEGRITY')
                out.write(block)
                digest.update(block)
                completed += len(block)
                if progress:
                    progress(phase='import', downloaded_bytes=completed, total_bytes=total)
        if not matches(item, dest.stat().st_size, digest.hexdigest()):
            raise ModelError('VOICE_IMPORT_INTEGRITY')
    check_config(stage, voice)
    return voice


def _identify(names, expected):
    pairs = [voice for voice in manifest()['voices']
             if {item['name'] for item in members(voice)} == names]
    if len(pairs) != 1 or (expected and pairs[0]['id'] != expected):
        raise ModelError('VOICE_PAIR_REQUIRED')
    return pairs[0]


def stage_import(inputs, stage, expected=None, event=None, progress=None):
    """Import an approved pair or one ZIP. Never extract a caller-provided path."""
    if len(inputs) == 1 and inputs[0][0].lower().endswith('.zip'):
        try:
            with zipfile.ZipFile(inputs[0][1]) as archive:
                files = {}
                entries = archive.infolist()
                if len(entries) > 32 or sum(m.file_size for m in entries) > 256*1024*1024:
                    raise ModelError('VOICE_ARCHIVE_UNSAFE')
                for info in entries:
                    path = PurePosixPath(info.filename)
                    if (path.is_absolute() or '..' in path.parts or re.search(r'[\\:\x00-\x1f]', info.orig_filename)
                            or stat.S_ISLNK(info.external_attr >> 16) or info.flag_bits & 1
                            or info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                        raise ModelError('VOICE_ARCHIVE_UNSAFE')
                    if info.is_dir():
                        continue
                    if path.name in files:
                        raise ModelError('VOICE_ARCHIVE_UNSAFE')
                    if path.name.endswith(('.onnx', '.onnx.json')):
                        files[path.name] = info
                    elif path.name not in {'LICENSE', 'LICENSE.txt', 'README.md', 'MODEL_CARD', 'NOTICE'}:
                        raise ModelError('VOICE_ARCHIVE_UNSAFE')
                voice = _identify(set(files), expected)
                if len({PurePosixPath(f.filename).parent for f in files.values()}) != 1:
                    raise ModelError('VOICE_PAIR_REQUIRED')
                return _copy(lambda name: archive.open(files[name]), stage, voice, event, progress)
        except (zipfile.BadZipFile, EOFError, RuntimeError) as error:
            raise ModelError('VOICE_ARCHIVE_UNSAFE') from error
    if len(inputs) != 2:
        raise ModelError('VOICE_PAIR_REQUIRED')
    paths = {name: Path(path) for name, path in inputs}
    voice = _identify(set(paths), expected)
    return _copy(lambda name: paths[name].open('rb'), stage, voice, event, progress)
