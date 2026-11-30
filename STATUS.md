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
| Sync, position storage, joining with Drive, Drive file calls (against a stand-in) | `npm test` (50 tests) |

## Not checked yet

| What | Why |
|---|---|
| Google sign-in, end to end | The client id is set and the button shows. The sign-in itself (Google's window, the Allow step) has to be pressed by a person |
| Formulas drawn with KaTeX | No public book has transcribed formulas; the code is carried over from smart-reader unchanged |
| A real phone and Safari | Checked in Chrome at phone width only |
| The home library server (`?library=http://127.0.0.1:4321`) | It was not running |

## Waiting on

- **The user:** try "Keep my place in Google Drive" once on the live site. The Google app is in "Testing", so only the 3 test users listed in the `public` Google Cloud project can sign in until it is published.
- **The user:** the site's name. The pages say "Book Reader" for now.
- **The user:** a contact for licence or takedown questions, if one should be shown on the credits page.

## Requests sent

- book-library: `docs/requirements/0005-sign-in-check-for-the-reader.md` (the sign-in check for private books; waiting for their reply)

## Next

1. Requirement 0003, private books for the signed-in owner. The sign-in check is agreed with book-library (see `docs/requirements/0004-owner-sign-in-for-private-books.md`): a Google ID token once, then a cookie on `<library>/private/`; the exact form is in `book-library/docs/requirements/0005-sign-in-check-for-the-reader.md`. Nothing built yet; waiting for the user to agree the plan, and for book-library to build its side.
1. Requirement 0003, private books for the signed-in owner: agreeing the sign-in check with book-library. Nothing built yet.
2. Possible request to book-library for `format-v2`: the text split by chapter, so a large book does not load in one 43 MB piece.
