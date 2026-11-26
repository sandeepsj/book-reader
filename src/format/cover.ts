// A book's cover is drawn, not stored: a bookcloth colour and a gilt emblem. Picked once at import and stored in
// the book's JSON, so every page draws the same cover. Ported from smart-reader surfaces/home/src/links.ts coverOf.
import type { Cloth, Cover, Emblem } from "./types.ts";

export const CLOTHS: { name: Cloth; cloth: string; deep: string }[] = [
  { name: "prussian", cloth: "#1F3B4D", deep: "#142834" },
  { name: "oxblood", cloth: "#4A1F2B", deep: "#32141C" },
  { name: "bottle", cloth: "#23413A", deep: "#162B26" },
  { name: "aubergine", cloth: "#3B3355", deep: "#28223B" },
];
const EMBLEMS: Emblem[] = ["orbits", "rays", "diamond"];

const CURATED: Record<string, Cover> = {
  relativity: { cloth: "bottle", emblem: "orbits" },
  "happy-prince": { cloth: "oxblood", emblem: "rays" },
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function coverFor(bookId: string): Cover {
  const pick = CURATED[bookId];
  if (pick) return { ...pick };
  const h = hash(bookId);
  return { cloth: CLOTHS[h % CLOTHS.length].name, emblem: EMBLEMS[(h >>> 8) % EMBLEMS.length] };
}
