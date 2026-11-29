"""Create the optional public SQLite expansion for an existing Standard installation."""
from argparse import ArgumentParser
from pathlib import Path
import hashlib
import json
import zipfile

ROOT=Path(__file__).resolve().parents[1]


def main():
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    catalog=json.loads((ROOT/'docs/library-manifest.json').read_text('utf-8'))
    files={}
    for e in catalog['editions']:
        if e['distribution']=='extended':
            name=e['id']+'.sqlite'
            files['_internal/data/packs/extended/'+name]=ROOT/'data/packs/extended'/name
    args.output.parent.mkdir(exist_ok=True,parents=True)
    with zipfile.ZipFile(args.output,'x',zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
        for member,path in files.items():
            archive.write(path,member)
        archive.write(ROOT/'docs/library-manifest.json','library-manifest.json')
        archive.writestr('READ-ME.txt','Free Bible Reader 0.3.2 language expansion\n\nClose the reader. Extract into a new folder. Copy the extended folder into _internal/data/packs beside the existing standard folder in your 0.3.2 app. Skip files already present. Reopen Bible library. Personal databases belong in your Windows profile.\n')
    with zipfile.ZipFile(args.output) as archive:
        for member,path in files.items():
            assert hashlib.sha256(archive.read(member)).digest()==hashlib.sha256(path.read_bytes()).digest()
    print(f'{len(files)} verified public edition databases')


if __name__=='__main__':main()
