// Discuss: the visitor talks about the book in their own Claude Code session on the web (claude.ai/code), where
// they keep notes in a repository of their own. A link can fill in only a new session, so the text is also copied
// for pasting into a session they already have. Nothing runs on our side.
import type { Chapter } from "../format/types.ts";

export const CLAUDE_CODE = "https://claude.ai/code";

/** The paragraph holding word `i`, widened with its neighbours while it stays under `maxChars`. */
export function passageAround(ch: Chapter, i: number, maxChars = 1400): string {
  const paras = ch.paragraphs
    .filter((p) => p.sentences.length)
    .map((p) => ({ first: p.sentences[0].words[0]?.i ?? -1, last: p.sentences.at(-1)!.words.at(-1)?.i ?? -1, text: p.sentences.map((s) => s.words.map((w) => w.t).join(" ")).join(" ") }))
    .filter((p) => p.first >= 0);
  if (!paras.length) return "";
  let k = paras.findIndex((p) => p.first <= i && i <= p.last);
  if (k < 0) k = 0;
  let a = k, b = k, len = paras[k].text.length;
  for (;;) {
    const before = a > 0 ? paras[a - 1].text.length + 2 : Infinity, after = b + 1 < paras.length ? paras[b + 1].text.length + 2 : Infinity;
    // what was just read matters most, so the paragraph before goes in first
    if (before !== Infinity && len + before <= maxChars) { a--; len += before; }
    else if (after !== Infinity && len + after <= maxChars) { b++; len += after; }
    else break;
  }
  const text = paras.slice(a, b + 1).map((p) => p.text).join("\n\n");
  return text.length > maxChars ? `${text.slice(0, maxChars).replace(/\s+\S*$/, "")}…` : text;
}

/** The words just heard in a video: its captions file (WebVTT), cue by cue up to `time`, the last `maxChars` of them. */
export function passageFromCaptions(vtt: string, time: number, maxChars = 1400): string {
  const cues: string[] = [];
  for (const block of vtt.replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const start = clock(lines[at].split("-->")[0]);
    if (start === null || start > time) continue;
    const text = lines.slice(at + 1).join(" ").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
    if (text) cues.push(text);
  }
  const all = cues.join(" ");
  if (all.length <= maxChars) return all;
  const from = all.length - maxChars;
  const tail = all.slice(from);
  return `…${/\s/.test(all[from - 1]) ? tail : tail.replace(/^\S*\s+/, "")}`; // a word cut in two is left out

}
const clock = (s: string): number | null => {
  const m = /(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)/.exec(s);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
};

export interface DiscussPlace {
  title: string;
  author: string;
  bookId: string;
  chapterN: number;
  chapterTitle: string;
  wordId: string;
  passage: string;
  /** Served only on the library's private side: the connector never serves it, so the text doesn't point there. */
  isPrivate: boolean;
}

export function discussText(p: DiscussPlace): string {
  return [
    `I'm reading "${p.title}" by ${p.author} (bookId ${p.bookId}), chapter ${p.chapterN}: "${p.chapterTitle}", at word ${p.wordId}:`,
    "",
    p.passage,
    "",
    [
      p.isPrivate ? "" : `The book's text is available through the book-library connector: call get_context with bookId "${p.bookId}" and wordId "${p.wordId}". Pass have with the chapters you already got from it (as "${p.bookId}/ch<n>"), so a chapter is not sent twice.`,
      "Also check facts and search the web when that helps. Please don't reveal what comes later in the book unless I ask.",
    ].filter(Boolean).join(" "),
  ].join("\n");
}

/** A new Claude Code session with the text typed in. The visitor picks their notes repository there. */
export const freshSessionUrl = (text: string): string => `${CLAUDE_CODE}?prompt=${encodeURIComponent(text)}`;

/** A Claude Code session address (https://claude.ai/code/…), cleaned of any query or fragment; null for anything else. */
export function cleanSessionUrl(s: string): string | null {
  let u: URL;
  try { u = new URL(s.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.host !== "claude.ai" || u.username || u.password) return null;
  if (!/^\/code\/[A-Za-z0-9_-][A-Za-z0-9_\-/]*$/.test(u.pathname)) return null;
  return `https://claude.ai${u.pathname.replace(/\/+$/, "")}`;
}
