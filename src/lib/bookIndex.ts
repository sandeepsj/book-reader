import type { Book, Word } from "../format/types.ts";

export interface FlatWord extends Word { chapterIdx: number; sentenceId: string }

/** Flattened lookup tables over a book: i → word, id → i, container id → [first,last]. */
export class BookIndex {
  readonly words: FlatWord[] = [];
  private readonly idToI = new Map<string, number>();
  private readonly ranges = new Map<string, { first: number; last: number }>();

  constructor(readonly book: Book) {
    book.chapters.forEach((ch, ci) => {
      for (const p of ch.paragraphs) for (const s of p.sentences) for (const w of s.words) {
        this.words[w.i] = { ...w, chapterIdx: ci, sentenceId: s.id };
        this.idToI.set(w.id, w.i);
        for (const cid of [ch.id, p.id, s.id, w.id]) {
          const r = this.ranges.get(cid);
          if (r) { r.first = Math.min(r.first, w.i); r.last = Math.max(r.last, w.i); }
          else this.ranges.set(cid, { first: w.i, last: w.i });
        }
      }
    });
  }

  indexOf(wordId: string): number | undefined { return this.idToI.get(wordId); }
  word(i: number): FlatWord | undefined { return this.words[i]; }
  rangeOf(id: string): { first: number; last: number } | null { return this.ranges.get(id) ?? null; }
  chapterIdxOfWord(i: number): number { return this.words[i]?.chapterIdx ?? 0; }
}
