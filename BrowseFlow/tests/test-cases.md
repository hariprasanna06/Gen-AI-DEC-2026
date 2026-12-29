# BrowseFlow OS test cases

Run these manually after loading the unpacked extension in Chrome and Edge. Confirm the extension remains usable when optional history permission is denied.

## Positive cases

1. Open the popup; verify Home, statistics, app launcher, bottom navigation and theme render.
2. Search `duplicate` on Home; choose the command and confirm a duplicate group. Confirm only redundant unpinned/inactive copies close.
3. Enter `gh` in Navigation; verify GitHub opens. Add a custom alias and verify it persists after popup/browser restart.
4. Enter `?privacy` and verify the configured search engine opens with the query encoded.
5. Save a favorite and a workspace; edit, launch, export, delete, import the export, and verify persisted values.
6. Save a session, export it, import the session JSON, and restore it; verify only regular-profile web URLs open.
7. On Tabs, filter, sort, move to a valid position, pin/unpin, focus and close a non-active unpinned tab.
8. Enable automatic grouping and create a tab whose domain already has a group; verify it joins that group. Verify an excluded domain is skipped.
9. Enable optional duplicate cleanup, then create a background duplicate of an active/pinned original; verify only the background duplicate is closed.
10. Use URL cleaner on a URL containing `utm_source` and a functional query parameter; verify only tracking parameters are removed.
11. Generate a QR for a short URL and scan it with a QR reader. Try text lengths across 17, 32, 53 and 78 UTF-8 byte boundaries.
12. Exercise uppercase/lowercase/title/sentence case, word count, URL encode/decode, duplicate-line removal and tab-link copy.
13. Verify daily/weekly Insights respond to actions and stop recording after analytics is disabled.
14. Switch system/dark/light appearance, restart the browser, and verify preference persistence.
15. Enable history access after permission prompt; verify recent history appears. Disable it and verify access is removed.
16. Use Alt+1 through Alt+5 while popup is open; verify each route.

## Negative cases

1. Submit empty, malformed, credential-bearing, `javascript:`, `file:` and `data:` URLs; verify rejection and no tab creation.
2. Submit more than 20 bulk URLs or malformed lines; verify an error and no partial opening (all entries are validated before opening).
3. Import invalid JSON, an unexpected schema, a file over 1 MB, duplicate aliases, malformed URLs, oversized workspaces and more than 100 spaces; verify rejection without partial state changes.
4. Deny optional history permission; verify other modules remain functional and no history is stored.
5. Attempt to close active or pinned tabs; verify protection and confirmation behavior.
6. Disable analytics and verify existing action history is not incremented further.
7. Generate an empty QR or input over 78 UTF-8 bytes; verify a helpful error.
8. Decode invalid URL-encoded text; verify an error toast rather than an uncaught exception.
9. Make clipboard access unavailable or denied; verify a clear error toast.
10. Revoke history permission in browser settings; verify Navigation renders a recoverable error state.

## Edge cases

1. Test tabs with an internal browser URL; verify title/actions render and URL-specific operations skip it.
2. Test duplicate URLs where one or all copies are active/pinned; verify none of the protected tabs close.
3. Test workspace import with exactly 100 URLs, 101 URLs, one workspace, and 100 total saved spaces.
4. Test Unicode titles, alias labels, QR contents and search terms; verify display is escaped and QR size is measured in UTF-8 bytes.
5. Test excluded root domains and subdomains; ensure only matching hostname boundaries are excluded (`example.com` must not exclude `notexample.com`).
6. Test quick navigation after repeated searches; ensure results remain executable and do not open stale targets.
7. Test a browser restart with saved preferences, favorites, workspaces, session and action data; verify local persistence.
8. Test private/incognito windows; verify their URLs do not appear in persisted BrowseFlow data or trigger automation.
9. Test Chrome and Edge versions with tabGroups support; if unavailable or denied, verify a clear error without affecting other features.
