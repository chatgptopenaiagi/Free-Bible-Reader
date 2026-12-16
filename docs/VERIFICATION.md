# Verificare · Verification · Prüfung

[Română](#română) · [English](#english) · [Deutsch](#deutsch) · [SHA256SUMS.txt](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/SHA256SUMS.txt) · [v0.4.3](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.3)

## Română

1. Descarcă pachetul potrivit și lista **SHA256SUMS.txt** din aceeași versiune. Într-un utilitar local de verificare a fișierelor, alege SHA-256. Compară toate cele 64 de caractere cu rândul care are exact numele fișierului. Dacă diferă, nu deschide fișierul. Descarcă-l din nou de pe pagina proiectului.
2. Fișierele Windows nu sunt semnate digital. Ambele APK-uri folosesc certificatul Android de dezvoltare al versiunii anterioare. Păstrează aplicația instalată și datele ei dacă telefonul refuză actualizarea.
3. Alege **Română**, apoi **Biblia Liberă**. Caută **Romania** în **Centrul vocilor**. Alege **Mihai**, ascultă mostra și setează vocea implicită. Caută **Imparatia lui Dumnezeu** în bara principală. Verifică primul rezultat, Matei 6:33. Salvează un semn de carte și apasă **Ascultă toate rezultatele**.
4. După instalarea vocii, închide aplicația, deconectează internetul și deschide-o din nou. Verifică vocea, traducerea, semnul de carte și reluarea lecturii. Pentru acest text, căutarea expresiei fără diacritice găsește 64 de versete și 65 de apariții. Ascultă [propozițiile de probă](ROMANIAN-VOICES.md#listening-checklist) pentru a evalua pronunția.

## English

1. Download your file and **SHA256SUMS.txt** from the same release. Use a local file checksum utility and select SHA-256. Match all 64 characters against the line for the exact filename. If they differ, discard the download and fetch it again from the project page. The manifest checks file integrity. It is not a publisher signature.
2. Windows binaries are unsigned. The two APKs share the previous rights-cleared release’s development certificate. If Android refuses an upgrade, keep the old installation and personal data intact.
3. Choose **Biblia Liberă**. In **Voice Center** search for **Romania**, then **Mihai**. Play the sample and set it as default. Search for **Imparatia lui Dumnezeu** in the top bar. Check Matthew 6:33, bookmark it and choose **Listen to all results**.
4. After the voice finishes installing, close the app and reopen it offline using the same account and browser profile. Confirm the voice, edition, bookmark and continued playback. The phrase with accents ignored should yield 64 verses and 65 occurrences. Evaluate the pronunciation yourself with the [listening checklist](ROMANIAN-VOICES.md#listening-checklist).

## Deutsch

1. Lade das gewünschte Paket und **SHA256SUMS.txt** aus derselben Version herunter. Wähle in einem lokalen Prüfsummenprogramm SHA-256. Vergleiche alle 64 Zeichen mit der Zeile für den genauen Dateinamen. Bei einer Abweichung öffne die Datei nicht. Lade sie erneut von der Projektseite herunter.
2. Die Windows-Dateien sind unsigniert. Beide APKs tragen dasselbe Entwicklungszertifikat wie die vorherige bereinigte Version. Falls Android das Update ablehnt, behalte die vorhandene App mit ihren persönlichen Daten.
3. Wähle **Biblia Liberă**. Suche im **Stimmenzentrum** nach **Rumänien**, dann nach **Mihai**. Spiele die Hörprobe ab und lege die Stimme als Standard fest. Suche in der oberen Leiste nach **Imparatia lui Dumnezeu**. Prüfe Matthäus 6,33, setze ein Lesezeichen und wähle **Alle Treffer anhören**.
4. Schließe die App nach der Installation der Stimme. Öffne sie offline mit demselben Konto und Browserprofil. Prüfe Stimme, Ausgabe, Lesezeichen und Wiedergabe. Die Suche nach dieser Wortfolge ohne diakritische Zeichen ergibt 64 Verse und 65 Vorkommen. Beurteile die Aussprache anhand der [Hörproben](ROMANIAN-VOICES.md#listening-checklist).

## Evidence and boundaries

| Windows reader | Android phone |
| --- | --- |
| ![Windows reader in Romanian](screenshots/windows-reader-ro.png) | ![Android phone showing John 3 in Romanian](screenshots/android-reader-ro.png) |

![Android tablet showing the search results, original diacritics and statistics](screenshots/android-tablet-results-ro.png)

These are screen captures from the packaged Windows reader in Edge and instrumented Android WebViews. Device checks used dedicated emulators. No physical Vivo V50 Lite 5G or other physical ARM64 device was tested. Audio checks measured generated samples, media progress and control events. Human assessment of pronunciation, real Bluetooth routes and vendor-specific power management remains open.

The Android certificate SHA-256 fingerprint is `2e175d874730171e04338960e535f7a9fb7471c0890360124ed1aefa5af945b3`. The certificate identifies the update path. Each downloadable APK has its own file checksum.

[Build report](../BUILD-REPORT.md) · [Search verification](../SEARCH-ENGINE-VERIFICATION.md) · [Voice compatibility](../VOICE-COMPATIBILITY.md) · [Build guide](DEVELOPMENT.md) · [Troubleshooting](TROUBLESHOOTING.md)
