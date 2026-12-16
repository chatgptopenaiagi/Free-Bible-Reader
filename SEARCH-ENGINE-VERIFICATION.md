# Scripture Search Engine · 0.4.3 verification

A reader who selects **Biblia Liberă**, keeps **Ignore diacritics** enabled and types **Imparatia lui Dumnezeu** in the top bar gets **64 matching verses and 65 occurrences**. They span 39 chapters in 10 books of this draft New Testament. The first is Matthew 6:33 and the last is 2 Thessalonians 1:5. A verse with two matches counts once in the verse total. The separate **all words in any order** option gives 66 verses. These figures apply to the bundled text, query and policy.

[Use Scripture Search](docs/SCRIPTURE-SEARCH.md) · [Examples](docs/SEARCH-EXAMPLES.md) · [Concordance](docs/BIBLICAL-CONCORDANCE.md) · [Build and acceptance](BUILD-REPORT.md)

## Corpus and method

A direct count of `Verse` in the read-only library found **21 editions, 12 language identifiers and 582,977 native records**. Of these, 582,950 have nonempty text after SQLite `trim`. We retain the source's native numbering, including rows with no text. WEB has 31,103 records, BSB 31,102 and Biblia Liberă 7,958. No personal editions contributed to the timings. All source database SHA-256 values were identical before and after the Windows benchmark.

[Reproduce the benchmark](tools/benchmark_search.py) with the restored public packs. Run `python tools/benchmark_search.py` from the release source. It creates a temporary profile, counts the library, builds and verifies the indexes and runs each case six times. The wall-clock times below include candidate retrieval, checking original text, computing totals and preparing a first page. They exclude GUI paint and speech. All totals were complete.

## Windows x64

CPython 3.14.6 with SQLite 3.53.2. A cold measurement means the first query in a new interpreter after imports. The operating system file cache was retained. Warm time is the median of the next five searches. Searches ignore case and diacritics. Peak working set includes the Python process.

| Selection | Mode and query | Verses | Occurrences | Cold ms | Warm ms | Peak MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Biblia Liberă | Word · Dumnezeu | 1,091 | 1,224 | 287.53 | 47.38 | 34.0 |
| Biblia Liberă | Phrase · Imparatia lui Dumnezeu | 64 | 65 | 264.45 | 16.26 | 32.3 |
| World English Bible | Phrase · God so loved | 1 | 1 | 295.48 | 27.24 | 33.4 |
| All 21 | Word · love | 1,201 | 1,329 | 839.36 | 264.70 | 33.6 |
| All 21 | Phrase · Imparatia lui Dumnezeu | 64 | 65 | 1,186.93 | 676.47 | 33.9 |
| All 21 | Word · God | 15,750 | 17,962 | 1,397.62 | 711.10 | 37.4 |

Rebuilding the complete derived index took 19.066 seconds, used 113,872,896 bytes of index storage and reached a 54,116,352-byte peak working set. Full verification took 1.270 seconds. A rebuild requires temporary space in addition to the current index.

## Android tablet

[Instrumented WebView scenario](android/tests/release/indexing.js) in the universal APK on an Android API 36 x86_64 emulator in airplane mode. This run removed the derived indexes, searched, built and verified all 21 permitted indexes and repeated the same searches. The build took 21.226 seconds and reported 113,872,896 bytes. All 21 used FTS5. The personal Cornilescu installation remained scan-only. These are elapsed times on the emulator, including the test bridge. They cannot predict physical phone performance.

| Selection and query | Full scan ms | Indexed runs ms | Verses | Occurrences |
| --- | ---: | --- | ---: | ---: |
| Biblia Liberă · Imparatia lui Dumnezeu | 122.36 | 15.79, 18.50, 14.04, 20.72 | 64 | 65 |
| All 21 · Dumnezeu | 7,329.90 | 382.92, 192.50, 274.42 | 1,091 | 1,224 |

## Independent count over the complete library

[Exhaustive comparison](tools/verify_search_counts.py) opens each public database in immutable mode. It counts words with a separate Unicode token scan and phrases with literal substring counting. It then builds fresh indexes and compares matching verses, total occurrences and occurrences in each edition. All 16 queries matched and the database hashes remained identical. These sample counts combine all 21 texts under case- and diacritic-insensitive comparison. They reflect the written form of each query across the selected texts.

| Query | Matching verses | Occurrences |
| --- | ---: | ---: |
| Gott | 7,448 | 8,442 |
| Bůh | 1,323 | 1,455 |
| λόγος | 369 | 377 |
| יהוה | 5,195 | 6,007 |
| Бог | 3,170 | 3,480 |

## What is indexed

- Search runs locally in the same Python modules on Windows, Linux and Android. It starts before voice discovery completes. [Browser regression](tests/browser/independent-search.mjs) exercised both a stalled voice service and a failed service.
- Each eligible edition has its own derived SQLite file. The optional contentless FTS5 table receives pre-tokenized words. A normalized column supports substring and phrase candidates and works without FTS5. Cases without a sound prefilter use a direct scan. Every candidate passes through the same matcher on the original, read-only record.
- **Build** runs in a background job. A stale compatible index can be updated by row. **Rebuild** starts fresh. SHA-256 fingerprints cover the source and derived file. The format version includes the Unicode database version. A staging file and separate receipt keep partial output out of searches. Missing, stale, damaged and disallowed indexes fall back to scanning. **Remove** affects only the derived files.
- Persistent indexes require affirmative export permission and no indexing prohibition. Restricted text stays out of persistent search results and research collections. Search history can be disabled or cleared. Saved searches record the request and filters.
- Original spelling, case, combining marks, historical substitutions and whole-word boundaries are distinct controls. The engine compares NFC text and optionally applies case folding and diacritic removal. Historical Romanian variants include the cedilla forms and the specific tokens `sînt` and `pămînt`. It maps match ranges back to the original UTF-16 offsets for the browser. The stored Scripture never loses its accents.
- Concordance groups chapters by edition, book and chapter. The book count groups identical book codes across editions. Adjacent-verse matches count each covered native verse once. Distribution totals use positive occurrences, with separate reference handling. A word query does not translate or infer a lemma.

## Limits and checks

Queries accept up to 200 characters. Near-word distance is 0–100. Fuzzy mode permits one edit of a single term. Cross-verse mode joins consecutively numbered verses within one edition, book and chapter. It stops at gaps, empty rows and chapter boundaries. The normal page has 25 results. The engine permits at most 100 per request. A default scan has a 25-second budget and a one-million-record ceiling. Narrow the scope or build an index when the interface reports **At least**. Incomplete counts are unsuitable for a definitive concordance.

[Automated fixtures](tests/test_scripture_search.py) compare indexed matches with exhaustive checks. They cover Boolean precedence and invalid expressions, prefixes, proximity, approximate terms, mixed scripts, repeated matches, reference aliases, gaps, cancellation, stale rows, damage, repair and scan-only rights. [Windows acceptance](tests/browser/search-voices.mjs) additionally verified selection, result paging, keyboard travel, return position, saved filters and narration. The [full playlist](tests/browser/complete-playlist.mjs) advanced through 64 highlighted passages in order on the restarted Windows release app.
