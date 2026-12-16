# Platform support · 0.4.3

All reader builds share 21 bundled editions, local Scripture Search, the concordance, Voice Center, personal imports and the same edition-specific export rules.

| Build | How to run | Voices | Scope of verification |
| --- | --- | --- | --- |
| [Windows x64](INSTALLATION.md) | Installer or extracted portable folder | Included eSpeak NG, compatible Windows voices and optional Piper | Windows x64, native launcher and Edge |
| [Android](INSTALL-ANDROID.md) | Universal or ARM64 APK on Android 8+ | Android system voices and optional Piper | Android 16 and 17 emulators, ARM64 with native translation |
| [Linux x86_64](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/Free-Bible-Reader-0.4.3-linux-x86_64.tar.gz) | Extract the whole archive and launch **FreeBibleReader** inside the folder | Optional Piper, including a verified local pair | Ubuntu 24.04 x86_64 graphical environment and Chromium |
| [Python](../PYTHON-PACKAGE.md) | Wheel, Python 3.11+ | Optional speech extra and a separate model | Windows and Ubuntu, outside the source checkout |

## Linux

**Română** · Descarcă arhiva Linux și verifică [suma SHA-256](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/SHA256SUMS.txt). Extrage dosarul complet pe un sistem de fișiere Linux. Deschide fișierul executabil **FreeBibleReader**. Lasă fereastra mică deschisă. Alege **Română**, apoi **Centrul vocilor** pentru a instala sau importa vocea.

**English** · Check the [SHA-256](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/SHA256SUMS.txt) and extract the complete folder onto a Linux filesystem that preserves executable permissions and symbolic links. Open the **FreeBibleReader** executable and keep its small launcher window open. The interface uses your local browser. Use **Voice Center** to add a model. Protect the local profile at `~/.local/share/FreeBibleReader` and the browser’s local data during upgrades.

**Deutsch** · Prüfe die [SHA-256-Prüfsumme](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/SHA256SUMS.txt). Entpacke den vollständigen Ordner auf einem Linux-Dateisystem, das Ausführungsrechte und symbolische Links erhält. Starte **FreeBibleReader** und lass das kleine Fenster geöffnet. Öffne das **Stimmenzentrum**, um eine Stimme hinzuzufügen.

The Linux build requires a graphical desktop with a browser. Testing used Ubuntu 24.04 with X11 through Xvfb. Other Linux distributions, older C libraries and Wayland-only sessions were not verified. Desktop builds include the two cross-reference graphs and BSB phrase-research data. The separate search engine does not require these research tools.

[Release checks](VERIFICATION.md) · [Components and notices](../THIRD-PARTY-NOTICES.md)
