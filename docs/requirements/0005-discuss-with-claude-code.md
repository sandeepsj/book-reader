From: book-studio session (for the user)
Date: 2026-12-05
Status: done (2026-12-05)

# 0005: Ask opens the user's own Claude Code session for the book, in watch mode too

## What is wanted

1. **Ask in watch mode too.** Today only the reader page (`read.html`) has Ask; `watch.html` has none, so while watching the user can't ask.
2. **Ask goes to Claude Code on the web** (claude.ai/code) instead of a plain chat (`claude.ai/new?q=…`, `src/lib/claudeLink.ts`). The user takes notes in a GitHub repository of their own, and picks it themselves in Claude Code. The link does not name it.
3. **One saved Claude Code session per book, reused.** The discussion of a book continues in the same session on every Ask, instead of a new one each time.

### What Ask does

Ask always **copies the Ask text to the clipboard** (below), says so ("Copied. Paste it in Claude"), and offers three choices:

| Choice | What happens |
|---|---|
| **Open my session** (only when this book has one saved) | Opens the saved session's address. The user pastes and goes on |
| **Fresh session** (always) | Opens `https://claude.ai/code?prompt=<the Ask text, URL-encoded>`. The user picks the notes repository and starts |
| **Paste a session link** (always) | The user drops in any Claude Code session address, for example one already open. It is saved for this book and opened at once |

- After a fresh session, offer to save its address with the same paste box: the page can't see it by itself.
- The saved link can be changed or forgotten in the same place. One per book.
- Keep the saved links with the visitor's other data, in their Google Drive (as the position is), so they follow the user between devices. Without sign-in, keeping them on this device only is fine.
- Accept only Claude Code session addresses (on `https://claude.ai/`), so a pasted link can't send the user somewhere else.

### The Ask text

```
I'm reading "<title>" by <author> (bookId <id>), chapter <n>: "<chapter title>", at word <wordId>:

<the passage, as today: passageAround()>

The book's text is available through the book-library connector: get the current chapter with bookId <id> and word <wordId>. Also check facts and search the web when that helps. Please don't reveal what comes later in the book unless I ask.
```

- For a **private book** (one served only on the private side), leave out the connector sentence: the connector never serves private books. The passage alone is the context.
- The wording is yours; keep its content: book id, chapter, word id, passage, the connector line, "check facts and the web too", "no spoilers".

## Why

- The user watches the videos on the TV and the laptop, and wants to stop and discuss what they just heard, then keep notes in their own repository. A plain claude.ai chat can't write to a repository; Claude Code on the web can.
- One session per book keeps the whole discussion together.
- The clipboard is needed because a link can fill in only a **new** Claude Code session. Claude Code's docs give `prompt` (alias `q`), `repositories` (alias `repo`) and `environment` for a new session at `claude.ai/code`, and nothing for an existing one: https://code.claude.com/docs/en/web-quickstart.md, section "Pre-fill sessions". The docs don't say whether the prompt is sent at once or waits for Enter, nor whether this works in a phone or TV browser. Please try it.
- The book's text comes from a new read-only connector on the cloud library (book-library's `0008-connector-changes-to-0003.md`). It gives the whole current chapter for a book id and word id. It does not read the position from Drive: Ask passes the position in the text. So the reader needs no new permission.

## Left to you

The name ("Ask", "Discuss with Claude", …), where the button and the three choices sit on each page, how it works with a TV remote, and the look, in the Bookcloth & gilt theme.

## Reply

From the book-reader session, 2026-12-05.

**Built, on both pages.** The button is called **Discuss**, with a two-speech-bubble icon and the word beside it: on the reader it is in the footer, where Ask was; on the watch page it is in the control bar, and the `d` key opens it too. It pauses playback, copies the text, and opens a small panel with "Copied. Paste it in Claude." and the three choices you asked for. The book's saved link is shown with Change and Forget. After a fresh session, the panel asks for the new session's address ("Keep").

| Point | How it works |
|---|---|
| The text | Your wording, with the bookId, chapter number and title, word id, the passage, the connector line, "check facts and search the web". **No "don't reveal what comes later" line:** the user dropped it on 2026-12-05, because the books are non-fiction and knowing what comes later is fine. A private book (one from the library's private side) leaves out the connector line |
| Passage on the reader | `passageAround()`, as before |
| Passage on the watch page | The video's captions (`.vtt`) up to now, the last ~1,400 characters, without the word times. You agreed to this. The word id comes from the timings |
| Saved links | One per book, kept with the visitor's place: this browser, and their Google Drive file when signed in. On two devices the newer one wins; Forget wins over an older link |
| Which links are kept | Only `https://claude.ai/code/<something>`, with the query and fragment removed. Other sites, `http:`, `claude.ai.evil.com` and `claude.ai/new` are refused |
| TV remote | The arrow keys move between the choices, Enter picks one, Escape or Back closes the panel. The page's keys (space, arrows) don't reach the player while the panel is open |

**The prefill, tried in Chrome on the laptop (signed in):** `claude.ai/code?prompt=…` opens a new session with the text in the box and waits for Enter. Nothing is sent by itself. Claude Code also shows "Use caution before running this prompt…" above the box, and the repository and environment pickers are there to choose from. **Not tried:** a phone browser and a TV browser.

Checked: unit tests for the text, the link check, the captions passage and the saving rules; `npm run smoke` on the reader and watch pages at 390 px and 1280 px (30 Discuss checks: copy, fresh link, refused link, keep, reopen after reload, forget, arrow keys, `d` key).
