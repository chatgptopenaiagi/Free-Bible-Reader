# Reuse the packaging scripts in an ephemeral, credential-free hosted build step.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$IsWindows) {
    throw 'Only run this script on a disposable GitHub-hosted Windows image'
}
$compiler = Join-Path $PWD 'build\compiler-setup.exe'
$toolDir = Join-Path $env:RUNNER_TEMP 'fbr-inno'
$bundle = Join-Path $PWD 'dist\hosted'
if ((Test-Path $bundle) -or (Test-Path $toolDir)) { throw 'Expected an empty build destination' }
function Assert-CompilerSignature([string]$Path) {
    $signature = Get-AuthenticodeSignature -FilePath $Path
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike 'CN=Pyrsys B.V.,*') {
        throw 'Compiler publisher check failed'
    }
}
if ((Get-FileHash $compiler).Hash -ne '8a5a6711c3766a6e5fb74f280ba0e3551e719ce94538d901fdbd1f8f9920b3f0') {
    throw 'Compiler SHA-256 mismatch'
}
Assert-CompilerSignature $compiler
$process = Start-Process -FilePath $compiler -WindowStyle Hidden -Wait -PassThru -ArgumentList "/VERYSILENT /NORESTART /SUPPRESSMSGBOXES /CURRENTUSER /NOICONS /DIR=""$toolDir"""
if ($process.ExitCode) { throw "Compiler setup failed with $($process.ExitCode)" }
$iscc = Join-Path $toolDir 'ISCC.exe'
Assert-CompilerSignature $iscc
$python = (Get-Command python).Source
foreach ($phase in @('App','ProductionInstaller')) {
    & pwsh -NoLogo -NoProfile -File tools/build_windows.ps1 -Phase $phase -BuildPython $python -InnoCompiler $iscc -ArtifactDirectory $bundle *> "build/$phase.log"
    if ($LASTEXITCODE) { Get-Content "build/$phase.log" -Tail 50; throw "Failed $phase" }
}
$setup = Join-Path $bundle 'Free-Bible-Reader-0.4.3-windows-x64-setup.exe'
$zip = Join-Path $bundle 'Free-Bible-Reader-0.4.3-windows-x64-portable.zip'
& $python tools/package_windows_portable.py --bundle "$bundle/FreeBibleReader" --output $zip --evidence build/portable
if ($LASTEXITCODE) { throw 'Portable verification failed' }
& $python tools/verify_distribution.py --windows $zip --output build/verified-payload.json
if ($LASTEXITCODE) { throw 'Unexpected portable resources' }
$manifest = Get-Content "$bundle/app-build-manifest.json" -Raw | ConvertFrom-Json
$installer = Get-Content "$setup.manifest.json" -Raw | ConvertFrom-Json
if ($manifest.source_commit -ne $env:GITHUB_SHA -or $manifest.executable_sha256 -ne $installer.app_executable_sha256) {
    throw 'Installer and portable data do not come from this same build'
}
[ordered]@{
    source = $env:GITHUB_SHA
    executable = $manifest.executable_sha256
    build_files = $manifest.files.Count
    installer = $installer.sha256
    portable = (Get-FileHash $zip).Hash.ToLowerInvariant()
    python = (& $python --version)
    compiler = (Get-Item $iscc).VersionInfo.ProductVersion
} | ConvertTo-Json | Tee-Object -FilePath "$bundle/verified-binaries.json"
