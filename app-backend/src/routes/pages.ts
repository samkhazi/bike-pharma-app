import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { AppEnv } from "../auth.js";
import { BACKEND_ROOT } from "../migrations.js";

/**
 * The app's public pages for Google Play and the App Store (Sam, 6 Dec 2026): privacy policy, terms, support and account
 * deletion without the app (it uses the API's own login code and DELETE /v1/me). The files are in app-backend/pages.
 */
const PAGES = { "/privacy": "privacy.html", "/terms": "terms.html", "/support": "support.html", "/delete-account": "delete-account.html" };
const FILES = { "style.css": "text/css; charset=utf-8", "logo.svg": "image/svg+xml" };

export function registerPages(app: OpenAPIHono<AppEnv>) {
  const dir = join(BACKEND_ROOT, "pages");
  // a build without the folder (an old image) still starts; the pages are then simply not there
  if (!existsSync(join(dir, "privacy.html"))) return console.warn("[pages] app-backend/pages not found: no public pages");
  for (const [path, file] of Object.entries(PAGES)) {
    const html = readFileSync(join(dir, file), "utf8");
    app.get(path, (c) => c.html(html, 200, { "cache-control": "public, max-age=300" }));
  }
  for (const [file, type] of Object.entries(FILES)) {
    const body = new Uint8Array(readFileSync(join(dir, file)));
    app.get(`/pages/${file}`, (c) => c.body(body, 200, { "content-type": type, "cache-control": "public, max-age=3600" }));
  }
}
