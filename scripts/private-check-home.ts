// The same path as private-check.ts, but against book-library's real home server instead of a stand-in, so
// the two repos' sides are checked together. Google is still played by this script: it signs ID tokens with
// its own key and serves the matching public key, which the home server is told to trust (tests only).
//   1. this script prints the command to start the home server; start it in another terminal
//   2. npm run build && READY=1 tsx scripts/private-check-home.ts
// Keep it on this computer: at home the private books include ones that must never leave it. No screenshots.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { generateKeyPairSync, createSign } from "node:crypto";
import { extname, join, normalize, resolve } from "node:path";
import { chromium, type BrowserContext } from "playwright-core";

const LIB = process.env.LIB ?? "http://127.0.0.1:4331";
const SITE = "http://127.0.0.1:5191", CERTS_PORT = 5193;
const OWNER = "owner@example.test";
const CLIENT = (JSON.parse(readFileSync("dist/config.json", "utf8")) as { googleClientId: string }).googleClientId;

if (!process.env.READY) {
  console.log(`cd ../book-library && npm run serve -- --port 4331 --private-reader ${OWNER} --google-client-id ${CLIENT} --google-certs http://127.0.0.1:${CERTS_PORT}/certs`);
  process.exit(0);
}
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-1", alg: "RS256", use: "sig" };
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (email: string, nonce: string) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "RS256", kid: "test-1", typ: "JWT" })}.${b64({ iss: "https://accounts.google.com", aud: CLIENT, sub: "1", email, email_verified: true, nonce, iat: now, exp: now + 3600 })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
};
const certs = createServer((_q, res) => res.writeHead(200, { "content-type": "application/json", "cache-control": "max-age=3600" }).end(JSON.stringify({ keys: [jwk] }))).listen(CERTS_PORT, "127.0.0.1");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const DIST = resolve("dist");
const site = createServer((req, res) => {
  const p = new URL(req.url!, SITE).pathname, path = normalize(join(DIST, p === "/" ? "/index.html" : p));
  if (!path.startsWith(DIST) || !existsSync(path) || !statSync(path).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }); createReadStream(path).pipe(res);
}).listen(5191, "127.0.0.1");

