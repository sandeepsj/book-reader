import type { Timings, WordTiming } from "../format/types.ts";

/** Per-audio-file index: words sorted by start time, for binary search. */
export interface FileTimeline { file: string; chapterId: string; duration: number; words: WordTiming[]; starts: Float64Array }

export interface TimingIndex {
  files: FileTimeline[];
  byIndex: Map<number, WordTiming>;
  fileForChapter(chapterId: string): FileTimeline | undefined;
}

export function buildTimingIndex(t: Timings): TimingIndex {
  const files: FileTimeline[] = t.audio.map((a) => ({ ...a, words: [], starts: new Float64Array(0) }));
  const byIndex = new Map<number, WordTiming>();
  for (const w of t.words) {
    byIndex.set(w.i, w);
    files[w.f]?.words.push(w);
  }
  for (const f of files) {
    f.words.sort((a, b) => a.s - b.s || a.i - b.i);
    f.starts = Float64Array.from(f.words, (w) => w.s);
  }
  const byChapter = new Map(files.map((f) => [f.chapterId, f]));
  return { files, byIndex, fileForChapter: (c) => byChapter.get(c) };
}

/** Index (into starts) of the last word with start <= time, or -1 if time is before the first word. */
export function lastStartAtOrBefore(starts: ArrayLike<number>, time: number): number {
  let lo = 0, hi = starts.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= time) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

/**
 * The word being spoken at `time` in this file: the last word whose start <= time.
 * Before the first word returns null. Between words keeps the previous word (no flicker).
 */
export function wordAtTime(tl: FileTimeline, time: number): WordTiming | null {
  const k = lastStartAtOrBefore(tl.starts, time);
  return k < 0 ? null : tl.words[k];
}
