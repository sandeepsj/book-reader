/** Page geometry for the paged view (CSS columns): page k starts at x = k · (width + gap). */
export function pageOf(x: number, width: number, gap: number): number {
  return Math.max(0, Math.floor((x + 1) / (width + gap)));
}
export function pageCount(scrollWidth: number, width: number, gap: number): number {
  return Math.max(1, Math.ceil((scrollWidth + gap - 1) / (width + gap)));
}
