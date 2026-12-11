// JSON-LD checks (R103): every ld+json block on every page parses, and the three article pages carry a WebPage and a BreadcrumbList
// that restate the page's own title, meta description and canonical.
//   node --test tests/jsonld.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(ROOT, p), "utf8");
function htmlFiles(dir = "") {
  return readdirSync(path.join(ROOT, dir)).flatMap((n) => {
    if (n === "node_modules" || n === "tests" || n.startsWith(".")) return [];
    const rel = dir ? `${dir}/${n}` : n;
    return statSync(path.join(ROOT, rel)).isDirectory() ? htmlFiles(rel) : rel.endsWith(".html") ? [rel] : [];
  });
}
const blocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const nodes = (json) => (json["@graph"] ? json["@graph"] : [json]);

test("every ld+json block on every page is valid JSON, with no dashes", () => {
  let count = 0;
  for (const f of htmlFiles()) {
    for (const b of blocks(read(f))) {
      assert.doesNotThrow(() => JSON.parse(b), `${f}: ld+json does not parse`);
      assert.ok(!/[–—]/.test(b), `${f}: dash in ld+json`);
      count++;
    }
  }
  assert.ok(count >= 5, `found ${count} blocks`);
});

test("home defines the Organization @id that the article pages cite", () => {
  const home = blocks(read("index.html")).map((b) => JSON.parse(b)).flatMap(nodes);
  const org = home.find((n) => n["@type"] === "Organization");
  assert.equal(org["@id"], "https://eatingglasses.com/#organization");
});

for (const slug of ["overnight-lows", "weekly-cgm-report", "cgm-data-chatbot"]) {
  test(`${slug}: WebPage and BreadcrumbList restate the page's own strings`, () => {
    const html = read(`${slug}/index.html`);
    const title = html.match(/<title>([^<]*)<\/title>/)[1];
    const desc = html.match(/<meta name="description" content="([^"]*)"/)[1];
    const url = html.match(/<link rel="canonical" href="([^"]*)"/)[1];
    const all = blocks(html).map((b) => JSON.parse(b)).flatMap(nodes);
    const page = all.find((n) => n["@type"] === "WebPage");
    const crumbs = all.find((n) => n["@type"] === "BreadcrumbList");
    assert.ok(page && crumbs, "WebPage and BreadcrumbList present");
    assert.equal(page.name, title);
    assert.equal(page.description, desc);
    assert.equal(page.url, url);
    assert.equal(page.publisher["@id"], "https://eatingglasses.com/#organization");
    assert.equal(page.breadcrumb["@id"], crumbs["@id"]);
    assert.deepEqual(crumbs.itemListElement.map((i) => [i.position, i.name, i.item]), [
      [1, "Home", "https://eatingglasses.com/"],
      [2, title, url],
    ]);
  });
}

test("home FAQPage restates the visible Questions block exactly", () => {
  const html = read("index.html");
  const faq = blocks(html).map((b) => JSON.parse(b)).find((n) => n["@type"] === "FAQPage");
  assert.ok(faq, "FAQPage present");
  const sec = html.slice(html.indexOf('id="what-is-h"'));
  const panel = sec.slice(sec.indexOf('<div class="panel">'), sec.indexOf("</section>"));
  const visible = [...panel.matchAll(/<h3>([^<]*)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => [m[1], m[2].replace(/<a [^>]*>([^<]*)<\/a>/g, "$1").replace(/\s+/g, " ").trim()]);
  assert.equal(visible.length, 10);
  assert.deepEqual(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible);
  assert.match(html, /<h2 class="label" id="what-is-h">Questions<\/h2>/);
});
