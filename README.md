# WidgetCraft

WidgetCraft is a standalone Windows workbench for building and previewing [Scriptable](https://scriptable.app/) JavaScript widgets. It bundles its runtime and runs locally. The app can open, edit and export JavaScript without an AI service.

![WidgetCraft editor and iPhone 15 preview](docs/screenshots/workspace.png)

## Install on Windows

| Package | Start |
| --- | --- |
| [WidgetCraft-Setup-x64.exe](https://github.com/HardOgur4ik228/WidgetCraft/releases/latest) | Run the standalone per-user installer and open WidgetCraft from Start |
| [WidgetCraft-Portable-x64.zip](https://github.com/HardOgur4ik228/WidgetCraft/releases/tag/v1.0.0) | Extract the whole ZIP and start WidgetCraft.exe from the extracted folder |

The packages target Windows 10 and Windows 11 x64 and include their runtimes. They are unsigned. Compare downloaded files with the SHA-256 manifest from the corresponding release.

To migrate from the browser-based Scriptable Studio, close WidgetCraft and copy just the GUID-named project JSON files from the original '.studio\projects' into '%APPDATA%\WidgetCraft\projects'. Retain the originals and avoid overwriting existing project files. A development checkout can instead point STUDIO_DATA at the original or a backup. Settings from the browser and the desktop use separate profiles. Local project data remains after uninstall.

## Workbench

- Open a template or drag JavaScript into the window. The desktop uses native file pickers for scripts and PNGs.
- Use **Ctrl+K** for commands, **Ctrl+Shift+F** to search the active project, **Ctrl+Enter** to run and **Ctrl+S** to save. Monaco provides file search, formatting, autocomplete, hover info, folding, multiple cursors and an optional minimap. Run diagnostics open the affected source line.
- Choose an iPhone or iPad profile. **On screen** shows widget positions in the device viewport. Use **Place widget** to compare independent renders, then move them to available slots. **Widget only** enlarges the active widget. PNG export uses 3× the logical widget dimensions.
- **Network** shows sanitized request data, response timing and a run history for the current session. In Run settings, an optional GET mock matches a specific URL. **Run again** repeats the entire script.
- Add request secrets through **Run settings → Project Keychain**. Use **Export project** from the command palette to archive source without the vault. Local metrics for the PC and Codex templates require permission for each project.
- **Coding assistant** in the command palette supports local Ollama, OpenRouter and compatible HTTPS endpoints. Choose your model and optionally attach the active file. Remote requests are explicit. The assistant streams its reply and offers a Monaco diff before applying a proposed JavaScript file.
- **Send to iPhone** shows a QR code for a single source-file download. Connect both devices to the same private Wi-Fi, scan with the iPhone camera, download the file, then open or share it to Scriptable. Links expire after five minutes. Re-enter any required keys in Scriptable on the iPhone.

[Template library screenshot](docs/screenshots/templates.png) · [Compatibility panel screenshot](docs/screenshots/compatibility.png)

## Compatibility and limits

[Scriptable API matrix and module example](docs/API-COMPATIBILITY.md)

WidgetCraft renders with browser text and graphics. iOS-only services such as native alerts, calendars, notifications and location report explicit compatibility errors. Device grid placement and appearance resemble a standard setup and can differ with iOS version, widget tint and display settings. Use a physical iPhone or iPad for final validation. Home Screen pins and run history are session-scoped. The main workbench can switch between English, Russian and Ukrainian; some dialogs, technical diagnostics and template content are in English. Debugging is based on diagnostics, logs and network inspection.

## Development

Use Node.js 24 and run:

    npm ci
    npm test
    npm run build
    npm run desktop

For a browser session, run 'npm start' and open http://127.0.0.1:4317. You can also use START.bat from the source checkout. For browser E2E tests, install Chromium with 'npx playwright-core install chromium' or set WIDGETCRAFT_CHROME to your Chromium executable, then run 'npm run test:e2e'. Use 'npm run benchmark' or 'node --expose-gc scripts/benchmark.mjs --long' to measure sandbox startup and inspect memory over repeated runs.

Run `npm run package:setup` on Windows with the .NET 8 SDK to build the standalone installer at `release/standalone/WidgetCraft-Setup-x64.exe`. The built installer contains the runtime and application package for offline installation.

[Roadmap](ROADMAP.md) · [Engineering audit](docs/DELIVERY.md) · [Release notes and packaging](docs/RELEASE.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

## Developers

- [HardOgur4ik228](https://github.com/HardOgur4ik228) — project creator and maintainer.
- OpenAI Codex — AI development assistant for implementation and testing.

WidgetCraft is independent of Apple and Scriptable. WidgetCraft’s own source is distributed under the MIT license. The interface design pass uses [unslop by Damir Sokolovsky](https://github.com/heydamir/unslop), CC BY 4.0. Third-party dependencies retain their respective licenses.
