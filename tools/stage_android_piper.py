"""Compile the Android phoneme tables and stage publisher voice descriptors.

Run android/speech/build_release_native.py first. The reader downloads an
individual voice only when its user explicitly requests it in Voice Manager.
"""
import argparse
import json
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SUPPORT = ROOT / "build-support/android-speech"
TARGET = ROOT / "android/app/build/piperInputs/assets"


def stage(cmake, generator):
    src = SUPPORT / "espeak-host-source"
    if not src.exists():
        shutil.copytree(SUPPORT / "piper-kotlin/third-party/espeak-ng", src)
    out = SUPPORT / "espeak-host-generated"
    config = [cmake, "-S", str(src), "-B", str(out), "-DBUILD_SHARED_LIBS=OFF", "-DENABLE_TESTS=OFF",
              "-DUSE_ASYNC=OFF", "-DUSE_LIBPCAUDIO=OFF", "-DUSE_MBROLA=OFF", "-DUSE_LIBSONIC=OFF",
              "-DCMAKE_POLICY_VERSION_MINIMUM=3.10"]
    if generator:
        config += ["-G", generator]
    if generator and generator.startswith("Visual Studio"):
        flags = '/FI"' + str(ROOT / "android/speech/msvc-include-next.h") + '"'
        config += ["-A", "x64", "-DCMAKE_C_FLAGS=" + flags, "-DCMAKE_CXX_FLAGS=" + flags]
    subprocess.run(config, check=True)
    subprocess.run([cmake, "--build", str(out), "--config", "Release", "--parallel", "4"], check=True)
    data = out / "espeak-ng-data"
    catalogue = json.loads((ROOT / "studio/voice_manifest.json").read_text("utf8"))
    rows = []
    for voice in catalogue["voices"]:
        language = voice["language"]
        row = {"id": voice["id"], "name": voice["name"], "quality": voice["quality"],
               "license": voice["license"], "model_card": voice["license_url"], "sample_rate": voice["sample_rate"],
               "language": {"code": language.replace("-", "_"), "family": language.split("-")[0]}}
        for key in ('repository', 'commit', 'piper_version', 'speaker', 'gender', 'attribution',
                    'noncommercial', 'terms_url', 'architecture'):
            if key in voice:
                row[key] = voice[key]
        for field, suffix in (("model", ".onnx"), ("config", ".onnx.json")):
            item = next(item for item in voice["files"] if item["name"].endswith(suffix))
            row[field] = {"path": item["name"], **{key: item[key] for key in ("bytes", "sha256", "url")}}
            if 'compatible' in item:
                row[field]['compatible'] = item['compatible']
        rows.append(row)
    for name in ("phondata", "phontab", "phonindex", "intonations", "en_dict", "ro_dict", "de_dict"):
        if not (data / name).is_file():
            raise ValueError("Missing compiled eSpeak input " + name)
    # eSpeak needs its phoneme tables, dictionary and language definition. Omit
    # extra dictionaries and voice variants for languages outside the catalogue.
    families = {row["language"]["family"] for row in rows} | {'el', 'grc', 'la', 'he'}
    names = {"phondata", "phontab", "phonindex", "intonations"} | {lang + "_dict" for lang in families}
    files = {path.relative_to(data): path for path in data.rglob("*")
             if path.is_file() and (path.name in names or path.relative_to(data).parts[0] == "lang")}
    expected = {Path("espeak-ng-data") / name for name in files} | {Path("piper.json")}
    if TARGET.exists():
        stale = [p for p in TARGET.rglob("*") if p.is_file() and p.relative_to(TARGET) not in expected]
        if stale:
            raise ValueError("Unexpected staged Android speech resources: " + repr(stale[:4]))
    for name, src in files.items():
        dest = TARGET / "espeak-ng-data" / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)
    (TARGET / "piper.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf8")
    print(f"Staged {len(files)} compiled phoneme and language resources and {len(rows)} catalogue entries.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cmake", default=shutil.which("cmake"), required=not shutil.which("cmake"))
    parser.add_argument("--generator", help="For Windows MSVC use the installed Visual Studio CMake generator")
    args = parser.parse_args()
    stage(args.cmake, args.generator)
