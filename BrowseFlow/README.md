# BrowseFlow OS

**Your browser. Your workspace. Simplified.**

A local-only productivity popup for Chrome and Microsoft Edge, built with Manifest V3, native browser APIs, HTML, CSS and JavaScript modules. No build step, framework, backend, external service, remote script or package manager is used.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `BrowseFlow` folder containing `manifest.json`.
4. Pin BrowseFlow OS from the Extensions menu to keep it accessible.

## Install in Microsoft Edge

1. Open `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `BrowseFlow` folder containing `manifest.json`.
4. Pin BrowseFlow OS from the Extensions menu.

After editing source files, reload the extension on the browser's extensions page. Open the extension popup to use the dashboard.

## Features

- **Home:** tab/space counts, command and tab search, app links, favorites, quick grouping and duplicate review.
- **Tabs:** filter, sort by URL, move by position, pin/unpin, focus, group by domain, close selected tabs and review/remove duplicates. Active and pinned tabs are protected from automatic or bulk closure.
- **Navigation:** editable aliases (defaults: `gh`, `yt`, `mail`), search shortcuts using `?words`, favorites, bulk URL opening (up to 20 at once), and optional recent history.
- **Spaces:** save/launch/edit/delete tab workspaces, save/restore a session, and import/export workspace and session JSON.
- **Automation:** disabled by default; optional grouping of matching domains (including initially ungrouped tabs) and background duplicate handling, domain exclusions and reusable focus/organize actions. Duplicate cleanup only closes a background unpinned copy when an active or pinned original exists.
- **Tools:** tracking-parameter URL cleanup, local QR SVG generation (QR versions 1-L through 4-L; maximum 78 UTF-8 bytes), text case/format tools, word/character counts, URL encoding/decoding, duplicate-line removal, and tab-link copying.
- **Insights:** local daily/weekly action summaries, workspace launches and a clearly labeled estimated click-savings metric. Analytics can be disabled.
- **Settings:** system/dark/light themes, search engine, local data import/export, optional history permission and reset. While the popup is open, Alt+1…Alt+5 routes to Home, Tabs, Spaces, Tools and Settings.

## Permissions and privacy

- `storage`: store BrowseFlow preferences, workspaces, favorites and optional local action summaries.
- `tabs`: inspect/manage tabs, launch URLs and implement tab controls. Incognito tabs are excluded from listing, automation and persistence.
- `tabGroups`: group tabs by domain.
- `history` is optional and requested only after the user activates history access in Navigation. Denial is handled without blocking other features.
- No host permissions are requested; BrowseFlow does not inject scripts into websites. All data remains in the browser's local extension storage unless the user explicitly exports it.

## Data limits and safety

- Imports are size-limited to 1 MB, parsed as JSON and checked for expected shape, URL schemes and collection limits.
- Only `http:` and `https:` URLs are accepted for navigation, workspaces, aliases and favorites.
- Bulk opening is capped at 20 URLs; spaces are capped at 100 and each space at 100 URLs.
- Automation is opt-in. The extension does not close an active or pinned tab. Destructive bulk and individual closures require confirmation.
- Reset clears BrowseFlow's local extension storage; it does not clear browser history, bookmarks, tabs or other extension data.

## QA

See [tests/test-cases.md](tests/test-cases.md) for positive, negative, and edge-case checks. Browser runtime behavior should be verified in Chrome and Edge after loading unpacked; this source-only workspace does not include an automated browser harness.
