import { defineConfig } from "vitest/config";

// base "./": every link in the built pages is relative, so the site runs at a root address or under a folder
// (Cloudflare, GitHub Pages, Vercel) without a code change.
export default defineConfig({
  base: "./",
  server: { port: 5180 },
  preview: { port: 5181 },
  build: { rollupOptions: { input: { home: "index.html", read: "read.html", watch: "watch.html", credits: "credits.html", signedIn: "signed-in.html" } } },
  test: { include: ["tests/**/*.test.ts"], environment: "node", testTimeout: 120_000 },
});
