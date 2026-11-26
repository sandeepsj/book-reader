// Small pieces of text shared by the pages.
import type { BookEntry, Licence, LicenceKind } from "../format/types.ts";
import { bookPages, pageOfWord } from "./pages.ts";
import type { Place } from "./store.ts";

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** How far in, 0..1. */
export const readFraction = (p: Place | null, wordCount: number): number => (p ? Math.min(1, Math.max(0, p.wordIndex / Math.max(1, wordCount - 1))) : 0);

/** Where the visitor is in a book, as one plain sentence. */
export function placeSentence(p: Place | null, wordCount: number, now = Date.now()): string {
  if (!p) return "Not started yet.";
  const when = ago(p.updatedAt, now);
  return `${when === "just now" ? "Read just now" : `Last read ${when}`}, on page ${pageOfWord(p.wordIndex, wordCount).toLocaleString("en")} of ${bookPages(wordCount).toLocaleString("en")}.`;
}

const KIND: Record<LicenceKind, string> = { "public-domain": "Public domain", "creative-commons": "Creative Commons", restricted: "Restricted", unknown: "Licence: see credits" };
/** The licence in a few words, as the library gives it: its name, else its kind. */
export function licenceLabel(l: Pick<Licence, "kind" | "name">): string { return l.name?.trim() || KIND[l.kind]; }

export function bookFacts(b: Pick<BookEntry, "chapterCount" | "wordCount">): string {
  const pages = bookPages(b.wordCount);
  return `${b.chapterCount} ${b.chapterCount === 1 ? "chapter" : "chapters"} · about ${pages.toLocaleString("en")} ${pages === 1 ? "page" : "pages"}`;
}

export const esc = (s: string): string => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** A link only if the text is an http(s) address; anything else is shown as plain text. */
export function safeHttpUrl(s: string | undefined): string | null {
  if (!s) return null;
  try { const u = new URL(s); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; }
}
