// The reader: a book's text with its narration, the spoken word marked in gilt. It reads the library by plain
// URLs (summary.json first, then book.json and the chosen narration's timings) and keeps the visitor's place in
// their own browser, or their own Google Drive if they signed in on the home page.
import "../theme/fonts.ts";
import type { Book, BookSummary, NarrationRef } from "../format/types.ts";
import { BookIndex } from "../lib/bookIndex.ts";
import { discussText, passageAround } from "../lib/claudeLink.ts";
import { loadConfig, pageUrl } from "../lib/config.ts";
import { openDiscuss } from "../lib/discuss.ts";
import { paragraphAnchors, type Anchor } from "../lib/figures.ts";
import { NotFound, type Library } from "../lib/library.ts";
import { findBook } from "../lib/owner.ts";
import { pageLine, pageOfWord } from "../lib/pages.ts";
import { pageCount, pageOf } from "../lib/paging.ts";
import { choseLayout, type Layout } from "../lib/store.ts";
import { buildTimingIndex, wordAtTime, type FileTimeline, type TimingIndex } from "../lib/timing.ts";
import { bookTotals, fmtDuration, totalsLine } from "../lib/totals.ts";
import { Visitor, type Why } from "../lib/visitor.ts";
import { ICON, paintIcons } from "../theme/icons.ts";
import { anchorY, lineOf, scrollTarget } from "./focus.ts";
import { renderChapter, type RenderedChapter } from "./render.ts";
import { SeekBar } from "./seekbar.ts";

const USER_SCROLL_PAUSE_MS = 4000;
const SAVE_EVERY_MS = 5000; // while playing: this browser every 5 s (Drive every 30 s, see lib/visitor.ts)

// ---------- small helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  title: $("book-title"), author: $("book-author"), totals: $("book-totals"), chapterSel: $<HTMLSelectElement>("chapter-select"),
  banner: $("banner"), back: $<HTMLButtonElement>("back-to-reading"), reader: $("reader"),
  controls: document.querySelector<HTMLElement>(".controls")!, top: document.querySelector<HTMLElement>(".top")!,
  play: $<HTMLButtonElement>("btn-play"), back10: $<HTMLButtonElement>("btn-back"), fwd10: $<HTMLButtonElement>("btn-fwd"),
  speed: $<HTMLSelectElement>("speed"), time: $("time"), audio: $<HTMLAudioElement>("audio"), askBtn: $<HTMLButtonElement>("btn-ask"),
  home: $<HTMLAnchorElement>("home"), credits: $<HTMLAnchorElement>("credits"), modeSel: $<HTMLSelectElement>("mode-select"),
  narrSel: $<HTMLSelectElement>("narration-select"), layoutSel: $<HTMLSelectElement>("layout-select"),
  text: $("text"), now: $("now"), nowChapter: $("now-chapter"), nowSentence: $("now-sentence"), nowFigure: $("now-figure"), notePop: $("note-pop"),
  toc: $("toc"), tocBtn: $<HTMLButtonElement>("toc-btn"), tocClose: $<HTMLButtonElement>("toc-close"), tocList: $<HTMLOListElement>("toc-list"), tocCount: $("toc-count"),
  pageInfo: $("page-info"),
};
paintIcons();

// ---------- mode & layout ----------
// ?mode=read: the text only. ?mode=listen: the narration with the current sentence shown large.
// ?mode=both (default): text and narration together.
type Mode = "read" | "listen" | "both";
const params = new URLSearchParams(location.search);
const urlMode = params.get("mode");
const mode: Mode = urlMode === "read" || urlMode === "listen" ? urlMode : "both";
document.body.dataset.mode = mode;
el.modeSel.value = mode;
el.modeSel.addEventListener("change", () => {
  savePlace("event");
  const u = new URL(location.href);
  u.searchParams.set("mode", el.modeSel.value);
  location.href = u.toString();
});

const visitor = new Visitor();
visitor.onDriveLost = (m) => banner(m);
const wide = () => window.innerWidth >= 700;
// Three layouts. "focus" is a scrolling layout with two extras while the narration plays: the line being read
// stays at one height on the screen, and the other lines fade. A visitor who never chose gets it on a phone.
let layout: Layout = choseLayout(visitor.data) ? visitor.data.layout : "focus"; // Focus until the visitor picks another
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function applyLayout() {
  document.body.dataset.layout = layout === "pages" ? "pages" : "scroll";
  if (layout === "focus") document.body.dataset.focus = "1"; else delete document.body.dataset.focus;
  el.layoutSel.value = layout;
  if (layout !== "focus") setDim(false);
}
/** Fade every line but the one being read (focus layout, while playing and not while the visitor scrolls). */
function setDim(on: boolean) {
  if (on === (document.body.dataset.dim === "1")) return;
  if (on) document.body.dataset.dim = "1"; else delete document.body.dataset.dim;
}
applyLayout();

function banner(msg: string | null) {
  el.banner.hidden = !msg;
  el.banner.textContent = msg ?? "";
}

