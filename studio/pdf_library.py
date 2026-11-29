"""Private PDF bookshelf. PDF bytes are kept separately from searchable Scripture."""
from pathlib import Path
import json
import os
import shutil
import tempfile
import uuid

from . import importers,library


def folder():
    path=library.data_root()/'reading-documents'
    path.mkdir(exist_ok=True,parents=True)
    return path


def file(ident):
    path=folder()/(str(uuid.UUID(ident))+'.pdf')
    if not path.is_file():raise ValueError('PDF_NOT_FOUND')
    return path


def documents():
    return [json.loads(p.read_text('utf-8')) for p in sorted(folder().glob('*.json'))]


def add(inspection_id,name):
    info=importers.load_inspection(inspection_id)
    if info['format']!='pdf':raise ValueError('EXPECTED_PDF')
    ident=str(uuid.uuid4())
    dest=folder()/(ident+'.pdf')
    record=dict(id=ident,name=Path(str(name)).name[:240],bytes=info['size'],sha256=info['sha256'])
    try:
        shutil.copyfile(info['path'],dest)
        if importers.sha256(dest)!=info['sha256']:raise ValueError('SOURCE_CHANGED')
        with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False,mode='w',encoding='utf-8') as tmp:
            json.dump(record,tmp,ensure_ascii=False)
        os.replace(tmp.name,dest.with_suffix('.json'))
    except Exception:
        dest.unlink(missing_ok=True)
        raise
    return record
