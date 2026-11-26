// A book's totals for the header: chapters, pages (printed-page equivalent) and the length of its audio.

import { WORDS_PER_PAGE, bookPages } from "./pages.ts";
export { WORDS_PER_PAGE };
const DEFAULT_SEC_PER_WORD = 0.42; // ~143 words a minute, an unhurried narrator

export interface ChapterLength { sec: number; estimated: boolean }
export interface BookTotals {
  chapters: number;
  pages: number;
  /** null: no audio for this book (text only) */
  audioSec: number | null;
  /** seconds in complete chapter files */
  readySec: number;
  /** some of audioSec is an estimate (chapters still being generated) */
  estimated: boolean;
  /** the narration's pace, measured on its complete chapters (or a default) */
  secPerWord: number;
  perChapter: Map<string, ChapterLength>;
}

/**
 * `durations`: chapter id → seconds, for chapters with a complete audio file. `generated`: the narration is made by
 * the engine, so chapters without a file yet will have audio, estimated at the narration's own pace.
 */
export function bookTotals(chapters: { id: string; words: number }[], durations: Map<string, number>, generated: boolean): BookTotals {
  const words = chapters.reduce((n, c) => n + c.words, 0);
  const perChapter = new Map<string, ChapterLength>();
  let readySec = 0, readyWords = 0;
  for (const c of chapters) {
    const d = durations.get(c.id);
    if (d != null) { perChapter.set(c.id, { sec: d, estimated: false }); readySec += d; readyWords += c.words; }
  }
  const pace = readyWords > 200 ? readySec / readyWords : DEFAULT_SEC_PER_WORD;
  let audioSec: number | null = readySec, estimated = false;
  if (generated) {
    for (const c of chapters) {
      if (perChapter.has(c.id)) continue;
      const sec = c.words * pace;
      perChapter.set(c.id, { sec, estimated: true });
      audioSec += sec;
      estimated = true;
    }
  } else if (!durations.size) audioSec = null;
  return { chapters: chapters.length, pages: bookPages(words), audioSec, readySec, estimated, secPerWord: pace, perChapter };
}

/** "12 h 14 min", "34 min", "under a minute". */
export function fmtDuration(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 1) return "under a minute";
  const h = Math.floor(m / 60), mm = m % 60;
  return h ? (mm ? `${h} h ${mm} min` : `${h} h`) : `${m} min`;
}

/** The header line after the author: "39 chapters · ~366 pages · ~12 h 14 min of audio (8 h 10 min ready)". */
export function totalsLine(t: BookTotals): string {
  const parts = [`${t.chapters} ${t.chapters === 1 ? "chapter" : "chapters"}`, `~${t.pages.toLocaleString("en")} ${t.pages === 1 ? "page" : "pages"}`];
  if (t.audioSec != null) {
    parts.push(t.estimated
      ? `~${fmtDuration(t.audioSec)} of audio${t.readySec > 0 ? ` (${fmtDuration(t.readySec)} ready)` : ""}`
      : `${fmtDuration(t.audioSec)} of audio`);
  }
  return parts.join(" · ");
}