// ---------- state ----------
let lib: Library;
let book: Book;
let bi: BookIndex;
let timings: TimingIndex | null = null;
let rendered: RenderedChapter | null = null;
let viewChapter = 0; // chapter index currently rendered
let posChapter = 0; // chapter index of the reading position
let curI = 0; // global word index of the reading position
let audioChapter = -1; // chapter index whose file is loaded in <audio>, -1 none
const audioBroken = new Set<number>(); // chapters whose audio failed to load
let curSpan: HTMLElement | undefined;
let curSentSpan: HTMLElement | undefined;
let lastUserScroll = -Infinity;
let rafId = 0;
let lastSave = 0;

const isPlaying = () => !el.audio.paused && !el.audio.ended;
const fileFor = (ci: number): FileTimeline | undefined =>
  mode === "read" || audioBroken.has(ci) ? undefined : timings?.fileForChapter(book.chapters[ci].id);
const hasAudio = (ci: number) => !!fileFor(ci);

/** Keep the visitor's place: in this browser now, and in their Drive on the rhythm lib/visitor.ts keeps. */
function savePlace(why: Why) {
  if (!book) return;
  const w = bi.word(curI);
  if (!w) return;
  lastSave = performance.now();
  visitor.setPlace(book.bookId, { wordId: w.id, wordIndex: curI, bookVersion: book.version, ...(narration ? { narration } : {}) }, why);
}

// ---------- rendering & highlight ----------
const imageUrl = (path: string) => lib.bookUrl(book.bookId, path);
// Pictures are reached when the narration reaches the word after them (lib/figures.ts).
let figureAt = new Map<number, string>(); // word index -> figure paragraph id
let curFigure: { id: string; until: number } | null = null;
let anchors = new Map<string, Anchor>();
function indexFigures() {
  figureAt = new Map();
  for (const ch of book.chapters) for (const p of ch.paragraphs) if (p.kind === "figure") {
    const a = anchors.get(p.id);
    if (a && a.edge === "start" && !figureAt.has(a.wordI)) figureAt.set(a.wordI, p.id);
  }
}
function figureOf(id: string) {
  for (const ch of book.chapters) { const p = ch.paragraphs.find((x) => x.id === id); if (p?.figure) return p.figure; }
  return undefined;
}
/** The narration reached a picture: frame it in the text, and in Listen mode show it above the sentence. */
function reachFigure(i: number) {
  const id = figureAt.get(i);
  if (id) curFigure = { id, until: i + 60 };
  else if (curFigure && (i > curFigure.until || i < curFigure.until - 80)) curFigure = null;
  el.text.querySelectorAll(".fig.now").forEach((f) => { if ((f as HTMLElement).dataset.p !== curFigure?.id) f.classList.remove("now"); });
  if (curFigure) rendered?.block(curFigure.id)?.classList.add("now");
  if (mode === "listen") {
    const f = curFigure && figureOf(curFigure.id);
    el.nowFigure.hidden = !f;
    if (f) {
      const img = el.nowFigure.querySelector("img")!;
      const src = imageUrl(f.src);
      if (img.getAttribute("src") !== src) { img.src = src; img.alt = f.alt; }
      el.nowFigure.querySelector("figcaption")!.textContent = f.caption ?? "";
    }
  }
}
function showChapter(ci: number) {
  viewChapter = ci;
  rendered = renderChapter(el.text, book.chapters[ci], { imageUrl });
  curSpan = curSentSpan = undefined;
  lineSpans = []; lineKey = "";
  el.chapterSel.value = String(ci);
  el.back.hidden = ci === posChapter;
  if (!el.toc.hidden) markToc();
  page = 0;
  if (layout === "pages") layoutPages();
  else window.scrollTo(0, 0);
  highlight(curI, false);
  viewMoved();
}

// ---------- paged view ----------
let page = 0;
let pages = 1;
let lastUserTurn = -Infinity;
function geometry() {
  const cs = getComputedStyle(el.text);
  const gap = parseFloat(cs.columnGap) || 56;
  return { width: el.text.clientWidth, gap };
}
function layoutPages() {
  const cols = wide() ? 2 : 1;
  document.documentElement.style.setProperty("--cols", String(cols));
  document.documentElement.style.setProperty("--side", wide() ? "48px" : "22px");
  document.documentElement.style.setProperty("--top-h", `${el.top.offsetHeight}px`);
  el.text.style.transition = "none";
  el.text.style.transform = "";
  const { width, gap } = geometry();
  pages = pageCount(el.text.scrollWidth, width, gap);
  setPage(Math.min(page, pages - 1), false);
  void el.text.offsetWidth;
  el.text.style.transition = "";
}
function setPage(k: number, animate = true) {
  page = Math.max(0, Math.min(pages - 1, k));
  const { width, gap } = geometry();
  if (!animate) el.text.style.transition = "none";
  el.text.style.transform = `translateX(${-page * (width + gap)}px)`;
  if (!animate) { void el.text.offsetWidth; el.text.style.transition = ""; }
  viewMoved();
}
function pageOfSpan(span: HTMLElement): number {
  const { width, gap } = geometry();
  const x = span.getBoundingClientRect().left - el.text.getBoundingClientRect().left;
  return pageOf(x, width, gap);
}
/** Bring a word into view: the page it is on, or scroll to it. */
function reveal(span: HTMLElement, smooth = true) {
  if (layout === "pages") { const k = pageOfSpan(span); if (k !== page) setPage(k, smooth); }
  else if (layout === "focus") toAnchor(span, smooth);
  else span.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
}

