"""Verify the Scripture and model inventory of the rights-cleared release archives."""

import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import tarfile
import zipfile


ROOT = Path(__file__).resolve().parents[1]
# These are pronunciation helpers and the three tiny ONNX Runtime examples.
# Neither platform ships a trained narration voice.
DESKTOP_MODELS = {
    "piper/hebrew/nakdimon.onnx": "9ff491dcc7d66392019d427a98b97d5de10c0d721628ae740858174ae22b190e",
    "piper/tashkeel/model.onnx": "52c40d42ca094ff9ff07a091d0a1eafd7baa5cf2388e60a9cc89bacd8e5e955f",
    "onnxruntime/datasets/logreg_iris.onnx": "8224784c98d73412d9fd99abcd57a38568bd590980d0fbe5916464531c52e8fc",
    "onnxruntime/datasets/mul_1.onnx": "71f431c4e9321ec6fbeb158d02ed240459a7dcc98673fa79a4f439ce42efaf10",
    "onnxruntime/datasets/sigmoid.onnx": "5340aba67a7e3475162ad794378af55f1718f55f9a5d74b4af60ecc7f7a624b6",
}


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def json_file(path):
    return json.loads((ROOT / path).read_bytes())


def expected_databases(platform):
    reader = {r["bundled_file"]: r["sha256"] for r in json_file("scriptures/android-packs.json")
              if r.get("bundled_file")}
    research = {"data/" + r["name"]: r["sha256"] for r in json_file("data/research-release.json")["assets"]}
    if platform == "research":
        return research
    if platform in {"windows", "linux"}:
        return {"FreeBibleReader/_internal/" + p: h for p, h in (reader | research).items()}
    if platform == "wheel":
        return {"free_bible_reader/assets/" + p: h for p, h in (reader | research).items()}
    reader["data/xref_reference.sqlite"] = research["data/xref_reference.sqlite"]
    return {"assets/fbr/" + p: h for p, h in reader.items()}


def inspect_archive(archive, platform):
    expected = expected_databases(platform)
    found = {}
    models = []
    members = 0

    def inspect(z, prefix=""):
        nonlocal members
        names, regular, links = set(), set(), {}
        tar = isinstance(z, tarfile.TarFile)
        for item in (z if tar else z.infolist()):
            path = item.name if tar else item.filename
            name = prefix + path
            parts = PurePosixPath(path).parts
            if (not parts or ".." in parts or "\\" in path or ":" in path
                    or path.startswith("/") or path.rstrip("/").casefold() in names):
                raise ValueError(f"Unexpected or duplicate archive path: {name}")
            names.add(path.rstrip("/").casefold())
            if tar:
                if parts[0] != "FreeBibleReader":
                    raise ValueError(f"Unexpected Linux root: {name}")
                if item.isdir():
                    continue
                if item.issym():
                    target = PurePosixPath(path).parent / item.linkname
                    if (target.is_absolute() or ".." in target.parts or "\\" in item.linkname
                            or ":" in item.linkname or not item.linkname):
                        raise ValueError(f"Unexpected link destination: {name}")
                    links[path] = target.as_posix()
                    continue
                if not item.isfile():
                    raise ValueError(f"Unsupported member type: {name}")
                regular.add(path)
            elif item.is_dir():
                continue
            members += 1
            base = parts[-1].lower()
            if base.endswith((".keystore", ".jks", ".pfx", ".sqlite-wal", ".sqlite-shm")) or base in {
                "romcor.zip", "romcor.sqlite", "library.sqlite", "workspace.sqlite",
            }:
                raise ValueError(f"Personal or signing material: {name}")
            with (z.extractfile(item) if tar else z.open(item)) as stream:
                header = stream.read(16)
                if header == b"SQLite format 3\0" or base.endswith(".sqlite"):
                    if name not in expected or header != b"SQLite format 3\0":
                        raise ValueError(f"Unexpected database: {name}")
                    digest = hashlib.sha256(header)
                    for chunk in iter(lambda: stream.read(1 << 20), b""):
                        digest.update(chunk)
                    if digest.hexdigest() != expected[name]:
                        raise ValueError(f"Database differs from approved edition or research pin: {name}")
                    found[name] = digest.hexdigest()
                elif base.endswith(".onnx"):
                    digest = hashlib.sha256(header + stream.read()).hexdigest()
                    key = name.removeprefix("FreeBibleReader/_internal/")
                    if platform not in {"windows", "linux"} or DESKTOP_MODELS.get(key) != digest:
                        raise ValueError(f"Unexpected model: {name}")
                    models.append(key)
                elif base in ("reader-source.jsonl.gz", "romanian-source.jsonl.gz"):
                    digest = hashlib.sha256(header + stream.read()).hexdigest()
                    if digest != sha(ROOT / "data" / base):
                        raise ValueError(f"Verification stream differs from audited source: {name}")
                elif header.startswith(b"PK\x03\x04"):
                    with zipfile.ZipFile(io.BytesIO(header + stream.read())) as nested:
                        inspect(nested, name + "!")
        if tar:
            for path, target in links.items():
                if target not in regular or any(n.startswith(path+"/") for n in regular):
                    raise ValueError(f"Link does not refer directly to a regular archive member: {path}")
            required = {"FreeBibleReader/"+s for s in (
                "FreeBibleReader", "LICENSE", "THIRD-PARTY-NOTICES.md", "notices/ubuntu/components.json")}
            if not required.issubset(regular):
                raise ValueError(f"Linux payload incomplete: {required-regular}")

    if platform == "linux":
        with tarfile.open(archive, "r|gz") as z:
            inspect(z)
    else:
        with zipfile.ZipFile(archive) as z:
            corrupt = z.testzip()
            if corrupt:
                raise ValueError(f"Archive CRC failed: {corrupt}")
            inspect(z)
    missing = expected.keys() - found.keys()
    if missing:
        raise ValueError(f"Missing approved databases: {sorted(missing)}")
    return {"file": archive.name, "bytes": archive.stat().st_size, "sha256": sha(archive),
            "members_inspected": members, "databases": found, "helper_models": sorted(models)}


def verify_editions():
    pack_ids = {row["translationId"] for row in json_file("scriptures/sources.json")}
    permitted = {"web", "bsb", "ronbl"} | pack_ids
    installed = [row["id"] for row in json_file("docs/library-manifest.json")["editions"]]
    if len(permitted) != 21 or len(installed) != 21 or set(installed) != permitted:
        raise ValueError("Edition manifest differs from the 21 approved sources")
    for filename, allowed in [("reader-source.jsonl.gz", {"web", "bsb"}), ("romanian-source.jsonl.gz", {"ronbl"})]:
        with gzip.open(ROOT / "data" / filename, "rt", encoding="utf-8") as stream:
            seen = {json.loads(line)["edition"] for line in stream}
        if seen != allowed:
            raise ValueError(f"Unexpected editions in {filename}: {seen}")
    return sorted(permitted)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for kind in ("windows", "android", "research", "wheel", "linux"):
        parser.add_argument("--" + kind, type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = {"editions": verify_editions(), "packages": {}}
    for kind in ("windows", "android", "research", "wheel", "linux"):
        archive = getattr(args, kind)
        if archive:
            report["packages"][kind] = inspect_archive(archive, kind)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(report['editions'])} edition IDs and {len(report['packages'])} archives.")
