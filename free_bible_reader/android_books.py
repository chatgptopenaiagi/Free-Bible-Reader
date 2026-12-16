"""Stream original Scripture into checkpointed local Piper audiobook jobs."""
from pathlib import Path
import tempfile
import wave
import zipfile

from studio import library, voice_models
from .android_voice_policy import canonical_language
from studio.paths import data_root

def create(payload, invoke):
    edition = payload["edition"]
    library.check_export_allowed(edition)
    model = next((v for v in voice_models.manifest()["voices"] if v["id"] == payload.get("voice")), None)
    if not model or model.get("noncommercial"):
        raise ValueError("AUDIOBOOK_VOICE_UNAVAILABLE")
    catalog = library.catalog(edition)
    current = next(e for e in catalog["editions"] if e["id"] == edition)
    if canonical_language(model["language"]) != canonical_language(current["language"]):
        raise ValueError("VOICE_LANGUAGE_MISMATCH")
    books = {b["id"]:b for b in catalog["books"]}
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
                            stream.write(voice_models.speech_text(verse["text"], current["language"])+"\n")
        if not source.stat().st_size:
            raise ValueError("No readable verses in selection")
        return invoke("reader.audio",dict(action="create",voice=payload["voice"],speed=payload.get("speed",1),source=str(source),edition=edition))
    finally:
        source.unlink(missing_ok=True)


def export(payload, invoke):
    ident = int(payload["id"])
    edition = invoke("reader.audio",dict(action="source-edition",id=ident))["edition"]
    library.check_export_allowed(edition)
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
