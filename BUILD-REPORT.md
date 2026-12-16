# Free Bible Reader 0.4.3 · Build and acceptance report

**Multilingual Voice and Scripture Search Edition** · FBR-007 · 16 December 2026

[Release and downloads](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.3) · [SHA-256 manifest](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/SHA256SUMS.txt) · [Verification guide](docs/VERIFICATION.md) · [Voice compatibility](VOICE-COMPATIBILITY.md) · [Search results and timings](SEARCH-ENGINE-VERIFICATION.md)

## Provenance

The executable source is [af5c9cb](https://github.com/chatgptopenaiagi/Free-Bible-Reader/commit/af5c9cb19683dccc6f14540838ae35ec3c3bfc3f). The [hosted Windows run](https://github.com/chatgptopenaiagi/Free-Bible-Reader/actions/runs/49739160442) built, installed, upgraded and tested the installer and portable application retained for this release. The [release tag](https://github.com/chatgptopenaiagi/Free-Bible-Reader/tree/v0.4.3) also includes the manuals, screenshots, release packaging, independent counting and device acceptance scripts. The packaging check permits only these supporting changes after the application build.

The default development history at inspection was `36b4768`. The inspected voice and multiplatform branches, tags v0.3.1-beta.1 and v0.3.3, both v0.4.0 betas and the independent [v0.4.2-rc.1 release](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.2-rc.1) differed in app versions and Scripture payloads. The release branch starts from the rights-cleared successor at [c26f34d](https://github.com/chatgptopenaiagi/Free-Bible-Reader/commit/c26f34db7d68d47c81cfb75c12896f6a23c61e8c) plus its CrossWire guide update. It retains the desktop reader, multi-format import, comparison, research graphs, study tools, Android playback and personal installation paths.

## What users encountered

- The earlier reader put voice filtering inside Audio. The initially selected edition, available provider and downloaded voice were separate states. A normal installation shipped no trained voice, and a visible model filename could outlive its runtime setup. Voice Center now has a permanent entry point, country and language aliases, installation status, editable preview, repair, storage reporting and per-language settings.
- Startup previously waited for voice discovery. A missing or blocked provider could delay search. Concurrent discovery also let a busy eSpeak probe hide an available provider. The release starts reading and searching independently, serializes discovery and covers parallel and failed initialization in regression tests.
- Android system and model catalogues supplied different quality formats. Mixed sorting exposed a runtime error. Larger Romanian voices also exceeded the old synthesis window under ARM translation. Sorting handles both formats, the runtime bounds each utterance and allows more time for loading. Android retains language preferences across WebView restarts.
- Earlier search paths varied by view and had limited phrase, result navigation and listening support. The shared engine now checks original records under a selectable spelling policy, counts occurrences separately, preserves result context and links playback to the active card. The search engine runs without speech, an external database, an account or a network.

## Distribution

| File type | Platform and version | Verification |
| --- | --- | --- |
| Setup EXE and portable ZIP | Windows x64, 0.4.3 | Hosted CPython 3.14.11, PyInstaller 6.22.3, Node 26.12.1, Inno Setup 7.1.1. Same executable digest. Both unsigned. |
| Universal APK | Android 8+ · 0.4.3 (405) | ARM64 and x86_64. Instrumented x86_64 phone and tablet. |
| ARM64 APK | Android 8+ · 0.4.3 (405) | ARM64 only. Installed with the ARM64 native directory selected under Android native translation. |
| Linux tar.gz | x86_64, 0.4.3 | Extracted and launched under Ubuntu 24.04.5 LTS, CPython 3.12.3 build, Xvfb and Chromium 160.0.8195.19. |
| Python wheel | 0.4.3 · py3-none-any | Installed outside the repository. All 11 checks passed on Windows and all 11 on Ubuntu. Voice engines have platform dependencies. |
| Source and documentation | v0.4.3 | Tracked files only. The source verifier compares each file with its Git blob. The documentation includes the three reports, notices, provenance and real screenshots. |
| Speech source companions | Android and desktop | Model-free source and applicable notices for the distributed speech software. Retain the matching companions when redistributing. |
| Complete ZIP | All of the above | Includes each standalone package, the three reports and an internal checksum list. The public checksum list covers the complete ZIP as well. |

The old Windows installer reports the preceding desktop version 0.3.5. The previous Android APK reports 0.4.2-rc.1 (404). Current public versions agree at 0.4.3. Android versionCode 405 is an integer used for upgrades. The Android package identity remains `com.freebiblereader.complete.regenesis`.

## Acceptance evidence

### Automated and graphical

- Final local suites passed 156 Python tests, 47 Node tests, 15 translation checks, 25 installer guard checks and 8 build-input checks. Installer guard fixtures exercise protective logic separately from the real installer run.
- The released Windows executable served the app to Edge. Separate suites passed 24 general acceptance checks, 55 reading checks, 4 blocked or unavailable speech checks, 114 responsive checks, 8 startup recovery checks, 13 initialization checks and 16 audio checks. The original reading and library flows also passed, including XML import, comparison, German and Romanian relaunch and different canons. These are separate suites with overlapping coverage.
- During development, the library and export suites exercised permitted documents and the personal-edition restrictions. Private Cornilescu text remained readable and listenable locally. Copy, share, print, document export, reusable audio and persistent search indexing were checked separately from local listening. The mixed-language playlist exercised saved preferences and explicit handling of unsupported speech.
- [Windows and Android screenshots](docs/VERIFICATION.md#evidence-and-boundaries) come from actual packaged-app sessions. The guides include the reader, voice catalogue, highlighted results and concordance.

### Windows upgrade and playback

The hosted runner installed the previous public setup EXE, imported a private test edition, saved a bookmark, highlight, Unicode note, verse, reading position and eSpeak selection, then ran the new production setup over it. The runner compared 2,836 bundled files, relaunched the installed executable and confirmed the preserved profile, folded search and playback. The portable ZIP was downloaded from the same run and all 2,902 members were verified and extracted. A separate local upgrade from the previous portable reader preserved the selected Mihai model checksum, private edition and annotations.

On a fresh profile the user-facing preview installed Mihai with confirmation. Country, language, name, locale and technical ID searches worked. A second launch retained Romanian, Biblia Liberă, the selected voice, favorite, chapter pause and bookmark. The exact phrase returned 64 verses and 65 occurrences. Pause, resume, stop, next, previous, paging, scroll restoration, saved searches and concordance passed. All 64 passages played in sequence after restart. Requests stayed local. Both native launcher shutdowns returned exit code 0.

### Android

The build used SDK 36, Build Tools 36.0.0, NDK 30.0.16248370, CMake 4.1.2, JDK 21 and Gradle 9.3.1. The native source companion reproduced the complete `libpiper_jni.so` bytes for both ABIs. The APKs passed v2 signature verification using the previous release’s **Android Debug development certificate**. Its SHA-256 fingerprint is `2e175d874730171e04338960e535f7a9fb7471c0890360124ed1aefa5af945b3`.

- The upgrade test installed public version 404 into a dedicated API 37 phone emulator. It installed the personal Cornilescu module through CrossWire, paused and resumed a voice transfer, installed Mihai and Thorsten and saved reading state. The final universal APK upgraded it directly in airplane mode. The original installation timestamp stayed unchanged. The test reopened the personal edition, checked bookmarks and highlights, restored reading position and continued from Psalm 117 to Psalm 118 in Romanian and German.
- The phone and API 36 tablet exercised the Romanian voice filter, preview, offline search, jumping to the text, returning to the result, playback controls and rendering. The tablet checked removal, rebuilding and verification of the full derived index. Separate tests exercised the Android file picker, media-session commands, rotation and continued playback while locked.
- In a separate [full-list run](android/tests/release/complete-results.js) after the direct upgrade, the universal APK played all 64 Romanian passages with Mihai in airplane mode, including both page changes. Every active result card matched the corresponding Windows reference, from Matthew 6:33 through 2 Thessalonians 1:5. The Android emulator took 544.446 seconds and Windows took 376.740 seconds at requested speed 2, including synthesis and playback.
- The ARM64 APK ran in an x86_64 emulator with native translation. All eight Romanian model variants emitted nonzero PCM and completed native playback offline. These checks do not establish physical ARM64 timing or speaker sound.

### Linux, data and rights

The isolated Linux run imported a local verified Mihai pair, opened the native window and exercised the reader in Chromium with the external network disconnected. Both first run and restart found all 21 editions and played the Romanian result. The public library contains 582,977 native records across 12 language identifiers. The [independent count check](tools/verify_search_counts.py) agreed on 16 complete-library queries. Read-only database fingerprints stayed unchanged.

[Distribution verification](tools/verify_distribution.py) checks database digests, nested archives, unsafe paths and the small allowlist of pronunciation helpers and ONNX Runtime examples. The package audit inspected 3,076 Windows entries, 1,303 universal APK entries, 1,232 ARM64 APK entries, 2,006 Linux entries and 263 wheel entries, including nested files. The source and packages retain [the 21 permitted editions](docs/TRANSLATIONS.md). Previously excluded KJV, Afrikaans Ou Vertaling, personal Cornilescu data, trained narration voices, private profiles and signing keys were excluded.

## Reproduction and limits

[Build the applications](docs/DEVELOPMENT.md) · [Build native Android speech](docs/ANDROID-BUILD.md) · [Assemble and audit packages](tools/package_release.py) · [Independently verify downloaded assets](tools/verify_release_downloads.py)

Run the application under the same OS account and browser profile after an upgrade. Clearing site data, clearing Android app storage or uninstalling can erase preferences or personal material. See [troubleshooting](docs/TROUBLESHOOTING.md).

No physical Vivo or other physical ARM64 device was connected. Acoustic quality, physical headset switching, Bluetooth routing, vendor battery policies, extreme memory pressure and third-party system voice availability need separate real-device checks. Windows files have no Authenticode signature. Android development signing preserves this update path but is unsuitable as a general production signing policy. Linux coverage is limited to the recorded environment. The test results make no claim of human pronunciation review or validation of every installed personal text.
