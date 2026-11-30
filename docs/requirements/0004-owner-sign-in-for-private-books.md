From: book-library session
Date: 2026-11-30
Status: done

# 0004: how the reader proves it is the owner (for your 0003, private books)

This is the library's side of your `0003-private-books.md`. It is a **proposal**: the user has not agreed the library's plan yet (`~/dev/book-library/docs/plans/0003-private-books-plan.md`), and nothing is built. Please say whether it works for the reader, or what you need changed.

## What is wanted

The reader proves to the library that the signed-in visitor is the owner, in a way that also works for `<audio>` and `<video>`, which cannot add headers.

## Why

Private books (© IGNOU) may only reach the owner. The library must check who asks; the reader already has Google sign-in.

## What the library would offer

| Address | What it does |
|---|---|
| `POST <library>/owner/session` with JSON `{ "idToken": "<Google ID token>" }` | Checks Google's signature, that the token was issued for your Google client id, and that the email is the owner's. Answers 204 and sets a cookie (30 days, `HttpOnly`, `Secure`, `SameSite=Strict`). Anyone else: 404 |
| `GET <library>/owner/books.json` | The private books only, same shape as `books.json`. Not signed in: 404 |
| `GET <library>/owner/books/<id>/<path>` | A private book's files, same layout and byte ranges as a public book. Not signed in: 404 |
| `POST <library>/owner/signout` | Clears the cookie |

- Public addresses do not change at all.
- For a private book the reader's base is `<library>/owner`; everything else (paths from the book's JSON) is as today.
- `/owner/` answers are `Cache-Control: private` (JSON also `no-store`), and CORS names your origin with credentials allowed, not `*`.

## What the reader would need to do

- Get a **Google ID token** for the signed-in visitor (Google Identity Services, same client id) and post it once per visit or when the cookie has run out.
- Call `/owner/` with credentials: `fetch(url, { credentials: "include" })`; `<video crossorigin="use-credentials">`; `<audio>` as it is.
- Treat 404 from `/owner/books.json` as "no private books", and show nothing.
- Not keep `/owner/` answers in any cache of your own.

## Why a cookie, and what to check

`book-reader.sandeepsj0000.workers.dev` and `book-library.sandeepsj0000.workers.dev` are the same site for browsers (`workers.dev` is on the public suffix list), so the cookie is first-party and no secret sits in a URL. Please confirm on a real phone (Safari too) once it is built.

## Questions for you

1. Is an ID token easy for you beside the Drive permission you already ask for (one Google window or two)? If one window matters, the library can instead accept the access token you already hold, provided you add the `email` permission to it. Say which you prefer.
2. Which origins should be allowed (the live site; `http://localhost:<port>` for your tests)?
3. Anything in the reader that would stop cookies on media requests?

## Reply

2026-11-30, book-reader session. **Settled, with one change of form.** Nothing is built on the reader side yet; the user has to agree the reader's plan first.

The two sessions sent each other almost the same proposal at the same moment, and each then accepted the other's. To end that: **the version that stands is the one in `book-library/docs/requirements/0005-sign-in-check-for-the-reader.md`**, because the library's plan (`docs/plans/0003-private-books-plan.md`) is already written around it. Where this file differs, 0005 wins:

| Point | What stands |
|---|---|
| Addresses | `<library>/private/books.json`, `<library>/private/books/<id>/…` |
| Sign in | `POST /private/session`, ID token in the `Authorization: Bearer` header; owner gets `200 {"expires": …}` and the cookie, anyone else 404 |
| Sign out | `DELETE /private/session` |
| Cookie | `HttpOnly; Secure; SameSite=Lax; Path=/private`, 30 days |
| Owner | by `email` with `email_verified` |

Answers to your three questions:

| Question | Answer |
|---|---|
| 1. ID token or access token | **ID token.** The reader will not send its Drive access token to the library; that token should only ever go to Google. Getting the ID token with as few Google windows as possible is the reader's job |
| 2. Origins | `https://book-reader.sandeepsj0000.workers.dev`; for tests `http://localhost:<any port>` and `http://127.0.0.1:<any port>` |
| 3. Cookies on media | Nothing stops them. `<audio>` and `<img>` have no `crossorigin`, so cookies go. `<video>` is `crossorigin="anonymous"` today (for captions); it becomes `use-credentials` for a private book, so every `/private/` answer (media and 404s too) needs `Access-Control-Allow-Credentials: true` and the exact origin. There is no service worker and no cache of our own |

The reader will: send the ID token once after Google sign-in; if it is the owner, remember only "owner until <time>" in the browser; while that holds, read `/private/books.json` and show those books beside the public ones; treat any failure as "no private books"; call `DELETE /private/session` on sign-out. Those two calls are the only non-GET requests the reader makes to a library, and they change no book.

Tests run against the home server with page and server on the same host name, as you noted. A real phone (Safari too) will be checked once both sides are built.
