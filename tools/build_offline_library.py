"""Build the offline Python release from the public catalog and explicit source directories."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import tomllib
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = tomllib.loads((ROOT / "pyproject.toml").read_text("utf8"))["project"]["version"]
PACKAGES = ("free_bible_reader", "studio", "reader", "engines", "bridge", "workbench")
STATIC = {".js", ".css", ".html", ".json", ".mjs", ".svg", ".ttf", ".md", ".txt"}


def copy(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, destination)


def build(out):
    out.mkdir(parents=True, exist_ok=True)
    catalog = json.loads((ROOT / "docs/library-manifest.json").read_text("utf8"))
    with tempfile.TemporaryDirectory(prefix="fbr-python-") as scratch:
        work = Path(scratch)
        core, library = work / "core", work / "library"
        data = library / "free_bible_reader_library"
        for name in ("pyproject.toml", "PYTHON-PACKAGE.md", "LICENSE", "MANIFEST.in"):
            copy(ROOT/name, core/name)
        for name in PACKAGES:
            for source in (ROOT/name).rglob("*.py"):
                if "assets" not in source.relative_to(ROOT/name).parts:
                    copy(source, core/source.relative_to(ROOT))
        for name in ("studio/windows_speech.ps1", "studio/voice_manifest.json"):
            copy(ROOT/name, core/name)
        dbs = {ROOT/"data/reader.sqlite", ROOT/"data/romanian.sqlite", ROOT/"data/xref_reference.sqlite"}
        expected = {item["id"] for item in catalog["editions"]}
        for item in catalog["editions"]:
            if item["id"] not in {"web","bsb","ronbl"}:
                dbs.add(ROOT/"data/packs"/item["distribution"]/(item["id"]+".sqlite"))
        seen = set()
        for source in sorted(dbs):
            if not source.is_file():
                raise FileNotFoundError(source.name)
            with sqlite3.connect(source.as_uri()+"?mode=ro", uri=True) as db:
                if db.execute("pragma quick_check").fetchone() != ("ok",):
                    raise ValueError(f"Database integrity check failed for {source.name}")
                if source.name != "xref_reference.sqlite":
                    seen.update(row[0] for row in db.execute("select id from Edition"))
            copy(source, data/source.relative_to(ROOT))
        if expected != seen:
            raise ValueError("Packaged databases do not match the edition catalog")
        for name in ("parser","workbench","ui-core","studio/fonts","licenses","engines/visual"):
            for source in (ROOT/name).rglob("*"):
                if source.is_file() and source.suffix.lower() in STATIC:
                    copy(source, data/source.relative_to(ROOT))
        for name in ("docs/library-manifest.json","THIRD-PARTY-NOTICES.md","scriptures/sources.json","scriptures/android-packs.json","studio/voice_manifest.json"):
            copy(ROOT/name, data/name)
        (data/"__init__.py").write_text('"""Immutable public Scripture library."""\n', "utf8")
        copy(ROOT/"LICENSE", library/"LICENSE")
        (library/"pyproject.toml").write_text(f'''[build-system]
requires = ["setuptools>=77","wheel>=0.45"]
build-backend = "setuptools.build_meta"

[project]
name = "free-bible-reader-library"
version = "{VERSION}"
requires-python = ">=3.11"
description = "Complete offline Scripture library for Free Bible Reader"

[tool.setuptools]
packages = ["free_bible_reader_library"]
include-package-data = true
''',"utf8")
        (library/"MANIFEST.in").write_text("recursive-include free_bible_reader_library *\nglobal-exclude *.pyc\n","utf8")
        dist = work/"dist"
        dist.mkdir()
        for folder in (core, library):
            code = "import setuptools.build_meta as b, sys; b.build_wheel(sys.argv[1])"
            subprocess.run([sys.executable,"-I","-c",code,str(dist)],cwd=folder,check=True,timeout=900)
        subprocess.run([sys.executable,"-I","-c","import setuptools.build_meta as b, sys; b.build_sdist(sys.argv[1])",str(dist)],cwd=core,check=True,timeout=900)
        if len(list(dist.glob("*.whl"))) != 2 or len(list(dist.glob("*.tar.gz"))) != 1:
            raise RuntimeError("The backend must produce two wheels and a core source archive")
        bundle = dist/f"Free-Bible-Reader-{VERSION}-python-offline.zip"
        with zipfile.ZipFile(bundle, "x", compression=zipfile.ZIP_STORED) as archive:
            for path in sorted(dist.glob("*.whl")):
                archive.write(path,path.name)
            archive.write(core/"PYTHON-PACKAGE.md","INSTALL.md")
        for path in dist.iterdir():
            if (out/path.name).exists():
                raise FileExistsError(out/path.name)
        for path in dist.iterdir():
            shutil.move(path,out/path.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    build(parser.parse_args().out.resolve())
