# Android 0.4.0 beta 2 build inputs

The three reader flavors use JDK 21, Gradle 9.3.1, Android SDK 36, Chaquopy with Python 3.14, and the project's existing Android dependencies. Standard and Complete retain their beta.1 application identifiers. Complete Audio is a flavor of Complete with extra voice assets.

1. Restore the original reader databases under `data/` and `data/packs/`. The verified beta.1 Complete APK contains the exact required `assets/fbr/data/` files. Install the existing locked Android JavaScript dependencies under `android/node_modules` if they are absent.
2. Run the staging commands below from the repository root with Python 3.11 or newer. The speech stager accepts this release's Complete Audio APK or the fingerprint-pinned Infinity Voice Studio Standard APK used for the first build. It reads only the selected JNI libraries, eSpeak data, catalog and models. The pack output directory receives three standalone voice ZIPs.
3. Build from the Android directory using the installed Gradle distribution. Set `FBR_BUILD_PYTHON` to a compatible 3.14 interpreter. Release flavors in this testing branch use the local Android development keystore. Rebuilding with another certificate produces a different installation identity.

```powershell
python tools/stage_android_piper.py PATH/TO/Free-Bible-Reader-0.4.0-android-complete-audio.apk build/voice-packs
python tools/stage_android_assets.py standard
python tools/stage_android_assets.py complete
Set-Location android
gradle :app:assembleStandardRelease :app:assembleCompleteRelease :app:assembleCompleteAudioRelease --no-daemon
```

The shared JNI implementation retains the `com.freebiblereader.speech.SpeechBridge` entry points. Android's app-private SQLite queue stores the immutable source, ordered PCM clips and SHA-256 checkpoints. The Reader's existing MediaPlayer, reading state, edition catalog and Android document picker handle interactive playback, navigation and export. The verified APK contains the native dependencies for both 64-bit ABIs. [Package manifests and release evidence](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/tag/v0.4.0-beta.2)

