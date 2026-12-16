# Android emulator acceptance

> Historical v0.4.2-rc.1 evidence. Use the [0.4.3 report](../BUILD-REPORT.md) and [current verification guide](VERIFICATION.md) for this release.

The RC bundles 21 editions and both native Android Piper runtimes. The Romanian Biblia Liberă draft New Testament and Luther 1912 are available at install. Full Romanian acceptance uses the separately acquired CrossWire RomCor 2.1 module, the 2014 SBIR revision. The user acquires the optional Mihai and Thorsten voice weights from their publisher. RomCor export restrictions govern all four document formats and reusable audiobook creation. [Android build and native sources](ANDROID-BUILD.md) · [Edition catalogue](TRANSLATIONS.md)

Install the app and matching test APK on a dedicated Android API 26+ device or emulator. Prime the optional content through the normal application routes, then switch the emulator to airplane mode. The test scripts use the installed WebView and application's local HTTP and speech services. Each scenario must return `INSTRUMENTATION_CODE: -1`. The following commands affect only the device selected in `$device`.

```powershell
$device = 'emulator-5578'
$pkg = 'com.freebiblereader.complete.regenesis'
function Invoke-ReaderScenario ($name) {
    $text = Get-Content -Raw -Encoding utf8 "android/tests/release/$name.js"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($text))
    adb -s $device shell am force-stop $pkg
    adb -s $device shell am instrument -w -e inspect 1 -e script $encoded "$pkg.test/com.freebiblereader.tests.ReaderAcceptance"
}
Invoke-ReaderScenario provision
Invoke-ReaderScenario voice-provision
adb -s $device shell cmd connectivity airplane-mode enable
adb -s $device shell svc wifi disable
adb -s $device shell svc data disable
foreach ($scenario in 'regenesis-offline','regenesis-listening','regenesis-resume','restarted-marks','exports') {
    Invoke-ReaderScenario $scenario
}
```

The probes cover passage identity in Genesis 1, Psalm 23, John 3:16 and Revelation 22, folded searches, nonzero synthesis and native playback completion, synchronized chapter advance, restart and annotations. The document probe exports Luther in TXT, Markdown, PDF and DOCX and checks that RomCor rejects each export and reusable audiobook generation. Use physical devices for human listening and ARM64 runtime evaluation. The shipping APK carries a development signature. [Install guide](INSTALL-ANDROID.md)
