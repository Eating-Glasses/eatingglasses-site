# Care team link format, version 1 (b1)

The link that stores nothing. The app builds it; the viewer at `https://eatingglasses.com/r/` (site files `r/index.html`, `r/r.js`) opens it. The report is inside the link, after the `#`. A browser never sends that part to any server.

Built links always use `/r/` (with the trailing slash), never `/r`.

## Link

    https://eatingglasses.com/r/#v1.<payload>

`<payload>` is the report as UTF-8 JSON, compressed with raw DEFLATE (RFC 1951, no zlib or gzip header), then written as base64url (RFC 4648 section 5: `A-Z a-z 0-9 - _`, NO padding `=`).

App side, with fflate 0.8.4 (pure JavaScript, the same library the viewer ships):

    import { deflateSync } from "fflate";
    const bytes = deflateSync(new TextEncoder().encode(JSON.stringify(report)), { level: 9 });
    // base64url of bytes, no padding

Viewer side: `fflate.Inflate` (streaming, so a link that claims more than it holds is stopped), then `JSON.parse`, then the shape check below.

## Limits the viewer enforces

- Payload text after `v1.`: at most 12,000 characters. The app's own ceiling is about 2,300 bytes, so this is only a guard.
- Opened size: at most 65,536 bytes.
- Whitespace anywhere in the fragment is ignored (a mail program may wrap a long link).

Anything over a limit, or any value of the wrong type or length, shows "This link could not be opened" or "This link is too large to open". The viewer never shows part of a report.

## Report JSON (`v: 1`)

All strings are plain text. The viewer draws them with `textContent`: no markup, no links, nothing is run. Control characters and the characters that reverse reading order are removed. A line break (`\n`) is kept.

| Field | Type | Required | Limits |
|---|---|---|---|
| `v` | number, exactly `1` | yes | |
| `date` | string `YYYY-MM-DD`, the snapshot date | yes | |
| `name` | string | no, only when the member chose "Put my name on it" | 80 characters |
| `tiles` | array of `{ label, value, note? }` | yes (may be empty) | 24 items; label 120, value 80, note 240 characters |
| `observations` | array of `{ title, text }` | yes (may be empty) | 12 items; title 160, text 900 characters |
| `questions` | array of `{ text }` | yes (may be empty) | 12 items; text 400 characters |

At least one of `tiles`, `observations`, `questions` must have an item; a report with nothing in it is shown as "This link is incomplete".

Fields the viewer does not know are ignored, so a later app can add fields without breaking an older viewer. Questions may carry an extra `id` (a string); the viewer ignores it today.

No reading, no email address and no other identity may be in the payload. The name travels only when `name` is present.

## What the page will draw (security review S98)

Anyone can build a link. So the page draws only the app's own sentences: every tile, observation heading, observation line and question must match the list in `r/sentences.js`, or the whole link is refused as "could not be opened". A report is never shown in part.

- New or changed app wording is added to `r/sentences.js` (with its `?v=` number in `r/index.html` raised) and is live on the site BEFORE an app update sends it. The app's tests run a copy of `r/r.js` and fail until it is.
- An entry is never removed or narrowed: links already sent keep opening.
- `name` is letters and a little punctuation (`NAME_REFUSED`): no digits, no symbols, no dose or "checked" words, never "Eating Glasses". The app applies the same expression. It is drawn in quotes on its own line. A name in plain words cannot be fully policed.
- A field that is not listed above (`sections` included) is ignored and never drawn.
- Inside a frame the page draws nothing of the link.

## Versions

- `v1` links open FOREVER. Every later viewer change is additive. `tests/fixtures/viewer-v1-frozen.txt` is a real v1 link kept in the repo, and a test keeps it opening.
- A link whose version is higher than the viewer knows shows "This link needs a newer page".

## What the page does with the link

1. Reads `location.hash` once.
2. Opens and checks it in memory. Nothing is stored (no cookie, no storage), nothing is sent.
3. Calls `history.replaceState` to drop the `#...` from the address bar and this tab's history entry. After a reload the page says "This summary is closed" and asks to open the link again. This does NOT clean the browser's history list: the full link, summary included, stays in History (and in any synced history) until someone clears it. It also stays wherever the link was sent.

The link is NOT encrypted: anyone who sees the whole link can read the summary (the app's words say so).
