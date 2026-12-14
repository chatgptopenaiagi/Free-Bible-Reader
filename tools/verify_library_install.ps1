[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('standard','complete')][string]$Variant,
      [Parameter(Mandatory)][string]$Installer,
      [Parameter(Mandatory)][string]$Evidence,
      [switch]$KeepComplete)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$version=(Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$key='HKCU:/Software/Microsoft/Windows/CurrentVersion/Uninstall/{86957E89-5028-4A68-ACDA-98ECD7AD2D6F}_is1'
if(Test-Path -LiteralPath $key){throw 'Clean-install verification requires an unused Windows user installation identity'}
if($KeepComplete -and $Variant -ne 'complete'){throw 'KeepComplete applies only to Complete'}
$Installer=(Resolve-Path -LiteralPath $Installer).Path
$Evidence=[IO.Path]::GetFullPath($Evidence)
$destination=if($KeepComplete){Join-Path $env:LOCALAPPDATA 'Programs/Free Bible Reader'}else{Join-Path $Evidence 'installed'}
if(Test-Path -LiteralPath $destination){throw "Clean installation destination already exists: $destination"}
New-Item -ItemType Directory -Path $Evidence -Force | Out-Null
function Run-Checked($file,$arguments){$process=Start-Process -FilePath $file -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru;if($process.ExitCode -ne 0){throw "$file exited $($process.ExitCode)"}}
Run-Checked $Installer @('/CURRENTUSER','/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/NOCLOSEAPPLICATIONS',('/DIR="'+$destination+'"'),('/LOG="'+(Join-Path $Evidence 'setup.log')+'"'))
$registered=(Get-ItemProperty -LiteralPath $key)
if($registered.DisplayVersion -ne $version -or [IO.Path]::GetFullPath($registered.InstallLocation).TrimEnd('\') -ne [IO.Path]::GetFullPath($destination).TrimEnd('\')){throw 'Installer registration mismatch'}
$exe=Join-Path $destination 'FreeBibleReader.exe'
$profile=Join-Path $Evidence 'clean-profile'
$report=Join-Path $Evidence 'self-test.json'
Run-Checked $exe @('--self-test',('--self-test-output "'+$report+'"'),('--profile-dir "'+$profile+'"'))
$checks=Get-Content $report -Raw | ConvertFrom-Json
if($checks.status -ne 'PASS'){throw 'Installed self-test failed'}
$stateFile=Join-Path $profile 'runtime.json'
$process=Start-Process -FilePath $exe -WindowStyle Hidden -ArgumentList @('--headless','--no-browser',('--profile-dir "'+$profile+'"')) -PassThru
try{
    for($i=0;$i -lt 100 -and !(Test-Path -LiteralPath $stateFile);$i++){Start-Sleep -Milliseconds 200}
    $state=Get-Content $stateFile -Raw | ConvertFrom-Json
    if($process.Id -ne $state.pid){throw 'Verification must use the freshly installed executable'}
    $cat=Invoke-RestMethod ($state.url+'api/reader/catalog')
    $expected=if($Variant -eq 'standard'){5}else{21}
    if($cat.editions.Count -ne $expected){throw "Expected $expected installed editions; found $($cat.editions.Count)"}
    $env:READER_URL=$state.url
    $env:FBR_PUBLIC_PROFILE='1'
    $env:FBR_EXPECT_EDITIONS=[string]$expected
    & node (Join-Path $root 'tests/browser/regenesis-reading.mjs') | Tee-Object -FilePath (Join-Path $Evidence 'offline-reading.json')
    if($LASTEXITCODE){throw 'Installed offline reading failed'}
    if($Variant -eq 'complete'){
        $env:READER_URL=$state.url
        $env:READER_SCREENSHOTS=Join-Path $Evidence 'screenshots'
        & node (Join-Path $root 'tests/browser/scripture-library.mjs') | Tee-Object -FilePath (Join-Path $Evidence 'browser.json')
        if($LASTEXITCODE){throw 'Installed browser test failed'}
    }
    [ordered]@{status='PASS';variant=$Variant;version=$version;installed_editions=$cat.editions.Count;executable_sha256=(Get-FileHash $exe).Hash;installer_sha256=(Get-FileHash $Installer).Hash;startup_profile='fresh';self_test=$checks} | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $Evidence 'verification.json') -Encoding utf8
}finally{if(!$process.HasExited){$process.Kill();$process.WaitForExit()}}
if(!$KeepComplete){
    $uninstaller=Join-Path $destination 'unins000.exe'
    if(!(Test-Path $uninstaller)){throw 'Missing uninstaller for this verification instance'}
    Run-Checked $uninstaller @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART')
    if(Test-Path $key){throw 'Verification uninstall did not release its registration'}
}
