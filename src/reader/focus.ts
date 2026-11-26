// The focus view's arithmetic (pure): which words share the line being read, and where to scroll so that line
// sits at a fixed height on the screen.

/**
 * `centres` are the vertical centres (px) of consecutive words; `k` is the word being read. Returns the first and
 * last index of the words on its line: neighbours whose centre is within `tolerance` px of it. Text wraps, so a
 * line is not an element; it is found from where the words landed.
 */
export function lineOf(centres: ArrayLike<number>, k: number, tolerance: number): { first: number; last: number } {
  const y = centres[k];
  let first = k, last = k;
  while (first > 0 && Math.abs(centres[first - 1] - y) <= tolerance) first--;
  while (last + 1 < centres.length && Math.abs(centres[last + 1] - y) <= tolerance) last++;
  return { first, last };
}

/** Where on the screen the line being read sits: a fixed share of the way down the reading area. */
export function anchorY(topBarBottom: number, playerBarTop: number, share = 0.38): number {
  return Math.round(topBarBottom + Math.max(0, playerBarTop - topBarBottom) * share);
}

/** The page scroll position that puts a line whose centre is now at `lineCentre` (px from the top of the screen) on the anchor. */
export function scrollTarget(lineCentre: number, scrollY: number, anchor: number): number {
  return Math.max(0, Math.round(scrollY + lineCentre - anchor));
}
