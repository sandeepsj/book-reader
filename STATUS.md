# Status

Kept current by this repo's session. Others read it; only this repo's session writes it.

- **Format version used:** `format-v1` (book-library commit `b05009b`, see `src/format/FORMAT_PIN`)
- **Live at:** https://book-reader.sandeepsj0000.workers.dev (Cloudflare, static files). Code: https://github.com/sandeepsj/book-reader
- **Library read:** `https://book-library.sandeepsj0000.workers.dev` (set in `public/config.json`)
- **Last updated:** 2026-12-29

## Works now (checked)

| What | How it was checked |
|---|---|
| Home: 6 books with covers, author, licence, progress ribbon | `npm run smoke`; screenshots at 390 px and 1280 px |
| Reader: text, narration, word marked in step, play/pause, speed, seek, chapters, pictures, narration picker | `npm run smoke` on all 6 books; play, seek, 1.5x, reload lands on the same word (relativity) |
| Focus layout: the line being read keeps its height (moved 1 px in 20 s of playing), other lines fade, pause restores them; the default on every screen until the visitor picks another | `npm run smoke`; screenshots at 390 px (light and dark) and 1280 px |
| Capital (43 MB text) opens and shows its first word | `npm run smoke` |
| Watch: video with narration alongside, captions from the library | `npm run smoke` on for-humans-to-know: picture and sound within 0.05 s |
| Watch (live 2026-12-09): frame preview on the seek line. Hover (mouse) or drag (touch) shows the picture at that spot and its time; the box stays on screen; the bar does not fade while you point at it | `npm run smoke` (hover at 2%, 50%, 98%: frame within 0.2 s; hides on leave); a phone drag tried once at 390 px; screenshots at 390 px and 1280 px |
| Watch (not deployed yet, 2026-12-29): the bar gets out of the way on a phone. It hides after 3 s of playing, also in full screen and after a pick from a list; an arrow in its corner hides it; a tap on the picture hides or shows it and no longer pauses (a mouse click still does) | `npm run smoke` steps `watch` and `discuss`, against a small stand-in library in Chromium with touch (the real library could not be reached from that session); screenshots at 390, 844x390 and 1280 px. Not tried on a real phone |
| Credits: licence and source per book, "computer generated" beside such narrations, non-commercial note | `npm run smoke` |
| The published site | `npm run smoke` against the live address: 39 of 39 checks (2026-11-30, with the private-books build) |
| Discuss (0005), reader and watch: copies the text (book id, chapter, word id, passage; captions just heard on watch), Fresh session opens `claude.ai/code?prompt=…`, a pasted session link is kept per book and reopened after a reload, Forget, other sites' links refused, arrow keys and `d` key, page keys don't reach the player | `npm run smoke` (30 Discuss checks at 390 px and 1280 px); `npm test` (text, link check, captions passage, saving rules) |
| `claude.ai/code?prompt=…` fills the box and waits for Enter (with a "Use caution" note) | Tried once in Chrome on the laptop, signed in; not sent |
| A book that is not in the library says so | `npm run smoke` |
| The pages only send GET requests, only to the site and the library | `npm run smoke` (239 requests) |
| No generation controls or local-service calls in the built pages | `npm test` (`tests/forbidden.test.ts`) |
| Sync, position storage, joining with Drive, Drive file calls (against a stand-in) | `npm test` (65 tests) |
| Private books, reader side (published 2026-11-30): one Google window; the accepted visitor sees the private book, reads it with narration, watches it with captions; anyone else sees no change; sign-out removes it; no secret in any address | `npm run private-check`: 24 of 24 against a stand-in library and a stand-in Google; screenshots at 390 px and 1280 px |
| Private books against book-library's real home server (their code, a stand-in Google that signs real tokens): sign-in accepted, private JSON, `<audio>`, `<video>` with seeking, captions all load with the cookie; another account and a forged token get 404; sign-out ends it | `scripts/private-check-home.ts`: 12 of 12 |

## Not checked yet

| What | Why |
|---|---|
| Google sign-in, end to end | The new one-window sign-in was checked against a stand-in for Google only. The real window (and the Allow step) has to be pressed by a person, after the redirect address is added |
| Private books against the live library, signed in | The live private side answers as agreed signed out (preflight names this site; `/private/books.json` is 404). Signed in needs the real Google window |
| Formulas drawn with KaTeX | No public book has transcribed formulas; the code is carried over from smart-reader unchanged |
| A real phone and Safari | Checked in Chrome at phone width only |
| Discuss on a phone and a TV browser, and the saved link following to another device through Drive | Needs a person on those devices; Drive saving was checked against a stand-in only |
| The home library server (`?library=http://127.0.0.1:4321`) | It was not running |

## Waiting on

- **The user:** publish the phone fix for the watch page's bar (`npm run deploy`), then try it on the phone in full screen.
- **The user:** sign in once on the live site on the phone (Safari too) and open a private book. This is the one step a person has to press.
- **The user:** try "Keep my place in Google Drive" once on the live site. The Google app is in "Testing", so only the 3 test users listed in the `public` Google Cloud project can sign in until it is published.
- **The user:** try Discuss once on the phone and the TV: Fresh session, then paste the new session's address to keep it.
- **The user:** add book-library's connector in Claude (how: book-library's reply in its `0008-connector-changes-to-0003.md`). The Discuss text names its tool, `get_context` (0006). Until it is added, Claude has the passage only.
- **The user:** the site's name. The pages say "Book Reader" for now.
- **The user:** a contact for licence or takedown questions, if one should be shown on the credits page.

## Requests sent

- book-library: `docs/requirements/0005-sign-in-check-for-the-reader.md` (the sign-in check for private books; waiting for their reply)

## Next

1. Private books (0003): published on 2026-11-30. Close the requirement once the user has opened a private book on the phone.
2. Possible request to book-library for `format-v2`: the text split by chapter, so a large book does not load in one 43 MB piece.
