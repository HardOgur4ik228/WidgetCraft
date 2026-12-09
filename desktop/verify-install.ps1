param(
  [string]$Installer = 'release\WidgetCraft-Setup-x64.exe',
  [string]$Screenshot
)

$ErrorActionPreference = 'Stop'
$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$registryRoot = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
function Get-WidgetCraftInstall {
  Get-ItemProperty -Path "$registryRoot\*" -ErrorAction SilentlyContinue |
    Where-Object DisplayName -match '^WidgetCraft(?:\s|$)'
}

$shortcuts = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'WidgetCraft.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'WidgetCraft.lnk')
)
if ((Get-WidgetCraftInstall) -or ($shortcuts | Where-Object { Test-Path -LiteralPath $_ })) {
  throw 'A WidgetCraft installation or shortcut already exists for this Windows user.'
}
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('widgetcraft-install-' + [Guid]::NewGuid().ToString('N'))
$installPath = Join-Path $testRoot 'WidgetCraft'
New-Item -ItemType Directory -Path $testRoot | Out-Null

try {
  $job = Start-Process -FilePath $installerPath -ArgumentList @('/S', "/D=$installPath") -Wait -PassThru -WindowStyle Hidden
  if ($job.ExitCode -ne 0) { throw "WidgetCraft installer returned $($job.ExitCode)" }
  $installed = Get-WidgetCraftInstall
  if (-not $installed) { throw 'WidgetCraft was not registered with Windows' }
  $executable = Join-Path $installPath 'WidgetCraft.exe'
  if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) { throw 'WidgetCraft.exe was not installed' }
  foreach ($shortcut in $shortcuts) {
    if (-not (Test-Path -LiteralPath $shortcut -PathType Leaf)) { throw 'A WidgetCraft shortcut was not installed' }
  }
  $smokeArguments = @((Join-Path $PSScriptRoot 'smoke.mjs'), $executable)
  if ($Screenshot) { $smokeArguments += $Screenshot }
  & node @smokeArguments
  if ($LASTEXITCODE -ne 0) { throw 'The installed WidgetCraft smoke test failed' }
} finally {
  $uninstaller = Join-Path $installPath 'Uninstall WidgetCraft.exe'
  if (Test-Path -LiteralPath $uninstaller -PathType Leaf) {
    $job = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden
    if ($job.ExitCode -ne 0) { throw "WidgetCraft uninstaller returned $($job.ExitCode)" }
  }
}

if ((Test-Path -LiteralPath $executable) -or (Get-WidgetCraftInstall) -or
    ($shortcuts | Where-Object { Test-Path -LiteralPath $_ })) {
  throw 'WidgetCraft files, shortcuts or registration remain after uninstall'
}
if (-not (Get-ChildItem -LiteralPath $testRoot -Force)) { Remove-Item -LiteralPath $testRoot }
Write-Output 'Verified per-user installation, installed app launch, and uninstallation.'
