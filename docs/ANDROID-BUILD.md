# Android build and corresponding source

The Complete reader uses a WebView, Chaquopy 17.2.0 with CPython 3.14.8, local SQLite and a C++ speech bridge. The rights-cleared release is version `0.4.3`, Android version code 405, application ID `com.freebiblereader.complete.regenesis`. The Complete APK supports ARM64 and x86_64, minimum API 26, target API 36. It uses the Android development signing identity.

## Build from the release source

Extract the tagged application source into an empty working directory. Extract the companion archive in the root of that directory. It supplies the pristine speech sources beneath `build-support/android-speech`. Alternatively, pass the verified historical source archive to the native builder using `--base`. [Tagged source](https://github.com/chatgptopenaiagi/Free-Bible-Reader/tree/v0.4.3) · [Android speech source companion](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.3/Free-Bible-Reader-0.4.3-android-speech-sources.zip)

Install JDK 21, Gradle 9.3.1, Android SDK 36, Build Tools 36.0.0, NDK 30.0.16248370 and SDK CMake 4.1.2. Use Python 3.11+ for the builders and Python 3.14 for Chaquopy. Set `ANDROID_HOME`, `JAVA_HOME`, `GRADLE_HOME` and `FBR_BUILD_PYTHON` for the process. Install a native host C/C++ toolchain and host CMake. Windows uses Git's patch utility and Visual Studio C++ Build Tools. The commands below use the Visual Studio 18 2026 generator. Other hosts can omit `--generator` with CMake and a working compiler on PATH.

```powershell
python tools/restore_android_packs.py
python android/speech/build_release_native.py --sdk $env:ANDROID_HOME
python tools/stage_android_piper.py --cmake /path/to/host/cmake --generator "Visual Studio 18 2026"
python tools/stage_android_assets.py complete
Set-Location android
.\gradlew.bat -PregenesisCandidate :app:assembleCompleteRelease :app:assembleCompleteReleaseAndroidTest
```

The app APK is generated under `android/app/build/outputs/apk/complete/release`. Its instrumentation companion is generated under `android/app/build/outputs/apk/androidTest/complete/release`. Install the test companion only on an emulator or test device.

The default Complete release contains arm64-v8a and x86_64. Save that APK before repeating the build with `-PtargetAbi=arm64-v8a`. Both variants write the same output path. Use `--offline` once the Gradle dependencies are cached. The NDK 30 and CMake 4.1.2 pins come from the native builder. Switching to NDK 28 or CMake 3.22.1 is unnecessary.

Verify each signed APK with Build Tools 36.0.0 `apksigner verify --verbose --print-certs` and `aapt dump badging`. Run `python tools/verify_distribution.py --android FILE.apk --output report.json`. A development build on your own machine normally uses a different signing identity. Keep it separate from an installed reader with personal data.

## Reproduce the app tests

On a disposable x86_64 emulator, install the app and matching test APK. Run one scenario per process. The first example needs the publisher connection and installs a voice into the test app. After installing, switch the emulator to airplane mode, disable Wi-Fi and run the second example. Choose a new output name for each run. These checks change test preferences and create a bookmark.

```powershell
python tools/android_scenario.py $serial android/tests/release/voice-center.js evidence/center --shot
python tools/android_scenario.py $serial android/tests/release/search-voice.js evidence/search --shot
python tools/android_transport.py $serial evidence/transport
```

[Playback and device testing](ANDROID-AUDIO.md) · [Verification](VERIFICATION.md)

## Native sources and terms

Both JNI libraries are compiled from the piper-kotlin tag revision recorded in `android/speech/source-origins.json`, with its pinned Piper, eSpeak NG and Sonic sources. The build applies two upstream patches and the local eSpeak initialization patch. The application adds its JNI bridge and links the NDK's static C++ runtime. The compiler remaps local paths, and the pinned NDK strips deployment libraries before packaging. A separate host build of the same eSpeak sources generates the phoneme tables, intonations and language dictionaries. The MSVC-only include workaround is supplied with the source. The build stages the voice catalogue separately. Users can acquire a voice directly from its publisher.

ONNX Runtime 1.22.0 comes from the official Android AAR pinned by SHA-256 `04a4617a9c797cf49225595e45b5546081cb34c86ac817581141577d3b7dbfe2`. The companion includes the runtime implementation and build configuration. The complete upstream tag contains additional tests and sample models. Use the build instructions and dependency pins in the ONNX Runtime source when modifying the runtime. [Microsoft AAR](https://repo.maven.apache.org/maven2/com/microsoft/onnxruntime/onnxruntime-android/1.22.0/) · [ONNX Runtime source](https://github.com/microsoft/onnxruntime/tree/f217402897f40ebba457e2421bc0a4702771968e)

Under GPLv3 section 6(d), distribute the freely downloadable application source and Android speech companion alongside the APK. The application retains its MIT notice. The combined speech work is distributed under GPLv3 or later with its independently licensed components. Native and runtime notices are in the APK under `assets/piper-notices`, `assets/runtime-notices`, and `assets/fbr/licenses`. Text attribution appears in `assets/fbr/docs/TRANSLATIONS.md`, `assets/fbr/scriptures`, and the third-party notices. [GPLv3](https://www.gnu.org/licenses/gpl-3.0.html#section6) · [Chaquopy runtime](https://github.com/chaquo/chaquopy/tree/17.2.0) · [Chaquopy's CPython build recipe](https://github.com/chaquo/chaquopy/blob/17.2.0/target/python/build.sh) · [CPython Android dependency pins](https://github.com/python/cpython/blob/v3.14.8/Android/android.py)

For maintainers, use the [pinned 0.4.2-rc.1 speech companion](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.2-rc.1/Free-Bible-Reader-0.4.2-rc.1-android-speech-sources.zip) as the base for packaging. The historical base archive has SHA-256 `e60d87e2400fc58a7c9bdcc76ee4b5ec950235b6cea450323266e29c16c35cff`. The package builder selects the corresponding native sources, project build scripts and notices. It excludes upstream ONNX test models and binaries. Run it after building the release JNI libraries to include their source and toolchain receipt.

```powershell
python android/speech/package_release_sources.py --base /path/to/base-source.zip --out dist/release-043
```

[Historical base source input](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.3.0-beta.1/Free-Bible-Reader-0.3.0-Android-Speech-Sources.zip)
