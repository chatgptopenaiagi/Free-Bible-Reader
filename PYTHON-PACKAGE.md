# Free Bible Reader 0.4.3 for Python

This optional wheel supplies the `fbr` command, `free_bible_reader.services`, the reader interface, 21 public reading editions and three desktop research databases. Python 3.11 or later is required. The [desktop and Android applications](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.3) need no Python installation by the reader.

## Install from a downloaded wheel

Use a virtual environment and the wheel from the release. The following example installs the core without contacting a package server.

```shell
python -m pip install --no-index ./free_bible_reader-0.4.3-py3-none-any.whl
fbr version
fbr capabilities
fbr catalog
fbr search "Imparatia lui Dumnezeu" --edition ronbl --mode phrase --diacritics folded
```

The core has no mandatory third-party Python dependencies. The optional `documents` extra adds PDF and DOCX support. The `speech` extra installs Piper on supported desktop systems. Voice models are separate. Check `fbr capabilities` for actual runtime and parser availability. Use the same profile when upgrading a personal library. The `--profile` option selects a separate data folder for tests.

## Search from Python

```python
from free_bible_reader import services

chapter = services.chapter("ronbl", "John", 1)
print(chapter["records"][0]["original_text"])
result = services.search(
    "Imparatia lui Dumnezeu", edition="ronbl",
    mode="phrase", diacritics="folded", limit=10,
)
print(result["stats"]["verses"], result["stats"]["occurrences"])
print(result["results"][0]["reference"])
parallel = services.compare("John", 1, "ronbl", "bsb")
```

For the distributed Biblia Liberă draft New Testament this phrase has 64 matching verses and 65 occurrences. The first page contains at most ten passages in this example. Use `offset` for subsequent pages and check `total_exact` before reporting a count. `services.search` supports the advanced modes documented in [Scripture Search](https://github.com/chatgptopenaiagi/Free-Bible-Reader/blob/v0.4.3/docs/SCRIPTURE-SEARCH.md). The command-line search exposes words, phrase, prefix and Boolean modes.

Comparison keeps each edition’s native verse labels and source references. For nonnumeric verse labels use chapter navigation. The optional Cornilescu SBIR 2014 installation comes from CrossWire, with its own export restrictions. Read the [edition register](https://github.com/chatgptopenaiagi/Free-Bible-Reader/blob/v0.4.3/docs/TRANSLATIONS.md) before importing or sharing text.

[Build and test instructions](https://github.com/chatgptopenaiagi/Free-Bible-Reader/blob/v0.4.3/docs/DEVELOPMENT.md) · [Software notices](https://github.com/chatgptopenaiagi/Free-Bible-Reader/blob/v0.4.3/THIRD-PARTY-NOTICES.md)
