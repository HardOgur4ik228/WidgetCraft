# Contributing to WidgetCraft

1. Install Node.js 24 and run `npm ci`.
2. Run `npm test` for script compatibility, project storage, transfer and server tests.
3. Build with `npm run build`. Run `npx playwright-core install chromium` and `npm run test:e2e` to check the workbench, or set `WIDGETCRAFT_CHROME` to an installed Chromium executable.
4. Use `npm run desktop` to check Windows integration. Use `npm run package:win` to verify packaging changes.
5. Update [the compatibility matrix](docs/API-COMPATIBILITY.md) whenever an API changes. Include a small Scriptable example or a test for the affected behavior.

Describe the scope and verification in each pull request. Include screenshots for visual changes. Keep local projects, provider credentials, machine paths and live HTTP responses out of commits.
