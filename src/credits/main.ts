// Credits: for each book, where the text came from, its licence as the source wrote it, and who (or what) reads
// it. Everything shown comes from the library's summary.json; nothing is reworded here.
import "../theme/fonts.ts";
import type { BookSummary } from "../format/types.ts";
import { loadConfig, pageUrl } from "../lib/config.ts";
import { Library } from "../lib/library.ts";
import { findBook, privateLibrary } from "../lib/owner.ts";
import { esc, licenceLabel, safeHttpUrl } from "../lib/words.ts";
import { clothOf } from "../theme/cover.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const banner = (msg: string | null) => { const b = $("banner"); b.hidden = !msg; b.textContent = msg ?? ""; };

/** A source is shown as a link only when it is a web address. */
const linkOrText = (s: string) => { const u = safeHttpUrl(s); return u ? `<a href="${esc(u)}" rel="noopener">${esc(s)}</a>` : esc(s); };

function renderBook(b: BookSummary): string {
  const c = clothOf(b.cover);
  const l = b.licence;
  const flags = [l.nonCommercial ? "Non-commercial use only" : "", l.shareAlike ? "Share alike" : "", l.noDerivatives ? "No changed versions" : ""].filter(Boolean);
  const voices = b.narrations.map((n) => {
    const url = safeHttpUrl(n.url);
    return `<div class="voice">
      <p><span class="name">${esc(n.label)}</span></p>
      <p>${esc(n.credit)}</p>
      ${n.computerGenerated ? `<p><span class="flag made">This narration is computer generated</span></p>` : ""}
      ${n.licence ? `<small>Licence of the recording: ${esc(n.licence)}</small>` : ""}
      ${url ? `<small><a href="${esc(url)}" rel="noopener">${esc(url)}</a></small>` : ""}
    </div>`;
  }).join("");
  return `<article class="credit" id="book-${esc(b.bookId)}" style="--cloth:${c.cloth};--deep:${c.deep}">
    <span class="spine" aria-hidden="true"></span>
    <div>
      <h2><a href="${esc(pageUrl("read.html", { book: b.bookId }))}">${esc(b.title)}</a></h2>
      <p class="author">${esc(b.credits.author || b.author)}</p>
      <dl>
        <dt>Source</dt>
        <dd><p>${linkOrText(b.credits.source)}</p>${b.credits.retrievedAt ? `<small>Retrieved ${esc(b.credits.retrievedAt)}</small>` : ""}</dd>
        ${b.credits.transcription ? `<dt>Transcription</dt><dd>${esc(b.credits.transcription)}</dd>` : ""}
        <dt>Licence</dt>
        <dd>
          <p><span class="name">${esc(licenceLabel(l))}</span></p>
          ${l.text ? `<p>${esc(l.text)}</p>` : ""}
          <small>${esc(l.reason)}</small>
          ${l.allowedBy ? `<small>${esc(l.allowedBy)}</small>` : ""}
          ${flags.length ? `<p>${flags.map((f) => `<span class="flag">${esc(f)}</span>`).join("")}</p>` : ""}
        </dd>
        <dt>${b.narrations.length > 1 ? "Narrations" : "Narration"}</dt>
        <dd>${voices || "This book has no narration; it is text only."}</dd>
      </dl>
    </div>
  </article>`;
}

async function boot() {
  for (const id of ["nav-home", "foot-home"]) $<HTMLAnchorElement>(id).href = pageUrl("./");
  $<HTMLAnchorElement>("nav-credits").href = $<HTMLAnchorElement>("all-link").href = pageUrl("credits.html");
  const only = new URLSearchParams(location.search).get("book");
  const cfg = await loadConfig();
  const lib = new Library(cfg.library);
  const ids = only ? [only] : (await lib.books()).books.map((b) => b.id);
  if (!only) { const priv = privateLibrary(cfg.library); if (priv) ids.push(...(await priv.books().catch(() => ({ books: [] }))).books.map((b) => b.id).filter((id) => !ids.includes(id))); }
  const got = await Promise.allSettled(ids.map((id) => findBook(cfg.library, id).then((f) => f.summary)));
  const books = got.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const box = $("books");
  if (!books.length) box.innerHTML = `<p class="shelf-note">${only ? "This book is not available." : "The library has no books yet."}</p>`;
  else box.innerHTML = books.map(renderBook).join("");
  if (only) {
    $("all").hidden = false;
    if (books[0]) { $("heading").textContent = `Credits: ${books[0].title}`; document.title = `Credits: ${books[0].title} · Book Reader`; $("lede").hidden = true; }
  }
  if (got.some((r) => r.status === "rejected") && books.length) banner("Some books could not be loaded. Try again in a moment.");
  document.body.dataset.ready = "1";
}

boot().catch((e) => {
  console.error(e);
  $("books").replaceChildren();
  banner(`Couldn't open the library: ${(e as Error).message}. Try again in a moment.`);
  document.body.dataset.ready = "error";
});
