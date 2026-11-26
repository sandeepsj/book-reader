// A browser check of the built site against a real library: opens every page, plays, seeks, changes speed,
// reloads, and takes screenshots at phone and desktop width.
//   npm run build && npm run preview &      (serves dist/ on :5181)
//   npm run smoke                            (BASE=http://localhost:5181 OUT=shots by default)
// Needs Google Chrome on this machine (playwright-core drives it; nothing is downloaded).
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright-core";

const BASE = (process.env.BASE ?? "http://localhost:5181").replace(/\/+$/, "");
const OUT = process.env.OUT ?? "shots";
const ONLY = process.env.ONLY?.split(",");
mkdirSync(OUT, { recursive: true });

const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } } as const;
const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`); };
const want = (step: string) => !ONLY || ONLY.includes(step);

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const requests: { method: string; url: string }[] = [];
const errors: string[] = [];

async function open(size: keyof typeof SIZES, path: string, scheme: "dark" | "light" = "dark"): Promise<Page> {
  const ctx = await browser.newContext({ viewport: SIZES[size], colorScheme: scheme, deviceScaleFactor: size === "phone" ? 2 : 1, hasTouch: size === "phone" });
  const page = await ctx.newPage();
  page.on("request", (r) => requests.push({ method: r.method(), url: r.url() }));
  page.on("pageerror", (e) => errors.push(`${path}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource.*404/.test(m.text())) errors.push(`${path}: ${m.text()}`); });
  await page.goto(`${BASE}/${path}`);
  return page;
}
const ready = (page: Page, timeout = 180_000) => page.waitForSelector('body[data-ready]', { timeout });
const shot = async (page: Page, name: string) => { await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}/${name}.png` }); };

const config = (await (await fetch(`${BASE}/config.json`)).json()) as { library: string };
const library = (await (await fetch(`${config.library}/books.json`)).json()) as { books: { id: string; title: string; hasVideos: boolean; narrations: unknown[] }[] };
const ids = library.books.map((b) => b.id);
console.log(`library ${config.library}: ${ids.join(", ")}`);

if (want("home")) for (const size of ["desktop", "phone"] as const) {
  const page = await open(size, "");
  await page.waitForSelector(".book", { timeout: 30_000 });
  check(`home ${size}: one cover per book`, (await page.locator(".book").count()) === ids.length, `${await page.locator(".book").count()} of ${ids.length}`);
  check(`home ${size}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await shot(page, `home-${size}`);
  await page.context().close();
}

if (want("read")) for (const id of ids) {
  const page = await open("desktop", `read.html?book=${id}`);
  await ready(page);
  check(`read ${id}: text shown, a word marked`, (await page.locator(".w.cur").count()) === 1, await page.locator("#book-totals").innerText());
  if (id === ids.find((x) => x === "happy-prince") || id === "relativity") await shot(page, `read-${id}-desktop`);
  await page.context().close();
}

const sample = ids.includes("relativity") ? "relativity" : ids[0];
if (want("play")) {
  const page = await open("phone", `read.html?book=${sample}`, "light");
  await ready(page);
  await shot(page, `read-${sample}-phone-light`);
  const first = await page.locator(".w.cur").getAttribute("data-i");
  await page.click("#btn-play");
  await page.waitForFunction(() => (document.getElementById("audio") as HTMLAudioElement).currentTime > 3, null, { timeout: 60_000 });
  check("play: the audio runs", true);
  await page.selectOption("#speed", "1.5");
  check("speed: 1.5x reaches the audio", (await page.evaluate(() => (document.getElementById("audio") as HTMLAudioElement).playbackRate)) === 1.5);
  await page.click("#btn-fwd"); await page.click("#btn-fwd"); await page.click("#btn-fwd");
  await page.waitForTimeout(2500);
  const moved = await page.locator(".w.cur").getAttribute("data-i");
  check("seek: the marked word moved on", Number(moved) > Number(first) + 20, `word ${first} -> ${moved}`);
  await shot(page, `read-${sample}-phone-playing`);
  await page.click("#btn-play"); // pause
  await page.waitForTimeout(400);
  const at = await page.locator(".w.cur").getAttribute("data-i");
  await page.reload();
  await ready(page);
  const back = await page.locator(".w.cur").getAttribute("data-i");
  check("reload: lands on the same word", at === back, `word ${at} -> ${back}`);
  check("reload: the speed is kept", (await page.inputValue("#speed")) === "1.5");
  // the contents panel and the scroll layout
  await page.click("#toc-btn");
  await shot(page, `read-${sample}-phone-contents`);
  await page.keyboard.press("Escape");
  await page.click("#layout-toggle");
  check("layout: scrolling view", (await page.evaluate(() => document.body.dataset.layout)) === "scroll");
  // home now shows the place
  const home = await page.context().newPage();
  await home.goto(`${BASE}/`);
  await home.waitForSelector(".book");
  check("home: the book read last comes first, with its place", (await home.locator(".book.lead .where").innerText()).includes("page"), await home.locator(".book.lead .where").innerText());
  await home.screenshot({ path: `${OUT}/home-phone-after-reading.png` });
  await page.context().close();
}

