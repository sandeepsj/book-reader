// Watch: a book's videos in order. Each video is silent and sits at a known stretch of a chapter's narration
// (videos/index.json), so this page plays that audio and keeps the picture on the same moment. Captions come
// from the library's .vtt file; they are off at first because the videos already show the words.
import "../theme/fonts.ts";
import type { VideoPart } from "../format/types.ts";
import { discussText, passageFromCaptions } from "../lib/claudeLink.ts";
import { loadConfig, pageUrl } from "../lib/config.ts";
import { openDiscuss } from "../lib/discuss.ts";
import { NotFound } from "../lib/library.ts";
import { findBook } from "../lib/owner.ts";
import { fmtClock } from "../lib/seek.ts";
import { buildTimingIndex, wordAtTime, type TimingIndex } from "../lib/timing.ts";
import { Visitor, type Why } from "../lib/visitor.ts";
import { ICON, paintIcons } from "../theme/icons.ts";
import { continues, partAt, partForTime, videoTarget } from "./sync.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  video: $<HTMLVideoElement>("video"), audio: $<HTMLAudioElement>("audio"), card: $("card"), title: $("card-title"), sub: $("card-sub"),
  start: $<HTMLButtonElement>("start"), cardLink: $<HTMLAnchorElement>("card-link"), cardHome: $<HTMLAnchorElement>("card-home"),
  controls: $("controls"), hide: $<HTMLButtonElement>("hide"), part: $<HTMLSelectElement>("part"), back: $<HTMLButtonElement>("back"), play: $<HTMLButtonElement>("play"), fwd: $<HTMLButtonElement>("fwd"),
  speed: $<HTMLSelectElement>("speed"), cc: $<HTMLButtonElement>("cc"), full: $<HTMLButtonElement>("full"), toast: $("toast"),
  home: $<HTMLAnchorElement>("home"), discuss: $<HTMLButtonElement>("discuss"), read: $<HTMLAnchorElement>("read"), credits: $<HTMLAnchorElement>("credits"),
  seek: $("seek"), seekTrack: $("seek-track"), seekNow: $("seek-now"), seekLeft: $("seek-left"), seekBubble: $("seek-bubble"), seekPreview: $("seek-preview"), seekFrame: $<HTMLVideoElement>("seek-frame"), page: $("page"), captions: $("captions"),
};
paintIcons();
const params = new URLSearchParams(location.search);
const visitor = new Visitor();

let toastTimer = 0;
function toast(msg: string) {
  el.toast.textContent = msg; el.toast.hidden = false;
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { el.toast.hidden = true; }, 5000);
}
visitor.onDriveLost = toast;

/** A card instead of the picture: before Start, at the end, or when there is nothing to show. */
function show(card: { title: string; sub: string; link?: { text: string; href: string } } | null) {
  el.card.hidden = !card;
  el.video.hidden = !!card;
  if (!card) return;
  el.title.textContent = card.title; el.sub.textContent = card.sub;
  el.cardLink.hidden = !card.link;
  if (card.link) { el.cardLink.textContent = card.link.text; el.cardLink.href = card.link.href; }
}

// ---- the seek line: this video. Dragging only moves the thumb; the jump happens on release. ----
const seekLine = { time: 0, duration: 0, dragging: false };
const paintSeek = (t: number) => {
  const d = seekLine.duration;
  el.seek.style.setProperty("--f", String(d > 0 ? Math.max(0, Math.min(1, t / d)) : 0));
  el.seekNow.textContent = fmtClock(t);
  el.seekLeft.textContent = `−${fmtClock(Math.max(0, d - t))}`;
  el.seekTrack.setAttribute("aria-valuemax", String(Math.round(d)));
  el.seekTrack.setAttribute("aria-valuenow", String(Math.round(t)));
  el.seekTrack.setAttribute("aria-valuetext", `${fmtClock(t)} of ${fmtClock(d)}`);
};
function setSeek(time: number, duration: number) {
  el.seek.hidden = !(duration > 0);
  seekLine.time = time; seekLine.duration = duration;
  if (!seekLine.dragging) paintSeek(time);
}

