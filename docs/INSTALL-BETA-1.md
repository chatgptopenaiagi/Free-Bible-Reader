# Install and test Free Bible Reader 0.4.0 Beta 1

[Download Android Complete](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/Free-Bible-Reader-0.4.0-android-complete-development.apk) · [Download Android Standard](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/Free-Bible-Reader-0.4.0-android-standard-development.apk) · [Download the Python offline kit](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/Free-Bible-Reader-0.4.0-python-offline.zip)

The GitHub prerelease tag is `v0.4.0-beta.1`. The tested APKs, wheels and source distribution carry the internal version `0.4.0`. Windows desktop users can continue to download the existing [stable v0.3.3 release](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.3.3).

## Test on an Android phone

1. Open the [Beta 1 release page](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.0-beta.1) on the phone and expand **Assets**. Choose **Complete** for all 22 bundled editions (156,394,584 bytes), or **Standard** for six editions (70,757,391 bytes). Both include ordinary offline reading and search. Android 8.0 (API 26) or later and an arm64-v8a or x86_64 environment are required. On a Vivo phone, check the device's Android version and architecture.
2. Download the APK. For a checksum check on a computer, download **SHA256SUMS.txt** from the same release. The command below prints the Complete APK's SHA256. Compare the entire value against the line for that filename. Android's installation interface verifies the APK signature.
3. Before replacing or removing a reader installation, export or back up personal notes, bookmarks, and any private library data you need to keep. Complete and Standard use separate application IDs and personal profiles. An in-place Android update requires a compatible signing identity. A future production-signed build may require a separate installation or data migration.
4. Open the downloaded APK from **Downloads** and follow Android's normal package installer. If prompted, review the permission for the specific app opening the download. Keep Play Protect and other security protections enabled. These development-signed packages are public test builds outside Google Play. **PHYSICAL ANDROID DEVICE: NOT TESTED.**
5. Start the reader. Choose **Română** in the header for the Romanian interface. Use the Bible text language and edition selectors to choose **Biblia Liberă**, then **Ioan**, chapter **3**, verse **16**. Biblia Liberă is a draft Romanian New Testament. Tap the verse number and choose the comparison action to read it alongside another edition.
6. To add Latin-script **Dumitru Cornilescu**, keep a connection, open the Scripture library tools, select the Cornilescu installation action and wait for it to finish. The reader obtains the module from its publisher and verifies it before local installation. It is an optional download.
7. Select Cornilescu and open Genesis 1. Enable airplane mode, ensure Wi-Fi is off, reopen the reader, and search for **Dumnezeu**. Check a previously saved note or bookmark. Restore the phone's normal connection when finished.

```powershell
Get-FileHash -Algorithm SHA256 .\Free-Bible-Reader-0.4.0-android-complete-development.apk
```

## Instalare pe Android

Deschide [pagina versiunii beta](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.0-beta.1) și alege **Android Complete** pentru cele 22 de ediții sau **Android Standard** pentru cele șase ediții. Verifică suma SHA256 dacă poți. Salvează datele personale înainte de a înlocui sau dezinstala o versiune veche. Deschide APK-ul din **Descărcări** și urmează pașii afișați de Android. Păstrează Play Protect activat.

În aplicație, alege **Română**, selectează **Biblia Liberă** și deschide **Ioan 3:16**. Pentru traducerea **Dumitru Cornilescu**, folosește opțiunea de instalare din bibliotecă în timp ce ai internet. După instalare, activează modul avion, verifică dacă Wi-Fi este oprit, deschide **Geneza 1** și caută **Dumnezeu**. APK-urile au o semnătură de dezvoltare. Testarea pe un telefon fizic rămâne de făcut.

## Install the Python engine and complete library offline

Extract the offline ZIP. It contains the two wheels and installation instructions. Activate a virtual environment and run the following command **from the extracted directory**. The clean-install acceptance covered Python 3.11 and 3.13 on Windows x64. Both wheels have the `py3-none-any` tag.

```powershell
python -m pip install --no-index --find-links . free-bible-reader==0.4.0 free-bible-reader-library==0.4.0
```

The catalog lists the editions in the installed library. Selecting an edition also returns its books. Reader output is JSON and preserves the edition's native coordinates and original text.

```powershell
fbr catalog
fbr catalog --edition ronbl
fbr read "John 3:16" --edition kjv
fbr search Dumnezeu --edition ronbl --limit 3
fbr compare John 3 ronbl kjv
# PowerShell 7
fbr read --edition ronbl --book John --chapter 3 | Set-Content -Encoding utf8 john-3.json
```

```python
from free_bible_reader import services

chapter = services.chapter("ronbl", "John", 3)
print(chapter["records"][15]["original_text"])
```

The core wheel supplies the engine, CLI and Python API. The library wheel supplies the complete bundled data. The separate `.tar.gz` is the core source distribution. For offline installation without build dependencies, use the wheels.

## Library coverage and test evidence

Complete contains 12 Scripture languages, 1,308 edition-book entries, 23,315 edition-chapters and 614,052 readable verse records. Twelve editions are classified complete and ten partial according to their source coverage. Counts add books and chapters separately for each edition. With Cornilescu installed, Complete has 23 editions, 1,374 edition-book entries, 24,504 edition-chapters and 645,154 readable verse records.

[Edition catalog](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/LIBRARY-MANIFEST.json) · [Package identities and signing fingerprints](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/PACKAGE-MANIFEST.json) · [Test summary](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/TEST-REPORT.json) · [SHA256 checksums](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.1/SHA256SUMS.txt)
