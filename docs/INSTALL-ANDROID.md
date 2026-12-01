# Install Free Bible Reader 0.4.0 on Android

**Complete Audio** includes the full offline library and three working Piper voices. Choose **Complete** to install voices individually, or **Standard** for a smaller Scripture library. All three are independently installable, development-signed testing APKs for Android 8.0 or later on ARM64 and x86_64. [Android testing release](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.0-beta.2)

| Download | Size | Available immediately |
| --- | ---: | --- |
| [Complete Audio APK](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/Free-Bible-Reader-0.4.0-android-complete-audio.apk) | 372.60 MiB | 22 editions, 12 languages, Romanian Mihai, German Thorsten and English Lessac |
| [Complete APK](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/Free-Bible-Reader-0.4.0-android-complete.apk) | 205.73 MiB | 22 editions, 12 languages |
| [Standard APK](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/Free-Bible-Reader-0.4.0-android-standard.apk) | 124.06 MiB | Six editions in Romanian, German and English |

1. Tap your APK link on the phone and open the completed download. If Android prompts, allow the browser or file manager that opened the APK to install it. Follow the Android installer and open **Free Bible Reader**.
2. Select **Română**, **Deutsch** or **English** in the header. Choose a Bible edition, book and chapter above the passage. Tap a verse number for comparison or personal study. Study tools include the edition shelf, testament and book chooser, Cornilescu installation and local imports.
3. For optional translations in Standard, open the Scripture shelf and tap **Install** on the desired edition. For **Dumitru Cornilescu**, use the dedicated CrossWire action. The reader verifies the publisher's RomCor 2.1 archive before installing the SBIR 2014 revision. After this one-time download it reads and searches offline. The bundled **Biblia Liberă** is a draft New Testament.
4. Open **Voice Manager** to install a Piper voice matching the passage language. For offline installation, download a matching voice ZIP, transfer it to the phone, and use **Import voice ZIP** on its voice card. For immediate narration in Complete Audio, choose a Romanian, German or English passage, open **Playback settings**, select the verse, chapter, book or continuous scope and begin reading. The bottom player provides pause, resume, stop and verse controls. [Voice downloads](VOICE-CATALOG.md)
5. For a permanent recording, open **Audiobooks**. Choose selected verses, the chapter, the book, or a collection of books. Select the voice and speed, then generate. A job stores the text snapshot and checked WAV segments on the phone. Reopen Audiobooks and tap **Resume** after interruption. A finished job exports a WAV file or a ZIP of ordered WAV segments through Android's file picker. ZIP supports recordings larger than a single RIFF WAV can hold.

The Complete Scripture databases occupy 243.48 MiB after extraction and 255.42 MiB with Cornilescu. Android also needs space for the APK, runtime, first-use voice extraction and any generated recordings. A 22,050 Hz mono 16-bit WAV uses about 151 MiB per hour. Long jobs use one worker. Keep the application available during generation. Android may suspend the reader when backgrounded.

## Existing installations and personal data

Complete and Complete Audio share `com.freebiblereader.complete` and update each other in place. Standard uses `com.freebiblereader.standard` and has its own profile. Both identifiers retain the beta.1 development certificate. The version code is 402 and the version name is 0.4.0. The certificate SHA-256 is `d8c8505ace1420fa6bb6e5022efbc37175a691c3d818d5d714a88ed2ca7c8731`. The old Lite and Ultimate applications have separate identifiers.

If Android reports a signing conflict, leave the original app installed. Open it and export personal editions, notes and documents, including bookmark references you need. Copy the exports to user-controlled storage and verify that they open. Use the other package ID alongside the original, or obtain a build signed with the original certificate for an in-place update. Re-import supported editions through **Import Bible**. Appearance, history and bookmarks may require manual transfer between package IDs.

## Instalare în română

Deschide **Complete Audio APK** pe telefon, apoi fișierul din **Descărcări**. Selectează **Română**, ediția și capitolul. Pentru Cornilescu, deschide instrumentele de studiu și alege instalarea de la CrossWire. Vocea Mihai este inclusă în Complete Audio. În **Setări de redare**, alege capitolul sau cartea. În **Cărți audio**, poți relua generarea și exporta în format WAV sau ZIP.

## Installation auf Deutsch

Lade die gewünschte APK auf das Smartphone und öffne sie im Downloadordner. Wähle **Deutsch**, die Bibelausgabe und das Kapitel. Complete Audio enthält die deutsche Stimme Thorsten. Unter **Wiedergabeeinstellungen** kannst du ein Kapitel oder Buch anhören. Unter **Hörbücher** kannst du eine Aufnahme fortsetzen und als WAV oder ZIP speichern.

[APK identities and SHA-256 digests](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/APK-MANIFEST.json) · [Verification on the Android emulator](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.0-beta.2/VERIFICATION.json)