// ---------- focus view: the line being read keeps its height on the screen ----------
let lineSpans: HTMLElement[] = []; // the words on the line being read
let lineKey = ""; // first-last word index of that line
const LINE_REACH = 30; // words looked at on each side of the current word (a line never holds more)
const focusAnchor = () => anchorY(el.top.getBoundingClientRect().bottom, el.controls.getBoundingClientRect().top);
function toAnchor(span: HTMLElement, smooth: boolean) {
  const r = span.getBoundingClientRect();
  const top = scrollTarget(r.top + r.height / 2, window.scrollY, focusAnchor());
  if (Math.abs(top - window.scrollY) < 2) return;
  window.scrollTo({ top, behavior: smooth && !reducedMotion() ? "smooth" : "auto" });
}
/** Mark the words that share the current word's line, and bring that line to the anchor. */
function focusLine(i: number, span: HTMLElement, follow: boolean) {
  if (!rendered) return;
  const from = Math.max(rendered.first, i - LINE_REACH), to = Math.min(rendered.last, i + LINE_REACH);
  const spans: (HTMLElement | undefined)[] = [], centres: number[] = [];
  let h = 0;
  for (let k = from; k <= to; k++) {
    const sp = rendered.span(k), r = sp?.getBoundingClientRect();
    spans.push(sp);
    // a word that is not drawn (inside a formula) takes its neighbour's place so it never breaks the line
    centres.push(r && (r.width || r.height) ? r.top + r.height / 2 : centres[centres.length - 1] ?? NaN);
    if (k === i && r) h = r.height;
  }
  const { first, last } = lineOf(centres, i - from, Math.max(4, h * 0.45));
  const key = `${from + first}-${from + last}`;
  if (key !== lineKey) {
    lineKey = key;
    for (const sp of lineSpans) sp.classList.remove("on-line");
    lineSpans = [...new Set(spans.slice(first, last + 1).filter((x): x is HTMLElement => !!x))];
    for (const sp of lineSpans) sp.classList.add("on-line");
  }
  if (follow) toAnchor(span, true);
}
/** The visitor turns a page; past the chapter's ends it opens the next or previous chapter. */
function turn(d: 1 | -1) {
  lastUserTurn = performance.now();
  if (page + d >= 0 && page + d < pages) setPage(page + d);
  else if (d > 0 && viewChapter + 1 < book.chapters.length) showChapter(viewChapter + 1);
  else if (d < 0 && viewChapter > 0) { showChapter(viewChapter - 1); setPage(pages - 1, false); }
  else return;
  placeFromView();
}
/** Where there is no narration to set the place (Read mode, a chapter without audio), the place is the first word in view. */
function placeFromView() {
  if (!book || isPlaying() || (mode !== "read" && hasAudio(viewChapter))) return;
  const i = firstVisibleWord();
  if (i == null) return;
  posChapter = viewChapter;
  el.back.hidden = true;
  highlight(i, false);
  savePlace("event");
}
el.layoutSel.addEventListener("change", () => {
  layout = el.layoutSel.value as Layout;
  visitor.setLayout(layout);
  applyLayout();
  if (layout === "pages") layoutPages();
  else { el.text.style.transform = ""; }
  if (layout === "focus" && curSpan) { focusLine(curI, curSpan, false); setDim(isPlaying()); }
  if (curSpan) reveal(curSpan, false);
  viewMoved();
});

