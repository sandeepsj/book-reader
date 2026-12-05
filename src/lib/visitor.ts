// The visitor's data as the pages use it: read from this browser, joined with the copy in Drive when signed in,
// and written back on the rhythm the requirement asks for (on pause and seek; every 30 seconds while playing).
import { DriveError, DriveFile, forgetToken, savedToken, type Token } from "./drive.ts";
import { merge, readLocal, same, writeLocal, type KeyValue, type Layout, type Place, type VisitorData } from "./store.ts";

const DRIVE_EVERY_MS = 30_000;
const safe = (get: () => Storage): KeyValue | null => { try { return get(); } catch { return null; } };

export type Why = "event" | "tick";

export class Visitor {
  data: VisitorData;
  private drive: DriveFile | null = null;
  private lastDrive = 0;
  private pending = 0;
  /** Called when the Drive copy can't be reached any more (signed out elsewhere, token ran out). */
  onDriveLost: (message: string) => void = () => {};

  constructor(private local: KeyValue | null = safe(() => localStorage), private session: KeyValue | null = safe(() => sessionStorage)) {
    this.data = readLocal(local);
  }

  get signedIn(): boolean { return !!this.drive; }

  /** Join with Drive using a sign-in from earlier in this visit, if there is one. Never opens a window. */
  async resume(timeoutMs = 4000): Promise<void> {
    const t = savedToken(this.session);
    if (!t) return;
    await Promise.race([this.connect(t), new Promise<void>((r) => setTimeout(r, timeoutMs))]);
  }

  /** Read Drive's copy, keep the newer place per book, and write the result to both sides. */
  async connect(token: Token, file: DriveFile = new DriveFile(token)): Promise<void> {
    try {
      const remote = await file.read();
      const local = readLocal(this.local); // re-read: another tab may have moved on
      const joined = remote ? merge(local, remote) : local;
      this.data = joined;
      writeLocal(this.local, joined);
      this.drive = file;
      if (!remote || !same(joined, remote)) await file.write(joined);
      this.lastDrive = Date.now();
    } catch (e) { this.lost(e); }
  }

  disconnect(): void { this.drive = null; clearTimeout(this.pending); }

  place(bookId: string): Place | null { return this.data.books[bookId] ?? null; }

  setPlace(bookId: string, place: Omit<Place, "updatedAt">, why: Why): void {
    const old = this.data.books[bookId];
    if (old && old.wordId === place.wordId && old.narration === place.narration && why === "tick") return;
    this.data.books[bookId] = { ...place, updatedAt: new Date().toISOString() };
    this.save(why);
  }
  /** The Claude Code session this book is discussed in, if the visitor kept one. */
  claudeSession(bookId: string): string | null { return this.data.sessions[bookId]?.url ?? null; }
  /** Keep (or, with null, forget) that session: in this browser now, in Drive soon after. */
  setClaudeSession(bookId: string, url: string | null): void {
    this.data.sessions[bookId] = { url, updatedAt: new Date().toISOString() };
    this.save("event");
  }
  setSpeed(speed: number): void { this.data.speed = speed; this.data.settingsAt = new Date().toISOString(); this.save("event"); }
  setLayout(layout: Layout): void { this.data.layout = layout; this.data.layoutAt = new Date().toISOString(); this.save("event"); }

  private save(why: Why): void {
    writeLocal(this.local, this.data);
    if (!this.drive) return;
    if (why === "tick") { if (Date.now() - this.lastDrive >= DRIVE_EVERY_MS) void this.push(); return; }
    // a pause or a seek: write soon, once (dragging the seek line makes many)
    clearTimeout(this.pending);
    this.pending = window.setTimeout(() => void this.push(), 1500);
  }

  /** Write to Drive now. `closing`: the page is going away, so the request must outlive it. */
  async push(closing = false): Promise<void> {
    if (!this.drive) return;
    clearTimeout(this.pending);
    this.lastDrive = Date.now();
    try { await this.drive.write(this.data, closing); } catch (e) { this.lost(e); }
  }

  private lost(e: unknown): void {
    const status = e instanceof DriveError ? e.status : 0;
    if (status === 401 || status === 403) { forgetToken(this.session); this.drive = null; this.onDriveLost("Google Drive sign-in ran out. Your place is still kept in this browser."); }
    else console.warn("Drive sync failed", e);
  }
}
