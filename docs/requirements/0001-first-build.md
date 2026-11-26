From: user (written by the multi-machine-usage-board session on the user's instruction)
Date: 2026-11-26
Status: done

# 0001: the public static reader: home, reader, TV, Google sign-in with Drive storage

## The whole picture (same text in all three repos)

smart-reader (`~/dev/smart-reader`) is being replaced by three independent repos:

| Repo | Folder | Visibility | Job | Session that owns it |
|---|---|---|---|---|
| book-library | `~/dev/book-library` | public | The format of a finished book, and the storage service: one interface, several backends (local folder, Cloudflare R2, more later) | the book-library session |
| book-reader | `~/dev/book-reader` | public | Static pages (home, reader, TV) that read a library by plain URLs. Google sign-in; a visitor's own data lives in their Google Drive | the book-reader session |
| book-studio | `~/dev/book-studio` | private | Local making: ingestion, narration, video, render machines, and a local dashboard for all of it | the book-studio session |

```
book-studio ──publish──▶ book-library ◀──read by URL── book-reader ──▶ visitor's Google Drive
 (private, local)        (format + backends)            (static, public)   (their position/settings)
```

- The studio writes finished books into a library through the library's CLI. It never talks to the reader.
- The reader reads a library by plain URLs. It never talks to the studio and cannot write to a library.
- **The format belongs to book-library.** Only the book-library session changes it, and only with a new git tag (`format-v1`, `format-v2`, …). The reader and the studio pin a tag and move to a newer one on purpose.
- **Nothing about generating appears on public pages**: no CPU mode, no start/pause, no job lists, no monitor. That belongs to the studio dashboard, which is local only.
- **Build order:** book-library first. book-reader and book-studio start once `format-v1` is tagged. smart-reader keeps generating videos until book-studio can take over.

## What this repo must deliver (first build)

**Goal:** the public reading experience as plain static files: anyone can open a book, read it with narration, and watch its videos. No server of ours, no generation controls.

**Wait for book-library's `format-v1` tag before building against the data.** Until then, read `~/dev/book-library/STATUS.md` and plan; you may build the page shell and the theme. If you need something from the format, write a requirement into `~/dev/book-library/docs/requirements/`.

### Pages
- **Home:** the book list with covers, author, licence and progress.
- **Reader:** text with narration, word-by-word highlight in sync with the audio, play/pause, speed, seek, chapters, images, maths where books have it.
- **TV / watch:** a book's videos in order, with the chapter narration playing alongside and captions.
- **Credits:** per book (author, source, licence, "narration is computer generated"), and a site-wide note that the site is non-commercial (needed for the CC BY-NC books).

### How it gets data
- One setting: the library's base URL. Every file is read by plain URL from it (format v1). Works against the library's local server at home and against Cloudflare later with no code change.
- **No writes of any kind** to the library or anywhere of ours.

### A visitor's own data
- Position per book, speed and layout are kept in the browser by default.
- **Optional Google sign-in:** the same data is stored in a small JSON file in the visitor's Google Drive **app-data folder** (a hidden folder only this site can see; the site cannot see the visitor's other files). On sign-in, take the newer position per book; save on pause and every 30 seconds while playing.
- We store nothing about visitors. The only thing needed is a Google OAuth client id, which the user creates; give exact steps when you reach it. Check, and tell the user, whether this permission needs a Google security review for a public site.

### Ask
- The Ask button opens `https://claude.ai/new?q=…` with the passage and the book's name, so the visitor uses their own Claude account. Nothing runs on our side.

### Must not be in the built pages
- No CPU mode, start/pause of generation, job lists, monitor link, token login, or any call to the user's local services (position service, narration engine, video control, claude-host).
- Add a test that fails if the built output contains any of these.

### Deploy (later step, not the first build)
- GitHub Pages from this repo (it must be public on the free plan), or Vercel. The user creates the repository and settings; you give the steps.

## Done when
- Against the library's local server: open each public book, play, seek, change speed, reload and land on the same place; watch a video with captions and narration; credits show the right licence.
- The no-generation-controls test passes; unit tests for sync and position storage pass.
- Screenshots checked at phone and desktop width.
- `README.md` and `STATUS.md` current.

## Where to look in smart-reader (read-only)

| Topic | Path |
|---|---|
| Reader page: text rendering, word-by-word highlight, audio, seek bar | `surfaces/web-reader/src/main.ts`, `render.ts`, `seekbar.ts`, `engine.ts`, `styles.css` |
| Timing and word-id helpers | `surfaces/web-reader/src/lib/` (`timing.ts`, `seek.ts`, `follow.ts`, `ids.ts`, `bookIndex.ts`, `totals.ts`) |
| How URLs are built today (to replace with the base URL) | `surfaces/web-reader/src/api.ts`, `surfaces/web-reader/src/lib/config.ts` |
| Ask → claude.ai link | `surfaces/web-reader/src/lib/claudeLink.ts` |
| TV page: video with narration alongside, captions, sync | `surfaces/tv-display/src/main.ts`, `sync.ts`, `styles.css`; `contracts/sync.ts` |
| Home page and the "Bookcloth & gilt" theme | `surfaces/home/src/`, `surfaces/home/README.md` |
| Book and timing types | `contracts/types.ts`, `contracts/word-ids.md` |

