"""Restore Android speech inputs from the verified Infinity Voice Studio Standard APK."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERIFIED_APKS = {
    "3afbbd221015519c874bcd7ed3dc5df2865d801df7ea492dc7d4ecdefedd2c87",  # IVS Standard
    "947233e01ea72883b3023da17fd02858752114fdad77f784efecc00f49be7cda",  # FBR Complete Audio beta 2
}
BUNDLED = {"ro_RO-mihai-medium", "de_DE-thorsten-medium", "en_US-lessac-medium"}
# French is available for individual installation after the three priority voices.
SUPPORTED = BUNDLED | {"fr_FR-gilles-low"}
ABIS = ("arm64-v8a", "x86_64")


def stage(apk, release):
    with apk.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() not in VERIFIED_APKS:
            raise ValueError("Unexpected native speech donor APK fingerprint")
    target = ROOT / "android/app/build/piperInputs"
    release.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(apk) as source:
        catalog = [row for row in json.loads(source.read("assets/piper.json")) if row["id"] in SUPPORTED]
        if {row["id"] for row in catalog} != SUPPORTED:
            raise ValueError("Missing selected model metadata")
        for entry in source.namelist():
            if entry.startswith("assets/espeak-ng-data/"):
                dest = target / entry
            elif entry in {f"lib/{abi}/{name}" for abi in ABIS for name in ("libonnxruntime.so","libpiper_jni.so")}:
                dest = target / "jniLibs" / entry.removeprefix("lib/")
            else:
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            with source.open(entry) as src, dest.open("wb") as out:
                shutil.copyfileobj(src, out)
        (target/"assets/piper.json").write_text(json.dumps(catalog,ensure_ascii=False),encoding="utf-8")
        for row in catalog:
            voice = row["id"]
            if voice not in BUNDLED:
                continue
            with zipfile.ZipFile(release/(voice+".zip"),"w",zipfile.ZIP_DEFLATED,compresslevel=5) as pack:
                for kind in ("model","config"):
                    record = row[kind]
                    name = record["path"]
                    data = source.read(f"assets/voices/{voice}/{name}")
                    if len(data)!=record["bytes"] or hashlib.sha256(data).hexdigest()!=record["sha256"]:
                        raise ValueError(f"{voice} {kind} fingerprint mismatch")
                    dest = target/"bundled"/"voices"/voice/name
                    dest.parent.mkdir(parents=True,exist_ok=True)
                    dest.write_bytes(data)
                    pack.write(dest,name)


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("apk",type=Path)
    parser.add_argument("voice_pack_output",type=Path)
    args=parser.parse_args()
    stage(args.apk,args.voice_pack_output)