// ---------- page of the book (lib/pages.ts): "Page 124 of 366" ----------
// The seek line's label carries the page of the playing position. This line under the text is the page being
// looked at; it hides when the seek line already says the same page.
let viewI: number | null = null; // first word in view (null: not measured yet)
let labelPage: number | null = null; // the page the seek line shows, if it is on screen
function firstVisibleWord(): number | null {
  if (!rendered || mode === "listen") return null;
  const top = el.top.getBoundingClientRect().bottom;
  const { width, gap } = geometry();
  const x0 = el.text.getBoundingClientRect().left;
  for (let i = rendered.first; i <= rendered.last; i++) {
    const r = rendered.span(i)?.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) continue; // not drawn (e.g. a formula's spoken words)
    if (layout === "pages" ? pageOf(r.left - x0, width, gap) >= page : r.bottom > top) return i;
  }
  return null;
}
function viewMoved() {
  viewI = firstVisibleWord();
  renderPageInfo();
}
function renderPageInfo() {
  if (!book) return;
  const i = viewI ?? curI;
  const same = labelPage != null && labelPage === pageOfWord(i, book.wordCount);
  const text = pageLine(i, book.wordCount);
  if (el.pageInfo.textContent !== text) el.pageInfo.textContent = text;
  if (el.pageInfo.hidden !== same) el.pageInfo.hidden = same;
}
let viewTimer = 0;
window.addEventListener("scroll", () => {
  if (layout !== "scroll" || viewTimer) return;
  viewTimer = window.setTimeout(() => {
    viewTimer = 0;
    viewMoved();
    if (performance.now() - lastUserScroll < 1500) placeFromView(); // only a scroll the visitor made
  }, 150);
}, { capture: true, passive: true });
window.addEventListener("resize", () => {
  if (!book) return;
  if (layout === "pages") { layoutPages(); if (curSpan && viewChapter === posChapter) reveal(curSpan, false); }
  else if (layout === "focus" && curSpan) { lineKey = ""; focusLine(curI, curSpan, false); if (isPlaying()) toAnchor(curSpan, false); }
});
// tap empty space in the outer fifths, or swipe, to turn (a tap on a word always selects the word)
el.reader.addEventListener("click", (e) => {
  if (layout !== "pages" || !book || (e.target as HTMLElement).closest(".w, .mark, .note-pop, a")) return;
  const x = e.clientX / window.innerWidth;
  if (x < 0.18) { e.stopImmediatePropagation(); turn(-1); }
  else if (x > 0.82) { e.stopImmediatePropagation(); turn(1); }
}, { capture: true });
let touchX: number | null = null;
el.reader.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
el.reader.addEventListener("touchend", (e) => {
  if (layout !== "pages" || touchX == null || !book) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 50) turn(dx < 0 ? 1 : -1);
}, { passive: true });

function highlight(i: number, scroll: boolean) {
  curI = i;
  const span = rendered?.span(i);
  if (span !== curSpan) {
    curSpan?.classList.remove("cur");
    span?.classList.add("cur");
    curSpan = span;
  }
  const sid = bi.word(i)?.sentenceId;
  const sSpan = sid ? rendered?.sentenceSpan(sid) : undefined;
  if (sSpan !== curSentSpan) {
    curSentSpan?.classList.remove("cur-s");
    sSpan?.classList.add("cur-s");
    curSentSpan = sSpan;
    if (mode === "listen") {
      el.nowChapter.textContent = book.chapters[posChapter]?.title ?? "";
      el.nowSentence.textContent = sSpan?.textContent ?? "";
    }
  }
  reachFigure(i);
  if (layout === "focus" && span) focusLine(i, span, scroll && isPlaying() && performance.now() - lastUserScroll >= USER_SCROLL_PAUSE_MS);
  else if (scroll && span) autoScroll(span);
}

function autoScroll(span: HTMLElement) {
  if (layout === "pages") { if (performance.now() - lastUserTurn > USER_SCROLL_PAUSE_MS) reveal(span); return; }
  if (performance.now() - lastUserScroll < USER_SCROLL_PAUSE_MS) return;
  const r = span.getBoundingClientRect();
  const h = window.innerHeight;
  if (r.top < h * 0.2 || r.bottom > h * 0.65) span.scrollIntoView({ block: "center", behavior: "smooth" });
}
for (const ev of ["wheel", "touchmove", "keydown"] as const) {
  window.addEventListener(ev, (e) => {
    if (ev === "keydown" && !["PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End"].includes((e as KeyboardEvent).key)) return;
    lastUserScroll = performance.now();
    setDim(false); // the visitor is looking around: show everything, and let the text rest (it follows again after 4 s)
  }, { passive: true });
}

// ---------- audio ----------
function setPlayIcon(playing: boolean) {
  el.play.innerHTML = playing ? ICON.pause : ICON.play;
  el.play.setAttribute("aria-label", playing ? "Pause" : "Play");
}
function updateMode() {
  const audio = hasAudio(posChapter);
  el.controls.dataset.mode = audio ? "audio" : "text";
  if (mode === "read") el.time.textContent = "";
  else el.time.textContent = audio ? "" : timings ? "No narration for this chapter" : "Text only";
}

/** Load the chapter's audio file (if any) and seek to `time`. Resolves when seekable. */
function loadAudio(ci: number, time: number): Promise<void> {
  const f = fileFor(ci);
  if (!f) { audioChapter = -1; el.audio.removeAttribute("src"); el.audio.load(); updateMode(); return Promise.resolve(); }
  return new Promise((resolve) => {
    const done = () => { el.audio.removeEventListener("loadedmetadata", onMeta); el.audio.removeEventListener("error", onErr); resolve(); };
    const onMeta = () => { el.audio.currentTime = time; done(); };
    const onErr = () => {
      audioBroken.add(ci);
      audioChapter = -1;
      banner("Couldn't load the narration for this chapter. The text is still here.");
      updateMode();
      done();
    };
    if (audioChapter === ci && el.audio.readyState >= 1) { el.audio.currentTime = time; resolve(); return; }
    audioChapter = ci;
    el.audio.addEventListener("loadedmetadata", onMeta);
    el.audio.addEventListener("error", onErr);
    el.audio.src = lib.bookUrl(book.bookId, f.file);
    el.audio.playbackRate = Number(el.speed.value);
    updateMode();
  });
}

