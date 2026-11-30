// Optional: keep the visitor's data in their own Google Drive, in the hidden "app data" folder. That folder is
// only visible to this site; the permission asked for (drive.appdata) gives no access to their other files.
// The visitor's browser talks to Google directly; nothing passes through us.
//
// Sign-in is one Google window. It returns two things: the Drive permission (kept in this tab, sent only to
// Google) and an ID token, Google's signed note saying which account this is. The ID token is handed to the
// caller and never stored here; lib/owner.ts shows it once to the library.
import { sanitize, type KeyValue, type VisitorData } from "./store.ts";

export const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export const FILE_NAME = "book-reader.json";
const TOKEN_KEY = "book-reader.google";
const API = "https://www.googleapis.com";
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const REVOKE = "https://oauth2.googleapis.com/revoke";
const CHANNEL = "book-reader.google";
/** The page Google sends the window back to. It must be listed on the Google client as a redirect address. */
export const RETURN_PAGE = "signed-in.html";

export interface Token { access: string; expires: number }
export interface SignIn { token: Token; idToken: string }

/** A sign-in from earlier in this tab's visit, if it has not run out (Google's tokens last an hour). */
export function savedToken(session: KeyValue | null, now = Date.now()): Token | null {
  try {
    const t = JSON.parse(session?.getItem(TOKEN_KEY) ?? "null") as Token | null;
    return t && typeof t.access === "string" && t.expires - 60_000 > now ? t : null;
  } catch { return null; }
}
export function forgetToken(session: KeyValue | null): void { try { session?.removeItem(TOKEN_KEY); } catch { /* */ } }

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/** The address of Google's sign-in window: one consent for the Drive folder and for "who is this". */
export function signInUrl(clientId: string, returnTo: string, state: string, nonce: string): string {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: returnTo, response_type: "token id_token", scope: `openid email ${SCOPE}`, state, nonce, include_granted_scopes: "true" });
  return `${AUTH}?${q}`;
}

/** The middle part of an ID token (who it is about). Not a check of the signature: the library does that. */
export function idTokenClaims(idToken: string): Record<string, unknown> {
  try {
    const part = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
  } catch { return {}; }
}

/** Read what Google sent back (the part of the return address after "#"). Throws a sentence for the visitor. */
export function readReturn(fragment: string, state: string, nonce: string, now = Date.now()): SignIn {
  const p = new URLSearchParams(fragment.replace(/^#/, ""));
  if (p.get("state") !== state) throw new Error("Google sign-in did not match this page. Try again.");
  if (p.get("error")) throw new Error(p.get("error") === "access_denied" ? "Sign-in was cancelled." : `Google said: ${p.get("error")}`);
  const access = p.get("access_token"), idToken = p.get("id_token");
  if (!access || !idToken) throw new Error("Google did not give access");
  if (idTokenClaims(idToken).nonce !== nonce) throw new Error("Google sign-in did not match this page. Try again.");
  if (!(p.get("scope") ?? SCOPE).split(" ").includes(SCOPE)) throw new Error("The Drive permission was not ticked. Sign in again and allow it.");
  return { token: { access, expires: now + Number(p.get("expires_in") ?? 3600) * 1000 }, idToken };
}

/** Called by the return page: pass Google's answer to the page that asked, which is listening. */
export function announceReturn(fragment: string): void {
  const ch = new BroadcastChannel(CHANNEL);
  ch.postMessage(fragment);
  ch.close();
}

/** Ask the visitor to sign in (a Google window opens). Must be called from a click. */
export async function signIn(clientId: string, session: KeyValue | null): Promise<SignIn> {
  const state = random(), nonce = random();
  const ch = new BroadcastChannel(CHANNEL);
  const w = window.open(signInUrl(clientId, new URL(RETURN_PAGE, document.baseURI).href, state, nonce), "book-reader-google", "popup,width=520,height=660");
  if (!w) { ch.close(); throw new Error("The browser blocked the Google window. Allow pop-ups for this site and try again."); }
  let stop = () => {};
  try {
    const fragment = await new Promise<string>((resolve, reject) => {
      ch.onmessage = (e) => { if (typeof e.data === "string" && new URLSearchParams(e.data).get("state") === state) resolve(e.data); };
      // The Google window can't be watched from here (Google cuts the tie between the two windows), so: when
      // the visitor is back on this page and no answer follows shortly, the window was closed.
      const back = () => { setTimeout(() => reject(new Error("The Google window was closed.")), 2500); };
      window.addEventListener("focus", back);
      const late = setTimeout(() => reject(new Error("Google sign-in took too long. Try again.")), 5 * 60_000);
      stop = () => { window.removeEventListener("focus", back); clearTimeout(late); };
    });
    const got = readReturn(fragment, state, nonce);
    try { session?.setItem(TOKEN_KEY, JSON.stringify(got.token)); } catch { /* */ }
    return got;
  } finally { stop(); ch.close(); }
}

/** Sign out: forget the sign-in here and tell Google to withdraw it. The file in Drive stays. */
export function signOut(session: KeyValue | null): void {
  const t = savedToken(session);
  forgetToken(session);
  // a plain form post; the answer is not needed (and Google does not let a page read it)
  if (t) void fetch(REVOKE, { method: "POST", mode: "no-cors", body: new URLSearchParams({ token: t.access }) }).catch(() => {});
}

export class DriveError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = "DriveError"; }
}

/** The one file this site keeps in the visitor's Drive app-data folder. */
export class DriveFile {
  private id: string | null = null;
  constructor(private token: Token, private fetcher: typeof fetch = (...a) => fetch(...a)) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const r = await this.fetcher(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${this.token.access}` } });
    if (!r.ok) throw new DriveError(r.status, `Google Drive: HTTP ${r.status}`);
    return r;
  }

  private async find(): Promise<string | null> {
    if (this.id) return this.id;
    const q = new URLSearchParams({ spaces: "appDataFolder", q: `name = '${FILE_NAME}'`, fields: "files(id,modifiedTime)", orderBy: "modifiedTime desc", pageSize: "1" });
    const list = (await (await this.call(`${API}/drive/v3/files?${q}`)).json()) as { files?: { id: string }[] };
    this.id = list.files?.[0]?.id ?? null;
    return this.id;
  }

  /** The data in Drive, or null when the file does not exist yet. */
  async read(): Promise<VisitorData | null> {
    const id = await this.find();
    if (!id) return null;
    const r = await this.call(`${API}/drive/v3/files/${encodeURIComponent(id)}?alt=media`);
    try { return sanitize(await r.json()); } catch { return null; }
  }

  async write(data: VisitorData, keepalive = false): Promise<void> {
    const body = JSON.stringify(data);
    const id = await this.find();
    if (id) {
      await this.call(`${API}/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media`, { method: "PATCH", headers: { "content-type": "application/json" }, body, keepalive });
      return;
    }
    const boundary = `br${Math.random().toString(16).slice(2)}`;
    const multipart = [
      `--${boundary}`, "Content-Type: application/json; charset=UTF-8", "", JSON.stringify({ name: FILE_NAME, parents: ["appDataFolder"] }),
      `--${boundary}`, "Content-Type: application/json", "", body, `--${boundary}--`, "",
    ].join("\r\n");
    const r = await this.call(`${API}/upload/drive/v3/files?uploadType=multipart&fields=id`, { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body: multipart });
    this.id = ((await r.json()) as { id: string }).id;
  }
}
