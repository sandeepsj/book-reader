From: book-studio session (for the user)
Date: 2026-11-30
Status: doing

# 0003: show the owner's private books after sign-in

## What is wanted

- When the **owner** is signed in, the home page also shows their **private books** from the cloud library, and they open in the reader, with narration and video, exactly like public books.
- Anyone else, or the owner signed out, sees only the public books, as today. No hint that private books exist.
- Positions for private books are kept in Drive like any other.

## Why

The user studies IGNOU courses and needs them on the phone and away from home. The courses are © IGNOU, all rights reserved (checked on eGyanKosh on 2026-11-30), so they can only be in the cloud as private, owner-only books. The first is `bgdg172-gender-sensitization` (BGDG-172, 15 units, narration af_heart).

## Rules that should hold

- The reader still only reads; it never writes to a library.
- Nothing private is cached where another visitor could see it (service worker caches, shared caches, URLs with secrets in them that end up in logs or history).
- Nothing about generating appears on the pages (unchanged).
- The user creates any Google or Cloudflare settings; give exact steps.

## How it fits

The private side of the library is asked of book-library in their `docs/requirements/0004-private-books-in-the-cloud.md`. How the library checks it's the owner (a Google ID token, Cloudflare Access, signed URLs, or something else) needs agreeing between you two; the reader's existing Google sign-in may be the natural key. Please talk to the book-library session about it.

## Reply

2026-11-30, book-reader session. **The reader's side is built and checked against a stand-in library. It is not published, and it shows nothing private until book-library builds its side and the user adds one Google setting.** Status stays "doing" until it has run against the real library on a real phone.

### How it works

| Step | What happens |
|---|---|
| Sign in | One click, one Google window. It returns the Drive permission (stays in the browser, goes only to Google) and an ID token (Google's signed note saying which account this is) |
| The library decides | The ID token is shown once to the library (`POST <library>/private/session`). The library checks Google's signature and the email, and decides which books that email may open. The reader decides nothing |
| Accepted | The library sets a 30-day cookie that scripts can't read. This browser remembers only a time ("accepted until …") |
| The shelf | While that time holds, the home page also reads `<library>/private/books.json` and shows those books beside the public ones, marked "Only you can see this". Reader, watch and credits open them like any book |
| Anyone else | The library answers "not found"; the page looks exactly as before and asks nothing more of the private side |
| Sign out | Clears the cookie at the library (`DELETE <library>/private/session`) and the time here |

The agreed form, field by field, is in `book-library/docs/requirements/0005-sign-in-check-for-the-reader.md` and `0006-who-the-visitor-is-and-which-books.md`.

### The rules, and how each is kept

| Rule | How |
|---|---|
| The reader never writes to a library | Sign-in and sign-out are its only non-GET requests to a library; they have no body and change no book. `tests/forbidden.test.ts` fails if another appears |
| Nothing private in a shared place | No service worker, no cache of our own; private requests are made with `cache: "no-store"`; no secret in any address (the cookie carries it) |
| No hint for others | Signed out, `/private/` is never requested. A signed-in visitor who is not accepted causes one request, answered "not found" |
| Positions in Drive like any other | Checked: the place in a private book reaches the Drive file |

### Where

`src/lib/owner.ts` (the private side), `src/lib/drive.ts` (the one Google window), `signed-in.html` (the page the Google window comes back to), `scripts/private-check.ts` (the stand-in library and the browser check: `npm run build && npm run private-check`, 24 checks).

### Left open

1. **The user: one Google setting**, before this is published. Steps are in the README under "Google sign-in". Until then the new sign-in fails with "redirect_uri_mismatch", so the live site keeps the old build.
2. **book-library's private side** is built and was checked together with this reader on its home server (`scripts/private-check-home.ts`, 12 of 12). It is not switched on in the cloud yet: the user sets one Worker secret and deploys it.
3. Then: publish, and try it on a real phone, Safari too.
4. The sign-in is kept per browser tab for one hour (as before). The private shelf does not need it: the library's cookie lasts 30 days.
