# Status

Kept current by this repo's session. Others read it; only this repo's session writes it.

- **Format version used:** `format-v1` (book-library commit `b05009b`, see `src/format/FORMAT_PIN`)
- **Live at:** https://book-reader.sandeepsj0000.workers.dev (Cloudflare, static files). Code: https://github.com/sandeepsj/book-reader
- **Library read:** `https://book-library.sandeepsj0000.workers.dev` (set in `public/config.json`)
- **Last updated:** 2026-11-30

## Works now (checked)

| What | How it was checked |
|---|---|
| Home: 6 books with covers, author, licence, progress ribbon | `npm run smoke`; screenshots at 390 px and 1280 px |
| Reader: text, narration, word marked in step, play/pause, speed, seek, chapters, pictures, narration picker | `npm run smoke` on all 6 books; play, seek, 1.5x, reload lands on the same word (relativity) |
| Focus layout: the line being read keeps its height (moved 1 px in 20 s of playing), other lines fade, pause restores them; the default on every screen until the visitor picks another | `npm run smoke`; screenshots at 390 px (light and dark) and 1280 px |
| Capital (43 MB text) opens and shows its first word | `npm run smoke` |
| Watch: video with narration alongside, captions from the library | `npm run smoke` on for-humans-to-know: picture and sound within 0.05 s |
| Credits: licence and source per book, "computer generated" beside such narrations, non-commercial note | `npm run smoke` |
| The published site | `npm run smoke` against the live address: 28 of 28 checks |
| A book that is not in the library says so | `npm run smoke` |
| The pages only send GET requests, only to the site and the library | `npm run smoke` (239 requests) |
| No generation controls or local-service calls in the built pages | `npm test` (`tests/forbidden.test.ts`) |
| Sync, position storage, joining with Drive, Drive file calls (against a stand-in) | `npm test` (58 tests) |
| Private books, reader side (not published yet): one Google window; the accepted visitor sees the private book, reads it with narration, watches it with captions; anyone else sees no change; sign-out removes it; no secret in any address | `npm run private-check`: 24 of 24 against a stand-in library and a stand-in Google; screenshots at 390 px and 1280 px |
| Private books against book-library's real home server (their code, a stand-in Google that signs real tokens): sign-in accepted, private JSON, `<audio>`, `<video>` with seeking, captions all load with the cookie; another account and a forged token get 404; sign-out ends it | `scripts/private-check-home.ts`: 12 of 12 |

## Not checked yet

| What | Why |
|---|---|
| Google sign-in, end to end | The new one-window sign-in was checked against a stand-in for Google only. The real window (and the Allow step) has to be pressed by a person, after the redirect address is added |
| Private books against the live library | Its `/private/` side is built but not switched on (the user sets one secret and deploys it) |
| Formulas drawn with KaTeX | No public book has transcribed formulas; the code is carried over from smart-reader unchanged |
| A real phone and Safari | Checked in Chrome at phone width only |
| The home library server (`?library=http://127.0.0.1:4321`) | It was not running |

## Waiting on

- **The user:** add the redirect address to the Google client (README, "Google sign-in"). The new sign-in does not work without it, so the live site still runs the build from before private books.
- **The user, in book-library:** switch on its private side (one Worker secret, then deploy; see "Still to do" in its `docs/requirements/0006-…` reply).
- **The user:** try "Keep my place in Google Drive" once on the live site. The Google app is in "Testing", so only the 3 test users listed in the `public` Google Cloud project can sign in until it is published.
- **The user:** the site's name. The pages say "Book Reader" for now.
- **The user:** a contact for licence or takedown questions, if one should be shown on the credits page.

## Requests sent

- book-library: `docs/requirements/0005-sign-in-check-for-the-reader.md` (the sign-in check for private books; waiting for their reply)

## Next

1. Private books (0003): publish once the two items under "Waiting on" are done, then check on a real phone (Safari too).
2. Possible request to book-library for `format-v2`: the text split by chapter, so a large book does not load in one 43 MB piece.
