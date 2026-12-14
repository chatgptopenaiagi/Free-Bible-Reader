# Free Bible Reader

Read, search and listen offline on Windows and Android. The Complete library includes 21 editions in 12 languages. Luther 1912, the American Standard Version, the World English Bible and Biblia Liberă are installed with the app. Biblia Liberă is a Romanian draft New Testament. For the full modern-script Romanian Cornilescu revision, choose its personal installation option. CrossWire supplies that module directly. [Translations and rights](docs/TRANSLATIONS.md)

## Install

Choose the Windows x64 installer, Windows portable ZIP, or Android Complete APK. The Windows builds are unsigned. The Android APK uses a development certificate and supports ARM64 and x86_64 on Android 8 or later. Compare the downloaded file with the SHA-256 manifest on the release page. [Rights-cleared prerelease](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.2-rc.1) · [Windows guide](docs/INSTALLATION.md) · [Android guide](docs/INSTALL-ANDROID.md)

### Install additional modules from CrossWire

Cornilescu SBIR 2014 is a personal download. Free Bible Reader does not bundle it. Check each module’s license before installing it and follow its terms. [CrossWire SWORD module library](https://www.crosswire.org/sword/modules/) · [Bible texts](https://www.crosswire.org/sword/modules/ModDisp.jsp?modType=Bibles)

- **Romanian modules.** Look for `RomCor` in the Romanian list, or filter by **Romanian** (`ro`) in your SWORD reader’s Install Manager. [Cornilescu SBIR 2014 (RomCor 2.1) and license](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=RomCor) · [Romanian Bible texts](https://www.crosswire.org/sword/modules/ModDisp.jsp?modType=Bibles#lang_ro)
- **In Free Bible Reader.** While online, choose **Install Cornilescu · SBIR 2014 from CrossWire**. After installation, choose **Read Cornilescu · SBIR 2014** to read offline. For other editions, use **Import Bible** with a file you have permission to import, such as OSIS XML or USFM. The importer does not open arbitrary SWORD module ZIPs.
- **In a SWORD reader.** Use the Install Manager in Xiphos, AndBible, BibleTime or Ezra. Select CrossWire, choose a Romanian or German edition, and install it. For manual installation, extract the module ZIP into that reader’s SWORD module directory, preserving the `mods.d` and `modules` folders, then restart that reader. [CrossWire installation guide](https://www.crosswire.org/sword/modules/moduleinstall.jsp)

## Read and listen

Select an edition, then choose a book, chapter and verse. Search accepts Romanian and German diacritics and their unaccented equivalents. Bookmarks, highlights, notes and reading positions stay in your profile. Use **Compare** to open translations alongside one another, or export permitted passages as TXT, Markdown, PDF or DOCX.

Choose an installed voice in **Audio → Voice Manager**. Windows includes eSpeak NG. Piper voices are available for individual installation. Android also supports voices supplied by its system speech service. Once the chosen text and voice are installed, continuous reading, verse highlighting and resume work locally. [Audio guide](docs/AUDIO-GUIDE.md)

## Sources and development

The library manager checks file sizes and hashes. The import centre accepts supported SQLite, USFM, XML/OSIS, JSON and delimited files. The research workspace provides two coordinate-based cross-reference graphs and phrase evidence from the Berean Standard Bible. Profiles, personal imports and downloaded voice models are kept outside the application.

[Library and imports](docs/LIBRARY-GUIDE.md) · [Build guide](docs/DEVELOPMENT.md) · [Engineering report](docs/REGENESIS.md) · [Third-party notices](THIRD-PARTY-NOTICES.md)
