"""Download each asset and independently compare SHA-256 and length.

Without --draft-id this always fetches the public release URLs anonymously.
With --draft-id the authenticated GitHub CLI downloads that exact draft by
asset ID. Tokens and temporary redirect URLs never go into the receipts.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager, nullcontext
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
import urllib.parse
import urllib.request

REPO = "chatgptopenaiagi/Free-Bible-Reader"
API = f"repos/{REPO}/releases"
GH = ["gh", "api", "--hostname", "github.com"]


def draft_assets(release_id, tag, manifest):
    release = json.loads(subprocess.check_output([*GH, f"{API}/{release_id}"]))
    if (release["id"] != release_id or release["draft"] is not True or release["tag_name"] != tag
            or release["target_commitish"] != manifest["commit"]):
        raise ValueError("Unexpected draft release, tag or commit")
    found = {row["name"]: row for row in release["assets"]}
    if len(found) != len(release["assets"]) or found.keys() != {r["file"] for r in manifest["assets"]}:
        raise ValueError("Draft filenames do not match the release manifest")
    for row in manifest["assets"]:
        remote = found[row["file"]]
        if (remote["state"] != "uploaded" or remote["size"] != row["bytes"]
                or remote["digest"] != "sha256:" + row["sha256"]):
            raise ValueError(f"Draft asset metadata mismatch for {row['file']}")
    return {name: int(item["id"]) for name, item in found.items()}


@contextmanager
def input_stream(url, asset_id):
    if asset_id is None:
        request = urllib.request.Request(url, headers={
            "User-Agent": "Free-Bible-Reader-public-download-verification",
            "Accept": "application/octet-stream",
        })
        with urllib.request.urlopen(request, timeout=180) as response:
            if response.status != 200 or urllib.parse.urlsplit(response.geturl()).scheme != "https":
                raise ValueError("Expected complete HTTPS response")
            yield response
        return
    cmd = [*GH, "-H", "Accept: application/octet-stream", f"{API}/assets/{asset_id}"]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
        try:
            yield proc.stdout
        except BaseException:
            proc.kill()
            raise
        if proc.wait(timeout=45):
            raise OSError("GitHub draft download failed")


def verify(asset, base, output, asset_id=None, stream=False):
    name = asset["file"]
    target = output / name
    partial = output / (name + ".part")
    url = base + urllib.parse.quote(name, safe="")
    record = {"file": name, "anonymous": asset_id is None}
    if asset_id is None:
        record["url"] = url
    else:
        record["draft_asset_id"] = asset_id
    for attempt in range(1, 5):
        started = time.monotonic()
        try:
            sha = hashlib.sha256()
            size = 0
            with input_stream(url, asset_id) as response, (
                    nullcontext() if stream else partial.open("xb")) as destination:
                for block in iter(lambda: response.read(1 << 20), b""):
                    size += len(block)
                    if size > asset["bytes"]:
                        raise ValueError("Response longer than local file")
                    sha.update(block)
                    if destination is not None:
                        destination.write(block)
            fingerprint = sha.hexdigest()
            if size != asset["bytes"] or fingerprint != asset["sha256"]:
                raise ValueError("Downloaded bytes differ from verified local file")
            if not stream:
                partial.rename(target)
            result = dict(record, bytes=size, sha256=fingerprint, status="PASS",
                          attempt=attempt, elapsed_seconds=round(time.monotonic() - started, 2))
            print(json.dumps(result), flush=True)
            return result
        except Exception as error:
            if not stream:
                partial.unlink(missing_ok=True)
            if attempt == 4:
                return dict(record, status="FAIL", attempt=attempt, error=type(error).__name__,
                            http_status=getattr(error, "code", None))
            time.sleep(attempt * 3)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--draft-id", type=int)
    parser.add_argument("--stream", action="store_true", help="Hash all bytes without retaining extra copies")
    parser.add_argument("--workers", type=int, choices=range(1, 5), default=3)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text("utf-8-sig"))
    assets = manifest["assets"]
    if not assets or manifest.get("tag", args.tag) != args.tag or not re.fullmatch(r"v[\w.-]+", args.tag):
        raise ValueError("Missing or inconsistent release manifest")
    paths = {"verification.json"}
    for asset in assets:
        name = asset["file"]
        if (not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*", name) or name.endswith(".")
                or name.casefold() in paths or (name + ".part").casefold() in paths
                or not re.fullmatch("[0-9a-f]{64}", asset["sha256"]) or asset["bytes"] <= 0):
            raise ValueError("Invalid or conflicting release asset")
        paths.update((name.casefold(), (name + ".part").casefold()))
    ids = {} if args.draft_id is None else draft_assets(args.draft_id, args.tag, manifest)
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    base = f"https://github.com/{REPO}/releases/download/{args.tag}/"
    results = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(verify, a, base, output, ids.get(a["file"]), args.stream)
                   for a in sorted(assets, key=lambda a: a["bytes"], reverse=True)]
        for future in as_completed(futures):
            results.append(future.result())
    receipt = {"tag": args.tag, "commit": manifest.get("commit"),
               "anonymous_downloads": not ids, "draft_id": args.draft_id,
               "files_retained": not args.stream,
               "passed": sum(r["status"] == "PASS" for r in results),
               "failed": sum(r["status"] != "PASS" for r in results),
               "assets": sorted(results, key=lambda x: x["file"])}
    (output / "verification.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"passed": receipt["passed"], "failed": receipt["failed"]}), flush=True)
    if receipt["failed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
