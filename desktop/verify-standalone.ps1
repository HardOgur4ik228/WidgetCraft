param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$ScreenshotDirectory,
  [switch]$PreviewOnly,
  [string]$UpgradeFrom
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class StandaloneCapture {
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect bounds);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window, IntPtr context, uint flags);
}
'@

$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$desktopLink = Join-Path ([Environment]::GetFolderPath('Desktop')) 'WidgetCraft.lnk'
$startLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'WidgetCraft.lnk'
function Find-Install {
  Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object DisplayName -match '^WidgetCraft(?:\s|$)'
}
if ((Find-Install) -or (Test-Path -LiteralPath $desktopLink) -or (Test-Path -LiteralPath $startLink)) {
  throw 'This UI test requires a Windows profile without a WidgetCraft installation.'
}

$destination = Join-Path ([IO.Path]::GetTempPath()) ('WidgetCraft standalone ' + [Guid]::NewGuid().ToString('N'))
$executable = Join-Path $destination 'WidgetCraft.exe'
$uninstaller = Join-Path $destination 'Uninstall WidgetCraft.exe'
$profile = "$destination-test-profile"
$previousUserData = $env:STUDIO_USER_DATA
$previousData = $env:STUDIO_DATA

function Find-TestApp {
  Get-Process -Name WidgetCraft -ErrorAction SilentlyContinue | Where-Object Path -eq $executable
}

function Find-Control([string]$Id, [int]$Seconds = 20) {
  $until = [DateTime]::UtcNow.AddSeconds($Seconds)
  $idCondition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::AutomationIdProperty, $Id
  )
  while ([DateTime]::UtcNow -lt $until) {
    $setup.Refresh()
    if ($setup.HasExited) { throw "Setup exited before displaying $Id" }
    if ($setup.MainWindowHandle -ne [IntPtr]::Zero) {
      $window = [System.Windows.Automation.AutomationElement]::FromHandle($setup.MainWindowHandle)
      $control = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $idCondition)
      if ($control -and -not $control.Current.IsOffscreen) { return $control }
    }
    Start-Sleep -Milliseconds 100
  }
  throw "Standalone window is missing visible control $Id"
}

