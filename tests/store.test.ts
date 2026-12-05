import { describe, expect, it } from "vitest";
import { DriveFile, FILE_NAME, savedToken } from "../src/lib/drive.ts";
import { choseLayout, emptyData, KEY, merge, readLocal, same, sanitize, writeLocal, type KeyValue, type Place, type VisitorData } from "../src/lib/store.ts";

const mem = (): KeyValue & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};
const place = (wordIndex: number, updatedAt: string, narration?: string): Place => ({ wordId: `ch1.p1.s1.w${wordIndex + 1}`, wordIndex, bookVersion: 1, updatedAt, ...(narration ? { narration } : {}) });
const data = (books: Record<string, Place>, extra: Partial<VisitorData> = {}): VisitorData => ({ ...emptyData(), books, ...extra });

describe("position storage in the browser", () => {
  it("round-trips", () => {
    const s = mem();
    const d = data({ relativity: place(92, "2026-11-26T10:00:00.000Z", "librivox") }, { speed: 1.5, layout: "scroll", settingsAt: "2026-11-26T10:00:00.000Z" });
    writeLocal(s, d);
    expect(readLocal(s)).toEqual(d);
    expect(s.map.has(KEY)).toBe(true);
  });
  it("starts empty, and survives broken or missing storage", () => {
    expect(readLocal(mem())).toEqual(emptyData());
    expect(readLocal(null)).toEqual(emptyData());
    const s = mem(); s.setItem(KEY, "{not json");
    expect(readLocal(s)).toEqual(emptyData());
    expect(() => writeLocal({ getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error("full"); } }, emptyData())).not.toThrow();
  });
  it("drops anything that doesn't fit", () => {
    const d = sanitize({ speed: 99, layout: "sideways", books: { "Bad Id": place(1, "2026-01-01T00:00:00Z"), ok: place(3, "2026-01-01T00:00:00Z"), nodate: { wordId: "x", wordIndex: 1 }, neg: { wordId: "x", wordIndex: -1, updatedAt: "2026-01-01T00:00:00Z" } }, extra: "ignored" });
    expect(d.speed).toBe(1);
    expect(d.layout).toBe("pages");
    expect(Object.keys(d.books)).toEqual(["ok"]);
    expect(sanitize({ layout: "focus" }).layout).toBe("focus");
    expect(choseLayout(emptyData())).toBe(false); // never chose: the page starts in Focus
    expect(choseLayout({ ...emptyData(), settingsAt: "2026-11-26T10:00:00.000Z" })).toBe(false); // changing the speed is not choosing a layout
    expect(choseLayout({ ...emptyData(), layoutAt: "2026-11-26T10:00:00.000Z" })).toBe(true);
    expect(sanitize(null)).toEqual(emptyData());
    expect(sanitize("text")).toEqual(emptyData());
  });
});

describe("joining this browser's copy with Drive's", () => {
  const older = "2026-11-25T10:00:00.000Z", newer = "2026-11-26T10:00:00.000Z";
  it("per book, the newer place wins, whichever side has it", () => {
    const local = data({ a: place(10, newer), b: place(5, older), onlyLocal: place(1, older) });
    const drive = data({ a: place(99, older), b: place(50, newer), onlyDrive: place(2, older) });
    const m = merge(local, drive);
    expect(m.books.a.wordIndex).toBe(10);
    expect(m.books.b.wordIndex).toBe(50);
    expect(m.books.onlyLocal.wordIndex).toBe(1);
    expect(m.books.onlyDrive.wordIndex).toBe(2);
    expect(merge(drive, local)).toEqual(m); // the order of the two sides doesn't matter
  });
  it("the newer speed and the newer layout win, each on its own", () => {
    const local = data({}, { speed: 1.5, layout: "scroll", settingsAt: older, layoutAt: newer });
    const drive = data({}, { speed: 2, layout: "pages", settingsAt: newer, layoutAt: older });
    expect(merge(local, drive)).toMatchObject({ speed: 2, settingsAt: newer, layout: "scroll", layoutAt: newer });
    expect(merge(drive, local)).toEqual(merge(local, drive));
  });
  it("same() ignores the order of books", () => {
    expect(same(data({ a: place(1, older), b: place(2, older) }), data({ b: place(2, older), a: place(1, older) }))).toBe(true);
    expect(same(data({ a: place(1, older) }), data({ a: place(2, older) }))).toBe(false);
  });
});

