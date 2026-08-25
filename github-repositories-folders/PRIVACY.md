# Privacy Policy — GitHub Repository Folders

**Last updated: 2026-08-25**

GitHub Repository Folders does not collect, transmit, or sell any user data. There is no analytics, tracking, telemetry, or remote server involved.

## What data the extension stores

The extension stores the folders you create and which repositories you've assigned to them. This data is:

- Saved only in your browser's local extension storage (`storage.local`), keyed by the GitHub username whose Repositories tab you're viewing.
- Never sent to the developer, to GitHub, or to any third party.
- Never leaves your browser except through the optional features described below, which you control.

## Optional sync (storage.sync)

If you enable the "Sync across devices" setting, your folder data is also saved to `storage.sync`. This uses your browser vendor's own account sync feature (e.g., Firefox Sync / Mozilla Account, or Chrome Sync), so it can follow you to your other signed-in devices. This is:

- Off by default.
- Handled entirely by your browser vendor's sync infrastructure — the extension does not operate or have access to any server of its own.

## Optional export/import

The extension can export your folder data to a JSON file on your device when you click "Export," using the `downloads` permission. This only happens when you explicitly trigger it. Import reads a JSON file you choose from your device. Neither action sends data anywhere outside your browser.

## Permissions

- **storage** — save your folders and repository assignments locally (and, optionally, via browser sync).
- **downloads** — save your exported folder data as a JSON file on your device, only when you click "Export."
- **Host access to `https://github.com/*`** — needed so the extension's content script can run on GitHub's Repositories tab to display and manage your folders. The extension does not read or transmit any GitHub data beyond what's shown in the page DOM, and only to build the folder UI locally.

## Contact

For questions about this policy, open an issue on the project's GitHub repository: https://github.com/MarijnSluijs/github-repositories-folders