function startOfWord(i: number): number {
  return timings?.byIndex.get(i)?.s ?? 0;
}

/** Move the reading position to word i (possibly another chapter). Keeps playing if it was. */
async function goToWord(i: number, opts: { play?: boolean } = {}) {
  const wasPlaying = opts.play ?? isPlaying();
  const ci = bi.chapterIdxOfWord(i);
  const chapterChanged = ci !== posChapter;
  posChapter = ci;
  curI = i;
  if (viewChapter !== ci) showChapter(ci);
  else el.back.hidden = true;
  highlight(i, true);
  if (hasAudio(ci)) {
    await loadAudio(ci, startOfWord(i));
    if (wasPlaying && hasAudio(ci)) await play();
  } else {
    if (chapterChanged) el.audio.pause();
    updateMode();
  }
  savePlace("event");
  renderSeek();
  updateMediaSession();
}

async function play() {
  if (!hasAudio(posChapter)) return;
  if (viewChapter !== posChapter) showChapter(posChapter);
  if (audioChapter !== posChapter) await loadAudio(posChapter, startOfWord(curI));
  try { await el.audio.play(); banner(null); } catch (e) { if ((e as Error).name !== "AbortError") banner("The browser held the sound back. Press play again."); }
}

function tick() {
  rafId = 0;
  if (!isPlaying()) return;
  const f = fileFor(posChapter);
  if (f) {
    const w = wordAtTime(f, el.audio.currentTime);
    if (w && w.i !== curI) highlight(w.i, viewChapter === posChapter);
    if (layout === "focus" && viewChapter === posChapter && document.body.dataset.dim !== "1" && performance.now() - lastUserScroll >= USER_SCROLL_PAUSE_MS) {
      setDim(true); // the visitor stopped scrolling: back to the line being read
      if (curSpan) toAnchor(curSpan, true);
    }
    if (performance.now() - lastSave >= SAVE_EVERY_MS) savePlace("tick");
    renderSeek();
  }
  rafId = requestAnimationFrame(tick);
}

el.audio.addEventListener("play", () => {
  setPlayIcon(true);
  if (layout === "focus" && viewChapter === posChapter) { lastUserScroll = -Infinity; setDim(true); if (curSpan) { focusLine(curI, curSpan, false); toAnchor(curSpan, true); } }
  if (!rafId) rafId = requestAnimationFrame(tick);
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
});
el.audio.addEventListener("pause", () => {
  setPlayIcon(false);
  setDim(false);
  if (el.audio.ended) return; // handled by "ended"
  savePlace("event");
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
});
el.audio.addEventListener("seeked", () => {
  const f = fileFor(posChapter);
  if (!f || audioChapter !== posChapter) return;
  const w = wordAtTime(f, el.audio.currentTime) ?? f.words[0];
  if (w) highlight(w.i, true);
  if (!isPlaying()) renderSeek();
  savePlace("event");
});
el.audio.addEventListener("ended", () => {
  const next = posChapter + 1;
  if (next < book.chapters.length) void goToWord(book.chapters[next].firstWord, { play: true });
  else savePlace("event");
});

function seekBy(delta: number) {
  if (!hasAudio(posChapter) || audioChapter !== posChapter) return;
  const d = el.audio.duration || Infinity;
  el.audio.currentTime = Math.max(0, Math.min(d - 0.05, el.audio.currentTime + delta));
}

el.play.addEventListener("click", () => { if (isPlaying()) el.audio.pause(); else void play(); });
el.back10.addEventListener("click", () => seekBy(-10));
el.fwd10.addEventListener("click", () => seekBy(10));
if ([...el.speed.options].some((o) => Number(o.value) === visitor.data.speed)) el.speed.value = String(visitor.data.speed);
el.speed.addEventListener("change", () => {
  const rate = Number(el.speed.value);
  el.audio.playbackRate = rate;
  visitor.setSpeed(rate);
});
/** Go to chapter k (index): from the picker or the contents panel. */
function pickChapter(k: number) { void goToWord(book.chapters[k].firstWord); }
el.chapterSel.addEventListener("change", () => pickChapter(Number(el.chapterSel.value)));