const results: boolean[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`); };
const q = `library=${encodeURIComponent(LIB)}`;
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
async function visitor(email: string): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route("https://accounts.google.com/**", (route) => {
    const u = new URL(route.request().url());
    const back = new URLSearchParams({ state: u.searchParams.get("state")!, access_token: "drive-permission", expires_in: "3599", scope: u.searchParams.get("scope")!, id_token: idToken(email, u.searchParams.get("nonce")!) });
    return route.fulfill({ status: 302, headers: { location: `${u.searchParams.get("redirect_uri")}#${back}` } });
  });
  await ctx.route(/^https:\/\/(www|oauth2)\.googleapis\.com\//, (route) => {
    const r = route.request(), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    return r.method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(r.method() === "GET" ? { files: [] } : { id: "f1" }) });
  });
  return ctx;
}
try {
  const owner = await visitor(OWNER);
  const page = await owner.newPage();
  const privateCalls: string[] = [];
  page.on("response", (r) => { if (r.url().includes("/private/")) privateCalls.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`); });
  await page.goto(`${SITE}/?${q}`); await page.waitForSelector(".book");
  check("signed out: nothing is asked of the private side", privateCalls.length === 0);
  await page.click("#keep-in");
  await page.waitForFunction(() => !(document.getElementById("keep-out") as HTMLElement).hidden, null, { timeout: 20_000 });
  await page.waitForTimeout(800);
  check("owner signs in with a properly signed ID token: accepted, private list read", privateCalls.join(", ") === "POST /private/session 200, GET /private/books.json 200", privateCalls.join(", "));
  // The home server also lists its private books publicly (it is the owner's own computer), so the shelf does
  // not change here. What matters between the two repos is that a browser on the reader's pages can load the
  // private files with the cookie: JSON by fetch, sound and picture by <audio> and <video>, captions by <track>.
  await page.evaluate("window.__name = (f) => f"); // the script runner wraps named functions; give the page its helper
  const got = await page.evaluate(async (LIB) => {
    const get = (path: string) => fetch(`${LIB}/private/${path}`, { credentials: "include", cache: "no-store" });
    const list = (await (await get("books.json")).json()) as { books: { id: string; hasVideos: boolean }[] };
    const book = list.books.find((b) => b.hasVideos) ?? list.books[0];
    if (!book) return { books: 0 };
    const base = `books/${encodeURIComponent(book.id)}`;
    const summary = (await (await get(`${base}/summary.json`)).json()) as { videos?: string };
    const out: Record<string, unknown> = { books: list.books.length, summary: true };
    if (!summary.videos) return out;
    const part = ((await (await get(`${base}/${summary.videos}`)).json()) as { parts: { video: string; audio: string; captions: string }[] }).parts[0];
    const media = (el: HTMLMediaElement, src: string) => new Promise<boolean>((done) => { el.onloadedmetadata = () => done(el.duration > 0); el.onerror = () => done(false); el.src = `${LIB}/private/${base}/${src}`; setTimeout(() => done(false), 30_000); });
    out.audio = await media(new Audio(), part.audio);
    const v = document.createElement("video"); v.crossOrigin = "use-credentials"; v.muted = true;
    const track = document.createElement("track"); track.kind = "captions"; track.default = true; track.src = `${LIB}/private/${base}/${part.captions}`; v.append(track);
    const cues = new Promise<boolean>((done) => { track.onload = () => done((track.track.cues?.length ?? 0) > 0); track.onerror = () => done(false); setTimeout(() => done(false), 30_000); });
    document.body.append(v);
    out.video = await media(v, part.video);
    track.track.mode = "hidden";
    out.captions = await cues;
    v.currentTime = Math.max(1, v.duration - 2); // a seek: a byte range far into the file
    out.seek = await new Promise<boolean>((done) => { v.onseeked = () => done(true); setTimeout(() => done(false), 30_000); });
    v.remove();
    return out;
  }, LIB);
  check("in the browser, with the cookie: private list and summary by fetch", (got.books as number) > 0 && got.summary === true, `${got.books} private books`);
  if ("audio" in got) {
    check("<audio> loads a private narration", got.audio === true);
    check("<video crossorigin=use-credentials> loads a private video, and seeks (byte ranges)", got.video === true && got.seek === true);
    check("<track> loads private captions", got.captions === true);
  }
  const bad = privateCalls.filter((c) => !/ (200|204|206|304)$/.test(c));
  check("every private request was answered", bad.length === 0, bad.slice(0, 4).join(", ") || `${privateCalls.length} requests`);
  check("headers: JSON private no-store; exact origin and credentials allowed", await (async () => {
    const a = await owner.request.get(`${LIB}/private/books.json`, { headers: { origin: SITE } });
    return /private/.test(a.headers()["cache-control"] ?? "") && /no-store/.test(a.headers()["cache-control"] ?? "") && a.headers()["access-control-allow-origin"] === SITE && a.headers()["access-control-allow-credentials"] === "true";
  })());
  check("without the cookie the same address is 404", (await fetch(`${LIB}/private/books.json`)).status === 404);
  const other = await visitor("someone.else@example.test");
  const theirs = await other.newPage();
  const theirCalls: string[] = [];
  theirs.on("response", (r) => { if (r.url().includes("/private/")) theirCalls.push(`${r.request().method()} ${r.status()}`); });
  await theirs.goto(`${SITE}/?${q}`); await theirs.waitForSelector(".book");
  await theirs.click("#keep-in");
  await theirs.waitForFunction(() => !(document.getElementById("keep-out") as HTMLElement).hidden, null, { timeout: 20_000 });
  await theirs.waitForTimeout(800);
  check("another account: no private book; one POST answered 404", (await theirs.locator(".book .own").count()) === 0 && theirCalls.join() === "POST 404", theirCalls.join(", "));
  check("a made-up token (not signed by the key) is refused", (await fetch(`${LIB}/private/session`, { method: "POST", headers: { authorization: `Bearer ${b64({ alg: "RS256", kid: "test-1" })}.${b64({ iss: "https://accounts.google.com", aud: CLIENT, email: OWNER, email_verified: true, exp: 9999999999 })}.AAAA` } })).status === 404);
  await page.click("#keep-out");
  await page.waitForTimeout(1000);
  check("sign out: the private address is 404 again in this browser", (await owner.request.get(`${LIB}/private/books.json`)).status() === 404);
} finally { await browser.close(); certs.close(); site.close(); }
console.log(`\n${results.filter(Boolean).length} of ${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
