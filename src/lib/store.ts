// A visitor's own data: where they are in each book, and their speed and layout. It lives in this browser
// (localStorage) and, if they sign in, in one small JSON file in their own Google Drive. Nothing is sent to us.
import { cleanSessionUrl } from "./claudeLink.ts";

export interface Place {
  wordId: string;
  wordIndex: number;
  bookVersion: number;
  narration?: string;
  /** ISO time this place was set; the newer one wins when two copies meet. */
  updatedAt: string;
}
/** The visitor's Claude Code session for a book (Discuss). url null: they forgot it, which must win over an older copy. */
export interface SavedSession { url: string | null; updatedAt: string }
/** pages: two-page spread turned by hand. scroll: one long page. focus: the line being read stays at one height, the rest fades. */
export type Layout = "pages" | "scroll" | "focus";
export interface VisitorData {
  v: 1;
  books: Record<string, Place>;
  speed: number;
  layout: Layout;
  /** ISO time the speed was last changed. */
  settingsAt: string;
  /** ISO time the visitor picked a layout themselves; the epoch means never, and the page picks one for the screen. */
  layoutAt: string;
  /** Per book: the Claude Code session the visitor discusses it in. */
  sessions: Record<string, SavedSession>;
}

export const KEY = "book-reader.v1";
export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const EPOCH = "1970-01-01T00:00:00.000Z";

export function emptyData(): VisitorData {
  return { v: 1, books: {}, speed: 1, layout: "pages", settingsAt: EPOCH, layoutAt: EPOCH, sessions: {} };
}

/** Anything read from storage or Drive is checked field by field; what doesn't fit is dropped. */
export function sanitize(raw: unknown): VisitorData {
  const out = emptyData();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.speed === "number" && r.speed >= 0.25 && r.speed <= 4) out.speed = r.speed;
  if (r.layout === "pages" || r.layout === "scroll" || r.layout === "focus") out.layout = r.layout;
  if (isIso(r.settingsAt)) out.settingsAt = r.settingsAt;
  if (isIso(r.layoutAt)) out.layoutAt = r.layoutAt;
  if (r.books && typeof r.books === "object") {
    for (const [id, p] of Object.entries(r.books as Record<string, unknown>)) {
      if (!BOOK_ID.test(id) || !p || typeof p !== "object") continue;
      const q = p as Record<string, unknown>;
      if (typeof q.wordId !== "string" || !Number.isInteger(q.wordIndex) || (q.wordIndex as number) < 0 || !isIso(q.updatedAt)) continue;
      out.books[id] = {
        wordId: q.wordId, wordIndex: q.wordIndex as number, bookVersion: Number.isInteger(q.bookVersion) ? (q.bookVersion as number) : 1,
        ...(typeof q.narration === "string" ? { narration: q.narration } : {}), updatedAt: q.updatedAt,
      };
    }
  }
  if (r.sessions && typeof r.sessions === "object") {
    for (const [id, v] of Object.entries(r.sessions as Record<string, unknown>)) {
      if (!BOOK_ID.test(id) || !v || typeof v !== "object") continue;
      const q = v as Record<string, unknown>;
      if (!isIso(q.updatedAt)) continue;
      if (q.url === null) { out.sessions[id] = { url: null, updatedAt: q.updatedAt }; continue; }
      const url = typeof q.url === "string" ? cleanSessionUrl(q.url) : null;
      if (url) out.sessions[id] = { url, updatedAt: q.updatedAt };
    }
  }
  return out;
}
const BOOK_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Has the visitor ever picked a layout? (Until then the page chooses one for the screen. Changing the speed does not count.) */
export const choseLayout = (d: VisitorData): boolean => Date.parse(d.layoutAt) > 0;
const isIso = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** Two copies of the data (this browser's and Drive's): per book the newer place wins; so do the newer settings. */
export function merge(a: VisitorData, b: VisitorData): VisitorData {
  const out = emptyData();
  const s = Date.parse(b.settingsAt) > Date.parse(a.settingsAt) ? b : a;
  out.speed = s.speed; out.settingsAt = s.settingsAt;
  const l = Date.parse(b.layoutAt) > Date.parse(a.layoutAt) ? b : a;
  out.layout = l.layout; out.layoutAt = l.layoutAt;
  for (const id of new Set([...Object.keys(a.books), ...Object.keys(b.books)])) {
    const x = a.books[id], y = b.books[id];
    out.books[id] = !x ? y : !y ? x : Date.parse(y.updatedAt) > Date.parse(x.updatedAt) ? y : x;
  }
  for (const id of new Set([...Object.keys(a.sessions), ...Object.keys(b.sessions)])) {
    const x = a.sessions[id], y = b.sessions[id];
    out.sessions[id] = !x ? y : !y ? x : Date.parse(y.updatedAt) > Date.parse(x.updatedAt) ? y : x;
  }
  return out;
}

export const same = (a: VisitorData, b: VisitorData): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const sorted = <T>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).sort(([x], [y]) => (x < y ? -1 : 1)));
const canon = (d: VisitorData) => ({ ...d, books: sorted(d.books), sessions: sorted(d.sessions) });

export interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export function readLocal(storage: KeyValue | null): VisitorData {
  try { return sanitize(JSON.parse(storage?.getItem(KEY) ?? "null")); } catch { return emptyData(); }
}
export function writeLocal(storage: KeyValue | null, data: VisitorData): void {
  try { storage?.setItem(KEY, JSON.stringify(data)); } catch { /* private mode or full: the place is kept for this visit only */ }
}
