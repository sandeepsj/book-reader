# book-reader

The public reading experience as static pages. It reads a [book-library](../book-library) by plain URLs, never writes to it, and has no server of its own. Public repo.

Start here: [CLAUDE.md](CLAUDE.md), [the first requirement](docs/requirements/0001-first-build.md) and [STATUS.md](STATUS.md).

## The pages

| Page | File | What it does |
|---|---|---|
| Home | `index.html` | The shelf: every book with its cover, author, licence and how far you have read |
| Reader | `read.html?book=<id>` | Text with narration; the spoken word is marked; play, pause, speed, seek, chapters, pictures, formulas, Discuss |
| Watch | `watch.html?book=<id>` | A book's videos in order, with the narration playing alongside; Discuss (key `d`) |
| Credits | `credits.html` (`?book=<id>` for one book) | Source, licence and narration credits for each book; site and privacy notes |

**Discuss** (reader and watch) copies a short text about the place (book id, chapter, word id, the passage; on the watch page the captions just heard) and offers: the visitor's saved Claude Code session for this book, a fresh one at `claude.ai/code?prompt=…`, or a session link to paste and keep. One link per book, kept with the visitor's place (this browser, and their Google Drive when signed in). Only `https://claude.ai/code/…` links are kept. See `src/lib/discuss.ts`.

Reader extras: `?mode=read` (text only), `?mode=listen` (the sentence shown large), `?narration=<id>`.

The reader has three layouts: **Pages** (a spread turned by hand), **Scroll**, and **Focus**. In Focus, while the narration plays, the line being read stays at one height on the screen, the other lines fade, and the text scrolls by itself. Pausing or scrolling by hand shows everything again. Everyone starts in Focus; a layout picked from the top bar is remembered.

## Run it

Needs Node 22.

| Do | Command |
|---|---|
| Install | `npm install` |
| Work on it (port 5180) | `npm run dev` |
| Build into `dist/` | `npm run build` |
| Serve the build (port 5181) | `npm run preview` |
| Unit tests and the guard test | `npm test` |
| Publish | `npm run deploy` |
| Browser check with screenshots | `npm run build && npm run preview`, then in another terminal `npm run smoke` |

`npm run smoke` drives Google Chrome on this machine against the built site and the real library. Screenshots go to `shots/` (not in git).

## The one setting

`public/config.json`:

```json
{ "library": "https://book-library.sandeepsj0000.workers.dev", "googleClientId": "" }
```

- `library`: the library's base URL. Every file is read from under it.
- `googleClientId`: empty means the Google Drive button is not shown. See "Google sign-in" below.
- To test against the home library server, start it (`npm run serve` in book-library) and add `?library=http://127.0.0.1:4321` to any page. The override only accepts an address on this computer.

## How it reads the library (format v1)

| What | URL |
|---|---|
| Book list | `<base>/books.json` |
| A book's small file (loaded first) | `<base>/books/<id>/summary.json` |
| A book's text (only when it is opened) | `<base>/books/<id>/book.json` |
| Word timings, audio, pictures, videos, captions | `<base>/books/<id>/<path given in the book's JSON>` |

- `src/lib/library.ts` is the only place that builds a library URL. It only sends plain GET requests.
- The format's types are a copy of book-library's `format/` at a pinned tag, in `src/format/`. `src/format/FORMAT_PIN` says which. To move to a newer tag: `npm run format:pull -- format-v2`, then `npm test`. Never edit `src/format/` by hand.

## A visitor's own data

- Place per book, speed and layout are kept in the browser (`localStorage`, key `book-reader.v1`).
- With Google sign-in, the same JSON is one file (`book-reader.json`) in the visitor's Drive app-data folder. This is a hidden folder that only this site can see.
- On sign-in the newer place per book wins (`src/lib/store.ts`, `merge`).
- Saved on pause, on seek, when the tab is hidden, and while playing: every 5 s in the browser, every 30 s to Drive.
- The sign-in lasts for the browser tab's visit (Google's limit is one hour). After that the visitor presses the button again.

## What must never be in the pages

No CPU mode, no start or pause of generation, no job lists, no monitor link, no token login, no call to the user's local services. `tests/forbidden.test.ts` builds the site and fails if any of these appear. It also checks that the only writes anywhere go to the visitor's own Google Drive, and that a library gets nothing but reads plus the sign-in and sign-out of its private side.

