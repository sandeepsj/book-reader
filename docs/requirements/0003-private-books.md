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

(to be written by the book-reader session)