// ---------- contents panel: every chapter, where you are, tap to go ----------
function markToc() {
  for (const li of el.tocList.querySelectorAll<HTMLElement>("li[data-k]")) {
    const k = Number(li.dataset.k);
    li.classList.toggle("cur", k === posChapter);
    li.classList.toggle("view", k === viewChapter && k !== posChapter);
    li.classList.toggle("before", k < posChapter);
    const b = li.querySelector("button")!;
    if (k === posChapter) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  }
}
function openToc(open: boolean) {
  el.toc.hidden = !open;
  el.tocBtn.setAttribute("aria-expanded", String(open));
  if (!open) return;
  el.toc.style.setProperty("--top-h", `${Math.round(el.top.getBoundingClientRect().bottom + 6)}px`);
  markToc();
  el.tocList.querySelector<HTMLElement>(".cur")?.scrollIntoView({ block: "center" });
  (el.tocList.querySelector<HTMLButtonElement>(".cur button") ?? el.tocList.querySelector<HTMLButtonElement>("button"))?.focus({ preventScroll: true });
}
el.tocBtn.addEventListener("click", () => { if (book) openToc(el.toc.hidden); });
el.tocClose.addEventListener("click", () => { openToc(false); el.tocBtn.focus(); });
el.tocList.addEventListener("click", (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>("li[data-k]");
  if (!li) return;
  openToc(false);
  pickChapter(Number(li.dataset.k));
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.toc.hidden) { openToc(false); el.tocBtn.focus(); } });
document.addEventListener("click", (e) => { if (!el.toc.hidden && !(e.target as HTMLElement).closest(".toc, .toc-btn")) openToc(false); });
el.back.addEventListener("click", () => { showChapter(posChapter); highlight(curI, false); if (curSpan) reveal(curSpan, false); });

// footnote markers: the note's text in a popup (its own words are also in the flow where the narrator reads it)
el.reader.addEventListener("click", (e) => {
  const m = (e.target as HTMLElement).closest<HTMLElement>(".mark");
  if (!m) return;
  e.stopImmediatePropagation();
  const note = rendered?.block(m.dataset.note!);
  el.notePop.querySelector("b")!.textContent = `Note ${m.textContent}`;
  el.notePop.querySelector("div")!.textContent = note?.textContent ?? "";
  el.notePop.hidden = false;
}, { capture: true });
document.addEventListener("click", (e) => { if (!el.notePop.hidden && !(e.target as HTMLElement).closest(".note-pop, .mark")) el.notePop.hidden = true; });
el.reader.addEventListener("click", (e) => {
  if (!book || (e.target as HTMLElement).closest(".unread")) return; // parts that are not narrated: nothing to play there
  const w = (e.target as HTMLElement).closest<HTMLElement>(".w");
  if (!w?.dataset.i) return;
  void goToWord(Number(w.dataset.i));
});

window.addEventListener("keydown", (e) => {
  if (!book || (e.target as HTMLElement).closest("textarea, input, select, [role=slider]")) return;
  if (layout === "pages" && mode !== "listen" && ["ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(e.key)) {
    e.preventDefault();
    turn(e.key === "ArrowLeft" || e.key === "PageUp" ? -1 : 1);
    return;
  }
  if (e.key === " ") { e.preventDefault(); el.play.click(); }
  else if (e.key === "ArrowLeft") seekBy(-10);
  else if (e.key === "ArrowRight") seekBy(10);
});
// leaving the tab or closing it: keep the place now (the Drive write is sent so that it outlives the page)
const leaving = () => { if (!book) return; savePlace("event"); void visitor.push(true); };
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") leaving(); });
window.addEventListener("pagehide", leaving);

// ---------- Media Session: the lock screen's and the headphones' buttons ----------
function setupMediaSession() {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  const h: [MediaSessionAction, MediaSessionActionHandler][] = [
    ["play", () => void play()],
    ["pause", () => el.audio.pause()],
    ["seekbackward", (d) => seekBy(-(d.seekOffset ?? 10))],
    ["seekforward", (d) => seekBy(d.seekOffset ?? 10)],
    ["previoustrack", () => posChapter > 0 && void goToWord(book.chapters[posChapter - 1].firstWord)],
    ["nexttrack", () => posChapter + 1 < book.chapters.length && void goToWord(book.chapters[posChapter + 1].firstWord)],
  ];
  for (const [a, fn] of h) { try { ms.setActionHandler(a, fn); } catch { /* unsupported action */ } }
}
function updateMediaSession() {
  if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: book.chapters[posChapter].title, artist: book.author, album: book.title });
}

// ---------- Discuss: the visitor's own Claude Code session for this book (lib/discuss.ts) ----------
// The panel copies the text and opens windows, so it must open inside the click.
el.askBtn.addEventListener("click", () => {
  if (!book) return;
  if (isPlaying()) el.audio.pause();
  const ch = book.chapters[posChapter];
  const w = bi.word(curI);
  if (!ch || !w) return;
  const text = discussText({
    title: book.title, author: book.author, bookId: book.bookId, chapterN: ch.n, chapterTitle: ch.title, wordId: w.id,
    passage: passageAround(ch, curI), isPrivate: lib.personal,
  });
  openDiscuss({ bookId: book.bookId, text, visitor, onClose: () => el.askBtn.focus() });
});

