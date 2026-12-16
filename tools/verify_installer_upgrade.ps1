# Run the two production installers only on a fresh, disposable GitHub runner.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$IsWindows) {
    throw 'This check requires an ephemeral GitHub-hosted Windows runner'
}
$registration = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{86957E89-5028-4A68-ACDA-98ECD7AD2D6F}_is1'
$install = Join-Path $env:LOCALAPPDATA 'Programs\Free Bible Reader'
$exe = Join-Path $install 'FreeBibleReader.exe'
$profileDirectory = Join-Path $PWD 'build\upgrade-test-runner'
if ((Test-Path $install) -or (Test-Path $registration) -or (Test-Path $profileDirectory)) {
    throw 'Existing installation or profile. Expected a new Windows account.'
}
$env:READER_RUNTIME_STATE = Join-Path $profileDirectory 'runtime.json'
$env:BROWSER_EXECUTABLE = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft\Edge\Application\msedge.exe'
if (!(Test-Path $env:BROWSER_EXECUTABLE)) { throw 'Microsoft Edge is required' }
$prior = Join-Path $PWD 'build\previous.exe'
$new = Join-Path $PWD 'dist\hosted\Free-Bible-Reader-0.4.3-windows-x64-setup.exe'
$pins = Get-Content -LiteralPath "$new.manifest.json" -Raw | ConvertFrom-Json
if ($pins.kind -ne 'production' -or $pins.app_id -ne '{86957E89-5028-4A68-ACDA-98ECD7AD2D6F}' -or $pins.version -ne '0.4.3') {
    throw 'Wrong installer identity'
}
if ($pins.sha256 -cnotmatch '^[0-9a-f]{64}$' -or (Get-FileHash -LiteralPath $new).Hash -ne $pins.sha256) {
    throw 'Installer fingerprint mismatch'
}
if ((Get-FileHash $prior).Hash -ne '642b510f865b9d3272abb1b9d95909718f15de008dffa515518284af8f361608') {
    throw 'Prior installer checksum mismatch'
}
function Test-ReaderUpgradePhase([string]$Installer,[string]$Version,[string]$Phase) {
    $lang = if ($Phase -eq 'before') { 'english' } else { 'romanian' }
    $process = Start-Process -FilePath $Installer -WindowStyle Hidden -Wait -PassThru -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /NOCLOSEAPPLICATIONS /LANG=$lang /LOG=build\$Phase.log"
    if ($process.ExitCode -ne 0) { throw "Setup failed with exit code $($process.ExitCode)" }
    $registered = Get-ItemProperty -LiteralPath $registration
    if ($registered.DisplayVersion -ne $Version -or !(Test-Path $exe)) { throw 'Application or registration mismatch' }
    Write-Output "Installed and registered version $Version"
    if ($Phase -eq 'after') {
        $manifest = Get-Content 'dist/hosted/app-build-manifest.json' -Raw | ConvertFrom-Json
        foreach ($file in $manifest.files) {
            if ((Get-FileHash -LiteralPath (Join-Path $install $file.relative_path)).Hash -ne $file.sha256) {
                throw "Incorrect installed file $($file.relative_path)"
            }
        }
        Write-Output "Verified $($manifest.files.Count) installed files"
    }
    $reader = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru -ArgumentList @('--no-browser','--profile-dir',('"{0}"' -f $profileDirectory))
    $state = $null
    for ($i=0; $i -lt 240; $i++) {
        if ($reader.HasExited) { throw "Reader exited $($reader.ExitCode)" }
        if (Test-Path $env:READER_RUNTIME_STATE) {
            try { $state = Get-Content $env:READER_RUNTIME_STATE -Raw | ConvertFrom-Json } catch { $state = $null }
            if ($state.pid -eq $reader.Id) { break }
        }
        Start-Sleep -Milliseconds 250
    }
    if ($state.pid -ne $reader.Id -or $state.url -notmatch '^http://127\.0\.0\.1:\d+/$') {
        throw 'Reader startup failed'
    }
    ./runtime/node.exe tests/browser/windows-upgrade.mjs $Phase
    if ($LASTEXITCODE) { throw "Upgrade verification failed in $Phase" }
    Invoke-RestMethod -Uri ($state.url+'api/studio/quit') -Method Post -ContentType 'application/json' -Body '{}' | Out-Null
    if (!$reader.WaitForExit(30000) -or $reader.ExitCode) { throw 'Launcher did not exit cleanly' }
}
Test-ReaderUpgradePhase $prior '0.3.5' 'before'
Test-ReaderUpgradePhase $new '0.4.3' 'after'
