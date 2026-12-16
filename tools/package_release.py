"""Assemble the signed-off 0.4.3 inputs, source, guides and checksum manifest.

Start with an isolated directory containing only the eight tested app and
speech artifacts. Commit the public guides first. This tool cannot upload,
change a tag, package a working directory or collect the user's data.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
from pathlib import Path
import posixpath
import re
import shutil
import stat
import subprocess
from urllib.parse import unquote
import zipfile

from verify_distribution import ROOT, expected_databases, sha, verify_editions

VERSION = "0.4.3"
PREFIX = f"Free-Bible-Reader-{VERSION}-"
REPOSITORY = "https://github.com/chatgptopenaiagi/Free-Bible-Reader"
DOWNLOAD = REPOSITORY + f"/releases/download/v{VERSION}/"
PROGRAMS = {
    "android": PREFIX + "android-universal.apk",
    "arm64": PREFIX + "android-arm64-v8a.apk",
    "linux": PREFIX + "linux-x86_64.tar.gz",
    "wheel": f"free_bible_reader-{VERSION}-py3-none-any.whl",
    "windows": PREFIX + "windows-x64-portable.zip",
}
INPUTS = {*PROGRAMS.values(), PREFIX + "windows-x64-setup.exe",
          PREFIX + "desktop-speech-sources.zip", PREFIX + "android-speech-sources.zip"}
REPORTS = {"BUILD-REPORT.md", "SEARCH-ENGINE-VERIFICATION.md", "VOICE-COMPATIBILITY.md"}
SOURCE = PREFIX + "source.zip"
GUIDES = PREFIX + "documentation.zip"
COMPLETE = PREFIX + "complete.zip"
SUMS = "SHA256SUMS.txt"
PAYLOAD = INPUTS | REPORTS | {SOURCE, GUIDES}
PUBLIC = PAYLOAD | {COMPLETE, SUMS}
DOC_FILES = {
    "LICENSE", "requirements-tts.txt", "scriptures/android-packs.json",
    "data/research-release.json", "scriptures/sources.json", "studio/voice_manifest.json",
    "android/speech/source-origins.json",
}
PROHIBITED = {".git", ".env", "build", "evidence", "dist", "delivery", "node_modules",
              ".venv", "__pycache__", "romcor.zip", "library.sqlite", "workspace.sqlite",
              "local.properties", "android-sdk.json", "universal-development-infrastructure.json"}
DENY_EXT = (".keystore", ".pfx", ".jks", ".p12", ".pem", ".key", ".onnx",
            ".onnx.json", ".db", ".pyc", ".sqlite-wal", ".sqlite-shm", ".apk", ".zip")
MIRRORS = {"runtime/espeak-ng/espeak-ng.exe", "runtime/espeak-ng/libespeak-ng.dll"}


def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=ROOT, encoding="utf-8").strip()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def paths_safe(names):
    seen = set()
    for name in names:
        parts = name.split("/")
        key = name.casefold()
        require(all(p not in ("", ".", "..") and p.rstrip(". ") == p for p in parts)
                and not re.search(r"[:\\\x00-\x1f]", name) and key not in seen,
                f"Unsafe or ambiguous path {name}")
        seen.add(key)


def public_tree(revision):
    tree = {}
    for entry in git("ls-tree", "-rz", revision).split("\0"):
        if not entry:
            continue
        meta, name = entry.split("\t", 1)
        mode, kind, oid = meta.split()
        require(mode in ("100644", "100755") and kind == "blob", f"Non-file in tree {name}")
        require(not PROHIBITED.intersection(name.casefold().split("/"))
                and not name.lower().endswith(DENY_EXT), f"Private or generated path {name}")
        if name.lower().endswith((".exe", ".dll")):
            require(name in MIRRORS, f"Unexpected runtime {name}")
        tree[name] = oid
    paths_safe(tree)
    require(REPORTS | DOC_FILES <= tree.keys(), "Incomplete public tree")
    return tree


def check_markdown(name, raw, names):
    text = raw.decode("utf-8-sig")
    for href in re.findall(r"\]\(([^)\s]+)", text):
        if href.startswith(DOWNLOAD):
            require(href[len(DOWNLOAD):] in PUBLIC, f"Unknown download {name} -> {href}")
        elif href.startswith(("#", "https:", "http:", "mailto:")):
            continue
        else:
            local = unquote(href.split("#", 1)[0])
            dest = posixpath.normpath(posixpath.join(posixpath.dirname(name), local))
            require(dest in names or any(n.startswith(dest + "/") for n in names),
                    f"Missing relative link {name} -> {dest}")
    if name == "README.md":
        for key in ("windows-x64-setup.exe", "android-universal.apk", "windows-x64-portable.zip", "complete.zip"):
            require(DOWNLOAD + PREFIX + key in text, f"Missing primary download {key}")


def inspect_source(path, tree, base):
    databases = {p.removeprefix("FreeBibleReader/_internal/"): h
                 for p, h in expected_databases("windows").items()}
    seen = set()
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            require(info.filename.startswith(base), "Bad source prefix")
            if info.is_dir():
                continue
            name = info.filename[len(base):]
            require(name in tree and name not in seen, f"Unexpected source file {name}")
            require(not stat.S_ISLNK(info.external_attr >> 16), "Source contains symlink")
            raw = z.read(info)
            git_hash = hashlib.sha1(f"blob {len(raw)}\0".encode() + raw, usedforsecurity=False)
            require(git_hash.hexdigest() == tree[name], f"Source differs from Git object {name}")
            if raw.startswith(b"SQLite format 3\0") or name.endswith(".sqlite"):
                require(hashlib.sha256(raw).hexdigest() == databases.get(name),
                        f"Unapproved database {name}")
            if name.endswith(".md"):
                check_markdown(name, raw, tree)
            seen.add(name)
    require(tree.keys() == seen, "Source archive omitted files")


def put(z, path, when, data):
    entry = zipfile.ZipInfo(path, when)
    entry.external_attr = (stat.S_IFREG | 0o644) << 16
    if isinstance(data, Path):
        entry.file_size = data.stat().st_size
        with data.open("rb") as src, z.open(entry, "w") as out:
            shutil.copyfileobj(src, out, length=1 << 20)
    else:
        z.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=7)


def audit_zip(path, expected):
    with zipfile.ZipFile(path) as z:
        paths_safe(z.namelist())
        require(set(z.namelist()) == expected.keys(), f"Wrong contents {path.name}")
        for name, expected_sha in expected.items():
            with z.open(name) as stream:
                require(hashlib.file_digest(stream, "sha256").hexdigest() == expected_sha,
                        f"Member mismatch {path.name} -> {name}")


def docs_release(folder, base, when, names):
    wanted = {name for name in names if name.startswith(("docs/", "licenses/"))
              or (name.endswith(".md") and "/" not in name) or name in DOC_FILES}
    dest = PREFIX + "documentation/"
    expected = {}
    with zipfile.ZipFile(folder / SOURCE) as src, zipfile.ZipFile(folder / GUIDES, "x") as z:
        for name in sorted(wanted):
            raw = src.read(base + name)
            if name in REPORTS:
                with (folder / name).open("xb") as f:
                    f.write(raw)
            if name == "docs/TRANSLATIONS.md":
                # Keep the source-notice link usable without duplicating 18 compressed texts.
                raw = raw.replace(b"](../scriptures/sources/)",
                                  f"]({REPOSITORY}/tree/v{VERSION}/scriptures/sources)".encode())
            if name.endswith(".md"):
                if "/" not in name:
                    raw = re.sub(rb"\]\(((?:tools|android/tests|tests|studio|workbench)/[^)]+)\)",
                                 lambda m: (f"]({REPOSITORY}/blob/v{VERSION}/".encode() + m[1] + b")")
                                 if m[1].decode() not in wanted else m[0], raw)
                check_markdown(name, raw, wanted)
            put(z, dest + name, when, raw)
            expected[dest + name] = hashlib.sha256(raw).hexdigest()
    audit_zip(folder / GUIDES, expected)
    return len(expected)


def checksums(rows):
    return "".join(f"{h}  {name}\n" for name, h in sorted(rows.items())).encode()


def complete_release(folder, when):
    components = {n: sha(folder / n) for n in sorted(PAYLOAD)}
    internal = checksums(components)
    root = PREFIX + "complete/"
    with zipfile.ZipFile(folder / COMPLETE, "x") as z:
        for name in components:
            put(z, root + name, when, folder / name)
        put(z, root + SUMS, when, internal)
    expected = {root + name: h for name, h in components.items()}
    expected[root + SUMS] = hashlib.sha256(internal).hexdigest()
    audit_zip(folder / COMPLETE, expected)
    components[COMPLETE] = sha(folder / COMPLETE)
    with (folder / SUMS).open("xb") as f:
        f.write(checksums(components))
    components[SUMS] = sha(folder / SUMS)
    return components


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def check_inputs(folder, args, revision):
    require({p.name for p in folder.iterdir()} == INPUTS, "Use only the eight tested inputs")
    require(all(p.is_file() and not p.is_symlink() and p.stat().st_size > 0
                for p in folder.iterdir()), "Invalid input")
    ci = read_json(args.windows)
    git("merge-base", "--is-ancestor", ci["source"], revision)
    changes = git("diff", "--name-only", ci["source"], revision).splitlines()
    for p in changes:
        require(p.startswith("docs/")
                or p in {"tools/package_release.py", "tools/verify_release_downloads.py",
                         "tools/verify_search_counts.py", "android/tests/release/complete-results.js"}
                or (p.endswith(".md") and "/" not in p), f"Rebuild packages for change in {p}")
    require(sha(folder / (PREFIX + "windows-x64-setup.exe")) == ci["installer"]
            and sha(folder / PROGRAMS["windows"]) == ci["portable"],
            "Windows installer or portable differs from hosted receipt")
    editions = verify_editions()
    for path, kinds in [(args.inventory, ["windows", "linux", "wheel", "android"]),
                        (args.arm64, ["arm64"])]:
        inventory = read_json(path)
        require(inventory["editions"] == editions, "Unexpected edition inventory")
        for kind in kinds:
            package = inventory["packages"]["android" if kind == "arm64" else kind]
            f = folder / PROGRAMS[kind]
            require(f.name == package["file"] and f.stat().st_size == package["bytes"]
                    and sha(f) == package["sha256"], f"Recheck distribution for {kind}")
    for name in sorted(n for n in INPUTS if n.endswith("-speech-sources.zip")):
        with zipfile.ZipFile(folder / name) as z:
            files = [p for p in z.namelist() if not p.endswith("/")]
            paths_safe(files)
            require(files and z.testzip() is None, f"Corrupted sources {name}")
    return ci["source"], editions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ["folder", "windows", "inventory", "arm64", "receipt"]:
        parser.add_argument("--" + key, required=True, type=Path)
    args = parser.parse_args()
    folder = args.folder.resolve(strict=True)
    require(not args.receipt.resolve().is_relative_to(folder), "Keep audit files outside the distribution")
    require(not git("status", "--porcelain"), "Commit the intended public tree first")
    revision = git("rev-parse", "HEAD")
    source, editions = check_inputs(folder, args, revision)
    tree = public_tree(revision)
    when = dt.datetime.fromtimestamp(int(git("show", "-s", "--format=%ct", revision)), dt.UTC).timetuple()[:6]
    base = PREFIX + "source/"
    git("archive", "--format=zip", "-7", "--prefix=" + base, "--output=" + str(folder / SOURCE), revision)
    inspect_source(folder / SOURCE, tree, base)
    count = docs_release(folder, base, when, tree)
    hashes = complete_release(folder, when)
    require(PUBLIC == hashes.keys() == {p.name for p in folder.iterdir()}, "Wrong output")
    assets = [{"file": n, "bytes": (folder / n).stat().st_size, "sha256": h}
              for n, h in sorted(hashes.items())]
    require(all(0 < a["bytes"] < 2 ** 31 for a in assets), "Empty or oversized release asset")
    receipt = {"tag": "v" + VERSION, "commit": revision, "build_commit": source,
               "editions": editions, "source_files": len(tree), "documentation_files": count,
               "assets": assets}
    args.receipt.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(assets)} assets, {len(tree)} source files and {count} documentation files.")


if __name__ == "__main__":
    main()