// ---------- narrations: the listener picks the voice; the place is the word ----------
let narrations: NarrationRef[] = [];
let narration: string | null = null;
const narrationRef = () => narrations.find((n) => n.id === narration);
const narrationLabel = (n: NarrationRef) => `${n.label}${n.computerGenerated ? " (computer generated)" : ""}`;
async function loadTimings(bookId: string, bookVersion: number, ref: NarrationRef): Promise<TimingIndex | null> {
  const t = await lib.timings(bookId, ref.timings);
  if (t.bookVersion !== bookVersion) { banner("This narration was made for another edition of the text, so it can't follow the words. The text is still here."); return null; }
  return buildTimingIndex(t);
}
el.narrSel.addEventListener("change", async () => {
  const next = narrations.find((n) => n.id === el.narrSel.value);
  if (!next) return;
  const wasPlaying = isPlaying();
  let t: TimingIndex | null;
  try { t = await loadTimings(book.bookId, book.version, next); } catch { el.narrSel.value = narration ?? ""; return banner("Couldn't load that narration."); }
  if (wasPlaying) el.audio.pause();
  narration = next.id;
  timings = t;
  audioBroken.clear();
  renderTotals();
  audioChapter = -1; // reload the audio from the other narration, at the same word
  await goToWord(curI, { play: wasPlaying });
});

// ---------- seek line and book totals ----------
// the player bar's height (it grows by the seek line): the page, the pill and the panels sit above it
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--bar-h", `${el.controls.offsetHeight}px`);
  if (layout === "pages" && book) { layoutPages(); if (curSpan) reveal(curSpan, false); }
}).observe(el.controls);
// The seek line spans the chapter (one audio file per chapter). Click or drag it; a drag seeks on release.
const seek = new SeekBar($("seek"));
const chapterLabel = (ci: number) => `Chapter ${ci + 1} of ${book.chapters.length} · ${book.chapters[ci].title}`;
function renderSeek() {
  if (!book || seek.busy) return;
  const f = fileFor(posChapter);
  seek.show = !!f;
  if (f) seek.set({
    time: audioChapter === posChapter ? el.audio.currentTime : startOfWord(curI), duration: (audioChapter === posChapter && el.audio.duration) || f.duration,
    page: pageLine(curI, book.wordCount), label: chapterLabel(posChapter), marks: headingMarks(posChapter),
  });
  labelPage = seek.show ? pageOfWord(curI, book.wordCount) : null;
  renderPageInfo();
}
/** a tick on the seek line for each heading inside the chapter (not its title), at the heading's first word */
let marksFor: { key: string; marks: { time: number; title: string }[] } | null = null;
function headingMarks(ci: number) {
  const key = `${ci}:${narration}`;
  if (marksFor?.key === key) return marksFor.marks;
  const marks = book.chapters[ci].paragraphs
    .filter((p, k) => k > 0 && p.kind === "heading" && p.sentences[0]?.words.length)
    .map((p) => ({ time: startOfWord(p.sentences[0].words[0].i), title: p.sentences.map((x) => x.words.map((w) => w.t).join(" ")).join(" ") }))
    .filter((m) => m.time > 0.5);
  marksFor = { key, marks };
  return marks;
}
seek.onPreview((time) => {
  const f = fileFor(posChapter);
  const i = f ? (wordAtTime(f, time) ?? f.words[0])?.i : undefined;
  if (i == null) return "";
  const words: string[] = [];
  for (let k = i; k < i + 7 && bi.word(k); k++) words.push(bi.word(k)!.t);
  return `${words.join(" ")}…`;
});
seek.onSeek((time) => {
  const f = fileFor(posChapter);
  if (!f) return;
  const d = el.audio.duration || f.duration;
  const tm = Math.max(0, Math.min(time, d - 0.05));
  if (audioChapter !== posChapter) void loadAudio(posChapter, tm);
  else el.audio.currentTime = tm; // the "seeked" handler moves the highlight and keeps the place
});

