**[Download Android Complete — 22 offline Bible editions](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/Free-Bible-Reader-0.4.0-android-complete-development.apk)** · [Android Standard — six editions](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/Free-Bible-Reader-0.4.0-android-standard-development.apk) · [Python offline distribution](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/Free-Bible-Reader-0.4.0-python-offline.zip)

Free Bible Reader lets you read, search and compare Scripture locally. This public testing prerelease distributes the previously verified **0.4.0** candidate binaries. The GitHub tag is **v0.4.0-beta.1**. The package filenames and internal versions preserve the tested builds.

| Android package | Bundled library | APK download size |
|---|---|---:|
| Complete | 22 editions in 12 Scripture languages | 156,394,584 bytes (149.15 MiB) |
| Standard | Six editions in three Scripture languages | 70,757,391 bytes (67.48 MiB) |

Choose an edition, book and chapter, or search for a word in the selected translation. You can compare parallel translations, create notes and bookmarks, use reading history, resume at your last position, adjust text size, and switch between light and dark themes. The Romanian interface and the Scripture translation are selected separately.

The Complete library contains **614,052 readable verse records** across 1,308 edition-book entries and 23,315 edition-chapters. Twelve editions have complete coverage and ten have partial coverage. Latin-script **Dumitru Cornilescu** is an optional direct-publisher download. Installing it brings Complete to **23 editions and 645,154 readable verses**. It then supports offline reading and search. [Browse the edition catalog](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/LIBRARY-MANIFEST.json).

### Installing on a phone

Download the APK from **Assets**, compare its SHA256 with the published checksum, then open it in Android's normal installer. Both variants require Android 8.0 or later and include arm64-v8a and x86_64 libraries. The APKs use a **development signing certificate** for public testing. They are **not production-signed Google Play releases**. An in-place update needs a compatible signing identity. Export or back up personal data before an incompatible installation or removal. A future production-signed release may need a separate install or migration.

**PHYSICAL ANDROID DEVICE: NOT TESTED.** Both release APKs installed and started on an x86_64 emulator. A matching WebView test build exercised Romanian reading, multilingual search, parallel comparison and accessibility checks. Notes, bookmarks, reading history and last position survived an in-place reinstall. Cornilescu reading and search worked in airplane mode. The installation guide includes a Vivo phone test sequence. [Installation and testing guide](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/INSTALL-BETA-1.md).

### Instalare în română

Descarcă **Android Complete** pentru toate cele 22 de ediții sau **Android Standard** pentru șase. Deschide APK-ul din **Descărcări** și păstrează Play Protect activat. Alege **Română**, selectează **Biblia Liberă** și citește **Ioan 3:16**. Pentru Cornilescu, instalează modulul opțional din bibliotecă în timp ce ai internet. Apoi activează modul avion, oprește Wi-Fi și caută **Dumnezeu**.

### Python and Windows

The Python offline ZIP contains a pure-Python core wheel and a separate complete-library wheel. Extract it and run:

```sh
python -m pip install --no-index --find-links . free-bible-reader==0.4.0 free-bible-reader-library==0.4.0
fbr catalog
fbr search Dumnezeu --edition ronbl --limit 3
```

Both wheels passed clean offline installations on Python 3.11 and 3.13 on Windows x64. The core source distribution also built and installed offline. Windows desktop installers and portable ZIPs remain available in the [stable v0.3.3 release](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.3.3).

### Emulator screenshots

![Romanian Scripture reading on the Android emulator](https://raw.githubusercontent.com/chatgptopenaiagi/Free-Bible-Reader/b31331babee387303b7b6cd39171267fb0ca2ad9/screenshots/v0.4.0/romanian-reading.png)

![Parallel Scripture comparison on the Android emulator](https://raw.githubusercontent.com/chatgptopenaiagi/Free-Bible-Reader/b31331babee387303b7b6cd39171267fb0ca2ad9/screenshots/v0.4.0/parallel.png)

[Package manifest](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/PACKAGE-MANIFEST.json) · [Test report](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/TEST-REPORT.json) · [SHA256 checksums](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/SHA256SUMS.txt) · [Tested source](https://github.com/chatgptopenaiagi/Free-Bible-Reader/tree/b31331babee387303b7b6cd39171267fb0ca2ad9)
