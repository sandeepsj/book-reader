// Optional: keep the visitor's data in their own Google Drive, in the hidden "app data" folder. That folder is
// only visible to this site; the permission asked for (drive.appdata) gives no access to their other files.
// The visitor's browser talks to Google directly; nothing passes through us.
import { sanitize, type KeyValue, type VisitorData } from "./store.ts";

export const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export const FILE_NAME = "book-reader.json";
const TOKEN_KEY = "book-reader.google";
const GSI = "https://accounts.google.com/gsi/client";
const API = "https://www.googleapis.com";

export interface Token { access: string; expires: number }

/** A sign-in from earlier in this tab's visit, if it has not run out (Google's tokens last an hour). */
export function savedToken(session: KeyValue | null, now = Date.now()): Token | null {
  try {
    const t = JSON.parse(session?.getItem(TOKEN_KEY) ?? "null") as Token | null;
    return t && typeof t.access === "string" && t.expires - 60_000 > now ? t : null;
  } catch { return null; }
}
export function forgetToken(session: KeyValue | null): void { try { session?.removeItem(TOKEN_KEY); } catch { /* */ } }

interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
interface Gsi { accounts: { oauth2: { initTokenClient(c: { client_id: string; scope: string; callback(r: TokenResponse): void; error_callback?(e: { type?: string; message?: string }): void }): TokenClient; revoke(token: string, done?: () => void): void } } }
declare global { interface Window { google?: Gsi } }

let gsi: Promise<Gsi> | null = null;
function loadGsi(): Promise<Gsi> {
  gsi ??= new Promise<Gsi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GSI; s.async = true;
    s.onload = () => (window.google ? resolve(window.google) : reject(new Error("Google sign-in did not load")));
    s.onerror = () => { gsi = null; reject(new Error("Couldn't reach Google sign-in")); };
    document.head.append(s);
  });
  return gsi;
}

/** Ask the visitor to sign in (a Google window opens). Must be called from a click. */
export async function signIn(clientId: string, session: KeyValue | null): Promise<Token> {
  const g = await loadGsi();
  const r = await new Promise<TokenResponse>((resolve, reject) => {
    g.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE, callback: resolve,
      error_callback: (e) => reject(new Error(e.type === "popup_closed" ? "The Google window was closed." : e.message ?? "Google sign-in failed")),
    }).requestAccessToken();
  });
  if (!r.access_token) throw new Error(r.error_description ?? r.error ?? "Google did not give access");
  const token = { access: r.access_token, expires: Date.now() + Number(r.expires_in ?? 3600) * 1000 };
  try { session?.setItem(TOKEN_KEY, JSON.stringify(token)); } catch { /* */ }
  return token;
}

/** Sign out: forget the sign-in here and tell Google to withdraw it. The file in Drive stays. */
export function signOut(session: KeyValue | null): void {
  const t = savedToken(session);
  forgetToken(session);
  if (t && window.google) window.google.accounts.oauth2.revoke(t.access);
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
