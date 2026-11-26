// The site's settings: one file, config.json, beside the pages. The library's base URL is the only thing a page
// needs to find every book.

export interface SiteConfig {
  /** Base URL of the library (format v1). Every file is read from under it. */
  library: string;
  /** Google OAuth client id for the optional Drive sync. Empty: the sign-in button is not shown. */
  googleClientId: string;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The library to read. `override` (the page's ?library=) is honoured only when it points at this computer, so a
 * link can never make the site show someone else's library; it exists for testing against the home server.
 */
export function pickLibrary(configured: string, override: string | null): string {
  if (override) {
    try {
      const u = new URL(override);
      if ((u.protocol === "http:" || u.protocol === "https:") && LOOPBACK.has(u.hostname)) return trim(u.href);
    } catch { /* not a URL: ignore */ }
  }
  return trim(configured);
}
const trim = (s: string) => s.trim().replace(/\/+$/, "");

let cached: Promise<SiteConfig> | null = null;
export function loadConfig(): Promise<SiteConfig> {
  cached ??= (async () => {
    const r = await fetch(new URL("config.json", document.baseURI), { cache: "no-cache" });
    if (!r.ok) throw new Error(`config.json: HTTP ${r.status}`);
    const c = (await r.json()) as Partial<SiteConfig>;
    if (!c.library) throw new Error("config.json has no library address");
    return {
      library: pickLibrary(c.library, new URLSearchParams(location.search).get("library")),
      googleClientId: (c.googleClientId ?? "").trim(),
    };
  })();
  return cached;
}

/** A link to another page of the site, keeping a ?library= test override. */
export function pageUrl(page: string, params: Record<string, string | null | undefined> = {}): string {
  const u = new URL(page, document.baseURI);
  const lib = new URLSearchParams(location.search).get("library");
  if (lib) u.searchParams.set("library", lib);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.href;
}
