// The public pages must carry nothing about making books, and must never call the user's local services.
// This builds the site and reads every built file.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const out = join(root, "dist");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
let files: { path: string; text: string }[] = [];

beforeAll(() => {
  execFileSync("npx", ["vite", "build", "--logLevel", "error"], { cwd: root, stdio: "inherit" });
  files = walk(out).filter((p) => /\.(html|js|css|json|txt|svg|map)$/.test(p)).map((path) => ({ path: path.slice(out.length + 1), text: readFileSync(path, "utf8") }));
});

const FORBIDDEN: [string, RegExp][] = [
  ["CPU mode", /\bCPU\b|cpu[-_ ]?mode|Half CPU|All but one/],
  ["start or pause of generation", /Make the rest|making the videos|generation paused|\/generation\b|gen-ctl|ready-ctl|Couldn't change generation/i],
  ["job lists", /\bjob list|\/jobs\b|runJob|cancelJob|jobId/i],
  ["monitor link", /\bmonitor\b|usage[- ]board|machine-link/i],
  ["token login", /sr\.token|[?&]token=|access token|takeToken|npm run dev printed/i],
  ["position service", /position-service|\/positions\/|positionUrl|VITE_POSITION_URL|sr\.deviceId/],
  ["narration engine", /EngineClient|LivePlayer|VITE_TTS_URL|narration engine/i],
  ["video control", /book-video|VITE_VIDEO_URL|videoBase/],
  ["claude-host", /claude-host|VITE_CLAUDE_HOST_URL|book-companion|smart-reader/i],
  ["a local service address", /(localhost|127\.0\.0\.1|\[::1\]):\d+|:(3000|400\d|4010|517[0-4])\b/],
  ["an event stream to a server", /EventSource|WebSocket\(/],
];

describe("the built pages", () => {
  it("has the four pages", () => {
    for (const p of ["index.html", "read.html", "watch.html", "credits.html", "signed-in.html", "config.json"]) expect(files.some((f) => f.path === p), p).toBe(true);
  });
  for (const [what, re] of FORBIDDEN) {
    it(`has no ${what}`, () => {
      const hits = files.flatMap((f) => { const m = re.exec(f.text); return m ? [`${f.path}: "${f.text.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, " ")}"`] : []; });
      expect(hits).toEqual([]);
    });
  }
  it("loads nothing from another site (fonts and scripts are served with the pages)", () => {
    const html = files.filter((f) => f.path.endsWith(".html"));
    for (const f of html) expect(f.text.match(/(?:src|href)="https?:[^"]*"/g) ?? [], f.path).toEqual([]);
  });
});

describe("the source", () => {
  const src = walk(join(root, "src")).filter((p) => p.endsWith(".ts")).map((path) => ({ path: path.slice(root.length + 1), text: readFileSync(path, "utf8") }));
  it("only the library, private-books and Drive modules make requests", () => {
    const callers = src.filter((f) => /\bfetch\(/.test(f.text)).map((f) => f.path).sort();
    expect(callers).toEqual(["src/lib/config.ts", "src/lib/drive.ts", "src/lib/library.ts", "src/lib/owner.ts"]);
  });
  it("the library is only ever read: no method, no body, no headers on its requests", () => {
    const lib = src.find((f) => f.path === "src/lib/library.ts")!.text;
    expect(lib).not.toMatch(/method\s*:|body\s*:|headers\s*:|PUT|POST|PATCH|DELETE|sendBeacon/);
    expect(src.find((f) => f.path === "src/lib/config.ts")!.text).not.toMatch(/method\s*:|body\s*:/);
  });
  it("the only writes anywhere go to the visitor's own Google Drive; the library gets only sign-in and sign-out", () => {
    const writers = src.filter((f) => /method\s*:\s*"(POST|PUT|PATCH|DELETE)"|sendBeacon|XMLHttpRequest/.test(f.text)).map((f) => f.path).sort();
    expect(writers).toEqual(["src/lib/drive.ts", "src/lib/owner.ts"]);
    // owner.ts: exactly one POST and one DELETE, both to /private/session, neither with a body
    const owner = src.find((f) => f.path === "src/lib/owner.ts")!.text;
    expect(owner.match(/method\s*:\s*"[A-Z]+"/g)).toEqual(['method: "POST"', 'method: "DELETE"']);
    expect(owner.match(/fetcher\(([a-zA-Z]+)\(/g)).toEqual(["fetcher(sessionUrl(", "fetcher(sessionUrl("]);
    expect(owner).not.toMatch(/body\s*:|PUT|PATCH|sendBeacon/);
  });
  it("the ID token and the Drive permission each go to one place only", () => {
    // the Drive permission never leaves drive.ts; the library module and the private-books module never see it
    for (const p of ["src/lib/owner.ts", "src/lib/library.ts"]) expect(src.find((f) => f.path === p)!.text).not.toMatch(/savedToken|token\.access|access_token|googleapis/);
    // nothing about a private session is ever put in an address
    expect(src.find((f) => f.path === "src/lib/owner.ts")!.text).not.toMatch(/searchParams|[?&]\w+=\$\{/);
  });
});