## Publishing

| | |
|---|---|
| Live site | https://book-reader.sandeepsj0000.workers.dev |
| Code | https://github.com/sandeepsj/book-reader (public) |
| Host | Cloudflare, static files only, same account as the library (`wrangler.jsonc`) |

To publish a change: commit, `git push`, then `npm run deploy` (builds, then uploads `dist/`). It uses the Cloudflare sign-in already on this machine. Afterwards check it with `BASE=https://book-reader.sandeepsj0000.workers.dev npm run smoke`.

Publishing is by hand for now. To publish on every push instead, connect the GitHub repository in the Cloudflare dashboard (Workers & Pages, book-reader, Settings, Builds; build command `npm run build`, deploy command `npx wrangler deploy`).

The built site is plain files with relative links, so it would also run on GitHub Pages or Vercel with no code change.

## Private books

A library may keep some books for certain signed-in visitors only (see `docs/requirements/0003-private-books.md`). The library decides who; the reader only shows what it is given.

- Sign-in is one Google window (`src/lib/drive.ts`). It returns the Drive permission and an ID token (Google's signed note saying which account this is).
- The ID token is shown once to the library (`POST <library>/private/session`). If the library accepts the account it sets a cookie, and the home page also reads `<library>/private/books.json` (`src/lib/owner.ts`).
- The cookie only works while the site and the library are under the same domain (today both are under `sandeepsj0000.workers.dev`).
- `npm run build && npm run private-check` runs the whole path in a browser against a stand-in library and a stand-in Google.

## Google sign-in

**One more setting is needed for the one-window sign-in (2026-11-30).** In Google Cloud Console, project `public`: APIs & Services, Credentials, open the client `book-reader`. Under "Authorised redirect URIs" press "Add URI" and add each of these, then Save:

- `https://book-reader.sandeepsj0000.workers.dev/signed-in.html`
- `http://localhost:5180/signed-in.html` and `http://localhost:5181/signed-in.html` (for tests on this machine)

The sign-in now also asks Google "which account is this" (`openid email`). These are non-sensitive, like `drive.appdata`; no review is needed.


Set up on 2026-11-26 in the Google Cloud project `public` (`public-491907`): a Web application client named `book-reader`, with the live site and `http://localhost:5180` as allowed origins. Its client id is in `public/config.json`. The app is in "Testing": only the test users listed under Audience can sign in until "Publish app" is pressed there. The steps below are how it was done, for doing it again.

The site's address for the steps below is `https://book-reader.sandeepsj0000.workers.dev`.

1. Go to console.cloud.google.com and create a project, for example "book-reader".
2. APIs & Services, Library: enable "Google Drive API".
3. Google Auth Platform, Branding: app name, your support email, and the site's address as home page and privacy page (`<site>/credits.html`).
4. Audience: External. Add yourself as a test user, or press "Publish app" when ready for everyone.
5. Data Access: add the scope `https://www.googleapis.com/auth/drive.appdata` (and `openid` and `email` if the page lists them). Add no other scope.
6. Clients: Create client, type "Web application". Under "Authorized JavaScript origins" add the site's address (and `http://localhost:5180` for testing). Under "Authorised redirect URIs" add `<site>/signed-in.html` (see above).
7. Copy the client id (it ends in `.apps.googleusercontent.com`) into `public/config.json` as `googleClientId`, commit and push. A client id is not a secret.

**Does it need Google's security review?** No. Google lists `drive.appdata` as a non-sensitive scope. Non-sensitive scopes need only the basic app check (name, home page, privacy page on an address you control), not the sensitive or restricted review, and no paid security assessment. Sources: [Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [Store application-specific data](https://developers.google.com/workspace/drive/api/guides/appdata). While the app is in "Testing", only the test users you list can sign in.

## Where the code came from

The reader, watch and home pages are cut-down copies of smart-reader's `surfaces/web-reader`, `surfaces/tv-display` and `surfaces/home`. Left behind: token login, the position service and its event stream, remote control of other devices, live narration, the video-making panel, the monitor link, the review page and the claude-host Ask panel.
