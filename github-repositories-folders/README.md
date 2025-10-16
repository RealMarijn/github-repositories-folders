# GitHub Repository Folders (Firefox)

Organize repositories on a user's GitHub Repositories tab (`?tab=repositories`) into folders stored locally in your browser.

Key features
- Per-GitHub-user storage (each viewed profile has its own folders and assignments)
- "Add to folder" button on each repository row with a quick picker
- Create a folder inline while assigning a repo
- Repos grouped into folder sections with a collapsible header; unassigned repos stay in an "Unfoldered" section
- Dark-themed UI to match GitHub

## Install (temporary, for development)

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click "Load Temporary Add-on".
3. Select this folder and choose `manifest.json`.
4. Visit `https://github.com/<your-username>?tab=repositories`.

Notes
- Data is stored in `storage.local`, keyed by the viewed username (e.g., `MarijnSluijs`).
- The extension modifies the DOM only; no calls to the GitHub API.
- If GitHub changes their markup, selectors in `content.js` may need adjustments.

## Using it on GitHub

- On your Repositories tab, click "Add to folder" on any repo to assign it.
- Use the inline input in the picker to create a new folder and assign immediately.
- Click a folder header to collapse/expand it; collapsed state persists per user.

## Export / Import settings

Firefox closes popups when a file dialog opens, so the extension uses a persistent options page.

- Click the extension icon: a new tab opens the Manager page.
- Export: Downloads a JSON containing all usernames' folders and assignments from this browser.
- Import: Choose a JSON you previously exported; data is merged per username.
	- Existing settings on your browser win on conflicts (your current repo assignments and folder names are preserved).
	- New repos/folders from the import are appended, and collapsed-state is unioned.
- After import, any open GitHub Repositories tab should update automatically; if not, refresh the page.

## Permissions

- `storage` — save your folders and assignments locally.
- `downloads` — trigger the JSON export download.
- Host: `https://github.com/*` — to run the content script on GitHub pages.

## Development notes

Main selectors in `content.js` (as of this version):
- Repos list root: `#user-repositories-list` or `ul[data-testid="user-repositories-list"]` (fallback)
- Repo items: `li[itemprop="owns"]`
- Repo name link: `a[itemprop="name codeRepository"]`

If the list doesn’t render or repos aren’t detected, inspect the page structure and update these selectors.

## Sync across devices (optional)

You can enable Firefox Sync for these settings:
- Open the Manager page (by clicking the extension icon).
- Toggle “Enable Firefox Sync”.

Behavior
- When enabled, changes are saved to both local and Sync storage.
- On read, data from Sync and local is merged; local wins on conflicts so your current device configuration is preserved.
- This helps you carry assignments/folders across devices signed into the same Mozilla account.