function Invoke-Control([string]$Id) {
  $control = Find-Control $Id
  $control.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

function Save-Screenshot([string]$Name) {
  if (-not $ScreenshotDirectory) { return }
  Start-Sleep -Milliseconds 300
  $null = New-Item -ItemType Directory -Force -Path $ScreenshotDirectory
  $bounds = [StandaloneCapture+Rect]::new()
  $window = $setup.MainWindowHandle
  if (-not [StandaloneCapture]::GetWindowRect($window, [ref]$bounds)) { throw 'Cannot measure installer window' }
  $bitmap = [System.Drawing.Bitmap]::new($bounds.Right - $bounds.Left, $bounds.Bottom - $bounds.Top)
  try {
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $dc = $graphics.GetHdc()
    try { $rendered = [StandaloneCapture]::PrintWindow($window, $dc, 2) }
    finally { $graphics.ReleaseHdc($dc); $graphics.Dispose() }
    if (-not $rendered) { throw 'Cannot capture installer window' }
    $bitmap.Save((Join-Path $ScreenshotDirectory "$Name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally { $bitmap.Dispose() }
}

try {
  $env:STUDIO_USER_DATA = $profile
  $env:STUDIO_DATA = Join-Path $profile 'projects'
  if ($UpgradeFrom) {
    $previous = Start-Process -FilePath (Resolve-Path -LiteralPath $UpgradeFrom).Path `
      -ArgumentList "/S /currentuser /D=$destination" -WindowStyle Hidden -Wait -PassThru
    if ($previous.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $executable) -or -not (Test-Path -LiteralPath $desktopLink)) {
      throw 'Could not prepare the previous installation for the upgrade test'
    }
  }
  $setup = Start-Process -FilePath $installerPath -PassThru
  $null = Find-Control 'WelcomeTitle'
  Save-Screenshot '01-welcome'
  Invoke-Control 'NextAction'
  $field = (Find-Control 'InstallFolder').GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  if ($UpgradeFrom -and $field.Current.Value -ne $destination) { throw 'Setup did not recognize the existing installation folder' }
  $field.SetValue('relative-folder')
  Invoke-Control 'InstallAction'
  $null = Find-Control 'SetupError'
  $field.SetValue($destination)
  $check = (Find-Control 'DesktopShortcut').GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
  if ($check.Current.ToggleState -eq 'On') { $check.Toggle() }
  Invoke-Control 'BackAction'
  $null = Find-Control 'WelcomeTitle'
  Invoke-Control 'NextAction'
  $field = (Find-Control 'InstallFolder').GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  $check = (Find-Control 'DesktopShortcut').GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
  if ($check.Current.ToggleState -ne 'Off' -or $field.Current.Value -ne $destination) { throw 'Options changed after Back' }
  Save-Screenshot '02-options'
  if ($PreviewOnly) {
    Write-Output 'Verified standalone window, folder validation and Back navigation.'
    return
  }
  Invoke-Control 'InstallAction'
  $null = Find-Control 'FinishTitle' 120
  Save-Screenshot '03-finish'
  if (-not (Test-Path -LiteralPath $executable) -or -not (Test-Path -LiteralPath $uninstaller) -or -not (Find-Install)) {
    throw 'The packaged app and uninstaller were not installed in the selected folder'
  }
  if ((Test-Path -LiteralPath $desktopLink) -or -not (Test-Path -LiteralPath $startLink)) { throw 'Shortcut preferences were ignored' }
  Invoke-Control 'OpenAction'
  if (-not $setup.WaitForExit(10000) -or $setup.ExitCode -ne 0) { throw 'Setup failed to close' }
  $launchDeadline = [DateTime]::UtcNow.AddSeconds(20)
  do {
    $appWindow = Find-TestApp | Where-Object MainWindowHandle -ne ([IntPtr]::Zero) | Select-Object -First 1
    if ($appWindow) { break }
    Start-Sleep -Milliseconds 150
  } while ([DateTime]::UtcNow -lt $launchDeadline)
  if (-not $appWindow -or -not (Test-Path -LiteralPath $profile)) { throw 'Open did not launch the installed app with its isolated test profile' }
  Find-TestApp | Stop-Process -ErrorAction SilentlyContinue
  & node (Join-Path $PSScriptRoot 'smoke.mjs') $executable
  if ($LASTEXITCODE -ne 0) { throw 'The installed app failed the desktop smoke test' }
} finally {
  $env:STUDIO_USER_DATA = $previousUserData
  $env:STUDIO_DATA = $previousData
  Find-TestApp | Stop-Process -ErrorAction SilentlyContinue
  if ($setup -and -not $setup.HasExited -and $setup.CloseMainWindow()) { $null = $setup.WaitForExit(3000) }
  if ((Test-Path -LiteralPath $uninstaller) -and (-not $setup -or $setup.HasExited)) {
    $removed = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden
    if ($removed.ExitCode -ne 0) { throw "The uninstaller failed with exit code $($removed.ExitCode)" }
  }
  if (Test-Path -LiteralPath $profile) {
    $profileDirectory = Get-Item -LiteralPath $profile
    if ($profileDirectory.FullName -eq $profile -and -not ($profileDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      Remove-Item -LiteralPath $profileDirectory.FullName -Recurse -Force
    }
  }
}

if ((Find-Install) -or (Test-Path -LiteralPath $executable) -or (Test-Path -LiteralPath $startLink)) { throw 'Installation remains after uninstall' }
Write-Output 'Verified standalone window, folder validation, Back, shortcuts, installed app launch and uninstall.'
