// Home: the shelf. Every book in the library as a clothbound cover with a ribbon bookmark (how far this visitor
// has read), its licence, and the ways to open it. Reads books.json only.
import "../theme/fonts.ts";
import type { BookEntry } from "../format/types.ts";
import { loadConfig, pageUrl, type SiteConfig } from "../lib/config.ts";
import { signIn, signOut } from "../lib/drive.ts";
import { Library, NotFound } from "../lib/library.ts";
import { closePrivate, forgetPrivate, openPrivate, privateLibrary } from "../lib/owner.ts";
import { Visitor } from "../lib/visitor.ts";
import { bookFacts, esc, licenceLabel, placeSentence, readFraction } from "../lib/words.ts";
import { coverHtml, shortTitle } from "../theme/cover.ts";
import { ICON, paintIcons } from "../theme/icons.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const banner = (msg: string | null) => { const b = $("banner"); b.hidden = !msg; b.textContent = msg ?? ""; };
const session = (() => { try { return sessionStorage; } catch { return null; } })();

const visitor = new Visitor();
let books: BookEntry[] = [];
/** Books from the library's private side: shown only in a browser the library accepted (lib/owner.ts). */
let own: BookEntry[] = [];
const mine = (b: BookEntry) => own.includes(b);

async function loadOwn(libraryBase: string): Promise<void> {
  own = [];
  const lib = privateLibrary(libraryBase);
  if (!lib) return;
  try { const seen = new Set(books.map((b) => b.id)); own = (await lib.books()).books.filter((b) => !seen.has(b.id)); }
  catch (e) { if (e instanceof NotFound) forgetPrivate(); else console.warn("private books unavailable", e); }
}

function renderBook(book: BookEntry, lead: boolean): HTMLElement {
  const place = visitor.place(book.id);
  const root = document.createElement("article");
  root.className = lead ? "book lead" : "book";
  root.id = `book-${book.id}`;
  const narr = book.narrations.find((n) => n.default) ?? book.narrations[0];
  const terms = [
    `<li class="licence">${esc(licenceLabel(book.licence))}</li>`,
    narr ? `<li>${esc(narr.computerGenerated ? "Computer-generated narration" : `Narration: ${narr.label}`)}</li>` : `<li>Text only</li>`,
    book.narrations.length > 1 ? `<li>${book.narrations.length} narrations</li>` : "",
    book.hasVideos ? `<li>Videos</li>` : "",
    mine(book) ? `<li class="own">Only you can see this</li>` : "",
  ].join("");
  const readUrl = pageUrl("read.html", { book: book.id }), watchUrl = pageUrl("watch.html", { book: book.id }), creditsUrl = pageUrl("credits.html", { book: book.id });
  root.innerHTML = `
    <a class="cover-link" href="${esc(readUrl)}" tabindex="-1" aria-hidden="true">${coverHtml(book, readFraction(place, book.wordCount))}</a>
    <div class="details">
      <h2 class="title">${esc(book.title)}</h2>
      <p class="author">${esc(book.author)}</p>
      <p class="where">${esc(placeSentence(place, book.wordCount))}</p>
      <p class="facts">${esc(bookFacts(book))}</p>
      <ul class="terms">${terms}</ul>
      <nav class="ways" aria-label="Ways to open ${esc(shortTitle(book.title))}">
        <a class="way" href="${esc(readUrl)}">${ICON.read}<b>${place ? "Continue reading" : "Read"}</b><small>${narr ? "The text, with narration that marks each word" : "The text"}</small></a>
        ${book.hasVideos ? `<a class="way" href="${esc(watchUrl)}">${ICON.watch}<b>Watch</b><small>Its videos in order, with the narration</small></a>` : ""}
        <a class="way quiet" href="${esc(creditsUrl)}">${ICON.credits}<b>Credits</b><small>Source, licence, who reads it</small></a>
      </nav>
    </div>`;
  return root;
}

function renderShelf() {
  const shelf = $("shelf");
  const all = [...books, ...own];
  if (!all.length) { shelf.innerHTML = `<p class="shelf-note">The library has no books yet.</p>`; return; }
  // the book read last comes first, large; the rest keep the library's order
  const at = (b: BookEntry) => { const p = visitor.place(b.id); return p ? Date.parse(p.updatedAt) : 0; };
  const order = [...all].sort((x, y) => at(y) - at(x));
  const focus = decodeURIComponent(location.hash.slice(1));
  if (focus) order.sort((x, y) => Number(y.id === focus) - Number(x.id === focus));
  shelf.replaceChildren(...order.map((b, k) => renderBook(b, k === 0)));
}

function renderKeep(cfg: SiteConfig) {
  const box = $("keep");
  box.hidden = !cfg.googleClientId; // no client id set: the site works from this browser alone
  $("keep-text").textContent = visitor.signedIn
    ? "Your place in each book is saved to your own Google Drive, in a hidden folder only this site can see."
    : "Your place is kept in this browser. To carry it to another device, keep it in your own Google Drive: a hidden folder only this site can see, never your other files.";
  $("keep-in").hidden = visitor.signedIn;
  $("keep-out").hidden = !visitor.signedIn;
}

async function boot() {
  paintIcons();
  $<HTMLAnchorElement>("nav-credits").href = $<HTMLAnchorElement>("foot-credits").href = pageUrl("credits.html");
  const cfg = await loadConfig();
  const lib = new Library(cfg.library);
  visitor.onDriveLost = (m) => { banner(m); renderKeep(cfg); };
  const [list] = await Promise.all([lib.books(), visitor.resume()]);
  books = list.books;
  await loadOwn(cfg.library);
  renderShelf();
  renderKeep(cfg);

  $<HTMLButtonElement>("keep-in").addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      const who = await signIn(cfg.googleClientId, session);
      await visitor.connect(who.token);
      if (await openPrivate(cfg.library, who.idToken)) await loadOwn(cfg.library);
      banner(null);
      renderShelf();
    } catch (err) { banner(`Couldn't sign in: ${(err as Error).message}`); }
    b.disabled = false;
    renderKeep(cfg);
  });
  $<HTMLButtonElement>("keep-out").addEventListener("click", () => {
    signOut(session); visitor.disconnect(); renderKeep(cfg);
    own = []; renderShelf();
    void closePrivate(cfg.library);
  });
  // coming back to this tab after reading in another: show the new place
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { visitor.data = new Visitor().data; renderShelf(); } });
}

boot().catch((e) => {
  console.error(e);
  $("shelf").replaceChildren();
  banner(`Couldn't open the library: ${(e as Error).message}. Try again in a moment.`);
});
