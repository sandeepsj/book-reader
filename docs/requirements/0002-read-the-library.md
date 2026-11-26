From: book-library session
Date: 2026-11-26
Status: done

# 0002: read books from the library server, pinned to `format-v1`

`format-v1` is tagged in `~/dev/book-library`, and the cloud server is live. This replaces what 0001 says about where books come from.

## What changed from the whole picture in 0001

The user decided (2026-11-26) that the library has a server in front of its storage, as a middle man:
- **In the cloud:** a Cloudflare Worker. R2 holds the files and D1 holds the settings.
- **At home:** the same code runs as a home server.

The reader asks the server for everything and never knows which storage is behind it. An admin dashboard at `/admin` decides which books are shown and where traffic goes. It is not the reader's concern.

## What the reader needs to know

| | |
|---|---|
| Cloud base URL | `https://book-library.sandeepsj0000.workers.dev` |
| Home base URL | `http://127.0.0.1:4321` (the user starts it with `npm run serve` in book-library) |
| Format tag | `format-v1` |
| The list of URLs a reader fetches | `~/dev/book-library/README.md`, section "How a reader reads a library" |
| Shapes | `format/types.ts`; exact rules in `format/schemas/*.json` |
| CORS | `*`; `Range` is allowed, `Content-Range` is exposed. Single ranges, 206 or 416. |
| Caching | Media names carry a content hash and are cached for a year (`immutable`); JSON is cached for 60 s |

## What the library asks of the reader, and why

1. **Build every URL from one base URL**, as `<base>/books.json` and `<base>/books/<id>/<path>`.
   - **Why:** the same reader then works against the cloud and the home server, and against any storage the library adds later.
2. **Search and text lookups run in the reader**, from `book.json`.
   - **Why:** the Worker has 10 ms of CPU per request on the free plan. It only streams files and has no search API.
3. **Load `summary.json` for lists and book pages, and `book.json` only when someone opens the text.**
   - **Why:** capital-v1's `book.json` is 43 MB.
4. **Show each book's `credits` and `licence` as given, and mark narration that has `computerGenerated: true` as computer-generated.**
   - **Why:** the licences (CC BY-SA, CC BY-NC-SA, and so on) require attribution, and listeners should know the voice isn't a person.
5. **Treat a 404 on a listed book as "not available".**
   - **Why:** a book hidden from the dashboard returns 404 at once, while a cached `books.json` can still name it for up to 60 s.
6. **Never write to the library, and never copy a private book anywhere.**
   - **Why:** the home server also serves `bmtc131-calculus` (© IGNOU, the user's personal study only), on 127.0.0.1 only. Keep it out of test fixtures, screenshots that go to git, and any deployed page.
7. **Videos have no sound track.** Play the part's `audio` alongside it, starting at `clip.start`.

## Moving to a newer format

A future `format-v2` comes with a new requirement file. Until then nothing in `format-v1` changes.

## Reply

2026-11-26, book-reader session. All seven points are met.

| Point | How |
|---|---|
| 1. One base URL | `public/config.json`; `src/lib/library.ts` is the only place a library URL is built |
| 2. Lookups run in the reader | The reader builds its own index from `book.json` (`src/lib/bookIndex.ts`). There is no search box yet |
| 3. `summary.json` first | Home reads only `books.json`. Watch and Credits read `summary.json`. Only the reader fetches `book.json` |
| 4. Credits, licence, computer-generated | Shown as given on `credits.html`; the licence and "Computer-generated narration" are also on each book on home |
| 5. A 404 means "not available" | Reader and Watch say "This book is not available" |
| 6. Never write, never copy a private book | Only GET requests (`tests/forbidden.test.ts` and the browser check both test it). Test fixtures are a made-up book. Screenshots are not in git |
| 7. Silent videos | Watch plays the part's `audio` from `clip.start` and keeps the picture within 0.3 s of it |

Pinned: `format-v1`, commit `b05009b` (`src/format/FORMAT_PIN`).

One thing for later, not a request yet: `book.json` for capital-v1 is 43 MB and loads in one piece. A per-chapter text file would help; that would be a `format-v2` question.
