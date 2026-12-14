[CmdletBinding()]
param([string]$ArtifactDirectory, [string]$RunId=('library-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')))
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$version=(Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
if(!$ArtifactDirectory){$ArtifactDirectory=Join-Path $root "dist/$version-release"}
$ArtifactDirectory=[IO.Path]::GetFullPath($ArtifactDirectory)
$python=Join-Path $root '.build-venv/Scripts/python.exe'
$evidence=Join-Path $root "build/$RunId"
New-Item -ItemType Directory -Path $evidence | Out-Null
& "$PSScriptRoot/build_windows.ps1" -Phase App -ArtifactDirectory $ArtifactDirectory -RunId "$RunId-app" | Out-File (Join-Path $evidence 'app.log')
& "$PSScriptRoot/build_windows.ps1" -Phase ProductionInstaller -ArtifactDirectory $ArtifactDirectory -RunId "$RunId-setup" | Out-File (Join-Path $evidence 'setup.log')
$bundle=Join-Path $ArtifactDirectory 'FreeBibleReader'
& "$root/.build-tools/InnoSetup/ISCC.exe" "/DFBR_BUILD_ROOT=$bundle" "/DFBR_OUTPUT_DIR=$ArtifactDirectory" '/DFBR_STANDARD=1' "$root/installer/FreeBibleReader.iss" | Out-File (Join-Path $evidence 'standard-setup.log')
if($LASTEXITCODE){throw 'Standard installer build failed'}
foreach($variant in @('complete','standard')){
    $zip=Join-Path $ArtifactDirectory "Free-Bible-Reader-$version-$variant-windows-x64-portable.zip"
    $arguments=@("$PSScriptRoot/package_windows_portable.py",'--bundle',$bundle,'--output',$zip,'--evidence',(Join-Path $evidence $variant))
    if($variant -eq 'standard'){$arguments+='--standard'}
    & $python @arguments | Out-File (Join-Path $evidence "$variant-portable.log")
    if($LASTEXITCODE){throw "$variant portable extraction or self-test failed"}
}
Write-Output "Verified portable bundles and built installers in $ArtifactDirectory"