describe("the file in Google Drive", () => {
  const token = { access: "tok", expires: Date.now() + 3_600_000 };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  it("creates the file in the hidden app-data folder the first time, then updates that same file", async () => {
    const calls: { url: string; method: string; body: string; auth: string }[] = [];
    let files: { id: string }[] = [];
    const fetcher = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? "GET", body: String(init.body ?? ""), auth: (init.headers as Record<string, string>).authorization });
      if (url.includes("/upload/") && init.method === "POST") { files = [{ id: "f1" }]; return json({ id: "f1" }); }
      if (url.includes("/upload/")) return json({ id: "f1" });
      if (url.includes("alt=media")) return json(data({ a: place(7, "2026-11-26T10:00:00.000Z") }));
      return json({ files });
    }) as unknown as typeof fetch;
    const f = new DriveFile(token, fetcher);
    expect(await f.read()).toBeNull();
    await f.write(emptyData());
    await f.write(emptyData());
    expect(calls[0].url).toContain("spaces=appDataFolder");
    expect(calls.every((c) => c.auth === "Bearer tok")).toBe(true);
    const create = calls.find((c) => c.method === "POST")!;
    expect(create.body).toContain(`"parents":["appDataFolder"]`);
    expect(create.body).toContain(FILE_NAME);
    expect(calls.at(-1)).toMatchObject({ method: "PATCH" });
    expect(calls.at(-1)!.url).toContain("/files/f1?uploadType=media");
    expect((await new DriveFile(token, fetcher).read())!.books.a.wordIndex).toBe(7);
  });
  it("a sign-in is kept for this tab only, and not past its hour", () => {
    const s = mem();
    s.setItem("book-reader.google", JSON.stringify({ access: "t", expires: 2_000_000 }));
    expect(savedToken(s, 1_000_000)).toEqual({ access: "t", expires: 2_000_000 });
    expect(savedToken(s, 1_990_000)).toBeNull();
    expect(savedToken(mem())).toBeNull();
  });
});

describe("Discuss: the Claude Code session kept per book", () => {
  const at = (s: string) => `2026-12-05T10:00:${s}.000Z`;
  const url = "https://claude.ai/code/session_01AbC";
  it("keeps only session addresses, and keeps a forgotten one as forgotten", () => {
    const d = sanitize({ sessions: { ok: { url, updatedAt: at("01") }, gone: { url: null, updatedAt: at("01") }, evil: { url: "https://evil.com/code/x", updatedAt: at("01") }, "Bad Id": { url, updatedAt: at("01") }, nodate: { url } } });
    expect(d.sessions).toEqual({ ok: { url, updatedAt: at("01") }, gone: { url: null, updatedAt: at("01") } });
    expect(sanitize({}).sessions).toEqual({});
  });
  it("the newer one wins when two copies meet, forgetting included", () => {
    const a = data({}, { sessions: { x: { url, updatedAt: at("01") }, y: { url, updatedAt: at("05") } } });
    const b = data({}, { sessions: { x: { url: null, updatedAt: at("02") }, y: { url: "https://claude.ai/code/session_old", updatedAt: at("03") }, z: { url, updatedAt: at("01") } } });
    expect(merge(a, b).sessions).toEqual({ x: { url: null, updatedAt: at("02") }, y: { url, updatedAt: at("05") }, z: { url, updatedAt: at("01") } });
    expect(same(merge(a, b), merge(b, a))).toBe(true);
  });
  it("a copy written by an older page (no sessions) loses nothing", () => {
    const a = data({}, { sessions: { x: { url, updatedAt: at("01") } } });
    expect(merge(a, sanitize({ v: 1, books: {} })).sessions).toEqual(a.sessions);
  });
});