/** "39 chapters · ~366 pages · 12 h 14 min of audio", and each chapter's length in the picker and the contents. */
function renderTotals() {
  if (!book) return;
  const durations = new Map<string, number>();
  for (const f of timings?.files ?? []) durations.set(f.chapterId, f.duration);
  const tot = bookTotals(book.chapters.map((c) => ({ id: c.id, words: c.lastWord - c.firstWord + 1 })), durations, false);
  const n = narrationRef();
  el.totals.textContent = `${totalsLine(tot)}${timings && n?.computerGenerated ? " · computer-generated voice" : ""}`;
  const opts = book.chapters.map((c, k) => {
    const len = mode === "read" ? undefined : tot.perChapter.get(c.id);
    return new Option(`${c.n}. ${c.title}${len ? ` · ${fmtDuration(len.sec)}` : ""}`, String(k));
  });
  // a book in parts: the picker groups chapters under their part
  const parts = book.parts ?? [];
  if (parts.length) {
    el.chapterSel.replaceChildren(...parts.map((pt) => {
      const g = document.createElement("optgroup");
      g.label = pt.title;
      g.append(...opts.slice(pt.firstChapter - 1, pt.lastChapter));
      return g;
    }));
  } else el.chapterSel.replaceChildren(...opts);
  el.chapterSel.value = String(viewChapter);
  el.tocList.replaceChildren(...book.chapters.map((c, k) => {
    const len = mode === "read" ? undefined : tot.perChapter.get(c.id);
    const li = document.createElement("li");
    li.dataset.k = String(k);
    const b = document.createElement("button");
    b.type = "button";
    b.append(
      Object.assign(document.createElement("span"), { className: "toc-n", textContent: String(c.n) }),
      Object.assign(document.createElement("span"), { className: "toc-title", textContent: c.title }),
      Object.assign(document.createElement("span"), { className: "toc-len", textContent: len ? fmtDuration(len.sec) : "" }),
    );
    li.append(b);
    return li;
  }));
  for (const pt of [...parts].reverse()) {
    const h = document.createElement("li");
    h.className = "toc-part";
    h.textContent = pt.title;
    el.tocList.children[pt.firstChapter - 1]?.before(h);
  }
  el.tocCount.textContent = parts.length ? `${parts.length} parts · ${book.chapters.length} chapters` : `${book.chapters.length} chapters`;
  markToc();
}

// ---------- boot ----------
function note(html: string) {
  const p = document.createElement("p");
  p.className = "loading";
  p.innerHTML = html;
  el.text.replaceChildren(p);
}
const mb = (bytes: number) => `${(bytes / 1_048_576).toFixed(bytes < 10_485_760 ? 1 : 0)} MB`;

async function boot() {
  const bookId = params.get("book");
  el.home.href = pageUrl("./") + (bookId ? `#${encodeURIComponent(bookId)}` : "");
  el.credits.href = pageUrl("credits.html", { book: bookId });
  if (!bookId) { location.replace(pageUrl("./")); return; }
  note("Opening the book…");
  const cfg = await loadConfig();
  const [found] = await Promise.all([findBook(cfg.library, bookId), visitor.resume()]);
  lib = found.lib;
  const summary: BookSummary = found.summary;
  document.title = `${summary.title} · Book Reader`;
  el.title.textContent = summary.title;
  el.author.textContent = summary.author;

  // narration: ?narration=, else the one last used for this book, else the book's default
  const saved = visitor.place(bookId);
  narrations = summary.narrations ?? [];
  narration = params.get("narration") || saved?.narration || null;
  if (!narrations.some((n) => n.id === narration)) narration = (narrations.find((n) => n.default) ?? narrations[0])?.id ?? null;
  const ref = narrationRef();

  note("Loading the text…<b></b>");
  const progress = el.text.querySelector("b")!;
  const [b, t] = await Promise.all([
    lib.book(bookId, (n) => { if (n > 2_000_000) progress.textContent = mb(n); }),
    ref ? loadTimings(bookId, summary.version, ref).catch((e) => { console.warn("timings unavailable", e); return null; }) : null,
  ]);
  book = b;
  bi = new BookIndex(b);
  anchors = paragraphAnchors(b);
  indexFigures();
  timings = t;
  el.narrSel.hidden = narrations.length < 2;
  el.narrSel.replaceChildren(...narrations.map((n) => new Option(narrationLabel(n), n.id)));
  el.narrSel.value = narration ?? "";
  renderTotals();

  // open at the saved place, paused
  let start = 0;
  if (saved) {
    const idx = bi.indexOf(saved.wordId) ?? (bi.word(saved.wordIndex) ? saved.wordIndex : undefined);
    if (idx !== undefined) start = idx;
    if (saved.bookVersion !== b.version) banner("The text has been revised since you last read it; your place may be a little off.");
  }
  posChapter = bi.chapterIdxOfWord(start);
  curI = start;
  showChapter(posChapter);
  updateMode();
  setPlayIcon(false);
  setupMediaSession();
  updateMediaSession();
  requestAnimationFrame(() => { if (layout === "pages") layoutPages(); if (curSpan) reveal(curSpan, false); });
  if (mode === "listen") { el.nowChapter.textContent = book.chapters[posChapter].title; el.nowSentence.textContent = curSentSpan?.textContent ?? ""; el.now.hidden = false; }
  if (hasAudio(posChapter)) await loadAudio(posChapter, startOfWord(start));
  renderSeek();
  document.body.dataset.ready = "1";
}

boot().catch((e) => {
  if (!(e instanceof NotFound)) console.error(e);
  const home = pageUrl("./").replace(/"/g, "%22");
  if (e instanceof NotFound) {
    el.title.textContent = "This book is not available";
    note(`This book is not in the library any more. <a href="${home}">Back to the shelf</a>`);
  } else {
    el.title.textContent = "Couldn't open the book";
    note(`The library could not be reached. Try again in a moment. <a href="${home}">Back to the shelf</a>`);
  }
  document.body.dataset.ready = "error";
});
