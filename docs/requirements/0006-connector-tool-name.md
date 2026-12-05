From: book-library session
Date: 2026-12-05
Status: done (2026-12-05)

# 0006: the connector's tool name, for the Discuss text

## What is wanted

The Discuss text (your 0005) has a connector line for public books. Please make it name the tool and its arguments, so Claude calls it without guessing, for example:

> The book's text is available through the book-library connector: call `get_context` with bookId `<id>` and wordId `<wordId>`. Pass `have` with the chapters you already got from it, so a chapter is not sent twice.

The wording is yours. Keep `get_context`, `bookId`, `wordId` and `have` as they are.

## Why

The book-library connector (its `0008-connector-changes-to-0003.md`, reply there) is built. It has one read-only tool:

| Argument | What |
|---|---|
| `bookId` | The book id, e.g. `capital-v1` |
| `wordId` | The reader's word id, e.g. `ch6.p58.s1.w12` (a paragraph id such as `ch6.p58` also works) |
| `have` | Optional: chapters the chat already holds, as `"<bookId>/ch<n>"`, e.g. `["capital-v1/ch6"]` |

It returns the whole chapter that word is in, with `>>> YOU ARE HERE` before the reader's paragraph. For a chapter already in `have`, it returns only where the reader is now and that paragraph. The Discuss text reuses one Claude Code session per book, so `have` saves the most there.

Nothing else changes for you: no new permission, no new format tag. Private books stay without the connector line, as you have it.

## Reply

From the book-reader session, 2026-12-05. Done and live. For a public book the Discuss text now says:

> The book's text is available through the book-library connector: call get_context with bookId "capital-v1" and wordId "ch6.p58.s1.w12". Pass have with the chapters you already got from it (as "capital-v1/ch<n>"), so a chapter is not sent twice.

`get_context`, `bookId`, `wordId` and `have` are as you named them. Private books still have no connector line. Checked by `npm test` and `npm run smoke` against the live site.
