import katex from "katex";
import "katex/dist/katex.min.css";
import type { Chapter, Paragraph } from "../format/types.ts";

export interface RenderedChapter {
  /** span for global word index i, or undefined if not in this chapter */
  span(i: number): HTMLElement | undefined;
  sentenceSpan(sentenceId: string): HTMLElement | undefined;
  /** the block element of a paragraph (figure, table, note, p…) */
  block(paragraphId: string): HTMLElement | undefined;
  first: number;
  last: number;
}

export interface RenderOptions {
  /** URL of a picture, from its path in the book JSON */
  imageUrl?: (file: string) => string;
}

const TAG: Record<string, string> = { title: "h2", heading: "h3", quote: "blockquote", note: "aside" };

/**
 * Render one chapter into `root` (replacing its content). Words are spans with data-i; sentences spans with
 * data-s. Pictures are <figure>s, tables real <table>s; footnote markers are <sup class="mark" data-note> after
 * the word they follow; notes are <aside class="note"> where the narrator reads them (contracts v2.5).
 */
export function renderChapter(root: HTMLElement, ch: Chapter, opts: RenderOptions = {}): RenderedChapter {
  const frag = document.createDocumentFragment();
  const spans: HTMLElement[] = [];
  const sentences = new Map<string, HTMLElement>();
  const blocks = new Map<string, HTMLElement>();
  for (const p of ch.paragraphs) {
    const block = p.kind === "figure" && p.figure ? figureBlock(p, opts)
      : p.kind === "table" && p.table ? tableBlock(p)
      : document.createElement(p.kind === "heading" ? `h${Math.min(6, 2 + (p.level ?? 1))}` : TAG[p.kind ?? ""] ?? "p");
    block.dataset.p = p.id;
    if (p.cont) block.classList.add("cont");
    if (p.kind === "note") { block.classList.add("note"); if (p.note) block.dataset.n = p.note.n; }
    blocks.set(p.id, block);
    // figures/tables keep their own content; narrated captions or cells go in a line under them
    const host = p.kind === "figure" || p.kind === "table" ? (p.sentences.length ? appendLine(block) : null) : block;
    if (p.unread) block.classList.add("unread");
    if (p.kind === "note" && !p.sentences.length && p.note?.text) block.append(...withMath(p.note.text));
    const marks = new Map((p.marks ?? []).map((m) => [m.after, m]));
    // formulas (v2.10): the words from..to are what the narrator says; one element shows the LaTeX for all of them
    const mathAt = new Map((p.math ?? []).map((m) => [m.from, m]));
    const flat = p.sentences.flatMap((s) => s.words);
    const ids = new Map(flat.map((w, k) => [w.id, k] as [string, number]));
    const picsAfter = new Map<string | null, NonNullable<Paragraph["pics"]>>();
    for (const pic of p.pics ?? []) picsAfter.set(pic.after, [...(picsAfter.get(pic.after) ?? []), pic]);
    let mathEl: HTMLElement | null = null;
    let mathEnd = -1;
    if (host && picsAfter.has(null)) host.append(...picsAfter.get(null)!.map((x) => inlinePic(x, opts)));
    if (host) p.sentences.forEach((s, si) => {
      if (si > 0) host.append(" ");
      const sEl = document.createElement("span");
      sEl.className = "s";
      sEl.dataset.s = s.id;
      s.words.forEach((w, wi) => {
        if (w.i <= mathEnd && mathEl) { spans[w.i - ch.firstWord] = mathEl; return; } // inside a formula: drawn already
        if (wi > 0) sEl.append(" ");
        const m0 = mathAt.get(w.id);
        if (m0) {
          mathEl = document.createElement("span");
          mathEl.className = m0.display ? "w math display" : "w math";
          mathEl.dataset.i = String(w.i);
          mathEl.innerHTML = tex(m0.tex, !!m0.display);
          const a = ids.get(m0.from)!, b = ids.get(m0.to) ?? a;
          mathEl.setAttribute("aria-label", flat.slice(a, b + 1).map((x) => x.t).join(" ")); // what the narrator says
          mathEnd = flat[b].i;
          spans[w.i - ch.firstWord] = mathEl;
          sEl.append(mathEl);
          const after = picsAfter.get(m0.to);
          if (after) sEl.append(...after.map((x) => inlinePic(x, opts)));
          return;
        }
        const wEl = document.createElement("span");
        wEl.className = w.em ? "w em" : "w";
        wEl.dataset.i = String(w.i);
        wEl.textContent = w.t;
        spans[w.i - ch.firstWord] = wEl;
        sEl.append(wEl);
        const pics = picsAfter.get(w.id);
        if (pics) sEl.append(...pics.map((x) => inlinePic(x, opts)));
        const m = marks.get(w.id);
        if (m) {
          const sup = document.createElement("sup");
          sup.className = "mark";
          sup.dataset.note = m.note;
          sup.textContent = m.n;
          sup.setAttribute("role", "button");
          sup.setAttribute("aria-label", `Note ${m.n}`);
          sEl.append(sup);
        }
      });
      sentences.set(s.id, sEl);
      host.append(sEl);
    });
    frag.append(block);
  }
  root.replaceChildren(frag);
  return {
    first: ch.firstWord,
    last: ch.lastWord,
    span: (i) => spans[i - ch.firstWord],
    sentenceSpan: (id) => sentences.get(id),
    block: (id) => blocks.get(id),
  };
}

