# Voice compatibility · 0.4.3

**Mihai and Raluca both worked offline.** The app offers eight Romanian Piper packages under five names. The smaller Mihai model is a practical first download. Each model has its own source, verification and attribution. Installed Windows, eSpeak NG and Android voices are discovered separately. Counts vary by device.

[Voice Center](docs/VOICE-CENTER.md) · [Romanian listening checklist](docs/ROMANIAN-VOICES.md) · [Files and installation](docs/VOICE-INSTALLATION.md) · [Catalogue and licenses](docs/VOICE-CATALOG.md) · [Checksums and upstream revisions](studio/voice_manifest.json)

## Romanian models

All eight are single-speaker VITS models with locale `ro-RO`, eSpeak language `ro` and 22,050 Hz output. The transfer includes any mandatory publisher card. The durations below are measured seconds of audio generated from the five Romanian sentences and character checks. The desktop probe used the default speed. Android used a requested speed of 1.75. Engine speed conversion can differ. These figures measure output length, not synthesis time or quality.

| Voice ID | Transfer bytes | Documented gender | Windows s | ARM64 APK s |
| --- | ---: | --- | ---: | ---: |
| ro_RO-mihai-medium | 63,227,864 | Unspecified | 18.04 | 16.38 |
| ro_RO-raluca-high | 114,208,878 | Female | 16.78 | 11.71 |
| ro_RO-lili-medium | 63,520,905 | Female | 16.02 | 10.87 |
| ro_RO-lili-high | 114,208,878 | Female | 16.46 | 10.91 |
| ro_RO-liana-medium | 63,520,905 | Unspecified | 17.55 | 11.13 |
| ro_RO-liana-high | 114,208,878 | Unspecified | 16.52 | 11.82 |
| ro_RO-sanda-medium | 63,520,905 | Female | 19.14 | 12.36 |
| ro_RO-sanda-high | 114,208,878 | Female | 17.83 | 12.53 |

[Mihai’s publisher card](https://huggingface.co/rhasspy/piper-voices/blob/main/ro/ro_RO/mihai/medium/MODEL_CARD) identifies the dataset and training base as CC0. The installed model and configuration are paired by digest. Updated approved upstream metadata can coexist with the original configuration. [Raluca, Lili and Sanda](https://huggingface.co/eduardem/piper-tts-romanian) and [Liana](https://huggingface.co/eduardem/piper-liana-romanian) are supplied by eduardem under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The app requests explicit consent, displays attribution and disables audiobook creation for these seven variants. Liana uses the narrator of Lili according to its publisher. The catalogue does not assign an undocumented regional accent or infer gender from names. The app uses the stock phonemizer without the optional publisher dictionary changes.

## Platform checks

| Platform | Verified in this release | Scope |
| --- | --- | --- |
| Windows x64 | All 18 registry entries produced nonzero offline PCM using Piper 1.8.0. Mihai’s WAV contained 397,824 frames at 22,050 Hz with RMS 4,241.3. | The packaged app also exercised genuine Mihai download, cancellation, retry, preview, offline restart, settings and a 64-passage playlist. Windows SAPI, Windows Media and bundled eSpeak NG previews were exercised. |
| Android x86_64 | Publisher downloads, pause and resume, verification and completion of Romanian audio in a test profile. The release universal APK restored Mihai and Thorsten and played the bookmarked passages offline. | Emulated phone and tablet. Android device voice listings distinguish missing language data, network dependence and local speech. One phone exposed three Romanian system entries alongside the eight curated models. |
| Android ARM64 | The final ARM64 APK loaded and played all eight Romanian choices in airplane mode, verified the stored files, detected audio samples and completed native playback. | Android native translation on an x86_64 emulator. A physical ARM64 device was unavailable. |
| Linux x86_64 | Paired local import, Mihai preview and Romanian search playback, restart and restored selection. | Ubuntu 24.04.5 LTS container with an isolated graphical session. Other Linux distributions and hardware audio are untested. |
| Python wheel | Independent installation and API smoke tests on Windows and Ubuntu. | Requires compatible Python dependencies for speech. |

The browser played 64 distinct results from Matthew 6:33 through 2 Thessalonians 1:5 in order across two page boundaries. It sent exactly 64 requests using `ro_RO-mihai-medium`, language `ro` and speed 2. The upgraded Android phone emulator also played all 64 with Mihai in airplane mode. The ordered references were identical to Windows. A separate mixed-language test switched saved voices and required explicit permission to skip an unsupported language. The Android media-session test exercised pause, resume, next, previous, rotation, screen lock, continued progress and stop. [Android playback](docs/ANDROID-AUDIO.md)

## Compatibility rules and recovery

1. A filename alone cannot activate a model. The installer checks the manifest, exact files, sizes, available storage, hashes and configuration, then probes the native or desktop runtime. Replacement uses staging. A failed replacement leaves the previous working choice available. Storage management exposes verification, removal and repair.
2. **Local import** accepts matching, approved model and configuration files or a supported ZIP. Unlisted pairs, renamed substitutes, damaged files and unsafe archives are rejected. The paired files for Mihai are `ro_RO-mihai-medium.onnx` and `ro_RO-mihai-medium.onnx.json`. Android’s real document picker accepted both a pair and a ZIP in separate offline tests with Joe.
3. Romanian speech accepts both comma and historical cedilla forms. Scripture stays unchanged. Saved narration choices are keyed by language. When no compatible voice is available the app offers installation or an explicit skip for a multilingual queue. A German or English voice cannot silently take over Romanian narration.
4. The Windows worker reuses a loaded model and can recover after a child process stops. The playback tests covered cancellation during synthesis, pause, resume, stop and chapter advancement. The Android runtime allows extra warm-up time for larger models, splits long utterances and waits for a preceding job to release speech resources.
5. The system service controls its own installed voices. [Microsoft’s voice list](https://support.microsoft.com/ro-ro/accessibility/windows/narrator/appendix-a-supported-languages-and-voices) includes Andrei. It appears only when the installed Windows speech interface exposes it. Android engines can return a voice name before offline language data is installed. Download that data in system settings or choose a verified offline model.

No trained narration voices are included in the release. A generated waveform and a progressing player do not establish intelligibility, naturalness or correct stress on Romanian names. A human listener should try the [five preview sentences](docs/ROMANIAN-VOICES.md#listening-checklist) and listen again offline. Physical Vivo routing, Bluetooth changes and OEM battery policies still require hardware testing.
