"""Independent, exhaustive word and literal phrase counts on the public corpus."""
from __future__ import annotations

from collections import Counter, defaultdict
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
import unicodedata

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

WORDS = ("Dumnezeu", "love", "God", "Gott", "Dieu", "Dios", "Deus", "Dio",
         "λόγος", "יהוה", "Бог", "Богом", "Bůh", "Господь")
PHRASES = ("Imparatia lui Dumnezeu", "God so loved")


def normalized(text):
    folded = unicodedata.normalize("NFC", text).casefold()
    return "".join(ch for ch in unicodedata.normalize("NFD", folded)
                   if not unicodedata.category(ch).startswith("M"))


def reference_counts(library):
    # No production tokenizers, query compiler, normalization or candidate selection.
    hits = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    words = {word: normalized(word) for word in WORDS}
    phrases = {phrase: normalized(phrase) for phrase in PHRASES}
    rows = 0
    for meta in library.list_editions():
        edition = meta["id"]
        uri = library.locate(edition)[0].as_uri() + "?mode=ro&immutable=1"
        with closing(sqlite3.connect(uri, uri=True)) as db:
            for (original,) in db.execute("SELECT text FROM Verse WHERE edition=?", (edition,)):
                rows += 1
                value = normalized(original or "")
                tokens = Counter(re.findall(r"\w+", value))
                for query, term in words.items():
                    if tokens[term]:
                        mark = hits[query][edition]
                        mark[0] += 1
                        mark[1] += tokens[term]
                for query, phrase in phrases.items():
                    if phrase in value:
                        mark = hits[query][edition]
                        mark[0] += 1
                        mark[1] += value.count(phrase)
    return rows, hits


def verify():
    from studio import library, search, search_index

    def sources():
        result = {}
        for path, _ in library.sources():
            with path.open("rb") as f:
                result[path.name] = hashlib.file_digest(f, "sha256").hexdigest()
        return result

    initial = sources()
    rows, hits = reference_counts(library)
    if rows != 582977 or len(library.list_editions()) != 21:
        raise ValueError("Restore the 21 release editions before comparing counts")
    search_index.manage("rebuild")
    if any(item["status"] != "READY" for item in search_index.manage("verify")["indexes"]):
        raise ValueError("Index not ready")
    cases = []
    for query in WORDS + PHRASES:
        mode = "words" if query in WORDS else "phrase"
        counts = hits[query]
        verses = sum(v[0] for v in counts.values())
        occurrences = sum(v[1] for v in counts.values())
        result = search.search(query, edition="all", mode=mode, diacritics="folded", timeout=120)
        actual = result["stats"]
        if (not result["total_exact"] or actual["verses"] != verses
                or actual["occurrences"] != occurrences
                or actual["by_translation"] != {k: v[1] for k, v in counts.items()}):
            raise ValueError(f"Mismatch for {query!r}, expected {verses} verses and {occurrences} hits")
        cases.append(dict(query=query, mode=mode, verses=verses, occurrences=occurrences,
                          per_edition=dict(counts)))
    if initial != sources():
        raise ValueError("A source database changed")
    return dict(records=rows, cases=cases, unchanged=True, source_sha256=initial)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as profile:
        os.environ["FBR_STUDIO_DIR"] = profile
        print(json.dumps(verify(), indent=2))
