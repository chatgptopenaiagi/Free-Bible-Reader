# Rights-cleared successor engineering report

> Historical v0.4.2-rc.1 evidence. Use the [0.4.3 report](../BUILD-REPORT.md) and [current verification guide](VERIFICATION.md) for this release.

The source snapshot retains the offline reader, Windows speech engines, Android adapters, library manager, cross-reference tools, annotations and document export. The preservation checkpoint is `c32b677abfe60bf7d25c6505f825ca1a750ea6a2` on the local `regenesis/offline-reader` branch. Its tested recovery bundle is `DELIVERY/preservation-002/regenesis-c32b677-incremental.bundle` in the preserved workspace. The successor branch uses independent history to keep the excluded source blobs outside its ancestry.

## Reading library

The Complete package contains 21 editions in 12 languages, including the World English Bible, Berean Standard Bible, American Standard Version, Luther 1912 and Biblia Liberă. The last is a Romanian draft New Testament. KJV text and Afrikaans Ou Vertaling research content are excluded. RomCor SBIR 2014 remains a personal download supplied by CrossWire. The original Latin-script Cornilescu 1924 text is excluded. Historical screenshots and example verification payloads were omitted because they can reproduce Scripture outside the library databases. [Edition-by-edition inventory](TRANSLATIONS.md)

The source audit verified 582,977 native records, including 582,950 with text, across 1,242 edition/book entries and 22,126 chapters. It checked 4,772 chapter boundaries. Rebuilding the English database in a new file from only the 62,205 permitted WEB and BSB source records produced byte-identical SQLite bytes including its full-text index and free pages. The two graph databases retain 344,799 visual assertions and 730,514 aggregate assertions. The phrase database retains 63,663 BSB anchors. [Library manifest](library-manifest.json) · [Research asset pins](../data/research-release.json)

## Research and redistribution

The source verification stream and reader search index contain the permitted English source rows. The graphs use numerical coordinates. BSB phrase research retains its native text, offsets and provenance. Optional research downloads are pinned to this release’s data. A change of edition never supplies another edition’s words under the selected name. [Research provenance](../licenses/research-PROVENANCE.md) · [Component notices](../THIRD-PARTY-NOTICES.md)

## Package verification

The Windows installer and portable target x64 and are unsigned. The Android Complete APK is development-signed. Its engine and runtime sources accompany the release. Neural narration models and private Bible modules are installed separately. The engineering receipt and checksum manifest on the prerelease record the actual package hashes, test environments and results. [Release receipt and downloads](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.2-rc.1)
