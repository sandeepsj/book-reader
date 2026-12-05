// Reading a library (book-library format v1). This is the only place that builds a library URL, and it only
// ever reads: every request is a plain GET. A path in books.json is relative to the base; a path inside a book's
// JSON is relative to that book's folder.
//
// `personal`: this base is a library's private side (see lib/owner.ts). Its requests carry the library's own
// cookie, and its answers are never kept in the browser's cache.
import type { Book, BookSummary, Library as BookList, Timings, VideoIndex } from "../format/types.ts";
import { FORMAT } from "../format/types.ts";

/** The file is not there: a hidden or removed book answers 404 even when a cached list still names it. */
export class NotFound extends Error {
  constructor(readonly url: string) { super("not found"); this.name = "NotFound"; }
}

export class Library {
  readonly base: string;
  constructor(base: string, readonly personal = false) { this.base = base.replace(/\/+$/, ""); }

  /** URL of a path relative to the library base. */
  url(path: string): string { return `${this.base}/${clean(path)}`; }
  /** URL of a path taken from a book's JSON (relative to the book's folder). */
  bookUrl(bookId: string, path: string): string { return `${this.base}/books/${encodeURIComponent(bookId)}/${clean(path)}`; }

  async json<T>(url: string, onProgress?: (loadedBytes: number) => void): Promise<T> {
    const r = await (this.personal ? fetch(url, { credentials: "include", cache: "no-store" }) : fetch(url));
    if (r.status === 404) throw new NotFound(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!onProgress || !r.body) return (await r.json()) as T;
    // a large file (a whole book's text): count the bytes as they arrive so the page can show progress
    const reader = r.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      onProgress(loaded);
    }
    return JSON.parse(await new Blob(chunks as BlobPart[]).text()) as T;
  }

  async books(): Promise<BookList> {
    const list = await this.json<BookList>(this.url("books.json"));
    if (list.format !== FORMAT) throw new Error(`This library is "${list.format}"; this site reads "${FORMAT}".`);
    return list;
  }
  summary(bookId: string): Promise<BookSummary> { return this.json(this.bookUrl(bookId, "summary.json")); }
  book(bookId: string, onProgress?: (loadedBytes: number) => void): Promise<Book> { return this.json(this.bookUrl(bookId, "book.json"), onProgress); }
  /** A book's text file (a video's captions), as text. */
  async bookText(bookId: string, path: string): Promise<string> {
    const url = this.bookUrl(bookId, path);
    const r = await (this.personal ? fetch(url, { credentials: "include", cache: "no-store" }) : fetch(url));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  }
  timings(bookId: string, path: string): Promise<Timings> { return this.json(this.bookUrl(bookId, path)); }
  videos(bookId: string, path: string): Promise<VideoIndex> { return this.json(this.bookUrl(bookId, path)); }
}

/** Paths come from the library's JSON; keep them inside the library (no scheme, no "..", no leading slash). */
function clean(path: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("/") || path.split("/").includes("..")) throw new Error(`bad path in library data: ${path}`);
  return path.split("/").map(encodeURIComponent).join("/");
}
