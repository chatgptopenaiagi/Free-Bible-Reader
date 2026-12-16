# Building Free Bible Reader 0.4.3

For the applications, use the [installation guide](INSTALLATION.md). These instructions are for maintainers. Build from the [release source](https://github.com/chatgptopenaiagi/Free-Bible-Reader/tree/v0.4.3) so the code, rights register and edition manifests agree. Keep the two speech source companions with the corresponding binaries. See [third-party notices](../THIRD-PARTY-NOTICES.md).

## Source map

| Path | Responsibility |
| --- | --- |
| `studio/search_terms.py` | Unicode comparison, original offsets, references and the bounded Boolean grammar |
| `studio/search.py`, `studio/search_index.py` | Read-only queries, concordance, disposable per-edition indexes and scan fallback |
| `studio/voice_manifest.json`, `studio/voice_models.py` | Publisher pins, paired local files, archive checks and model configuration |
| `studio/audio.py`, `studio/piper_worker.py` | Desktop runtime probe, activation, synthesis and playback jobs |
| `workbench/studio/` | Shared Voice Center, playback queue, Scripture Search, study tools and three interface languages |
| `free_bible_reader/android_runtime.py`, `android/app/`, `android/speech/` | Android platform APIs, system voices, native Piper and the media service |
| `reader/`, `studio/library.py`, `studio/workspace.py` | Edition-native reading, personal imports and local annotations |
| `bridge/`, `engines/`, `parser/` | Independent research engines and the reference parser |
| `scriptures/`, `data/`, `licenses/` | Edition sources, public build pins, coverage and rights evidence |

## Windows x64

The hosted Windows release build used CPython 3.14 x64. The [build report](BUILD-REPORT.md) records the exact patch version. The workstation checks used CPython 3.14.6 x64. Both builds used project Node 26.12.1, PyInstaller 6.22.3 and Inno Setup 7.1.1. The installer and portable ZIP come from the same hosted bundle. The workflow compares file hashes and runs a production upgrade from the previous release in a disposable Windows user account. Keep the production upgrade test on a hosted runner to avoid changing a personal installation. Reuse an existing compatible virtual environment or create an isolated one. Set `$python` to its interpreter and `$iscc` to the verified Inno compiler. These PowerShell examples start at the repository root.

```powershell
python -m venv .build-venv
$python = (Resolve-Path .build-venv/Scripts/python.exe).Path
& $python -m pip install -r requirements-build.txt
& $python -m pip install --require-hashes --only-binary=:all: -r requirements-studio.txt
& $python -m pip install "pypdf>=6,<7"
./tools/prepare_build_inputs.ps1 -Mode Restore -Python $python
./tools/prepare_build_inputs.ps1 -Mode Check -Python $python
& $python tools/restore_android_packs.py
& $python tools/verify_distribution.py --output build/public-inputs.json
& $python -m unittest discover -s tests -t . -v
./runtime/node.exe --test (Get-ChildItem 'tests/ui/*.mjs' | ForEach-Object { $_.FullName })
./runtime/node.exe tests/i18n/translations.test.mjs
./tests/installer-guards.ps1
./tests/build-input-guards.ps1
```

The input helper checks seven pinned files and the 444-file eSpeak runtime. The pack helper restores the eighteen additional editions. The older data release numbers in `data/research-release.json` and `scriptures/android-packs.json` identify unchanged resources. Keep personal profiles, model downloads, signing material and local inventories outside source and build inputs.

Start with `& $python app.py --profile-dir build/development-reader`. For unattended API checks add `--headless --no-browser`. For a real launcher test use only `--no-browser`. Read the assigned loopback address in the selected profile's `runtime.json`. A regular launch opens the browser automatically.

```powershell
$bundle = "$PWD/dist/frozen-043"
$output = "$PWD/dist/release-043"
New-Item -ItemType Directory -Path $output
./tools/build_windows.ps1 -Phase App -ArtifactDirectory $bundle -BuildPython $python -InnoCompiler $iscc
./tools/build_windows.ps1 -Phase TestInstaller -ArtifactDirectory $bundle -BuildPython $python -InnoCompiler $iscc
./tools/build_windows.ps1 -Phase ProductionInstaller -ArtifactDirectory $bundle -BuildPython $python -InnoCompiler $iscc
$portable = "$output/Free-Bible-Reader-0.4.3-windows-x64-portable.zip"
& $python tools/package_windows_portable.py --bundle "$bundle/FreeBibleReader" --output $portable --evidence evidence/portable
& $python tools/verify_distribution.py --windows $portable --output evidence/portable-policy.json
```

Use a fresh build directory. The nonregistering test installer and production installer have different identities. Reserve the production upgrade test for a new Windows account. The separate `verify_installer_upgrade.ps1` check expects a disposable hosted runner and verifies both file hashes before launching either installer.

## Acceptance and performance

Use `npm ci --ignore-scripts` for the pinned Playwright Core harness if needed. Set `BROWSER_EXECUTABLE` to an installed Edge or Chromium browser. Point `READER_RUNTIME_STATE` to a disposable profile's runtime file and `READER_URL` to its URL including the trailing slash. Supply a separate `READER_EVIDENCE` and `READER_SCREENSHOTS` directory per run. Set `READER_RUNTIME_KIND` to the actual host, such as `installed`. The process identity and profile guards in these tests are intentional.

The tests can download data, remove test voices and create notes or private documents. Use only a dedicated test profile. Run `tests/browser/search-voices.mjs` with `FBR_ACCEPTANCE_PROFILE=disposable`, close the app, relaunch the same profile and run again with `--restart`. The mixed-language check needs Mihai, Joe and Thorsten. The continuous-reading and protected-edition checks need the personal CrossWire module in that profile. Never package these fixtures. Use a separate public profile for screenshots.

```powershell
& $python tools/benchmark_search.py
& $python tools/verify_research_content.py
& $python tools/package_desktop_speech.py --base $previousSpeechCompanion --out $output
```

The desktop companion builder accepts the preceding desktop source ZIP or a directory containing the three archives pinned in [TTS-SOURCES.json](../licenses/TTS-SOURCES.json). The [prior companion](https://github.com/chatgptopenaiagi/Free-Bible-Reader/releases/download/v0.4.2-rc.1/Free-Bible-Reader-0.3.5-windows-speech-sources.zip) retains the earlier desktop version number. [Search verification](../SEARCH-ENGINE-VERIFICATION.md) · [Test boundaries](VERIFICATION.md)

## Python, Linux and Android

Build the pure-Python wheel with `python tools/build_python.py` after restoring the public inputs. Use an environment with setuptools and wheel. Install it into a fresh environment outside the checkout, then run `python /path/to/tools/verify_python.py --output verification.json`. The wheel includes 24 pinned SQLite databases and public resources. Speech engines are separate dependencies.

On Ubuntu 24.04 x86_64, use Python 3.12 with Tk, binutils and an isolated environment. Install `requirements-linux.txt` and the verified wheel. Copy `tools/build_linux.py` and `app.py` to a directory outside the checkout. Run `python build_linux.py app.py OUTPUT` with a fresh output directory. The script rechecks the wheel's asset manifest and creates a tarball, launcher and runtime notices. The optional Xvfb verification uses a separate environment with Playwright, Chromium and xdotool, plus a private Mihai pair for offline import.

For both Android variants, consult [Android build and corresponding source](ANDROID-BUILD.md). The [Android audio guide](ANDROID-AUDIO.md) describes device playback and its verification limits.
