# Translation catalog

The v0.4.3 packages carry the Complete library of 21 editions in 12 languages. Older Standard packages contain five. Open **Bible library** to see the editions available on your device and install the 2014 Cornilescu revision directly from CrossWire. The distributed editions contain 582,977 native records, including 27 empty text records. The table counts 582,950 nonempty records. A source range counts once. [Coverage and missing locators](library-manifest.json) · [Per-edition licences, sources and verification hashes](../scriptures/android-packs.json)

## Search and listening rights

The 21 distributed editions support local search and optional private indexes. Results keep the original spelling, edition, native verse labels and source attribution. Empty text records are skipped. The older URLs below identify the unchanged individual data packs used by the build. They are optional when installing v0.4.3.

RomCor stays in the user's own library. The reader searches it directly, keeps playback local and blocks excerpt copying, sharing, printing, file export and permanent audiobook creation. A saved query stores search terms and filters. An annotation stays on the device. Privately imported texts retain their own export setting. Users remain responsible for rights to the material they import.

## Rights for the 21 bundled editions

| Editions | Distribution basis |
| --- | --- |
| WEB Protestant | eBible.org dedicates the text to the public domain and reserves the World English Bible trademark. The edition name identifies its unchanged text. [Publisher terms](https://ebible.org/engwebp/copyright.htm) |
| BSB, CrossReferences source edition | The Berean publisher dedicated its text to the public domain under CC0. [Publisher terms](https://berean.bible/terms.htm) |
| Biblia Liberă | eBible.org identifies the Romanian draft New Testament as public domain. [Publisher terms](https://ebible.org/ronbl/copyright.htm) |
| All 18 other editions listed below | Each pinned eBible archive declares its own text public domain. The original archive notices and source fingerprints are included in the repository. [Edition-by-edition source register](../scriptures/sources.json) · [Archived publisher notices](../scriptures/sources/) |

### CrossWire module provenance

None of the 21 bundled editions has a documented CrossWire SWORD module as its source. The build uses eBible verse-per-line files for WEB, Biblia Liberă and the 18 editions in the source register. Its BSB text comes from the pinned CrossReferences.org dataset. Some publisher records leave earlier transcription history unspecified. [Bundled source notices](../THIRD-PARTY-NOTICES.md) · [Source register](../scriptures/sources.json)

For example, the bundled French Darby text and CrossWire’s `FreJND` both credit revision 2.0 from Bibles et Publications Chrétiennes. The reader uses eBible’s public-domain text. CrossWire supplies its own module with Strong’s numbers. [eBible edition and rights](https://ebible.org/frajnd/copyright.htm) · [CrossWire module record](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=FreJND)

| SWORD module | CrossWire distribution license | Copyright holders | Availability in Free Bible Reader |
| --- | --- | --- | --- |
| `RomCor` 2.1, Dumitru Cornilescu, SBIR 2014 revision | Copyrighted. Distribution permitted to CrossWire Bible Society | British and Foreign Bible Society (1924 text). Interconfessional Bible Society of Romania (2010 and 2014 revision), with BFBS approval. | Personal download directly from CrossWire. The packages exclude the full text. [Module record and terms](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=RomCor) · [Installation instructions](../README.md#install-additional-modules-from-crosswire) |

## Installed translations

Complete describes source coverage at the checked book, chapter and locator level. Partial includes limited collections, empty source positions and numbering gaps. Some gaps reflect editorial versification.

| Translation | Language / script | Canon or scope | Books | Chapters | Verses | Coverage | Distribution | Android Standard |
| --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| [World English Bible (Protestant Edition)](https://ebible.org/Scriptures/engwebp_vpl.zip) | en / Latn | OT39+NT27 | 66 | 1,189 | 31,098 | partial | standard | Bundled |
| [Berean Standard Bible — CrossReferences source edition](https://github.com/CrossReferences-org/bible-cross-references/tree/a80ab3d8bcc4ed53c86bae2e2a5ef183b9316653) | en / Latn | OT39+NT27 | 66 | 1,189 | 31,086 | partial | standard | Bundled |
| [Biblia Liberă — Noul Testament (schiță)](https://ebible.org/details.php?id=ronbl) | ro / Latn | New Testament | 27 | 260 | 7,952 | partial | standard | Bundled |
| [Bible Kralická 1613](https://ebible.org/Scriptures/ces1613_vpl.zip) | cs / Latn | OT39+NT27 | 66 | 1,189 | 31,172 | complete | extended | [SQLite · 11.57 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-ces1613.sqlite) |
| [Darby Unrevidierte Elberfelder](https://ebible.org/Scriptures/deuelo_vpl.zip) | de / Latn | OT39+NT27 | 66 | 1,189 | 31,102 | complete | extended | [SQLite · 12.10 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-deuelo.sqlite) |
| [Textbibel von Kautzsch und Weizsäcker](https://ebible.org/Scriptures/deutkw_vpl.zip) | de / Latn | OT39+NT27 | 66 | 1,189 | 31,157 | complete | extended | [SQLite · 12.63 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-deutkw.sqlite) |
| [American Standard Version (1901)](https://ebible.org/Scriptures/eng-asv_vpl.zip) | en / Latn | OT39+NT27 | 66 | 1,189 | 31,086 | partial | extended | [SQLite · 11.47 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-eng-asv.sqlite) |
| [Bible J.N. Darby](https://ebible.org/Scriptures/frajnd_vpl.zip) | fr / Latn | OT39+NT27 | 66 | 1,189 | 31,167 | partial | extended | [SQLite · 12.58 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-frajnd.sqlite) |
| [Louis Segond 1910](https://ebible.org/Scriptures/fraLSG_vpl.zip) | fr / Latn | OT39+NT27 | 66 | 1,189 | 31,170 | complete | extended | [SQLite · 12.19 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-fraLSG.sqlite) |
| [Η Καινή Διαθήκη · Tischendorf](https://ebible.org/Scriptures/grc-tisch_vpl.zip) | grc / Grek | New Testament | 27 | 260 | 7,939 | partial | extended | [SQLite · 3.74 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-grc-tisch.sqlite) |
| [μετάφραση των εβδομήκοντα](https://ebible.org/Scriptures/grcbrent_vpl.zip) | grc / Grek | Septuagint | 52 | 1,103 | 28,597 | partial | extended | [SQLite · 14.77 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-grcbrent.sqlite) |
| [Η Καινή Διαθήκη · Textus Receptus](https://ebible.org/Scriptures/grctr_vpl.zip) | grc / Grek | New Testament | 27 | 260 | 7,957 | partial | extended | [SQLite · 3.68 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-grctr.sqlite) |
| [כתבי הקודש](https://ebible.org/Scriptures/hbo_vpl.zip) | hbo / Hebr | Hebrew Bible | 39 | 929 | 23,213 | partial | extended | [SQLite · 10.99 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-hbo.sqlite) |
| [Diodati Bibbia 1885](https://ebible.org/Scriptures/ita1885_vpl.zip) | it / Latn | OT39+NT27 | 66 | 1,189 | 31,095 | complete | extended | [SQLite · 12.32 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-ita1885.sqlite) |
| [Riveduta Bibbia 1927](https://ebible.org/Scriptures/ita1927_vpl.zip) | it / Latn | OT39+NT27 | 66 | 1,189 | 31,102 | complete | extended | [SQLite · 12.66 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-ita1927.sqlite) |
| [Bibbia Vulgata Clementina na 1598](https://ebible.org/Scriptures/latVUC_vpl.zip) | la / Latn | Catholic | 73 | 1,334 | 35,809 | complete | extended | [SQLite · 12.22 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-latVUC.sqlite) |
| [Синодальный перевод](https://ebible.org/Scriptures/russyn_vpl.zip) | ru / Cyrl | OT39+NT27 | 66 | 1,189 | 31,169 | complete | extended | [SQLite · 13.63 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-russyn.sqlite) |
| [Santa Biblia — Reina Valera 1909](https://ebible.org/Scriptures/spaRV1909_vpl.zip) | es / Latn | OT39+NT27 | 66 | 1,189 | 31,084 | partial | extended | [SQLite · 11.94 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-spaRV1909.sqlite) |
| [Біблія в пер. П.Куліша та І.Пулюя, 1905](https://ebible.org/Scriptures/ukr1871_vpl.zip) | uk / Cyrl | OT39+NT27 | 66 | 1,189 | 31,082 | complete | extended | [SQLite · 14.16 MiB](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/bible-ukr1871.sqlite) |
| [Lutherbibel 1912](https://ebible.org/Scriptures/deu1912_vpl.zip) | de / Latn | OT39+NT27 | 66 | 1,189 | 31,102 | complete | standard | Bundled |
| [Douay-Rheims 1899](https://ebible.org/Scriptures/engDRA_vpl.zip) | en / Latn | Catholic | 73 | 1,334 | 35,811 | complete | standard | Bundled |

## Editions excluded from distribution

The predecessor included the complete King James Version in its reader, sources and research data. The successor removes its text from all three. Numerical KJV66 book, chapter and verse coordinates remain available for the two reference graphs. WEB, BSB and ASV are separately named English reading editions. [Cambridge territorial notice](https://www.cambridge.org/sites/default/files/media/documents/Sample%20Text%20Pages.pdf)

The Afrikaans Ou Vertaling was present in the predecessor’s Windows research database. The Bible Society of South Africa requires permission to publish a complete digital edition. Its text, fragments and phrase anchors are excluded. [Publisher policy](https://biblesociety.co.za/wp-content/uploads/2024/06/2022_Copyright_Policy.pdf)

The personal RomCor installation disables passage export and reusable audiobook creation. The original Latin-script Cornilescu 1924 edition also remains unbundled. [RomCor distribution terms](https://www2.crosswire.org/sword/copyright/ModInfoCopyright.jsp?modName=RomCor)

## Source selection and reproduction

The release uses eBible VPL XML for its native book codes, explicit numbering, per-edition rights statements and publisher archives. Midvash offers JSON and SQLite with per-edition provenance. The thiagobodruk Bible repository provides JSON/XML, m0ty distributes JSON packages, and open-bible is an offline web reader. CrossWire supplies modules with independent distribution terms. [eBible](https://ebible.org/Scriptures/) · [Midvash](https://github.com/midvash/bible-data) · [Bible](https://github.com/thiagobodruk/bible) · [bible-io-json](https://github.com/m0ty/bible-io-json) · [open-bible](https://github.com/thiagobodruk/open-bible) · [CrossWire](https://www.crosswire.org/sword/)

Run `python tools/build_scripture_library.py` to rebuild the 18 additional SQLite packs offline from pinned XML. Add `--archive-cache build/input-archives --download` to verify publisher downloads against the recorded archive and XML hashes. Use `python tools/verify_scripture_library.py --output build/library-manifest.json` to repeat the source, database and navigation audit.
