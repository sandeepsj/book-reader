// The player's seek line: elapsed in gilt, a thumb, time on the left and time left on the right. Click to jump,
// drag to scrub (a bubble shows where you'll land; the seek happens on release, so the audio doesn't stutter).
// Mouse, pen and touch through pointer events; keyboard through role="slider".
import { fmtClock, fmtLeft } from "../lib/seek.ts";

export interface SeekState {
  time: number;
  duration: number;
  /** solid part of a chapter still being generated (seconds); the rest is drawn hatched. Omit = all ready. */
  readyUntil?: number;
  label?: string;
  /** "Page 124 of 366": drawn before the label, stronger than it */
  page?: string;
  /** ticks for the sections inside the chapter (seconds + heading); a click near one lands on it */
  marks?: { time: number; title: string }[];
}

export class SeekBar {
  private st: SeekState = { time: 0, duration: 0 };
  private dragging = false;
  private seekCb: (t: number) => void = () => {};
  private previewCb: (t: number) => string = () => "";
  private readonly track: HTMLElement;
  private readonly bubble: HTMLElement;
  private readonly tNow: HTMLElement;
  private readonly tLeft: HTMLElement;
  private readonly label: HTMLElement;
  private readonly ticks: HTMLElement;
  private marksKey = "";

  constructor(private root: HTMLElement) {
    const q = (s: string) => root.querySelector<HTMLElement>(s)!;
    this.track = q(".seek-track");
    this.bubble = q(".seek-bubble"); this.tNow = q(".seek-now"); this.tLeft = q(".seek-left"); this.label = q(".seek-label");
    this.ticks = Object.assign(document.createElement("div"), { className: "seek-ticks" });
    this.ticks.setAttribute("aria-hidden", "true");
    this.track.prepend(this.ticks);
    this.track.addEventListener("pointerdown", (e) => this.down(e));
    this.track.addEventListener("pointermove", (e) => this.move(e));
    this.track.addEventListener("pointerup", (e) => this.up(e));
    this.track.addEventListener("pointercancel", () => this.cancel());
    this.track.addEventListener("lostpointercapture", () => { if (this.dragging) this.cancel(); });
    this.track.addEventListener("keydown", (e) => this.key(e));
  }

  onSeek(cb: (t: number) => void): void { this.seekCb = cb; }
  /** text for the bubble while dragging (the words at that time) */
  onPreview(cb: (t: number) => string): void { this.previewCb = cb; }

  set show(v: boolean) { this.root.hidden = !v; }
  get show(): boolean { return !this.root.hidden; }
  get busy(): boolean { return this.dragging; }

  set(s: SeekState): void {
    this.st = s;
    const key = `${s.page ?? ""}|${s.label ?? ""}`;
    if (this.label.dataset.key !== key) {
      this.label.dataset.key = key;
      this.label.replaceChildren(...(s.page ? [Object.assign(document.createElement("b"), { className: "seek-page", textContent: s.page })] : []), document.createTextNode(s.label ?? ""));
    }
    this.paintMarks();
    if (!this.dragging) this.paint(s.time);
  }

  private paintMarks(): void {
    const d = this.st.duration, marks = d > 0 ? this.st.marks ?? [] : [];
    const key = `${d}|${marks.map((m) => m.time).join(",")}`;
    if (key === this.marksKey) return;
    this.marksKey = key;
    this.ticks.replaceChildren(...marks.map((m) => {
      const t = Object.assign(document.createElement("span"), { className: "seek-tick", title: m.title });
      t.style.left = `${Math.max(0, Math.min(100, (m.time / d) * 100))}%`;
      return t;
    }));
  }

  /** the section start within 8px of t, if any (so a tap on a tick starts the section, not a word into it) */
  private snap(t: number): number {
    const w = this.track.getBoundingClientRect().width, d = this.st.duration;
    if (!(w > 0 && d > 0)) return t;
    let best = t, gap = 8;
    for (const m of this.st.marks ?? []) { const px = (Math.abs(m.time - t) / d) * w; if (px < gap) { gap = px; best = m.time; } }
    return best;
  }

  private paint(time: number): void {
    const d = this.st.duration;
    const f = d > 0 ? Math.max(0, Math.min(1, time / d)) : 0;
    const r = d > 0 && this.st.readyUntil != null ? Math.max(0, Math.min(1, this.st.readyUntil / d)) : 1;
    this.root.style.setProperty("--f", String(f));
    this.root.style.setProperty("--r", String(r));
    this.root.classList.toggle("partial", r < 1);
    this.tNow.textContent = d > 0 ? fmtClock(time) : "–:––";
    this.tLeft.textContent = d > 0 ? fmtLeft(time, d) : "";
    this.track.setAttribute("aria-valuemax", String(Math.round(d)));
    this.track.setAttribute("aria-valuenow", String(Math.round(time)));
    this.track.setAttribute("aria-valuetext", d > 0 ? `${fmtClock(time)} of ${fmtClock(d)}` : "no audio");
  }

  private timeAt(e: PointerEvent): number {
    const r = this.track.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * this.st.duration;
  }

  private down(e: PointerEvent): void {
    if (!(this.st.duration > 0) || e.button > 0) return;
    e.preventDefault();
    this.track.setPointerCapture(e.pointerId);
    this.dragging = true;
    this.root.classList.add("dragging");
    this.drag(this.timeAt(e));
  }

  private move(e: PointerEvent): void {
    if (this.dragging) this.drag(this.timeAt(e));
  }

  private drag(t: number): void {
    this.paint(t);
    const mark = (this.st.marks ?? []).find((m) => m.time === this.snap(t));
    const words = mark ? `§ ${mark.title}` : this.previewCb(t);
    this.bubble.replaceChildren(Object.assign(document.createElement("b"), { textContent: fmtClock(t) }), ...(words ? [document.createTextNode(` ${words}`)] : []));
  }

  private up(e: PointerEvent): void {
    if (!this.dragging) return;
    const t = this.snap(this.timeAt(e));
    this.end();
    this.paint(t);
    this.seekCb(t);
  }

  private cancel(): void {
    this.end();
    this.paint(this.st.time);
  }

  private end(): void {
    this.dragging = false;
    this.root.classList.remove("dragging");
  }

  private key(e: KeyboardEvent): void {
    if (!(this.st.duration > 0)) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") this.seekCb(Math.max(0, Math.min(this.st.duration - 1, this.st.time + (e.key === "ArrowRight" ? 10 : -10))));
    else if (e.key === "Home") this.seekCb(0);
    else if (e.key === "End") this.seekCb(Math.max(0, this.st.duration - 1));
    else if (e.key === "PageUp" || e.key === "PageDown") this.seekCb(Math.max(0, Math.min(this.st.duration, this.st.time + (e.key === "PageUp" ? 60 : -60))));
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
}
