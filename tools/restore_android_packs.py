"""Restore missing Android and desktop Bible packs offline from the committed publisher XML."""
import argparse
import json
from pathlib import Path
import tempfile
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from studio.edition_packs import valid_file
from tools.build_scripture_library import build


def restore(destination):
    records = json.loads((ROOT/'scriptures/android-packs.json').read_bytes())
    packs = [r for r in records if r.get('bundled_file','').startswith('data/packs/')]
    destination.mkdir(parents=True, exist_ok=True)
    missing = {}
    for record in packs:
        relative = Path(record['bundled_file']).relative_to('data/packs')
        target = destination/relative
        if not target.is_file():
            missing[relative] = record
        elif not valid_file(target, record, bundled=True):
            raise ValueError('Existing Bible pack differs from its verified edition: '+record['id'])
    if missing:
        with tempfile.TemporaryDirectory(dir=destination) as folder:
            staging = Path(folder)
            build(staging, None, False)
            for relative, record in missing.items():
                if not valid_file(staging/relative, record, bundled=True):
                    raise ValueError('Regenerated text differs from the catalogue: '+record['id'])
            for relative in missing:
                target = destination/relative
                target.parent.mkdir(exist_ok=True, parents=True)
                (staging/relative).rename(target)
    return {'verified_editions':len(packs), 'restored_editions':len(missing)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT/'data/packs')
    print(json.dumps(restore(parser.parse_args().output)))
