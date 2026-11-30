// A browser check of private books, with nothing real involved: a stand-in library on this computer that
// follows the agreed sign-in (book-library's docs/requirements/0005 and 0006), and a stand-in for Google.
//   npm run build && npm run private-check
// The stand-in library serves a home library folder read-only (LIBDIR). One of its public books (PRIVATE_BOOK)
// plays the part of the private one; books the folder itself marks private are never served at all.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";

const LIBDIR = resolve(process.env.LIBDIR ?? "../book-library/data/library");
const SECRET_BOOK = process.env.PRIVATE_BOOK ?? "relativity";
const OUT = process.env.OUT ?? "shots";
const SITE_PORT = 5191, LIB_PORT = 5192;
const SITE = `http://127.0.0.1:${SITE_PORT}`, LIB = `http://127.0.0.1:${LIB_PORT}`;
const OWNER = "owner@example.test";
mkdirSync(OUT, { recursive: true });

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".vtt": "text/vtt", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp" };
function sendFile(req: IncomingMessage, res: ServerResponse, root: string, rel: string, headers: Record<string, string>) {
  const path = normalize(join(root, decodeURIComponent(rel)));
  if (!path.startsWith(root) || !existsSync(path) || !statSync(path).isFile()) { res.writeHead(404, headers).end(); return; }
  const size = statSync(path).size, type = TYPES[extname(path)] ?? "application/octet-stream";
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (!m) { res.writeHead(200, { ...headers, "content-type": type, "content-length": size, "accept-ranges": "bytes" }); createReadStream(path).pipe(res); return; }
  const start = m[1] ? Number(m[1]) : size - Number(m[2]), end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  res.writeHead(206, { ...headers, "content-type": type, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes" });
  createReadStream(path, { start, end }).pipe(res);
}

// ---- the stand-in library ----
const list = JSON.parse(readFileSync(join(LIBDIR, "books.json"), "utf8")) as { format: string; books: { id: string; access?: string }[] };
const never = new Set(list.books.filter((b) => b.access === "private").map((b) => b.id)); // the folder's own private books: not served
const publicList = { ...list, books: list.books.filter((b) => !never.has(b.id) && b.id !== SECRET_BOOK) };
const privateList = { ...list, books: list.books.filter((b) => b.id === SECRET_BOOK) };
const seen: { method: string; path: string; status: number; cookie: boolean }[] = [];
let session = ""; // the one live session id
const claims = (jwt: string) => { try { return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()) as { email?: string; email_verified?: boolean }; } catch { return {}; } };
const lib = createServer((req, res) => {
  const url = new URL(req.url!, LIB), path = url.pathname, origin = req.headers.origin;
  const personal = path.startsWith("/private/");
  const cookie = !!session && (req.headers.cookie ?? "").split(/;\s*/).includes(`bl=${session}`);
  const cors: Record<string, string> = personal
    ? { ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" } : {}), vary: "Origin", "cache-control": "private, no-store" }
    : { "access-control-allow-origin": "*" };
  res.on("finish", () => seen.push({ method: req.method!, path: path + url.search, status: res.statusCode, cookie }));
  if (req.method === "OPTIONS") { res.writeHead(204, { ...cors, "access-control-allow-methods": "GET, POST, DELETE", "access-control-allow-headers": "Authorization, Content-Type, Range" }).end(); return; }
  if (path === "/private/session" && req.method === "POST") {
    const c = claims((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (c.email !== OWNER || c.email_verified !== true) { res.writeHead(404, cors).end(); return; }
    session = Math.random().toString(36).slice(2);
    res.writeHead(200, { ...cors, "content-type": "application/json", "set-cookie": `bl=${session}; HttpOnly; SameSite=Lax; Path=/private; Max-Age=2592000` }).end(JSON.stringify({ expires: new Date(Date.now() + 2_592_000_000).toISOString() }));
    return;
  }
  if (path === "/private/session" && req.method === "DELETE") { session = ""; res.writeHead(204, { ...cors, "set-cookie": "bl=; HttpOnly; SameSite=Lax; Path=/private; Max-Age=0" }).end(); return; }
  if (req.method !== "GET") { res.writeHead(404, cors).end(); return; }
  if (personal) {
    if (!cookie) { res.writeHead(404, cors).end(); return; }
    if (path === "/private/books.json") { res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(privateList)); return; }
    if (path.startsWith(`/private/books/${SECRET_BOOK}/`)) { sendFile(req, res, LIBDIR, path.slice("/private".length), { ...cors, "cache-control": "private" }); return; }
    res.writeHead(404, cors).end(); return;
  }
  if (path === "/books.json") { res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify(publicList)); return; }
  const id = /^\/books\/([^/]+)\//.exec(path)?.[1];
  if (!id || never.has(id) || id === SECRET_BOOK) { res.writeHead(404, cors).end(); return; }
  sendFile(req, res, LIBDIR, path, cors);
}).listen(LIB_PORT, "127.0.0.1");
const DIST = resolve("dist");
const site = createServer((req, res) => { const p = new URL(req.url!, SITE).pathname; sendFile(req, res, DIST, p === "/" ? "/index.html" : p, {}); }).listen(SITE_PORT, "127.0.0.1");

// ---- the checks ----
const results: { name: string; ok: boolean }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`); };
const q = `library=${encodeURIComponent(LIB)}`;
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const driveWrites: string[] = [];
const errors: string[] = [];

/** A visitor: a fresh browser, with Google played by this script (it "signs in" as `email`). */
async function visitor(email: string, viewport = { width: 1280, height: 800 }): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport });
  await ctx.route("https://accounts.google.com/**", (route) => {
    const u = new URL(route.request().url());
    const back = new URLSearchParams({ state: u.searchParams.get("state")!, access_token: `drive-permission-of-${email}`, expires_in: "3599", scope: u.searchParams.get("scope")!,
      id_token: `${b64({ alg: "RS256" })}.${b64({ email, email_verified: true, nonce: u.searchParams.get("nonce"), aud: u.searchParams.get("client_id") })}.signature` });
    return route.fulfill({ status: 302, headers: { location: `${u.searchParams.get("redirect_uri")}#${back}` } });
  });
  await ctx.route(/^https:\/\/(www|oauth2)\.googleapis\.com\//, (route) => {
    const r = route.request();
    if (r.method() !== "GET" && r.postData()) driveWrites.push(r.postData()!);
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(r.method() === "GET" ? { files: [] } : { id: "f1" }) });
  });
  ctx.on("page", (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource.*404/.test(m.text())) errors.push(m.text()); }); });
  return ctx;
}
const home = async (ctx: BrowserContext): Promise<Page> => { const p = await ctx.newPage(); await p.goto(`${SITE}/?${q}`); await p.waitForSelector(".book"); return p; };
const has = (p: Page) => p.locator(`#book-${SECRET_BOOK}`).count().then((n) => n > 0);
const privateAsked = (from = 0) => seen.slice(from).filter((s) => s.path.startsWith("/private/") && s.method !== "OPTIONS");