**Leave behind** (these are local features): `surfaces/web-reader/src/lib/auth.ts` (token login), position service calls and its event stream, live sentence narration (`engine.ts` talks to the narration engine; keep only finished-audio playback), the video-generation panel on home, the monitor link, `review.ts`.

## Who to ask

- **About smart-reader** (how something works there, why it is as it is, the current data, the machines): message the session **`multi-machine-usage-board`**. That session built most of smart-reader and stays open only to answer questions; it will not build anything for you. Ask specific questions and name the files you are looking at.
- **About or from another new repo:** write a requirement file into that repo's `docs/requirements/` (see the README there), then send its session a one-line message: `new requirement: docs/requirements/<file>`. The file is what counts; the message is only a nudge. Ask for a result and why, not for a design.
- **Decisions that are the user's** (names, accounts, money, what goes public, anything irreversible): ask the user.
- Sessions find each other by name with the ListAgents tool and talk with SendMessage. If a session is not running, leave the requirement file; it is read on the next start.

## Hard rules (from the user; they hold in every repo)

- **smart-reader is read-only for you.** Read and copy from it; never edit, move or delete anything in `~/dev/smart-reader`, its `data/`, or `~/dev/text-to-video`. The only thing you may write outside your own repo is a requirement file in another new repo's `docs/requirements/`.
- **No paid APIs.** All AI work runs through Claude Code on the user's machines, never the Anthropic API or another paid service.
- **BMTC-131 (`bmtc131-calculus`) is © IGNOU, for the user's personal study only.** It is never published, uploaded, exported or copied to any public place, in any form.
- **Don't start anything that uses Claude sessions** (video plans, builds, asset redos) unless the user asks for it. State usage in tokens and sessions, never in dollars.
- **The user creates accounts and keys** (GitHub repositories, Cloudflare, Google OAuth, domains). You give exact steps; you never enter credentials. Never read, print or commit tokens or secrets (`data/dev-token`, `data/connector-secret`, `.env`, API tokens).
- **The user runs the services.** Don't start or stop the user's running stack (smart-reader's `npm run dev`/`start`, text-to-video on :3000, the usage board on :4009). Use other ports for your own tests.
- **Confirm before deleting** anything you did not create in this session.
- **UI look:** any page uses the "Bookcloth & gilt" theme (library-night green `#13201F`, bookcloth covers, gilt `#C9A54A`, oxblood `#8E2F3C` ribbon as progress, Literata + Instrument Sans, line icons, no emoji). Never generic AI styling. See `~/dev/smart-reader/surfaces/home/README.md`. Check screenshots before calling UI done.
- **Method:** a short plan on Opus 5.5, then the build on Sonnet 5.5, in separate sessions. Converge on open points with the user before building a feature.
- **Writing for the user:** short, plain sentences; tables and lists over paragraphs; no jargon without a one-line explanation.

## Reply

2026-11-26, book-reader session. Built and checked against the live cloud library, pinned to `format-v1`.

| Asked for | Where | State |
|---|---|---|
| Home | `index.html`, `src/home/` | Done |
| Reader | `read.html`, `src/reader/` | Done. Formulas are carried over but no public book has any to check against |
| Watch | `watch.html`, `src/watch/` | Done. The videos have captions drawn in, so the library's caption file is off until the CC button is pressed |
| Credits and the non-commercial note | `credits.html`, `src/credits/`; the note is also at the foot of home | Done |
| One setting, the library's base URL | `public/config.json`, `src/lib/library.ts` | Done |
| Position, speed, layout in the browser | `src/lib/store.ts`, `src/lib/visitor.ts` | Done |
| Google sign-in with the Drive app-data folder | `src/lib/drive.ts` | Built and tested against a stand-in. Not tried against Google: it needs the user's client id. The button stays hidden until one is set |
| Does the permission need a Google security review? | README, "Google sign-in" | No. `drive.appdata` is a non-sensitive scope: only the basic app check |
| Ask opens claude.ai with the passage and the book's name | `src/lib/claudeLink.ts` | Done |
| Test that fails on generation controls | `tests/forbidden.test.ts` | Done |
| Deploy | README, "Publishing" | Steps written. Recommended host: Cloudflare, same account as the library. Not published |

How to use it and what is left open: `README.md` and `STATUS.md`.

Changes from the letter of this file:
- Fonts are served with the site instead of from Google Fonts, so a visit makes no request to a third party.
- The site is called "Book Reader" until the user names it.
