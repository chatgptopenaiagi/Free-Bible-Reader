"""Package the Android speech inputs and rebuild recipe beside the Android APKs."""
import argparse
import io
import json
from pathlib import Path, PurePosixPath
import zipfile

from build_release_native import BASE_PREFIX, BASE_SHA, RC_PREFIX, RC_SHA, ROOT, SPEECH_SRC, SUPPORT, sha, upstream_file

NAME = "Free-Bible-Reader-0.4.3-android-speech-sources.zip"
ORT_DIRS = {"cmake", "onnxruntime", "include", "tools", "java"}
ORT_ROOT = {"LICENSE", "ThirdPartyNotices.txt", "README.md", "VERSION_NUMBER", "build.sh", "build.bat",
            ".gitmodules", "requirements.txt", "setup.py", "pyproject.toml"}
CODE_SUFFIX = {".h", ".cc", ".py", ".cu", ".cpp", ".cmake", ".s", ".sh", ".txt", ".asm", ".cuh", ".java",
               ".patch", ".json", ".md", ".inc", ".c", ".lds", ".def", ".bat", ".ps1", ".lst", ".js", ".in",
               ".config", ".gradle", ".rc", ".mm", ".natvis", ".xml", ".fbs", ".hlsl", ".template", ".cfg",
               ".props", ".yml", ".ruleset", ".properties", ".pyi", ".cmd", ".ini", ".dox", ".dockerfile"}


def ort_file(path):
    if len(path.parts) == 1:
        return path.name in ORT_ROOT
    if path.parts[0] not in ORT_DIRS or any(part in {"tests", "test", "samples", "examples", "testdata",
            "test_data", "test_models"} for part in path.parts[1:]):
        return False
    return path.suffix.lower() in CODE_SUFFIX or path.name in {"LICENSE", "NOTICE", "Makefile", "Dockerfile", "gradlew"}


def package(base, output):
    fingerprint = sha(base)
    prefix = {BASE_SHA: BASE_PREFIX, RC_SHA: RC_PREFIX}.get(fingerprint)
    if not prefix:
        raise ValueError("Unexpected upstream source archive fingerprint")
    output.mkdir(parents=True, exist_ok=True)
    artifact = output / NAME
    with zipfile.ZipFile(base) as archive, zipfile.ZipFile(artifact, "x", zipfile.ZIP_DEFLATED, compresslevel=6) as result:
        for info in archive.infolist():
            if info.is_dir() or not info.filename.startswith(prefix):
                continue
            name = info.filename[len(prefix):]
            if upstream_file(name):
                result.writestr("build-support/android-speech/piper-kotlin/" + name, archive.read(info))
        ort_root = 'upstream/onnxruntime-1.22.0/'
        if fingerprint == RC_SHA:
            for info in archive.infolist():
                if info.is_dir() or not info.filename.startswith(ort_root):
                    continue
                path = PurePosixPath(info.filename[len(ort_root):])
                if path.parts and ort_file(path):
                    result.writestr(ort_root + str(path), archive.read(info))
        else:
            with zipfile.ZipFile(io.BytesIO(archive.read("upstream/onnxruntime-v1.22.0-source.zip"))) as ort:
                for info in ort.infolist():
                    path = PurePosixPath(*PurePosixPath(info.filename).parts[1:])
                    if not info.is_dir() and path.parts and ort_file(path):
                        result.writestr(ort_root + str(path), ort.read(info))
        files = [ROOT / "LICENSE", ROOT / "docs/ANDROID-BUILD.md", ROOT / "tools/stage_android_piper.py",
                 ROOT / "tools/stage_android_assets.py", SPEECH_SRC / "build_release_native.py",
                 SPEECH_SRC / "package_release_sources.py", SPEECH_SRC / "source-origins.json",
                 SPEECH_SRC / "msvc-include-next.h", ROOT / "studio/voice_manifest.json",
                 SUPPORT / "jni-build-receipt.json"]
        for directory in (SPEECH_SRC / "src/main/cpp", SPEECH_SRC / "patches", ROOT / "android/app/src/library/assets"):
            files.extend(path for path in directory.rglob("*") if path.is_file())
        for file in sorted(files):
            result.write(file, file.relative_to(ROOT).as_posix())
    with zipfile.ZipFile(artifact) as verify:
        corrupt = verify.testzip()
        if corrupt:
            raise ValueError(f"Native source CRC failure: {corrupt}")
        print(json.dumps({"name": artifact.name, "entries": len(verify.infolist()), "bytes": artifact.stat().st_size,
                          "sha256": sha(artifact)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    package(args.base, args.out)