try {
  // 1. signed out
  const owner = await visitor(OWNER);
  let page = await home(owner);
  check("signed out: the private book is not on the shelf", !(await has(page)));
  const direct = await owner.newPage();
  await direct.goto(`${SITE}/read.html?book=${SECRET_BOOK}&${q}`);
  await direct.waitForFunction(() => document.getElementById("book-title")?.textContent === "This book is not available", null, { timeout: 20_000 });
  check("signed out: its address says the book is not available", true);
  check("signed out: nothing is asked of the library's private side", privateAsked().length === 0, `${seen.length} requests`);
  await direct.close();

  // 2. the owner signs in: one click, one window
  const [popup] = await Promise.all([owner.waitForEvent("page"), page.click("#keep-in")]);
  await page.waitForSelector(`#book-${SECRET_BOOK}`, { timeout: 20_000 });
  check("owner signs in: the private book appears, marked as theirs", (await page.locator(`#book-${SECRET_BOOK} .own`).innerText()) === "Only you can see this");
  check("owner signs in: the Google window closed by itself", popup.isClosed());
  const post = privateAsked().find((s) => s.method === "POST");
  check("owner signs in: one POST to /private/session, then the private list", !!post && post.status === 200 && privateAsked().some((s) => s.path === "/private/books.json" && s.status === 200));
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
  check("this browser keeps no ID token and no library cookie a script can read", !kept.includes("signature") && !/\bbl=/.test(kept) && kept.includes("book-reader.private"));
  await page.screenshot({ path: `${OUT}/private-home-desktop.png`, fullPage: true });
  await page.reload(); await page.waitForSelector(".book");
  check("after a reload the private book is still there", await has(page));

  // 3. read it, with narration (in the same tab: a sign-in is kept per tab)
  const read = page;
  await read.click(`#book-${SECRET_BOOK} a.way`);
  await read.waitForSelector("body[data-ready]", { timeout: 120_000 });
  check("reader: the private book opens, a word is marked", (await read.locator(".w.cur").count()) === 1);
  await read.click("#btn-play");
  await read.waitForFunction(() => (document.getElementById("audio") as HTMLAudioElement).currentTime > 3, null, { timeout: 60_000 });
  check("reader: narration plays from /private/", await read.evaluate(() => (document.getElementById("audio") as HTMLAudioElement).currentSrc.includes("/private/books/")));
  await read.click("#btn-play"); await read.waitForTimeout(2500);
  check("the place in a private book goes to Drive like any other", driveWrites.some((w) => w.includes(`"${SECRET_BOOK}"`)));
  await read.screenshot({ path: `${OUT}/private-read-desktop.png` });
  await read.goto(`${SITE}/?${q}`); await read.waitForSelector(".book");

  // 4. watch it
  const watch = await owner.newPage();
  await watch.goto(`${SITE}/watch.html?book=${SECRET_BOOK}&${q}`);
  await watch.waitForSelector("body[data-ready]", { timeout: 120_000 });
  await watch.click("#start");
  await watch.waitForFunction(() => (document.getElementById("video") as HTMLVideoElement).currentTime > 3, null, { timeout: 90_000 });
  check("watch: the private video plays", await watch.evaluate(() => { const v = document.getElementById("video") as HTMLVideoElement; return v.currentSrc.includes("/private/books/") && v.crossOrigin === "use-credentials" && v.videoWidth > 0; }));
  await watch.click("#cc");
  check("watch: captions load from /private/ and show", await watch.waitForFunction(() => { const c = document.getElementById("captions")!; return !c.hidden && c.textContent!.trim().length > 3; }, null, { timeout: 30_000 }).then(() => true, () => false));
  await watch.close();
  const media = privateAsked().filter((s) => /\.(mp3|mp4|vtt)$/.test(s.path));
  check("every private file was sent with the cookie, and none without", media.length > 0 && media.every((s) => s.cookie && s.status < 400), `${media.length} media requests`);
  check("no address carries a secret (no query on any library request)", seen.every((s) => !s.path.includes("?")));
  check("the public side still says the book does not exist", (await fetch(`${LIB}/books/${SECRET_BOOK}/summary.json`)).status === 404 && !(await (await fetch(`${LIB}/books.json`)).text()).includes(SECRET_BOOK));
  check("nothing is kept in a cache of our own (no service worker, no Cache storage)", await page.evaluate(async () => (await caches.keys()).length === 0 && (await navigator.serviceWorker.getRegistrations()).length === 0));

  // 5. the phone
  const phoneCtx = await visitor(OWNER, { width: 390, height: 844 });
  const phone = await home(phoneCtx);
  await phone.click("#keep-in");
  await phone.waitForSelector(`#book-${SECRET_BOOK}`, { timeout: 20_000 });
  check("phone width: no sideways scroll with the private book shown", await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await phone.locator(`#book-${SECRET_BOOK}`).scrollIntoViewIfNeeded();
  await phone.screenshot({ path: `${OUT}/private-home-phone.png` });
  await phoneCtx.close();

  // 6. another visitor signs in
  const mark = seen.length;
  const other = await visitor("someone.else@example.test");
  const theirs = await home(other);
  await theirs.click("#keep-in");
  await theirs.waitForFunction(() => !(document.getElementById("keep-out") as HTMLElement).hidden, null, { timeout: 20_000 });
  await theirs.waitForTimeout(800);
  check("another visitor signs in: Drive sync on, no private book", !(await has(theirs)));
  const asked = privateAsked(mark);
  check("another visitor: one POST answered 404, and nothing else asked", asked.length === 1 && asked[0].method === "POST" && asked[0].status === 404, asked.map((s) => `${s.method} ${s.path} ${s.status}`).join(", "));
  await theirs.reload(); await theirs.waitForSelector(".book");
  check("another visitor: after a reload still nothing private is asked", privateAsked(mark).length === 1);
  await other.close();

  // 7. the owner signs out. (The phone's sign-in above replaced the stand-in's one session; sign in again first.)
  await page.click("#keep-out"); await page.waitForTimeout(600);
  await page.click("#keep-in"); await page.waitForSelector(`#book-${SECRET_BOOK}`, { timeout: 20_000 });
  const before = seen.length;
  await page.click("#keep-out");
  await page.waitForFunction((id) => !document.getElementById(`book-${id}`), SECRET_BOOK);
  await page.waitForTimeout(800);
  check("sign out: the private book leaves the shelf, one DELETE is sent", privateAsked(before).some((s) => s.method === "DELETE" && s.status === 204));
  const status = (await owner.request.get(`${LIB}/private/books/${SECRET_BOOK}/summary.json`)).status();
  check("sign out: the private address answers 404 again in this browser", status === 404);
  check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await browser.close(); lib.close(); site.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
