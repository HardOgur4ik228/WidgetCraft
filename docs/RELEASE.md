# WidgetCraft releases

## 1.0.1

The standalone Graphite installer has a dedicated window with folder and shortcut options, installation progress, and a button to open WidgetCraft when setup finishes. The application package and setup runtime are bundled in one executable for offline installation on Windows x64.

The release consists of `WidgetCraft-Setup-x64.exe` and its `SHA256SUMS.txt` manifest. The tagged source is available through GitHub Releases. The Windows executable is unsigned.

On Windows x64 with Node.js 24 and the .NET 8 SDK, run `npm ci`, `npm test` and `npm run package:setup`. The installer is written to `release/standalone/WidgetCraft-Setup-x64.exe`. Run `desktop/verify-standalone.ps1` with that path as `-Installer` to verify installation, launch and uninstall in a Windows profile without an existing WidgetCraft installation.

## 1.0.0

WidgetCraft brings the widget editor, Scriptable sandbox, device previews and Wi-Fi transfer to a Windows desktop app.

- `WidgetCraft-Setup-x64.exe` installs the app for the current Windows user.
- `WidgetCraft-Portable-x64.zip` contains the bundled executable. Extract the entire archive before opening `WidgetCraft.exe`.
- `WidgetCraft-v1.0.0-source.zip` contains the source represented by the release tag.
- `SHA256SUMS.txt` lists the SHA-256 digest of each archive and installer.

The unsigned distribution can show a Windows reputation prompt. Download files from the maintained repository and compare their checksums before installing. Uninstalling the app retains project data.

The runtime emulates Scriptable APIs on Windows. Device-owned calendar, alerts, location and similar platform services report explicit compatibility errors. Confirm visual results on the target iPhone or iPad.

### Reproduce the 1.0.0 artifacts

On Windows x64, run `npm ci`, `npm test`, `npm run build`, `npm run test:e2e` and `npm run package:win`. After tagging the verified commit, create a source archive with `git archive --format=zip --prefix=WidgetCraft-1.0.0/ --output=release/WidgetCraft-v1.0.0-source.zip v1.0.0`. Run `node scripts/checksums.mjs` to write the manifest.

The CI workflow produces Windows build artifacts without publishing a release. Review the installer, ZIP and manifest before approving publication.
