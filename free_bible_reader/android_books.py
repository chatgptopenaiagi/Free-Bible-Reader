"""Stream original Scripture into checkpointed local Piper audiobook jobs."""
import hashlib
import json
from pathlib import Path
import tempfile
import threading
import urllib.request
import wave
import zipfile

from studio import library
from studio.paths import data_root
from free_bible_reader.resources import asset_root

PACK_BASE = "https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/"
pack_lock = threading.Lock()


def packs():
    return json.loads((asset_root()/"scriptures/android-packs.json").read_text("utf8"))


def install_pack(ident, event, progress):
    record = next((p for p in packs() if p["id"] == ident), None)
    if record is None:
        raise ValueError("Unknown edition")
    with pack_lock:
        if any(e["id"] == ident for e in library.list_editions()):
            return {"edition": ident}
        directory = data_root()/"modules"
        directory.mkdir(parents=True,exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=directory,delete=False) as out:
            tmp=Path(out.name)
        try:
            digest=hashlib.sha256()
            with urllib.request.urlopen(PACK_BASE+record["file"],timeout=60) as source, tmp.open("wb") as target:
                while chunk := source.read(256*1024):
                    if event.is_set():
                        raise ValueError("Cancelled")
                    target.write(chunk)
                    if target.tell()>record["bytes"]:
                        raise ValueError("Edition exceeds expected length")
                    digest.update(chunk)
                    progress(downloaded_bytes=target.tell(),total_bytes=record["bytes"])
            if tmp.stat().st_size != record["bytes"] or digest.hexdigest()!=record["sha256"]:
                raise ValueError("Edition download fingerprint differs")
            tmp.replace(directory/(ident+".sqlite"))
            return {"edition":ident}
        finally:
            tmp.unlink(missing_ok=True)


def create(payload, invoke):
    edition = payload["edition"]
    books = {b["id"]:b for b in library.catalog(edition)["books"]}
    selection = payload.get("passages")
    if not isinstance(selection,list) or not selection:
        raise ValueError("Select passages first")
    with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",dir=data_root(),delete=False) as stream:
        source=Path(stream.name)
    try:
        with source.open("w",encoding="utf8") as stream:
            for passage in selection:
                book = books[passage["book"]]
                chapters = [passage["chapter"]] if "chapter" in passage else book["chapter_labels"]
                verses = {str(v) for v in passage.get("verses",[])}
                for chapter in chapters:
                    records = library.chapter(edition,book["id"],chapter)["verses"]
                    for verse in records:
                        if verse["text"].strip() and (not verses or str(verse["number"]) in verses):
                            stream.write(verse["text"]+"\n")
        if not source.stat().st_size:
            raise ValueError("No readable verses in selection")
        return invoke("reader.audio",dict(action="create",voice=payload["voice"],speed=payload.get("speed",1),source=str(source)))
    finally:
        source.unlink(missing_ok=True)


def export(payload, invoke):
    ident = int(payload["id"])
    archive = Path(invoke("reader.audio",dict(action="export",id=ident))["path"])
    try:
        if payload.get("format")=="zip":
            return invoke("picker.save",dict(source=str(archive),filename=f"audiobook-{ident}.zip",mime="application/zip"))
        with tempfile.NamedTemporaryFile(dir=data_root(),suffix=".wav",delete=False) as tmp:
            target=Path(tmp.name)
        try:
            with zipfile.ZipFile(archive) as clips, wave.open(str(target),"wb") as out:
                for index,name in enumerate(clips.namelist()):
                    with clips.open(name) as entry, wave.open(entry) as audio:
                        if index==0:
                            out.setparams(audio.getparams())
                        if out.tell()*out.getnchannels()*out.getsampwidth()+audio.getnframes()*audio.getnchannels()*audio.getsampwidth()>0xffffffff-36:
                            raise ValueError("WAV exceeds the RIFF format. Choose ZIP to export all segments.")
                        while block:=audio.readframes(32768):
                            out.writeframesraw(block)
            return invoke("picker.save",dict(source=str(target),filename=f"audiobook-{ident}.wav",mime="audio/wav"))
        finally:
            target.unlink(missing_ok=True)
    finally:
        archive.unlink(missing_ok=True)