async function watch() {
  const bookId = params.get("book");
  el.home.href = el.cardHome.href = pageUrl("./") + (bookId ? `#${encodeURIComponent(bookId)}` : "");
  if (!bookId) { location.replace(pageUrl("./")); return; }
  el.credits.href = pageUrl("credits.html", { book: bookId });
  el.read.href = pageUrl("read.html", { book: bookId });
  const cfg = await loadConfig();
  const [{ lib, summary }] = await Promise.all([findBook(cfg.library, bookId), visitor.resume()]);
  // a private book's picture and captions need the library's cookie; a public book's must not send one
  if (lib.personal) el.video.crossOrigin = el.seekFrame.crossOrigin = "use-credentials";
  document.title = `${summary.title} · Watch`;
  el.cardHome.hidden = false;
  const readLink = { text: "Read it instead", href: pageUrl("read.html", { book: bookId }) };
  if (!summary.videos) return show({ title: summary.title, sub: "This book has no videos yet.", link: readLink });
  const index = await lib.videos(bookId, summary.videos);
  const parts: VideoPart[] = index.parts;
  if (!parts.length) return show({ title: summary.title, sub: "This book has no videos yet.", link: readLink });

  const chapterOf = (p: VideoPart) => summary.chapters.find((c) => c.id === p.chapterId);
  const perChapter = new Map<string, number>();
  for (const p of parts) perChapter.set(p.chapterId, (perChapter.get(p.chapterId) ?? 0) + 1);
  const partName = (p: VideoPart) => {
    const ch = chapterOf(p), many = (perChapter.get(p.chapterId) ?? 1) > 1;
    return `${ch ? `${ch.n}. ${ch.title}` : p.chapterId}${many ? ` · part ${p.index}` : ""}${p.title ? ` · ${p.title}` : ""}`;
  };
  el.part.replaceChildren(...parts.map((p, k) => new Option(partName(p), String(k))));

  // ---- word timings of the narrations the videos use: to keep the visitor's place by word ----
  const tix = new Map<string, TimingIndex | null>();
  await Promise.all([...new Set(parts.map((p) => p.narration))].map(async (n) => {
    const ref = summary.narrations.find((x) => x.id === n);
    try {
      const t = ref ? await lib.timings(bookId, ref.timings) : null;
      tix.set(n, t && t.bookVersion === summary.version ? buildTimingIndex(t) : null);
    } catch { tix.set(n, null); }
  }));
  const timeline = (p: VideoPart) => tix.get(p.narration)?.files.find((f) => f.file === p.audio);

  // ---- where to start: the video holding the visitor's saved place, else the first ----
  let k = 0, startAt = parts[0].clip.start;
  const saved = visitor.place(bookId);
  if (saved) {
    for (const ti of tix.values()) {
      const w = ti?.byIndex.get(saved.wordIndex);
      const file = w && ti!.files[w.f]?.file;
      if (!w || !file) continue;
      k = partForTime(parts, file, w.s);
      startAt = partAt(parts, file, w.s) === k ? w.s : parts[k].clip.start;
      break;
    }
  }

  let lastSave = 0;
  function savePlace(why: Why) {
    const p = parts[k], tl = timeline(p);
    const w = tl && (wordAtTime(tl, el.audio.currentTime) ?? tl.words[0]);
    if (!w) return;
    lastSave = performance.now();
    const narration = visitor.place(bookId!)?.narration; // the reader's choice of voice stays as it was
    visitor.setPlace(bookId!, { wordId: w.id, wordIndex: w.i, bookVersion: summary.version, ...(narration ? { narration } : {}) }, why);
    el.read.href = pageUrl("read.html", { book: bookId });
  }

  // ---- loading a part: its audio (if it is another file), its picture, its captions ----
  let audioPath = "", videoPart = "", captionsOn = false, started = false, ended = false;
  // The library's captions are drawn by this page, at the top: the videos already show the words at the bottom.
  // "hidden" loads the file and reports the current line without the browser drawing it.
  const applyCaptions = () => { for (const t of el.video.textTracks) t.mode = captionsOn ? "hidden" : "disabled"; if (!captionsOn) el.captions.hidden = true; };
  const paintCaption = (t: TextTrack) => {
    const cue = captionsOn ? (t.activeCues?.[0] as VTTCue | undefined) : undefined;
    el.captions.hidden = !cue;
    if (cue) el.captions.textContent = cue.text.replace(/<[^>]*>/g, ""); // the file marks each word's time inside the line
  };
  // the captions as text too, fetched with the picture: Discuss needs them inside the click, without waiting
  const captionText = new Map<string, string>();
  const fetchCaptions = (p: VideoPart) => {
    if (captionText.has(p.id)) return;
    captionText.set(p.id, "");
    lib.bookText(bookId!, p.captions).then((t) => captionText.set(p.id, t)).catch(() => captionText.delete(p.id));
  };
  function setPicture(p: VideoPart) {
    if (videoPart === p.id) return;
    videoPart = p.id;
    fetchCaptions(p);
    el.video.replaceChildren();
    el.video.src = lib.bookUrl(bookId!, p.video);
    el.seekFrame.src = el.video.src; // the preview above the seek line: the same file, moved on its own
    const track = document.createElement("track");
    track.kind = "captions"; track.srclang = summary.language || "en"; track.label = "Captions";
    track.src = lib.bookUrl(bookId!, p.captions);
    track.track.addEventListener("cuechange", () => paintCaption(track.track));
    el.video.append(track);
    applyCaptions();
    el.part.value = String(parts.indexOf(p));
    el.page.textContent = `Video ${parts.indexOf(p) + 1} of ${parts.length}`;
    el.page.hidden = false;
  }
  function loadPart(next: number, at: number): Promise<void> {
    k = next; ended = false;
    const p = parts[k];
    setPicture(p);
    if (audioPath === p.audio && el.audio.readyState >= 1) { el.audio.currentTime = at; return Promise.resolve(); }
    return new Promise((resolve) => {
      audioPath = p.audio;
      const done = () => { el.audio.removeEventListener("loadedmetadata", onMeta); el.audio.removeEventListener("error", onErr); resolve(); };
      const onMeta = () => { el.audio.currentTime = at; done(); };
      const onErr = () => { toast("Couldn't load the narration for this video."); done(); };
      el.audio.addEventListener("loadedmetadata", onMeta);
      el.audio.addEventListener("error", onErr);
      el.audio.src = lib.bookUrl(bookId!, p.audio);
      el.audio.playbackRate = Number(el.speed.value);
    });
  }
  const playing = () => !el.audio.paused && !el.audio.ended;
  const playNow = () => el.audio.play().catch((e) => { if ((e as Error).name !== "AbortError") toast("The browser held the sound back. Press play again."); });

  /** The video's stretch of audio is over: carry on into the next video, or stop at the last. */
  let advancing = false;
  async function advance() {
    if (advancing) return;
    advancing = true;
    try {
      const next = k + 1;
      if (next >= parts.length) {
        ended = true;
        el.audio.pause();
        show({ title: summary.title, sub: "That was the last video so far.", link: { text: "Carry on reading", href: pageUrl("read.html", { book: bookId }) } });
        return;
      }
      if (continues(parts[k], parts[next]) && !el.audio.ended) { k = next; setPicture(parts[k]); } // same audio, no jump in the sound
      else { await loadPart(next, parts[next].clip.start); if (started) void playNow(); }
    } finally { advancing = false; }
  }

  // ---- controls ----
  const seekTo = (t: number) => {
    const p = parts[k];
    if (ended) { ended = false; show(null); }
    el.audio.currentTime = Math.max(p.clip.start, Math.min(p.clip.end - 0.05, t));
  };
  const seekBy = (d: number) => {
    const p = parts[k], t = el.audio.currentTime;
    if (d < 0 && t - p.clip.start < 1.5 && k > 0) return void loadPart(k - 1, Math.max(parts[k - 1].clip.start, parts[k - 1].clip.end - 10)); // back past the start: the video before
    if (d > 0 && t + d >= p.clip.end) return void advance();
    seekTo(t + d);
  };
  const toggle = () => {
    if (ended) { ended = false; show(null); void loadPart(0, parts[0].clip.start).then(playNow); return; }
    if (el.audio.paused) void playNow(); else el.audio.pause();
  };
  el.play.onclick = toggle;
  el.back.onclick = () => seekBy(-10);
  el.fwd.onclick = () => seekBy(10);
  if ([...el.speed.options].some((o) => Number(o.value) === visitor.data.speed)) el.speed.value = String(visitor.data.speed);
  el.speed.onchange = () => { const r = Number(el.speed.value); el.audio.playbackRate = r; visitor.setSpeed(r); };
  el.part.onchange = async () => {
    const was = playing();
    show(null);
    await loadPart(Number(el.part.value), parts[Number(el.part.value)].clip.start);
    if (was) void playNow(); else savePlace("event");
  };
  // ---- Discuss: the visitor's own Claude Code session for this book (lib/discuss.ts) ----
  el.discuss.onclick = () => {
    if (playing()) el.audio.pause();
    const p = parts[k], tl = timeline(p);
    const t = el.audio.currentTime;
    const w = tl && (wordAtTime(tl, t) ?? tl.words[0]);
    const ch = chapterOf(p);
    // the captions start at the video's own zero; the narration's time is ahead of it by the clip's start
    const passage = passageFromCaptions(captionText.get(p.id) ?? "", t - p.clip.start);
    const text = discussText({
      title: summary.title, author: summary.author, bookId: bookId!, chapterN: ch?.n ?? 0, chapterTitle: ch?.title ?? p.chapterId,
      wordId: w?.id ?? ch?.id ?? p.chapterId, passage: passage || "(The words just heard could not be loaded.)", isPrivate: lib.personal,
    });
    openDiscuss({ bookId: bookId!, text, visitor, onClose: () => { el.discuss.focus(); wake(); } });
  };
  el.cc.onclick = () => { captionsOn = !captionsOn; el.cc.setAttribute("aria-pressed", String(captionsOn)); applyCaptions(); };
  el.video.addEventListener("loadedmetadata", applyCaptions);
  el.full.onclick = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

  const timeAt = (e: PointerEvent) => { const r = el.seekTrack.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * seekLine.duration; };
  // the preview: a second copy of the video, moved to the spot under the pointer. One jump at a time; a newer
  // spot asked for meanwhile waits and is taken when the jump in flight finishes.
  const frame = { busy: false, want: -1 };
  const frameTo = (t: number) => {
    if (frame.busy) { frame.want = t; return; }
    if (el.seekFrame.readyState < 1) { frame.want = t; return; }
    if (Math.abs(el.seekFrame.currentTime - t) < 0.05) return;
    frame.busy = true; frame.want = -1;
    el.seekFrame.currentTime = t;
  };
  const frameNext = () => { frame.busy = false; if (frame.want >= 0) frameTo(frame.want); };
  el.seekFrame.addEventListener("seeked", frameNext);
  el.seekFrame.addEventListener("loadedmetadata", frameNext);
  el.seekFrame.addEventListener("emptied", () => { frame.busy = false; });
  const preview = (t: number, x: number) => {
    // keep the box inside the screen: its centre stays half a box from either edge
    const r = el.seekTrack.getBoundingClientRect(), half = el.seekPreview.offsetWidth / 2 || 96;
    const cx = Math.max(half + 6, Math.min(innerWidth - half - 6, x));
    el.seek.style.setProperty("--h", `${cx - r.left}px`);
    el.seekBubble.textContent = fmtClock(t);
    frameTo(t);
  };
  const drag = (t: number, x: number) => { paintSeek(t); preview(t, x); };
  const endDrag = () => { seekLine.dragging = false; el.seek.classList.remove("dragging"); };
  const hover = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || seekLine.dragging || !(seekLine.duration > 0)) return;
    el.seek.classList.add("previewing"); preview(timeAt(e), e.clientX);
  };
  el.seekTrack.addEventListener("pointerenter", hover);
  el.seekTrack.addEventListener("pointermove", hover);
  el.seekTrack.addEventListener("pointerleave", () => el.seek.classList.remove("previewing"));
  el.seekTrack.addEventListener("focusout", () => el.seek.classList.remove("previewing"));
  el.seekTrack.addEventListener("pointerdown", (e) => {
    if (!(seekLine.duration > 0) || e.button > 0) return;
    e.preventDefault();
    el.seekTrack.setPointerCapture(e.pointerId);
    seekLine.dragging = true; el.seek.classList.add("dragging");
    drag(timeAt(e), e.clientX);
  });
  el.seekTrack.addEventListener("pointermove", (e) => { if (seekLine.dragging) drag(timeAt(e), e.clientX); });
  el.seekTrack.addEventListener("pointerup", (e) => { if (!seekLine.dragging) return; const t = timeAt(e); endDrag(); seekLine.time = t; paintSeek(t); seekTo(parts[k].clip.start + t); });
  el.seekTrack.addEventListener("pointercancel", () => { endDrag(); paintSeek(seekLine.time); });
  el.seekTrack.addEventListener("keydown", (e) => {
    el.seek.classList.remove("previewing");
    if (!(seekLine.duration > 0) || (e.key !== "Home" && e.key !== "End")) return; // left and right are the page's ±10 s keys
    e.preventDefault(); seekTo(e.key === "Home" ? parts[k].clip.start : parts[k].clip.end - 1);
  });

  // The bar fades after 3 s of playing. A mouse move, a key or a touch on the bar brings it back; a touch on the
  // picture is left to the picture's own click below, which shows or hides the bar.
  let idleTimer = 0, touch = false, quietUntil = 0;
  const pickerOpen = CSS.supports("selector(select:open)") ? () => !!el.controls.querySelector("select:open") : () => false;
  const isIdle = () => el.controls.classList.contains("idle");
  const setIdle = (on: boolean) => { el.controls.classList.toggle("idle", on); document.body.classList.toggle("idle", on); };
  const wake = () => {
    setIdle(false);
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (seekLine.dragging || el.seek.classList.contains("previewing") || pickerOpen()) return wake();
      if (playing()) setIdle(true);
    }, 3000);
  };
  /** Hidden on purpose, playing or paused. The rest of the same click, or a nudge of the mouse, must not undo it. */
  const hideBar = () => {
    clearTimeout(idleTimer);
    quietUntil = performance.now() + 800;
    if (el.controls.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); // else a remote's OK presses a button nobody sees
    setIdle(true);
  };
  el.hide.onclick = hideBar;
  const onPointer = (e: Event) => {
    if (e.type !== "click") touch = (e as PointerEvent).pointerType === "touch";
    if ((touch && e.target === el.video) || performance.now() < quietUntil) return;
    wake();
  };
  for (const ev of ["pointerdown", "pointermove", "click"]) window.addEventListener(ev, onPointer, { passive: true });
  window.addEventListener("keydown", wake, { passive: true });
  window.addEventListener("keydown", (e) => {
    if (!started || (e.target as HTMLElement).closest("select")) return;
    if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowLeft") seekBy(-10);
    else if (e.key === "ArrowRight") seekBy(10);
    else if (e.key === "c") el.cc.click();
    else if (e.key === "f") el.full.click();
    else if (e.key === "d") el.discuss.click();
  });
  // the picture: a tap shows or hides the bar (it never pauses); a mouse click pauses or plays
  el.video.addEventListener("click", () => { if (isIdle()) wake(); else if (touch) hideBar(); else toggle(); });

  const setPlayIcon = (on: boolean) => { el.play.innerHTML = on ? ICON.pause : ICON.play; el.play.setAttribute("aria-label", on ? "Pause" : "Play"); };
  el.audio.addEventListener("play", () => { setPlayIcon(true); wake(); });
  el.audio.addEventListener("pause", () => { setPlayIcon(false); if (!el.audio.ended) savePlace("event"); wake(); });
  el.audio.addEventListener("seeked", () => savePlace("event"));
  el.audio.addEventListener("ended", () => void advance());
  const leaving = () => { if (started) { savePlace("event"); void visitor.push(true); } };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") leaving(); });
  window.addEventListener("pagehide", leaving);

  // ---- start: browsers need one click before playing sound ----
  await loadPart(k, startAt);
  const ch = chapterOf(parts[k]);
  show({ title: summary.title, sub: saved && (k > 0 || startAt > parts[k].clip.start + 1) ? `Continuing in ${ch?.title ?? "the book"}` : `Starting with ${ch?.title ?? "the first video"}` });
  el.start.hidden = false;
  document.body.dataset.ready = "1";
  await new Promise<void>((r) => el.start.addEventListener("click", () => r(), { once: true }));
  el.start.hidden = true;
  started = true;
  el.controls.hidden = false;
  show(null);
  void playNow();

  setInterval(() => {
    if (ended) return;
    const p = parts[k], t = el.audio.currentTime, on = playing();
    if (t >= p.clip.end - 0.03 && !advancing) { void advance(); return; }
    setSeek(Math.max(0, t - p.clip.start), p.clip.end - p.clip.start);
    if (on && performance.now() - lastSave >= 5000) savePlace("tick");
    if (el.video.readyState >= 1) {
      const { time, seek } = videoTarget(p, t, el.video.currentTime);
      if (seek) el.video.currentTime = time;
      if (Math.abs(el.video.playbackRate - el.audio.playbackRate) > 0.01) el.video.playbackRate = el.audio.playbackRate;
      if (on && el.video.paused) void el.video.play().catch(() => {});
      if (!on && !el.video.paused) el.video.pause();
    }
  }, 100);
}

watch().catch((e) => {
  if (!(e instanceof NotFound)) console.error(e);
  el.cardHome.hidden = false;
  show(e instanceof NotFound
    ? { title: "This book is not available", sub: "It is not in the library any more." }
    : { title: "Couldn't start", sub: "The library could not be reached. Try again in a moment." });
  document.body.dataset.ready = "error";
});
