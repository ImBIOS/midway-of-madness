# Run after bash desktop/build.sh --snapshot-only, with PowerShell 7 and VS C++ tools.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location $PSScriptRoot
$tools = Join-Path ([IO.Path]::GetTempPath()) "mw-$([guid]::NewGuid().ToString('N').Substring(0,8))"
New-Item -ItemType Directory $tools | Out-Null
function Get-VerifiedTools($Name, $Url, $Digest) {
    $zip = "$tools\$Name.zip"
    curl.exe -fsSL --retry 3 $Url -o $zip
    if ((Get-FileHash $zip).Hash -ne $Digest) { throw "Invalid $Name archive" }
    7z.exe x -y "-o$tools\$Name" $zip | Out-Null
}
Get-VerifiedTools blood 'https://github.com/anomalyco/blood/releases/download/v0.0.29/blood-0.0.29-windows-x86_64.zip' 'd171ec135ccffc0ef69a218c25bcb349578775ad614adc26799cbc832d1388bb'
Get-VerifiedTools gtk 'https://github.com/wingtk/gvsbuild/releases/download/2026.12.0/GTK3_Gvsbuild_2026.12.0_x64.zip' '1539a6210b9b07790087c8075683d4d8d6911cfdee062663e8602e5e2d8f8e36'
$vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
& "$vs\Common7\Tools\Launch-VsDevShell.ps1" -Arch amd64 -HostArch amd64 -SkipAutomaticLocation
$cleanPath = $env:Path
$env:Path = "$tools\blood\bin;$tools\gtk\bin;$env:Path"
$env:LIB = "$tools\gtk\lib;$env:LIB"
$env:BLOOD_CPU = 'x86-64'
$env:BLOOD_CC = "$env:ProgramFiles\LLVM\bin\clang.exe"
blood load .
blood check
blood test
blood build --release -o .build/MidwayOracle.exe
$release = Join-Path (Split-Path $PSScriptRoot) release
$app = "$release\MidwayOracle"
if (Test-Path $app) { throw "Move the previous $app first" }
New-Item -ItemType Directory "$app\bin","$app\share" -Force | Out-Null
Copy-Item .build/MidwayOracle.exe "$app\bin"
Copy-Item README.md $app
# Resolve transitive, non-system DLLs from the verified distribution.
function Copy-Dependencies($File) {
    foreach ($line in (dumpbin.exe /nologo /dependents $File)) {
        if ($line -notmatch '^\s+([\w.+-]+\.dll)\s*$') { continue }
        $dll = $Matches[1]
        if (Test-Path "$app\bin\$dll") { continue }
        if (Test-Path "$tools\gtk\bin\$dll") {
            Copy-Item "$tools\gtk\bin\$dll" "$app\bin"
            Copy-Dependencies "$app\bin\$dll"
        }
    }
}
Copy-Dependencies "$app\bin\MidwayOracle.exe"
foreach ($folder in 'glib-2.0','icons','doc') {
    Copy-Item "$tools\gtk\share\$folder" "$app\share" -Recurse
}
$env:Path = $cleanPath
Set-Location $release
$exe = "$app\bin\MidwayOracle.exe"
& $exe --summary
$process = Start-Process -FilePath $exe -NoNewWindow -PassThru
try {
    for ($i=0; $i -lt 30 -and !$process.HasExited; $i++) {
        $process.Refresh()
        if ($process.MainWindowTitle -like '*Midway*') { break }
        Start-Sleep -Milliseconds 500
    }
    if ($process.HasExited -or $process.MainWindowTitle -notlike '*Midway*') { throw "No Midway window. Exit code $($process.ExitCode), title $($process.MainWindowTitle)" }
    Write-Host "Verified $($process.MainWindowTitle) (PID $($process.Id))"
    [void]$process.CloseMainWindow()
    if (!$process.WaitForExit(10000) -or $process.ExitCode -ne 0) { throw 'Unclean shutdown' }
} finally {
    if (!$process.HasExited) { $process.Kill() }
}
$archive = 'MidwayOracle-windows-x64.zip'
7z.exe a -tzip $archive MidwayOracle | Out-Null
"$((Get-FileHash $archive).Hash.ToLower())  $archive" | Set-Content -Encoding ascii "$archive.sha256"
Remove-Item -Recurse -Force $tools
