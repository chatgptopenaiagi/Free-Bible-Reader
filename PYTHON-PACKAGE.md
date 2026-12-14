# Free Bible Reader for Python

The 0.4.2rc1 core provides the `fbr` CLI and `free_bible_reader.services` API for Python 3.11 and newer. To create the optional offline ZIP, use `tools/build_offline_library.py`. Extract that ZIP to an empty folder. From that folder run the following commands with an activated virtual environment.

```sh
python -m pip install --no-index --find-links . free-bible-reader==0.4.2rc1 free-bible-reader-library==0.4.2rc1
fbr catalog --edition ronbl
fbr read --edition ronbl --book John --chapter 1
fbr search beginning --edition bsb --limit 3
fbr compare John 1 ronbl bsb
```

The independent library contains the 21 bundled editions, their original metadata, a reference database and local interface resources. Latin-script Cornilescu is available separately from its publisher through the reader. The large cross-reference research databases and optional speech engines have separate installation requirements. See `fbr capabilities` for the installed configuration. To use an existing public database tree, set `FBR_ASSET_ROOT` to the folder containing `data/`. Use `fbr --profile DIRECTORY` to select an isolated personal library.

```python
from free_bible_reader import services

chapter = services.chapter("ronbl", "John", 1)
print(chapter["records"][0]["original_text"])
parallel = services.compare("John", 1, "ronbl", "bsb")
```

The comparison returns independent native chapter records, each with its source references. Use chapter navigation for editions with nonnumeric verse labels. The core sdist requires setuptools and wheel to build. The two wheels install directly offline.


The Regenesis source CLI also accepts `--format txt` and `--format md`. These formats use the standard library. All export formats apply the installed source's export policy.

```powershell
python -m free_bible_reader export --edition deu1912 --reference "John 3:16" --format md --output passage.md
```