function appendLine(block: HTMLElement): HTMLElement {
  const line = document.createElement("div");
  line.className = "narrated";
  block.append(line);
  return line;
}

function figureBlock(p: Paragraph, opts: RenderOptions): HTMLElement {
  const f = p.figure!;
  const fig = document.createElement("figure");
  fig.className = "fig";
  const img = document.createElement("img");
  img.src = opts.imageUrl ? opts.imageUrl(f.src) : f.src;
  img.alt = f.alt;
  img.loading = "lazy";
  img.decoding = "async";
  if (f.width && f.height) { img.width = f.width; img.height = f.height; } // reserves the space: pages don't reflow
  fig.append(img);
  if (f.caption) {
    const cap = document.createElement("figcaption");
    cap.append(...withMath(f.caption));
    fig.append(cap);
  }
  return fig;
}

/** LaTeX as KaTeX HTML; a formula KaTeX can't parse is shown as its source rather than breaking the page. */
export function tex(src: string, display = false): string {
  return katex.renderToString(src, { displayMode: display, throwOnError: false, strict: "ignore", output: "html" });
}

/** Text with $…$ formulas (captions, margin notes) as nodes. */
export function withMath(text: string): Node[] {
  return text.split(/(\$[^$]+\$)/).filter(Boolean).map((part) => {
    if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) {
      const s = document.createElement("span");
      s.className = "math";
      s.innerHTML = tex(part.slice(1, -1));
      return s;
    }
    return document.createTextNode(part);
  });
}

/** A formula not transcribed yet: its picture from the page, in the line (or on its own line). */
function inlinePic(pic: NonNullable<Paragraph["pics"]>[number], opts: RenderOptions): HTMLElement {
  const img = document.createElement("img");
  img.className = pic.display ? "ipic display" : "ipic";
  img.src = opts.imageUrl ? opts.imageUrl(pic.src) : pic.src;
  img.alt = "formula (picture from the page)";
  img.decoding = "async";
  // sized against the text: the page's body type is 17 units high, so a one-line formula is about 1.6em tall
  if (pic.width && pic.height) { img.width = pic.width; img.height = pic.height; img.style.setProperty("--h", String(pic.height)); }
  return img;
}

function tableBlock(p: Paragraph): HTMLElement {
  const t = p.table!;
  const wrap = document.createElement("div");
  wrap.className = "table-wrap";
  const table = document.createElement("table");
  if (t.caption) table.createCaption().textContent = t.caption;
  t.rows.forEach((r, k) => {
    const tr = table.insertRow();
    for (const c of r) {
      const cell = document.createElement(k < (t.head ?? 0) ? "th" : "td");
      cell.textContent = c;
      if (/^[\s\d.,%£$()\-–—/]+$/.test(c) && /\d/.test(c)) cell.className = "num";
      tr.append(cell);
    }
  });
  wrap.append(table);
  return wrap;
}
