# Third-party notices

FREE BIBLE READER combines its own application code with separately licensed Scripture texts, research datasets, parser code and packaged runtimes. The application’s [MIT license](LICENSE) does not replace the rights or attribution requirements of these materials. No upstream project endorses this application by being listed here.

## Reading editions

| Included edition | Source and attribution | Rights statement carried with this distribution |
|---|---|---|
| World English Bible, Protestant Edition (WEB) | [eBible.org published verse-per-line edition](https://ebible.org/Scriptures/engwebp_vpl.zip); [edition information](https://ebible.org/find/details.php?id=engwebp) | The publisher identifies the text as public domain. “World English Bible” is an eBible.org trademark; retaining this name identifies the source edition rather than a modified translation. |
| Berean Standard Bible (BSB), CrossReferences source edition | [Pinned CrossReferences.org source](https://github.com/CrossReferences-org/bible-cross-references/tree/a80ab3d8bcc4ed53c86bae2e2a5ef183b9316653); [Berean Bible terms](https://berean.bible/terms.htm) | The publisher dedicates the BSB text to the public domain under CC0. The included edition label identifies the actual source text. |
| Biblia Liberă (ronbl), Romanian Latin script | [eBible.org edition information](https://ebible.org/Scriptures/details.php?id=ronbl), [source VPL archive](https://ebible.org/Scriptures/ronbl_vpl.zip) | The publisher identifies the text as public domain. This is a **draft New Testament under revision**, not a complete Bible. The bundled source revision is dated 2026-10-28. |

The reader contains 31,103 WEB rows and 31,102 BSB rows. These are source edition counts, not a claim that every translation has identical verse segmentation. WEB’s source Romans 14:24–26 and its Romans 16 ending at verse 25 are preserved. Text was compared against all 62,205 included English source records without normalizing the wording into another edition.

The separate Romanian package contains 7,958 source text units in 27 books and 260 chapters. Its source manifest and unchanged source-text verification stream are included in `data/romanian-manifest.json` and `data/romanian-source.jsonl.gz`. Missing Old Testament books are not supplied or invented. Personal imported editions are private user data and are not included in this distribution.

## Cross-reference research and reference parser

The detailed derivation record is [research-PROVENANCE.md](licenses/research-PROVENANCE.md). Source identifiers and record locators remain attached to results. Source-curated links are research assertions; inclusion does not establish theological equivalence, historical dependence or an automatic reverse relationship.

| Component | Pinned upstream source | Notices and applicable layers |
|---|---|---|
| Visual cross-reference graph | [Oleksii Trekhleb’s bible-cross-references](https://github.com/trekhleb/bible-cross-references/tree/23bf0908858c949e519abe7a4ce7f4492f5fb3ba) | Upstream application code: [MIT notice](licenses/research-visual-MIT.txt). Supplied graph: OpenBible.info cross-reference attribution under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), credited through the upstream dataset. |
| Aggregate cross-reference graph | [NEUU bible-crossrefs-dataset](https://github.com/neuu-org/bible-crossrefs-dataset/tree/8aa012820f5881a787e87d71005a22f52844c4fb) | NEUU’s consolidation/data/scripts: [CC BY 4.0 notice](licenses/research-aggregate-CC-BY.txt). The source identifies Torrey’s historical *Treasury of Scripture Knowledge* as public domain. The bundled SoulLiberty electronic source distribution includes a separate [GPL 2 notice](licenses/research-tsk-source-GPL2.txt), retained for that source/code/curation layer. These are separate layers; the entire collection is not relicensed as MIT. The pinned repository provides the upstream source materials and processing code. |
| Phrase-level cross-references and native source texts | [CrossReferences.org bible-cross-references](https://github.com/CrossReferences-org/bible-cross-references/tree/a80ab3d8bcc4ed53c86bae2e2a5ef183b9316653) | Repository research data: [CC BY 4.0 text](licenses/research-phrase-CC-BY.txt). The successor includes only BSB phrase evidence. KJV, AOV and S21 wording is excluded from stored records and serialized source fields. |
| Bible passage reference parser | [Stephen Smith / OpenBible.info Bible-Passage-Reference-Parser](https://github.com/openbibleinfo/Bible-Passage-Reference-Parser/tree/15c9f0993267014d9d3aa81256b9ff5565e58856) | [MIT notice](licenses/research-parser-MIT.txt), also retained with vendored parser files. The included package metadata reports version 4.0.0; the pinned commit’s subject mentions a later alpha, which is not used as the installed package version. |

The packaged indexes retain source locators, graph directions, weights and the distinction between absent and zero votes. The visual and aggregate graphs use a numerical KJV66 coordinate profile. The BSB phrase engine uses its own native text and scalar offsets. A reading edition requires its own mapping before its words can be attached to a graph. [Research provenance](licenses/research-PROVENANCE.md)

## Packaged runtime components

| Component | Use | License notice included here |
|---|---|---|
| Python | Frozen application runtime and standard library | [Python / PSF license and bundled notices](licenses/PYTHON-LICENSE.txt) |
| Node.js | Executes the bundled reference parser locally | [Node.js license and its bundled third-party notices](licenses/NODE-LICENSE.txt) |
| Tcl | Tk companion window runtime | [Tcl license](licenses/TCL-LICENSE.txt) |
| Tk | Small desktop companion window | [Tk license](licenses/TK-LICENSE.txt) |
| PyInstaller | Executable bootloader and runtime hooks used in the frozen build | [PyInstaller COPYING](licenses/PYINSTALLER-COPYING.txt), including its GPL licensing terms and bootloader exception. That exception permits distribution of the combined application without imposing PyInstaller’s license on the application’s own code. |

SQLite is used through Python’s bundled SQLite support. [SQLite’s project declaration](https://www.sqlite.org/copyright.html) places its deliverable code in the public domain. This statement concerns the database engine, not the separately licensed contents of the database files.

The interface names system font families as optional local font choices. It does not redistribute Microsoft or Noto fonts, and a named font may be unavailable on a particular computer. The browser resolves the documented fallback stack. PDF export separately embeds subsets of the included, openly licensed DejaVu fonts; see the [document and font notices](licenses/studio-documents-NOTICES.md).

## Reading studio additions

Document libraries and embedded font notices are recorded in [studio-documents-NOTICES.md](licenses/studio-documents-NOTICES.md). Offline narration uses separately licensed Piper and eSpeak NG components; their [GPL notices, exact sources and corresponding-source archive](licenses/TTS-SOURCES.md) are preserved with this distribution. These components are not relicensed under the application's own MIT license. Downloadable voice models retain their individual model-card licenses and are installed only on the user's request in the private application-data directory. Windows voices are supplied by Windows and are not redistributed here.

### Voice Center and platform components

The catalogue links to each publisher's credit, model card and terms. Free Bible Reader 0.4.3 distributes metadata and validation hashes. It contains no trained narration model. The seven optional [Romanian models by eduardem](https://huggingface.co/eduardem/piper-tts-romanian) including the [Liana project](https://huggingface.co/eduardem/piper-liana-romanian) carry [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The reader offers them for personal noncommercial listening after explicit consent. Dataset and base-model declarations apply to those particular components. Check the linked publisher terms before reuse of any model or generated material.

System voices remain with the operating system or the selected Android voice engine. Android native speech sources, modifications, notices and build instructions accompany the APKs in the [Android source companion](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/Free-Bible-Reader-0.4.3-android-speech-sources.zip). The [desktop source companion](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/Free-Bible-Reader-0.4.3-desktop-speech-sources.zip) covers the desktop Piper and eSpeak components. Linux packages include an additional `notices/` directory for packages used in the Ubuntu build. Windows packages carry the reference parser runtime, and other platforms can use the built-in reference resolver.

## Redistribution

Keep this document and the applicable files in `licenses/` with redistributed packages. Attribute the named dataset creators, retain their source links and indicate changes when distributing derived CC BY material. Consult the relevant upstream notices for the electronic TSK source layer and for translation-specific territorial terms. Third-party copyright holders retain their rights; no additional rights are asserted by FREE BIBLE READER.

## Scripture library in Free Bible Reader 0.4.3

The eighteen additional editions are public-domain texts distributed by eBible.org. Their individual download URLs, source text hashes and titles are recorded in `scriptures/sources.json`. The upstream archive notices accompany the compressed source files in `scriptures/sources/` in the source distribution. Each installed SQLite edition also contains its source, script, rights, and coverage information. The converter maps book codes and builds indexes. It preserves the source words, including original accents and trailing spaces.

The optional RomCor 2.1 module comes directly from CrossWire when the reader chooses Install. The original Cornilescu translation is credited to BFBS (1924), and the Romanian revision to SBIR (2010, 2014) with BFBS approval. Distribution permission for that module is specific to CrossWire. The installer, portable ZIP and public source snapshots contain no RomCor text. [CrossWire distribution record](https://www2.crosswire.org/sword/copyright/ModInfoCopyright.jsp?modName=RomCor)
