// When does the narration reach a paragraph that has no narrated words (a picture, an unread table)?
// Recordings never mark pictures, so the time is derived from the words around it (contracts v2.5):
//   - the paragraph's own first word, if it has words (a narrated caption);
//   - else the start of the first narrated word after it, in the same chapter;
//   - else the end of the last word before it (it closes the chapter).
// Shared by book-store (overlays), web-reader and book-video. Pure, no I/O.
import type { Book, Paragraph, Timings } from "../format/types.ts";

export interface Anchor { paragraphId: string; chapterId: string; /** global word index whose time applies */ wordI: number; edge: "start" | "end" }

/** Anchors for every paragraph of the book that a picture/table viewer may need (all wordless ones, plus figures). */
export function paragraphAnchors(book: Book): Map<string, Anchor> {
  const out = new Map<string, Anchor>();
  for (const ch of book.chapters) {
    const ps = ch.paragraphs;
    // first word index at or after each paragraph, scanning backwards
    const nextFirst: (number | null)[] = new Array(ps.length).fill(null);
    let nxt: number | null = null;
    for (let k = ps.length - 1; k >= 0; k--) {
      const f = firstWord(ps[k]);
      if (f != null) nxt = f;
      nextFirst[k] = nxt;
    }
    let prevLast: number | null = null;
    for (let k = 0; k < ps.length; k++) {
      const p = ps[k];
      const own = firstWord(p);
      if (own == null || p.kind === "figure" || p.kind === "table") {
        const after = own ?? (k + 1 < ps.length ? nextFirst[k + 1] : null);
        if (after != null) out.set(p.id, { paragraphId: p.id, chapterId: ch.id, wordI: after, edge: "start" });
        else if (prevLast != null) out.set(p.id, { paragraphId: p.id, chapterId: ch.id, wordI: prevLast, edge: "end" });
      }
      const l = lastWord(p);
      if (l != null) prevLast = l;
    }
  }
  return out;
}

/** Audio time (file + seconds) of an anchor, or null if that word has no timing. */
export function anchorTime(a: Anchor, timings: Timings): { file: string; t: number } | null {
  const w = timings.words.find((x) => x.i === a.wordI);
  if (!w) return null;
  return { file: timings.audio[w.f].file, t: a.edge === "start" ? w.s : w.e };
}

const firstWord = (p: Paragraph): number | null => p.sentences[0]?.words[0]?.i ?? null;
const lastWord = (p: Paragraph): number | null => {
  const s = p.sentences[p.sentences.length - 1];
  return s?.words[s.words.length - 1]?.i ?? null;
};
