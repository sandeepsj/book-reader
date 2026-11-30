# book-reader

The public reading experience as static pages: home, reader and TV, reading a library by plain URLs. Google sign-in keeps a visitor's own data in their Google Drive. Public repo.

**Its one rule:** this repo depends only on book-library's format (a pinned tag). It never calls the studio and never writes to a library. No generation controls, ever.

- First read `docs/requirements/0001-first-build.md` (the first job, the whole picture, where to look, who to ask), then `STATUS.md`.
- New work arrives as files in `docs/requirements/` (see the README there). Keep `STATUS.md` current after each change.
- Commit to `main` in this repo. Pushing needs a GitHub repository, which the user creates; ask before the first push.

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
- **Method:** a short plan first, agreed with the user; then the build is written in this repo's own session, on the model the user has set (user's choice, 2026-11-30). Never hand the build to Sonnet or to any other session or sub-agent unless the user asks for that. Converge on open points with the user before building a feature.
- **Writing for the user:** short, plain sentences; tables and lists over paragraphs; no jargon without a one-line explanation.
