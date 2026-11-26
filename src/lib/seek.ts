// Clock text for the seek line (pure). A chapter is one audio file, so the line spans the chapter.

/** "3:12", or "1:02:05" past an hour. */
export function fmtClock(t: number): string {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const s = Math.floor(t), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Time left, as a player shows it: "−11:38". */
export function fmtLeft(time: number, duration: number): string {
  return `−${fmtClock(Math.max(0, duration - time))}`;
}
