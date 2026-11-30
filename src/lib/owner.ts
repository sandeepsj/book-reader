// Private books. A library may keep some books for certain signed-in visitors only, under <library>/private/.
// The library decides who that is: after Google sign-in this site shows it the visitor's ID token once
// (Google's signed note saying which account this is). If the library knows the account it sets a cookie that
// scripts can't read, and from then on answers under /private/. For anyone else it answers "not found", and
// these pages show nothing different. The agreed form is in book-library's docs/requirements/0005 and 0006.
//
// All this module remembers is a time: "the library accepted this browser until then". The two calls here
// (POST and DELETE on /private/session) are the only requests to a library that are not a plain read, and they
// change no book.
import type { BookSummary } from "../format/types.ts";
import { Library, NotFound } from "./library.ts";
import type { KeyValue } from "./store.ts";

const KEY = "book-reader.private";
type Fetcher = typeof fetch;
const net: Fetcher = (...a) => fetch(...a);
const storage = (): KeyValue | null => { try { return localStorage; } catch { return null; } };
const sessionUrl = (libraryBase: string) => `${libraryBase.replace(/\/+$/, "")}/private/session`;

/** Until when the library accepted this browser (ms), or null. */
export function privateUntil(local: KeyValue | null = storage(), now = Date.now()): number | null {
  try {
    const until = Date.parse((JSON.parse(local?.getItem(KEY) ?? "null") as { until?: string } | null)?.until ?? "");
    return until > now ? until : null;
  } catch { return null; }
}
export function forgetPrivate(local: KeyValue | null = storage()): void { try { local?.removeItem(KEY); } catch { /* */ } }

/** Show the library who signed in. True when it accepted them; false (and nothing kept) for everyone else. */
export async function openPrivate(libraryBase: string, idToken: string, local: KeyValue | null = storage(), fetcher: Fetcher = net): Promise<boolean> {
  try {
    const r = await fetcher(sessionUrl(libraryBase), { method: "POST", credentials: "include", cache: "no-store", headers: { authorization: `Bearer ${idToken}` } });
    if (!r.ok) { forgetPrivate(local); return false; }
    const until = Date.parse(((await r.json()) as { expires?: string }).expires ?? "");
    if (!(until > Date.now())) { forgetPrivate(local); return false; }
    local?.setItem(KEY, JSON.stringify({ until: new Date(until).toISOString() }));
    return true;
  } catch { forgetPrivate(local); return false; }
}

/** Sign out of the library's private side: it clears its cookie; this browser forgets the time. */
export async function closePrivate(libraryBase: string, local: KeyValue | null = storage(), fetcher: Fetcher = net): Promise<void> {
  const was = privateUntil(local);
  forgetPrivate(local);
  if (!was) return;
  try { await fetcher(sessionUrl(libraryBase), { method: "DELETE", credentials: "include", cache: "no-store" }); } catch { /* the cookie runs out by itself */ }
}

/** The library's private side, or null when this browser was not accepted (then nothing is asked of it). */
export function privateLibrary(libraryBase: string, local: KeyValue | null = storage()): Library | null {
  return privateUntil(local) ? new Library(`${libraryBase.replace(/\/+$/, "")}/private`, true) : null;
}

/** Find a book: the public library first, then the private side if this browser has one. */
export async function findBook(libraryBase: string, bookId: string, local: KeyValue | null = storage()): Promise<{ lib: Library; summary: BookSummary }> {
  const pub = new Library(libraryBase);
  try { return { lib: pub, summary: await pub.summary(bookId) }; }
  catch (e) {
    const priv = e instanceof NotFound ? privateLibrary(libraryBase, local) : null;
    if (!priv) throw e;
    return { lib: priv, summary: await priv.summary(bookId) };
  }
}
