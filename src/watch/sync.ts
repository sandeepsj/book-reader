// Pure sync logic for the watch page. A video part is silent; it sits at clip.start..clip.end of a chapter's
// narration audio. The page plays that audio and keeps the picture on the same moment.
import type { VideoPart } from "../format/types.ts";

/** The part whose clip holds audio time `t` of `audio`, or -1. Clips are half-open: start <= t < end. */
export function partAt(parts: VideoPart[], audio: string, t: number): number {
  return parts.findIndex((p) => p.audio === audio && p.clip.start <= t && t < p.clip.end);
}

/** Does part b carry straight on from part a in the same audio file (so the sound need not jump)? */
export function continues(a: VideoPart, b: VideoPart, tolerance = 0.25): boolean {
  return a.audio === b.audio && Math.abs(b.clip.start - a.clip.end) <= tolerance;
}

/** Where the video should be for audio time `t`, and whether to seek it there (only when off by more than `tolerance`). */
export function videoTarget(part: VideoPart, t: number, current: number, tolerance = 0.3): { time: number; seek: boolean } {
  const time = Math.min(Math.max(t - part.clip.start, 0), part.clip.end - part.clip.start);
  return { time, seek: Math.abs(current - time) > tolerance };
}

/** The part to open for a saved place: the one being spoken at `t` in `audio`, else the next one after it, else the first. */
export function partForTime(parts: VideoPart[], audio: string, t: number): number {
  const k = partAt(parts, audio, t);
  if (k >= 0) return k;
  const first = parts.findIndex((p) => p.audio === audio);
  if (first < 0) return 0;
  const next = parts.findIndex((p) => p.audio === audio && p.clip.start > t);
  return next >= 0 ? next : first;
}
