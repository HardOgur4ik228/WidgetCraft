# Delivery checklist and engineering audit

The original Studio used React and Monaco in a browser, a loopback Express server, and a QuickJS worker for Scriptable. Its working features included virtual storage, iPhone transfer and widget PNG export. The initial 16 tests covered runtime, local data, transfer and placement.

| Area | Finding | Delivery check |
| --- | --- | --- |
| Desktop | Browser and system Node required | Installer and portable executable start with bundled runtimes |
| Data | Browser drafts supplement the on-disk project store | Projects reopen, secrets use sealed storage, export omits the vault |
| Editor | Per-file Monaco models and errors, limited project navigation | Command search, project search, settings, editor actions and docs |
| Runtime | API gaps, no import lookups for companion sources | Add bounded Scriptable classes and explicit module resolution |
| Preview | One active widget and fixed device profile | Compare independent renders and verify logical coordinates and PNG sizing |
| Network | Latest run only, authentication masked | Keep bounded redacted run history and support explicit reruns and mocks |
| Assistant | No provider integration | Optional streaming, explicit file sharing and review before applying any proposal |
| Release | No repository or packaging | Test, package, checksum, and keep public release behind confirmation |

## Verification

- The local suite contains 43 automated tests covering runtime compatibility, placements, sealed credentials, project archives, network mocks, and iPhone transfer.
- The Chromium scenario covers editor diagnostics and recovery, project search, settings and locale controls, templates, two independently pinned widgets, PNG export, and the 320 px and 390 px layouts.
- A 200-run QuickJS benchmark on the development PC measured 115 ms median and 306 ms p95. Process RSS after a forced collection was 90 MiB before the run and 87 MiB afterward. This is a local soak result.
- The shipped server dependency audit found zero advisories. The full npm audit reports 11 moderate advisories in build-only dependencies of Electron Builder. The build toolchain is removed from the packaged app.
- The final NSIS installer was installed for the current Windows 11 x64 user, launched, and uninstalled. The portable ZIP was freshly extracted and launched. Both verified native controls, packaged QuickJS execution, Windows-protected Keychain storage, and JavaScript drop import. The procedures live in the [desktop verification scripts](../desktop/). A separate Windows 10 machine and a physical iPhone were outside the local test environment.

## Current limits

- The Windows renderer emulates Scriptable. The [compatibility matrix](API-COMPATIBILITY.md) records Apple device services and other behaviors that require native validation.
- The assistant was verified with controlled provider streams. Testing a live remote model requires credentials supplied in WidgetCraft.
- Localization covers the main workbench and common actions. Some technical dialogs and errors remain in English.
- Debugging currently uses diagnostics, logs and network inspection. Source-level stepping and independent HTTP replay are future work.