const filmed = library.books.find((b) => b.hasVideos)?.id;
if (want("watch") && filmed) for (const size of ["desktop", "phone"] as const) {
  const page = await open(size, `watch.html?book=${filmed}`);
  await ready(page);
  await shot(page, `watch-${filmed}-${size}-card`);
  await page.click("#start");
  await page.waitForFunction(() => (document.getElementById("video") as HTMLVideoElement).currentTime > 4, null, { timeout: 90_000 });
  const drift = await page.evaluate(() => {
    const v = document.getElementById("video") as HTMLVideoElement, a = document.getElementById("audio") as HTMLAudioElement;
    return { v: v.currentTime, a: a.currentTime, playing: !a.paused && !v.paused };
  });
  check(`watch ${size}: picture and narration run together`, drift.playing && Math.abs(drift.v - drift.a) < 0.6, `video ${drift.v.toFixed(2)} s, audio ${drift.a.toFixed(2)} s (first video starts at 0)`);
  await page.mouse.move(200, 200);
  await page.click("#cc");
  await page.waitForFunction(() => { const c = document.getElementById("captions")!; return !c.hidden && c.textContent!.trim().length > 3; }, null, { timeout: 30_000 }).then(
    () => check(`watch ${size}: captions load from the library`, true), () => check(`watch ${size}: captions load from the library`, false));
  await page.mouse.move(210, 210);
  await shot(page, `watch-${filmed}-${size}`);
  await page.context().close();
}

if (want("credits")) for (const size of ["desktop", "phone"] as const) {
  const page = await open(size, "credits.html");
  await ready(page);
  const text = await page.locator("main").innerText();
  check(`credits ${size}: one entry per book`, (await page.locator(".credit").count()) === ids.length);
  check(`credits ${size}: licences and the computer-generated note`, /Public domain/.test(text) && /computer generated/i.test(text) && /non-commercial/i.test(text));
  await shot(page, `credits-${size}`);
  await page.screenshot({ path: `${OUT}/credits-${size}-full.png`, fullPage: true });
  await page.context().close();
}

if (want("missing")) {
  const page = await open("desktop", "read.html?book=no-such-book");
  await ready(page, 30_000);
  check("a book that is not there: says so", (await page.locator("#book-title").innerText()) === "This book is not available");
  await shot(page, "read-missing");
  await page.context().close();
}

// every request the pages made: only GET, only to this site or the library
const origin = new URL(BASE).origin, lib = new URL(config.library).origin;
const strange = requests.filter((r) => !r.url.startsWith("data:") && !r.url.startsWith("blob:") && (r.method !== "GET" || ![origin, lib].includes(new URL(r.url).origin)));
check("requests: only GET, only to this site and the library", strange.length === 0, strange.slice(0, 3).map((r) => `${r.method} ${r.url}`).join("; ") || `${requests.length} requests`);
check("no page errors", errors.length === 0, errors.slice(0, 3).join("; "));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed. Screenshots in ${OUT}/`);
process.exit(failed.length ? 1 : 0);
