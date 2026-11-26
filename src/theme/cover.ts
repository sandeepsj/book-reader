// A book's cover is drawn, not stored: bookcloth in the colour the library names, a gilt emblem, a ribbon whose
// length is how far the visitor has read.
import { CLOTHS } from "../format/cover.ts";
import type { Cover, Emblem } from "../format/types.ts";
import { esc } from "../lib/words.ts";

const EMBLEM: Record<Emblem, string> = {
  // a light cone: past and future cones meeting at "now"
  orbits: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><ellipse cx="50" cy="12" rx="34" ry="8"/><ellipse cx="50" cy="88" rx="34" ry="8" stroke-dasharray="3 3"/><path d="M16 12 84 88M84 12 16 88"/><path d="M50 4v92" stroke-width="1" opacity=".55"/><circle cx="50" cy="50" r="3.2" fill="currentColor"/></svg>`,
  rays: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="50" cy="50" r="13"/>${Array.from({ length: 16 }, (_, k) => { const a = (k * Math.PI) / 8, r1 = k % 2 ? 22 : 20, r2 = k % 2 ? 36 : 46; const f = (n: number) => n.toFixed(2); return `<line x1="${f(50 + r1 * Math.cos(a))}" y1="${f(50 + r1 * Math.sin(a))}" x2="${f(50 + r2 * Math.cos(a))}" y2="${f(50 + r2 * Math.sin(a))}"/>`; }).join("")}</svg>`,
  diamond: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M50 4 96 50 50 96 4 50z"/><path d="M50 20 80 50 50 80 20 50z"/><path d="M50 36 64 50 50 64 36 50z" fill="currentColor"/></svg>`,
};

export function clothOf(cover: Cover): { cloth: string; deep: string; ribbon: "gilt" | "oxblood" } {
  const c = CLOTHS.find((x) => x.name === cover.cloth) ?? CLOTHS[0];
  // the ribbon is oxblood, except on oxblood cloth, where it is gilt
  return { cloth: c.cloth, deep: c.deep, ribbon: c.name === "oxblood" ? "gilt" : "oxblood" };
}

export const shortTitle = (title: string): string => title.replace(/[:,].*$/, "");

/** The cover's markup. `read` is 0..1. */
export function coverHtml(book: { title: string; author: string; cover: Cover }, read: number): string {
  const c = clothOf(book.cover);
  return `<div class="cover" style="--cloth:${c.cloth};--deep:${c.deep};--read:${read.toFixed(4)}" role="img" aria-label="${esc(book.title)}">
      <span class="ribbon ${c.ribbon}" aria-hidden="true"></span>
      <div class="emblem">${EMBLEM[book.cover.emblem] ?? EMBLEM.diamond}</div>
      <div class="c-title foil">${esc(shortTitle(book.title))}<i class="c-rule" aria-hidden="true"></i></div>
      <div class="c-author foil">${esc(book.author)}</div>
    </div>`;
}
