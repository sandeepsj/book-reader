// Ask: a link that opens a new chat at claude.ai with the passage and the book's name already typed in. The
// visitor uses their own Claude account; nothing runs on our side.
import type { Chapter } from "../format/types.ts";

export const CLAUDE_NEW = "https://claude.ai/new?q=";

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

export function askPrompt(book: { title: string; author: string }, chapterTitle: string | null, passage: string): string {
  return [
    `I'm reading "${book.title}" by ${book.author}${chapterTitle ? `, in "${chapterTitle}"` : ""}. This is the passage I'm at:`,
    "",
    passage,
    "",
    "Help me understand it. Please don't reveal what comes later in the book unless I ask.",
  ].join("\n");
}

export function askLink(prompt: string): string { return CLAUDE_NEW + encodeURIComponent(prompt); }
