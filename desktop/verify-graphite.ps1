param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$ScreenshotDirectory,
  [int]$TimeoutSeconds = 20,
  [switch]$PreviewOnly
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SetupWindow {
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, uint options);
}
'@

$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
$desktopLink = Join-Path ([Environment]::GetFolderPath('Desktop')) 'WidgetCraft.lnk'
$startMenuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'WidgetCraft.lnk'
function Find-WidgetCraftInstall {
  Get-ItemProperty -Path $uninstallKey -ErrorAction SilentlyContinue |
    Where-Object DisplayName -match '^WidgetCraft(?:\s|$)'
}
if ((Find-WidgetCraftInstall) -or (Test-Path -LiteralPath $desktopLink) -or (Test-Path -LiteralPath $startMenuLink)) {
  throw 'This UI test needs a Windows profile without an existing WidgetCraft installation.'
}

$testFolder = Join-Path ([IO.Path]::GetTempPath()) ('widgetcraft-graphite-' + [Guid]::NewGuid().ToString('N'))
$destination = Join-Path $testFolder 'WidgetCraft'
$null = New-Item -ItemType Directory -Path $testFolder
$process = $null
$okToStop = $true

function Wait-ForControl([string]$Name) {
  $until = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  $nameCondition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, $Name
  )
  while ([DateTime]::UtcNow -lt $until) {
    $process.Refresh()
    if ($process.HasExited) { throw "Setup closed before displaying «$Name»" }
    $handle = $process.MainWindowHandle
    if ($handle -ne [IntPtr]::Zero) {
      $window = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
      $match = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $nameCondition)
      if ($match -and -not $match.Current.IsOffscreen) { return $match }
    }
    Start-Sleep -Milliseconds 100
  }
  throw "Expected visible setup control «$Name»"
}

function Send-SetupCommand([int]$Id) {
  if (-not [SetupWindow]::PostMessage($process.MainWindowHandle, 0x0111, [IntPtr]$Id, [IntPtr]::Zero)) {
    throw "Could not invoke setup command $Id"
  }
}

function Save-SetupScreenshot([string]$Name) {
  if (-not $ScreenshotDirectory) { return }
  $null = New-Item -ItemType Directory -Path $ScreenshotDirectory -Force
  Start-Sleep -Milliseconds 180
  $handle = $process.MainWindowHandle
  $bounds = [SetupWindow+Rect]::new()
  if (-not [SetupWindow]::GetWindowRect($handle, [ref]$bounds)) { throw 'Could not measure setup window' }
  $bitmap = [System.Drawing.Bitmap]::new($bounds.Right - $bounds.Left, $bounds.Bottom - $bounds.Top)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $dc = $graphics.GetHdc()
  try { $rendered = [SetupWindow]::PrintWindow($handle, $dc, 2) }
  finally {
    $graphics.ReleaseHdc($dc)
    $graphics.Dispose()
  }
  try {
    if (-not $rendered) { throw 'Could not capture setup window' }
    $bitmap.Save((Join-Path $ScreenshotDirectory ($Name + '.png')), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally { $bitmap.Dispose() }
}

function Get-CheckboxHandle([string]$Name) {
  $control = Wait-ForControl $Name
  $controlHandle = [IntPtr]$control.Current.NativeWindowHandle
  if ($controlHandle -eq [IntPtr]::Zero) { throw "Checkbox «$Name» has no native handle" }
  return $controlHandle
}

try {
  $process = Start-Process -FilePath $installerPath -ArgumentList @('/currentuser', "/D=$destination") -WindowStyle Normal -PassThru
  $null = Wait-ForControl 'Установите WidgetCraft'
  Save-SetupScreenshot '01-welcome'
  Send-SetupCommand 1
  $null = Wait-ForControl 'Параметры установки'
  $desktopOption = Get-CheckboxHandle 'Ярлык на рабочем столе'
  $null = [SetupWindow]::SendMessage($desktopOption, 0x00F1, [IntPtr]::Zero, [IntPtr]::Zero)
  Send-SetupCommand 3
  $null = Wait-ForControl 'Установите WidgetCraft'
  Send-SetupCommand 1
  $null = Wait-ForControl 'Параметры установки'
  $desktopOption = Get-CheckboxHandle 'Ярлык на рабочем столе'
  if ([SetupWindow]::SendMessage($desktopOption, 0x00F0, [IntPtr]::Zero, [IntPtr]::Zero) -ne [IntPtr]::Zero) {
    throw 'The Desktop shortcut choice was lost after going back'
  }
  Save-SetupScreenshot '02-options'
  if ($PreviewOnly) {
    Write-Output 'Verified Graphite welcome, options and Back navigation.'
    return
  }
  $okToStop = $false
  Send-SetupCommand 1
  $null = Wait-ForControl 'WidgetCraft готов к запуску'
  $exe = Join-Path $destination 'WidgetCraft.exe'
  if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Setup ignored the chosen install folder' }
  if (-not (Find-WidgetCraftInstall)) { throw 'Windows uninstall registration is missing' }
  if (Test-Path -LiteralPath $desktopLink) { throw 'Setup ignored the disabled desktop shortcut' }
  if (-not (Test-Path -LiteralPath $startMenuLink)) { throw 'Start menu shortcut is missing' }
  Save-SetupScreenshot '03-finish'
  $launch = Get-CheckboxHandle 'Запустить WidgetCraft'
  $null = [SetupWindow]::SendMessage($launch, 0x00F1, [IntPtr]::Zero, [IntPtr]::Zero)
  Send-SetupCommand 1
  if (-not $process.WaitForExit(10000) -or $process.ExitCode -ne 0) { throw 'Setup did not finish normally' }
  & node (Join-Path $PSScriptRoot 'smoke.mjs') $exe
  if ($LASTEXITCODE -ne 0) { throw 'The installed app failed the desktop smoke test' }
} finally {
  if ($okToStop -and $process -and -not $process.HasExited) { Stop-Process -Id $process.Id }
  $uninstaller = Join-Path $destination 'Uninstall WidgetCraft.exe'
  if ($process -and $process.HasExited -and (Test-Path -LiteralPath $uninstaller -PathType Leaf)) {
    $uninstall = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -WindowStyle Hidden -PassThru
    if ($uninstall.ExitCode -ne 0) { throw "Uninstaller failed with exit code $($uninstall.ExitCode)" }
  }
}

if ((Find-WidgetCraftInstall) -or (Test-Path -LiteralPath $startMenuLink) -or
    (Test-Path -LiteralPath (Join-Path $destination 'WidgetCraft.exe'))) {
  throw 'The test installation did not uninstall cleanly'
}
if (-not (Get-ChildItem -LiteralPath $testFolder -Force)) { Remove-Item -LiteralPath $testFolder }
Write-Output 'Verified Graphite pages, Back navigation, optional desktop shortcut, installation, launch and uninstall.'
