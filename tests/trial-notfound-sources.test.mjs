// The trial page, the page-not-found redirect and the count of references.
//   node --test tests/trial-notfound-sources.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { inlineScripts } from "../scripts/csp.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");

const goesTo = (pathname, search = "", hash = "") => {
  let to = null;
  const location = { pathname, search, hash, replace: (u) => { to = u; } };
  for (const code of inlineScripts(read("404.html"))) vm.runInNewContext(code, { location });
  return to;
};

test("404.html: /privacy/, /support/, /terms/ and /chd/ go to the address without the slash", () => {
  for (const p of ["privacy", "support", "terms", "chd"]) {
    assert.equal(goesTo(`/${p}/`), `/${p}`);
    assert.equal(goesTo(`/${p}/`, "?a=1", "#b"), `/${p}?a=1#b`);
    assert.ok(existsSync(path.join(ROOT, `${p}.html`)), `${p}.html is where /${p} is served from`);
    assert.ok(!existsSync(path.join(ROOT, p, "index.html")), `${p}/index.html would take the address over`);
  }
});

test("404.html: every other address stays, and the page says so with a link home", () => {
  for (const p of ["/privacy", "/nothing", "/nothing/", "/x/privacy/", "/privacyx/", "//privacy/", "/privacy/x"]) assert.equal(goesTo(p), null, p);
  const html = read("404.html");
  assert.match(html, /<h1>Page not found<\/h1><p><a href="\/">Go to the home page<\/a><\/p>/);
  for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) assert.match(url, /^(\/|https:|mailto:|#)/, `${url} would break under a folder`);
});

test("trial/index.html: the six parts, how to cancel, what stays, and no beta note", () => {
  const article = read("trial/index.html").match(/<article class="legal">([\s\S]*?)<\/article>/)[1];
  assert.deepEqual([...article.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]), ["Start", "When it ends", "How to cancel", "What you keep", "Reminders and dates", "Good to know"]);
  for (const s of [
    "open Settings, tap Max Insights, then tap Manage or cancel subscription.",
    "To pay nothing, cancel at least 24 hours before the trial ends.",
    "One pattern each week, every real safety pattern, your results and step history, and the care-team report you share stay with you.",
    "Your full set of insights, the year view, starting another step, and the pattern analysis in the report on your screen pause until you come back."
  ]) assert.ok(article.includes(s), s);
  assert.ok(!/\[\d+\]|beta|tester|—|–/i.test(article));
});

test("the number of references is the number printed, on both pages that print it", () => {
  const html = read("sources/index.html");
  const ids = [...html.matchAll(/<tr id="(pmid-\d+|[a-z0-9-]+)" data-design="([^"]+)"/g)];
  const n = ids.length;
  assert.equal(new Set(ids.map((m) => m[1])).size, n, "no study twice");
  for (const s of [`This page lists all ${n} in one place.`, `Showing ${n} of ${n}`]) assert.ok(html.includes(s), s);
  assert.equal(html.split(`The ${n} published studies`).length - 1, 3);
  assert.deepEqual([...read("clinicians.html").matchAll(/(\d+) references/g)].map((m) => Number(m[1])), [n, n]);
  for (const [, , design] of ids) assert.ok(html.includes(`data-f="${design}"`), `no filter button for ${design}`);
  const last = html.slice(html.indexOf(">How the numbers are worked out<"));
  for (const pmid of ["30224348", "18540046"]) assert.ok(last.includes(`id="pmid-${pmid}"`), pmid);
});
