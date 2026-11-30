# Free Bible Reader for Python

The 0.4.0 core provides the `fbr` CLI and `free_bible_reader.services` API for Python 3.11 and newer. Extract the offline ZIP to an empty folder. From that folder run the following commands with an activated virtual environment.

```sh
python -m pip install --no-index --find-links . free-bible-reader==0.4.0 free-bible-reader-library==0.4.0
fbr catalog --edition ronbl
fbr read --edition ronbl --book John --chapter 1
fbr search beginning --edition kjv --limit 3
fbr compare John 1 ronbl kjv
```

The independent library contains the 22 bundled editions, their original metadata, a reference database and local interface resources. Latin-script Cornilescu is available separately from its publisher through the reader. The large cross-reference research databases and optional speech engines have separate installation requirements. See `fbr capabilities` for the installed configuration. To use an existing public database tree, set `FBR_ASSET_ROOT` to the folder containing `data/`. Use `fbr --profile DIRECTORY` to select an isolated personal library.

```python
from free_bible_reader import services

chapter = services.chapter("ronbl", "John", 1)
print(chapter["records"][0]["original_text"])
parallel = services.compare("John", 1, "ronbl", "kjv")
```

The comparison returns independent native chapter records, each with its source references. Use chapter navigation for editions with nonnumeric verse labels. The core sdist requires setuptools and wheel to build. The two wheels install directly offline.
