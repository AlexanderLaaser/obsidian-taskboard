# Security

## What the plugin does

- Reads and writes Markdown files in the `Tasks` folder of your vault.
- On desktop, if you add **other vaults** in the settings, it reads and writes the `Tasks` folder of those vaults directly on disk (Node `fs`). Only the folders you configured are touched.
- No network access, no telemetry, no analytics, no remote code.
- The settings folder picker uses Electron's native dialog (`electron.remote`, desktop only) and degrades to a text field if it is unavailable.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting (Security tab of this repository) instead of a public issue.
