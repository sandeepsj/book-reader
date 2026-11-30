// Private books: the sign-in window's address and answer, and what this browser keeps about the library's
// private side (a time, nothing else).
import { describe, expect, it } from "vitest";
import { idTokenClaims, readReturn, SCOPE, signInUrl } from "../src/lib/drive.ts";
import { closePrivate, findBook, openPrivate, privateLibrary, privateUntil } from "../src/lib/owner.ts";
import type { KeyValue } from "../src/lib/store.ts";

const mem = (): KeyValue & { map: Map<string, string> } => { const map = new Map<string, string>(); return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) }; };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (claims: object) => `${b64({ alg: "RS256" })}.${b64(claims)}.sig`;
const LIB = "https://library.example";
const later = () => new Date(Date.now() + 86_400_000).toISOString();
type Call = { url: string; init?: RequestInit };
const server = (answer: (c: Call) => Response) => { const calls: Call[] = []; const f = (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return answer({ url, init }); }) as typeof fetch; return { calls, f }; };

describe("the Google window", () => {
  it("asks once for both: who this is, and the Drive folder", () => {
    const u = new URL(signInUrl("client-1", "https://site.example/signed-in.html", "s1", "n1"));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ client_id: "client-1", redirect_uri: "https://site.example/signed-in.html", response_type: "token id_token", scope: `openid email ${SCOPE}`, state: "s1", nonce: "n1" });
  });
  it("reads Google's answer, and refuses one meant for another page", () => {
    const id = idToken({ email: "a@example.com", nonce: "n1" });
    const frag = (o: Record<string, string>) => new URLSearchParams(o).toString();
    const got = readReturn(`#${frag({ state: "s1", access_token: "acc", id_token: id, expires_in: "3599", scope: `email openid ${SCOPE}` })}`, "s1", "n1", 1000);
    expect(got).toEqual({ token: { access: "acc", expires: 1000 + 3_599_000 }, idToken: id });
    expect(idTokenClaims(id).email).toBe("a@example.com");
    expect(() => readReturn(frag({ state: "other", access_token: "acc", id_token: id }), "s1", "n1")).toThrow(/did not match/);
    expect(() => readReturn(frag({ state: "s1", access_token: "acc", id_token: idToken({ nonce: "x" }) }), "s1", "n1")).toThrow(/did not match/);
    expect(() => readReturn(frag({ state: "s1", error: "access_denied" }), "s1", "n1")).toThrow(/cancelled/);
    expect(() => readReturn(frag({ state: "s1", access_token: "acc", id_token: id, scope: "email openid" }), "s1", "n1")).toThrow(/Drive permission/);
    expect(idTokenClaims("rubbish")).toEqual({});
  });
});

describe("the library's private side", () => {
  it("accepted: one POST with the ID token in a header, with cookies; only a time is kept", async () => {
    const local = mem(), expires = later();
    const { calls, f } = server(() => Response.json({ expires }));
    expect(await openPrivate(`${LIB}/`, "ID.TOKEN", local, f)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${LIB}/private/session`);
    expect(calls[0].init).toMatchObject({ method: "POST", credentials: "include", headers: { authorization: "Bearer ID.TOKEN" } });
    expect(calls[0].init!.body).toBeUndefined();
    expect([...local.map.values()].join()).not.toContain("ID.TOKEN");
    expect(privateUntil(local)).toBe(Date.parse(expires));
    const lib = privateLibrary(LIB, local)!;
    expect(lib.personal).toBe(true);
    expect(lib.bookUrl("b 1", "narrations/x/a.mp3")).toBe(`${LIB}/private/books/b%201/narrations/x/a.mp3`);
  });
  it("anyone else: not found, nothing kept, and nothing private is asked for afterwards", async () => {
    const local = mem();
    const { f } = server(() => new Response("", { status: 404 }));
    expect(await openPrivate(LIB, "ID.TOKEN", local, f)).toBe(false);
    expect(local.map.size).toBe(0);
    expect(privateLibrary(LIB, local)).toBeNull();
    expect(await openPrivate(LIB, "ID.TOKEN", local, (async () => { throw new Error("offline"); }) as typeof fetch)).toBe(false);
    expect(await openPrivate(LIB, "ID.TOKEN", local, server(() => Response.json({ expires: "2001-01-01T00:00:00Z" })).f)).toBe(false);
    expect(local.map.size).toBe(0);
  });
  it("runs out by itself", () => {
    const local = mem();
    local.setItem("book-reader.private", JSON.stringify({ until: "2026-12-01T00:00:00Z" }));
    expect(privateUntil(local, Date.parse("2026-11-30T00:00:00Z"))).not.toBeNull();
    expect(privateUntil(local, Date.parse("2026-12-02T00:00:00Z"))).toBeNull();
    local.setItem("book-reader.private", "{broken");
    expect(privateUntil(local)).toBeNull();
  });
  it("sign-out: one DELETE, and only when there was a session", async () => {
    const local = mem();
    const { calls, f } = server(() => new Response(null, { status: 204 }));
    await closePrivate(LIB, local, f);
    expect(calls).toHaveLength(0);
    local.setItem("book-reader.private", JSON.stringify({ until: later() }));
    await closePrivate(LIB, local, f);
    expect(calls).toEqual([{ url: `${LIB}/private/session`, init: { method: "DELETE", credentials: "include", cache: "no-store" } }]);
    expect(privateUntil(local)).toBeNull();
  });
  it("a book is looked for in the public library first; the private side only when this browser has one", async () => {
    const asked: { url: string; credentials?: string }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      asked.push({ url, credentials: init?.credentials });
      return url.includes("/private/") ? Response.json({ id: "mine", title: "Mine" }) : new Response("", { status: 404 });
    }) as typeof fetch;
    try {
      const local = mem();
      await expect(findBook(LIB, "mine", local)).rejects.toThrow("not found");
      expect(asked).toEqual([{ url: `${LIB}/books/mine/summary.json`, credentials: undefined }]);
      local.setItem("book-reader.private", JSON.stringify({ until: later() }));
      const found = await findBook(LIB, "mine", local);
      expect(found.lib.personal).toBe(true);
      expect(asked.at(-1)).toEqual({ url: `${LIB}/private/books/mine/summary.json`, credentials: "include" });
    } finally { globalThis.fetch = real; }
  });
});
