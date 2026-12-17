// Sitemap checks (R103): every URL has a file, a canonical equal to itself, a current lastmod, and no noindex page is listed.
//   node --test tests/sitemap.test.mjs        (Node 18+; needs git history; no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fileForUrl, dateFor } from "../scripts/sitemap-lastmod.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const xml = readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
const entries = [...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)].map((m) => ({ loc: m[1], lastmod: m[2], file: fileForUrl(m[1]) }));

test("sitemap parses and lists pages", () => {
  assert.ok(entries.length >= 12);
  assert.equal((xml.match(/<url>/g) || []).length, entries.length, "every <url> has loc and lastmod");
  assert.equal(new Set(entries.map((e) => e.loc)).size, entries.length, "no duplicate URL");
});

test("every sitemap URL has a file", () => {
  for (const e of entries) assert.ok(existsSync(path.join(ROOT, e.file)), `${e.loc} has no file ${e.file}`);
});

test("every listed page has a canonical equal to its sitemap URL", () => {
  for (const e of entries) {
    const html = readFileSync(path.join(ROOT, e.file), "utf8");
    assert.ok(html.includes(`<link rel="canonical" href="${e.loc}" />`), `${e.file}: canonical is not ${e.loc}`);
  }
});

test("no lastmod is older than its file's last commit date", () => {
  for (const e of entries) {
    assert.match(e.lastmod, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.lastmod >= dateFor(e.file), `${e.loc}: lastmod ${e.lastmod} is older than ${dateFor(e.file)} (run node scripts/sitemap-lastmod.mjs)`);
  }
});

test("no noindex page is listed", () => {
  for (const dir of ["feedback", "approve", "confirm"]) {
    const html = readFileSync(path.join(ROOT, dir, "index.html"), "utf8");
    assert.match(html, /<meta name="robots" content="[^"]*noindex/i, `${dir}/ should be noindex`);
    assert.ok(!entries.some((e) => e.file.startsWith(dir + "/")), `${dir}/ is listed in the sitemap`);
  }
  for (const e of entries) {
    const html = readFileSync(path.join(ROOT, e.file), "utf8");
    assert.ok(!/<meta name="robots"[^>]*noindex/i.test(html), `${e.loc} is noindex but listed`);
  }
});

test("the stop page /confirm/ is in neither sitemap.xml nor llms.txt nor a robots Disallow (noindex needs it crawlable)", () => {
  for (const f of ["sitemap.xml", "llms.txt"]) assert.ok(!/\/confirm\b/.test(readFileSync(path.join(ROOT, f), "utf8")), f + " must not list /confirm/");
  assert.ok(!/Disallow/i.test(readFileSync(path.join(ROOT, "robots.txt"), "utf8")), "robots.txt blocks nothing: the page's own noindex is what keeps it out");
});

test("llms.txt links every sitemap page", () => {
  const llms = readFileSync(path.join(ROOT, "llms.txt"), "utf8");
  for (const e of entries) assert.ok(llms.includes(e.loc), `llms.txt is missing ${e.loc}`);
});
