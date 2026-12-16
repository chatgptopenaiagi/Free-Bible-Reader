"""Build both Android JNI libraries from the same verified source distribution.

The base archive supplies the upstream sources. The current reader tag supplies
its CMake adapter and final initialization patch. Run from a fresh worktree.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import platform
import subprocess
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[2]
SUPPORT = ROOT / "build-support/android-speech"
BASE_SHA = "e60d87e2400fc58a7c9bdcc76ee4b5ec950235b6cea450323266e29c16c35cff"
BASE_PREFIX = "upstream/piper-kotlin/"
RC_SHA = "d79a5f1f9a939b8806ecd0efb73669f23e4d81fa27159ed66d773960e5b09f69"
RC_PREFIX = "build-support/android-speech/piper-kotlin/"
ABIS = ("arm64-v8a", "x86_64")
NDK = "30.0.16248370"
CMAKE = "4.1.2"
AAR_URL = "https://repo.maven.apache.org/maven2/com/microsoft/onnxruntime/onnxruntime-android/1.22.0/onnxruntime-android-1.22.0.aar"
SPEECH_SRC = ROOT / "android/speech"


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def upstream_file(name):
    if name in {"LICENSE", ".gitmodules"} or name.startswith("piper-engine/src/main/cpp/"):
        return True
    prefix = "third-party/"
    if not name.startswith(prefix):
        return False
    project, _, file = name[len(prefix):].partition("/")
    if project == "sonic":
        return file in {"sonic.c", "sonic.h", "LICENSE"}
    if project == "piper1-gpl":
        return file == "COPYING" or file.startswith(("libpiper/include/", "libpiper/src/"))
    # Include the dictionary and phoneme sources and their host compiler.
    return project == "espeak-ng" and (
        file.startswith(("src/", "dictsource/", "phsource/", "espeak-ng-data/", "cmake/", "data/", "COPYING"))
        or file in {"CMakeLists.txt", "espeak-ng.pc.in", "README.md"}
    )


def unpack_base(path):
    prefix = {BASE_SHA: BASE_PREFIX, RC_SHA: RC_PREFIX}.get(sha(path))
    if not prefix:
        raise ValueError("Unexpected upstream source archive fingerprint")
    with zipfile.ZipFile(path) as archive:
        for record in archive.infolist():
            if not record.filename.startswith(prefix) or record.is_dir():
                continue
            name = record.filename[len(prefix):]
            if upstream_file(name):
                dest = SUPPORT / "piper-kotlin" / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(archive.read(record))


def build(sdk, base=None):
    if base:
        unpack_base(base)
    tree = SUPPORT / "piper-kotlin"
    if not (tree / "third-party/piper1-gpl/COPYING").is_file():
        raise ValueError("Provide --base or extract the native source companion in the repository root")
    records = json.loads((SPEECH_SRC / "source-origins.json").read_text())
    aar = SUPPORT / "onnxruntime-android-1.22.0.aar"
    if not aar.is_file():
        urllib.request.urlretrieve(AAR_URL, aar)
    if sha(aar) != records["onnxruntime"]["sha256"]:
        raise ValueError("ONNX Runtime Maven AAR SHA-256 mismatch")
    with zipfile.ZipFile(aar) as zipped:
        ort = SUPPORT / "onnxruntime-1.22.0"
        for info in zipped.infolist():
            if info.filename.startswith("headers/") and info.filename.endswith(".h"):
                dest = ort / "include" / Path(info.filename).name
            elif info.filename in {f"jni/{abi}/libonnxruntime.so" for abi in ABIS}:
                dest = ort / "lib" / info.filename.removeprefix("jni/")
            else:
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(zipped.read(info))
    adapted = SUPPORT / "piper-adapted"
    if not adapted.exists():
        shutil.copytree(tree / "third-party/piper1-gpl", adapted)
    ndk = sdk / "ndk" / NDK
    suffix = ".exe" if os.name == "nt" else ""
    tools = sdk / "cmake" / CMAKE / "bin"
    cmake = str(tools / ("cmake" + suffix))
    host = {"Windows": "windows-x86_64", "Linux": "linux-x86_64", "Darwin": "darwin-x86_64"}[platform.system()]
    strip = ndk / "toolchains/llvm/prebuilt" / host / "bin" / ("llvm-strip" + suffix)
    prefix_maps = " ".join(f'"-ffile-prefix-map={path.resolve().as_posix()}={name}"'
                           for path, name in ((ROOT, "free-bible-reader"), (sdk, "android-sdk")))
    target = ROOT / "android/app/build/piperInputs/jniLibs"
    hashes = {}
    for abi in ABIS:
        out = SUPPORT / ("build-" + abi)
        subprocess.run([cmake, "-S", str(SPEECH_SRC / "src/main/cpp"), "-B", str(out), "-G", "Ninja",
                        "-DCMAKE_C_FLAGS=" + prefix_maps, "-DCMAKE_CXX_FLAGS=" + prefix_maps,
                        "-DCMAKE_BUILD_TYPE=Release", "-DCMAKE_POLICY_VERSION_MINIMUM=3.10",
                        "-DCMAKE_MAKE_PROGRAM=" + str(tools / ("ninja" + suffix)),
                        "-DCMAKE_TOOLCHAIN_FILE=" + str(ndk / "build/cmake/android.toolchain.cmake"),
                        "-DANDROID_PLATFORM=android-26", "-DANDROID_STL=c++_static", "-DANDROID_ABI=" + abi,
                        "-DFBR_WORKSPACE=" + ROOT.as_posix()], check=True)
        subprocess.run([cmake, "--build", str(out), "--target", "piper_jni", "--parallel", "6"], check=True)
        dest = target / abi
        dest.mkdir(parents=True, exist_ok=True)
        subprocess.run([str(strip), "--strip-unneeded", "-o", str(dest / "libpiper_jni.so"),
                        str(out / "piper-native/libpiper_jni.so")], check=True)
        shutil.copy2(ort / "lib" / abi / "libonnxruntime.so", dest)
        hashes[abi] = {file.name: sha(file) for file in sorted(dest.glob("*.so"))}
    receipt = {"upstream_archive_sha256": BASE_SHA, "onnxruntime_aar_sha256": sha(aar), "ndk": NDK,
               "cmake": CMAKE, "headers_and_patch_origins": records, "inputs_before_gradle_strip": hashes}
    (SUPPORT / "jni-build-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, help="Pinned 0.3.0 or 0.4.2-rc.1 Android speech source ZIP")
    parser.add_argument("--sdk", type=Path, default=os.environ.get("ANDROID_HOME"), required=not os.environ.get("ANDROID_HOME"))
    args = parser.parse_args()
    build(args.sdk, args.base)
