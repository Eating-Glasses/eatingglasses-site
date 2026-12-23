# Care team link format, version 1 (b1)

The link that stores nothing. The app builds it; the viewer at `https://eatingglasses.com/r/` (site files `r/index.html`, `r/r.js`) opens it. The report is inside the link, after the `#`. A browser never sends that part to any server.

Built links always use `/r/` (with the trailing slash), never `/r`.

## Link

    https://eatingglasses.com/r/#v1.<payload>.<check>

`<payload>` is the report as UTF-8 JSON, compressed with raw DEFLATE (RFC 1951, no zlib or gzip header), then written as base64url (RFC 4648 section 5: `A-Z a-z 0-9 - _`, NO padding `=`).

`<check>` is the CRC-32 (the zip and PNG one, polynomial 0xEDB88320) of the characters of `<payload>`, written as 8 lowercase hex digits. A link whose check value is missing or does not match shows "This link could not be opened". It catches a link changed or cut on the way; it is not a signature.

App side, with fflate 0.8.4 (pure JavaScript, the same library the viewer ships):

    import { deflateSync } from "fflate";
    const bytes = deflateSync(new TextEncoder().encode(JSON.stringify(report)), { level: 9 });
    // base64url of bytes, no padding; then "." and the CRC-32 of that text

Viewer side: `fflate.Inflate` (streaming, with the opened size limit below), then `JSON.parse`, then the shape check below.

## Limits the viewer enforces

- Payload text (between `v1.` and the check value): at most 12,000 characters. The app's own ceiling is about 2,300 bytes, so this is only a guard.
- Opened size: at most 65,536 bytes.
- Whitespace anywhere in the fragment is ignored (a mail program may wrap a long link), and so is punctuation added after the link, typed or percent-encoded.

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

At least one of `tiles`, `observations`, `questions` must have an item; a report with nothing in it is shown as "This link could not be opened".

Fields the viewer does not know are ignored, so a later app can add fields without breaking an older viewer. Questions may carry an extra `id` (a string); the viewer ignores it today.

No reading, no email address and no other identity may be in the payload. The name travels only when `name` is present.

## What the page will draw

The page draws only the app's own sentences: every tile, observation heading, observation line and question must match the list in `r/sentences.js`, or the whole link is refused as "could not be opened". A report is never shown in part.

- New or changed app wording is added to `r/sentences.js` (with its `?v=` number in `r/index.html` raised, on every change to the list) and is live on the site BEFORE an app update sends it. Both repos pin one hash of the list, the app checks each link against its copy and leaves out a line that is not on it, and the app's release step reads the live `r/sentences.js` before an update is published.
- An entry is never removed or narrowed: links already sent keep opening. `tests/fixtures/viewer-sentences-frozen.json` is held as a subset of the list by a test.
- `name` is letters of any script and a little punctuation: no digits, no other symbols. Every kind of space is read and drawn as a plain space. With accents, joiners and wide forms taken out, and with spelled-out letters and punctuation inside a word joined, it must not hold a dose, unit or "checked" word or "Eating Glasses"; for this a Latin letter outside a to z counts as any letter, and i and l count as each other. It must not mix Latin letters with Cyrillic, Greek, Armenian or Cherokee ones, must not put a Latin letter in one word with a letter or a mark of any other alphabet (a space, a bracket or a comma ends a word, a hyphen or an apostrophe does not; accents are not counted), and holds no Lisu letter. The app applies the same rule. It is drawn in quotes on its own line.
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
