# AIO Test Case Link — Root Cause Analysis

**Status:** Root cause narrowed to backend URL mapping; canonical AIO response fields and web route remain unverified.  
**Scope:** Read-only code review. No code was changed and no live AIO Tests API requests were made, consistent with the reported outage.

## Executive summary

The AIO case link cell displays `—` when the frontend receives no usable `url` for a result. The backend currently fills `url` only by looking for one of four top-level response fields (`url`, `link`, `href`, or `testCaseUrl`) and accepting the value only when it is an absolute HTTP(S) URL. It does not derive a link from the returned case ID/key. Thus a response can represent successful creation and include an ID/key, while the link remains absent.

The earlier Jira `/browse/<AIO-case-key>` link was not a verified AIO detail URL. It could open a blank/invalid Jira page because an AIO case key is not necessarily a Jira issue key. That guessed-link behavior has been removed; the UI now displays `—` unless the backend returns a URL.

## Findings by layer

### 1. AIO client: extraction and result mapping

In `backend/src/aio/aioClient.ts`:

- `extractLink()` checks only `value.url`, `value.link`, `value.href`, and `value.testCaseUrl` at the response object's top level, and rejects relative URLs. See lines 144–153.
- When an existing case is found, the result maps `existing.ID || existing.id` to `aioCaseId`, `existing.key` to `aioCaseKey`, and `extractLink(existing)` to `url`. See lines 159–167.
- After creation, the result maps `created.ID || created.id` to `aioCaseId`, `created.key` to `aioCaseKey`, and `extractLink(created)` to `url`. See lines 216–223.
- No AIO web URL is built from the ID/key. This avoids returning a guessed route.

**Confirmed defect/gap:** Link extraction is limited to four top-level candidate properties. Any documented AIO URL field at another name or nested location will not be recognized.  
**Requires live/documentation verification:** Whether AIO returns a URL at all, its exact property name/nesting, and whether the create response uses the same shape as search results.

### 2. Backend route mapping

In `backend/src/routes/aio.ts`:

- The route calls `client.create()` for each submitted case and appends the returned result, or a failure result, to `results` (lines 41–60).
- It responds with `{ results }` (line 62).
- The route does not discard or rename the `url` field.

**Finding:** No URL-specific defect is evident in the route mapping; it forwards the client result as-is.

### 3. Frontend API, state, and rendering

- `frontend/src/api.ts` returns the parsed `/aio/create` response as `AioCreationResponse` (lines 54–62).
- `frontend/src/types.ts` makes `url` optional on `AioCreationResult` (lines 88–98), matching the backend's optional URL.
- `frontend/src/App.tsx` merges response results into `aioResults` keyed by `testCaseId` (lines 312–316), preserving each result's `url` field.
- The AIO Link cell renders an anchor only when `result.url` is truthy; otherwise it renders `—` (line 1589).

**Finding:** The frontend behavior is consistent with the API response. It does not synthesize or remove the URL. If `url` is missing/undefined, the dash is expected.

## Historical evidence available

- The supplied screenshot showed a successful `Created` status and case ID `5`, with `—` in the AIO Link column. This is consistent with successful creation and a missing URL in the client result.
- A prior screenshot showed a Jira `/browse/HL-TC-1` link. Code review confirmed the previous implementation constructed this from `jiraBaseUrl` and the AIO key; it was not a canonical AIO URL. This construction was removed.
- No saved raw AIO create/search responses or AIO-specific logs were found in the repository during review. Backend logs report per-case failures, but successful response bodies are not persisted/logged.
- No live requests were made because AIO Tests was reported to be experiencing an outage.

## Root cause and alternatives

### Confirmed application-level cause

The AIO Link renderer needs `result.url`. Backend `url` is optional and is populated only when the limited top-level extraction finds a valid absolute URL. The observed dash therefore means the result delivered to the UI had no usable `url`.

### Still unverified

The outage prevents confirming whether the immediate upstream reason is:

1. AIO omits a detail URL from create/search responses;
2. AIO supplies a link using a different property name or nested response shape;
3. AIO supplies a relative URL, which current extraction rejects; or
4. The response shape changed or is incomplete during the outage.

These are possibilities, not confirmed AIO API behavior.

## Minimal recommended fix (pending approval and API verification)

1. After service recovery, obtain a redacted successful create response and, if relevant, a search response; also consult the version-appropriate AIO Tests API documentation.
2. Confirm the canonical AIO web detail URL and the exact response field/path containing it. Do not infer the URL pattern from the API base, case ID/key, or Jira `/browse/` route.
3. If the response includes a canonical URL, extend `extractLink()` in `backend/src/aio/aioClient.ts` to read that exact documented field/path, validating absolute HTTP(S) URLs (or resolving a documented relative path against a documented UI base).
4. Keep mapping the resolved link into `AioCreateResult.url`. The backend route, frontend type/API contract, state merge, and existing anchor rendering can remain unchanged if `url` is returned correctly.
5. Add a focused unit test using a redacted captured response, covering both newly created and already-existing cases. Test that absent/invalid links remain absent rather than creating guessed links.
6. Verify that clicking the resulting link opens the corresponding AIO case in a browser after the outage has ended.

## Constraints respected

- No source code was modified.
- No database or additional storage was introduced.
- No mock server, queue, or automatic retry mechanism was introduced.
- No live AIO API requests were made.
- No AIO URL pattern was assumed or hardcoded.
- No UI design or behavior was changed.
- No API credentials or secret values are included in this report.
