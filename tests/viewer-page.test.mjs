// Tests for the care team summary viewer at eatingglasses.com/r/ (b1, S97): the logic of r/r.js and the shape of r/index.html.
//   node --test tests/viewer-page.test.mjs        (Node 18+; no dependencies, no network)
// The page script runs against a tiny stub DOM. The same page in a real DOM is held in viewer-page.dom.test.mjs (needs jsdom).
// HELD HERE: a real v1 link kept in the repo (tests/fixtures/viewer-v1-frozen.txt) opens FOREVER; every broken, cut, oversized, wrong-version or empty link says so in
// plain words and never draws a blank page or part of a report; a forged payload (script tag, link, image) is drawn as TEXT only; the page makes no request and loads
// nothing from anywhere else; the page is noindex, off the sitemap and llms.txt, disallowed in robots.txt; and the page's own words carry no dash and no "we".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const require = createRequire(import.meta.url);
const V = require("../r/r.js");
const fflate = require("../r/fflate.min.js");
const HTML = read("r/index.html");
const JS = read("r/r.js");
const FROZEN = read("tests/fixtures/viewer-v1-frozen.txt").trim();

const hashOf = (link) => link.slice(link.indexOf("#"));
// What the app does (docs/care-link-format-v1.md): JSON, raw deflate, base64url with no padding.
const encode = (obj, raw) => "#v1." + Buffer.from(fflate.deflateSync(new TextEncoder().encode(raw ?? JSON.stringify(obj)), { level: 9 })).toString("base64url");
const GOOD = { v: 1, date: "2026-12-20", tiles: [{ label: "Time in range", value: "71%" }], observations: [{ title: "Overnight lows", text: "Below 70 mg/dL on 4 nights." }], questions: [{ text: "Is this worth a closer look?" }] };

// ── a stub DOM that refuses markup ──────────────────────────────────────────────────────────────
function node(tag) {
  return { tag, className: "", children: [], attrs: {}, listeners: {}, _text: undefined,
    get firstChild() { return this.children[0] || null; },
    set textContent(v) { this._text = String(v); }, get textContent() { return this._text ?? this.children.map((c) => c.textContent).join(""); },
    set innerHTML(v) { throw new Error("innerHTML must never be set"); }, set outerHTML(v) { throw new Error("outerHTML must never be set"); },
    insertAdjacentHTML() { throw new Error("insertAdjacentHTML must never be used"); },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); return c; },
    focus() { this.focused = true; } };
}
const all = (n) => [n, ...n.children.flatMap(all)];
function page(hash, state = null) {
  const app = node("div"), created = [], calls = { replace: [], print: 0 };
  const doc = { createElement: (t) => { const n = node(t); created.push(n); return n; }, getElementById: (id) => (id === "app" ? app : null) };
  const win = { document: doc, location: { hash, pathname: "/r/", search: "" }, history: { state, replaceState: (...a) => calls.replace.push(a) }, print: () => { calls.print++; } };
  return { app, created, calls, win, res: V.boot(win) };
}

test("the frozen real v1 link opens (links already sent must never stop opening)", () => {
  const r = V.decodeFragment(hashOf(FROZEN));
  assert.ok(r.ok);
  assert.equal(r.report.date, "2026-12-20");
  assert.equal(r.report.tiles.length, 4);
  assert.equal(r.report.tiles[0].value, "71%");
  assert.equal(r.report.observations[0].title, "Overnight lows");
  assert.match(r.report.observations[0].text, /\n/, "a line break survives");
  assert.equal(r.report.questions.length, 2);
  assert.equal(r.report.sections[0].heading, "Monthly trend");
  assert.ok(FROZEN.startsWith("https://eatingglasses.com/r/#v1."), "the link shape the app builds");
});

test("a link built the way the app builds it round-trips (JSON, raw deflate, base64url, no padding)", () => {
  const h = encode(GOOD);
  assert.ok(!h.includes("="), "no padding");
  const r = V.decodeFragment(h);
  assert.ok(r.ok);
  assert.equal(r.report.name, undefined);
  assert.deepEqual(r.report.questions, [{ text: "Is this worth a closer look?" }]);
  assert.equal(V.decodeFragment(encode({ ...GOOD, name: "Sam" })).report.name, "Sam");
});

test("whitespace added by a mail program, a missing leading #, and unknown extra fields do not stop a link opening", () => {
  const h = encode({ ...GOOD, futureField: { a: 1 }, questions: [{ id: "q1", text: "Is this worth a closer look?", extra: true }] });
  const wrapped = h.replace(/(.{40})/g, "$1\r\n ");
  assert.ok(V.decodeFragment(wrapped).ok);
  assert.ok(V.decodeFragment(h.slice(1)).ok);
});

test("no fragment, or only a #: 'This link is incomplete', never blank", () => {
  for (const h of ["", "#", undefined, "#v1."]) {
    const r = V.decodeFragment(h);
    assert.deepEqual([r.ok, r.state], [false, "empty"], String(h));
  }
  const p = page("");
  assert.equal(p.app.children[0].children[0].textContent, "This link is incomplete");
  assert.match(p.app.textContent, /Ask for the PDF\./);
  assert.match(p.app.textContent, /This page has no summary in it\. Ask for the PDF\./);
  assert.equal(p.calls.replace.length, 0, "nothing to drop from the address bar");
});

test("a reload after viewing says the summary is closed and to open the link again", () => {
  const p = page("", { egOpened: true });
  assert.match(p.app.textContent, /This summary is closed/);
  assert.match(p.app.textContent, /Open the link again to see it\./);
});

test("wrong version: newer says 'needs a newer page'; v0, no version and a bare payload are 'could not be opened'", () => {
  assert.equal(V.decodeFragment("#v2." + hashOf(FROZEN).slice(4)).state, "newer");
  assert.equal(V.decodeFragment("#v17.AAAA").state, "newer");
  for (const h of ["#v0.AAAA", "#AAAA", "#hello", "#v.AAAA", "#v1AAAA"]) assert.equal(V.decodeFragment(h).state, "broken", h);
  assert.equal(V.decodeFragment(encode({ ...GOOD, v: 2 })).state, "broken", "payload that says v 2 under a v1 link is not trusted");
  assert.equal(V.decodeFragment(encode({ ...GOOD, v: "1" })).state, "broken");
});

test("a cut-off, altered or non-base64url link is 'could not be opened'", () => {
  const h = hashOf(FROZEN);
  assert.equal(V.decodeFragment(h.slice(0, Math.floor(h.length / 2))).state, "broken", "cut in half");
  assert.equal(V.decodeFragment(h.slice(0, -1) + "!").state, "broken", "bad character");
  assert.equal(V.decodeFragment(h + "=").state, "broken", "padding is not part of the format");
  assert.equal(V.decodeFragment("#v1.A").state, "broken", "length that no base64 has");
  const flipped = h.slice(0, 20) + (h[20] === "A" ? "B" : "A") + h.slice(21);
  assert.doesNotThrow(() => V.decodeFragment(flipped), "an altered link never throws");
  for (const raw of ["not json", "[]", "null", "42", ""]) assert.equal(V.decodeFragment(encode(null, raw)).state, "broken", JSON.stringify(raw));
  const badUtf8 = "#v1." + Buffer.from(fflate.deflateSync(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]))).toString("base64url");
  assert.equal(V.decodeFragment(badUtf8).state, "broken");
});

test("oversized: a long payload, and a small payload that opens to a huge one, are 'too large'", () => {
  assert.equal(V.decodeFragment("#v1." + "A".repeat(V.MAX_PAYLOAD_CHARS + 4)).state, "big");
  const bomb = "#v1." + Buffer.from(fflate.deflateSync(new Uint8Array(3 * 1024 * 1024), { level: 9 })).toString("base64url");
  assert.ok(bomb.length < V.MAX_PAYLOAD_CHARS, "the bomb fits under the payload limit, so only the opened-size guard stops it");
  assert.equal(V.decodeFragment(bomb).state, "big");
});

test("the strict shape: wrong types, too many items, too-long strings, a missing date and an empty report are all refused whole", () => {
  const bad = [
    { ...GOOD, date: "20 Dec 2026" }, { ...GOOD, date: undefined }, { ...GOOD, tiles: "x" }, { ...GOOD, tiles: [{ label: 1, value: "2" }] },
    { ...GOOD, tiles: Array.from({ length: 25 }, () => ({ label: "a", value: "b" })) },
    { ...GOOD, observations: [{ title: "t", text: "x".repeat(901) }] }, { ...GOOD, questions: [{ text: "x".repeat(401) }] },
    { ...GOOD, questions: [{ text: 5 }] }, { ...GOOD, name: "x".repeat(81) }, { ...GOOD, name: 7 }, { ...GOOD, sections: [{ heading: "h", rows: "r" }] },
    { v: 1, date: "2026-12-20", tiles: [], observations: [], questions: [] },
  ];
  bad.forEach((b, i) => assert.equal(V.decodeFragment(encode(b)).state, "broken", "case " + i));
  const at = (n) => V.decodeFragment(encode({ ...GOOD, observations: [{ title: "t", text: "x".repeat(n) }] })).ok;
  assert.ok(at(900) && !at(901), "the limit is exact");
});

test("control characters and reading-order reversers are removed from every string", () => {
  const r = V.decodeFragment(encode({ ...GOOD, observations: [{ title: "a\u202Eb\u0000c", text: "x\u2066y\u200Bz\r\nw" }] }));
  assert.equal(r.report.observations[0].title, "abc");
  assert.equal(r.report.observations[0].text, "xyz\nw");
});

test("a forged payload is drawn as TEXT: script, link, image and markup come out as the characters they are", () => {
  const evil = [`<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `<a href="https://evil.example/">tap</a>`, `javascript:alert(1)`, `&lt;b&gt;`];
  const rep = { v: 1, date: "2026-12-20", name: evil[0], tiles: [{ label: evil[1], value: evil[2], note: evil[3] }], observations: [{ title: evil[0], text: evil[1] }],
    questions: [{ text: evil[2] }], sections: [{ heading: evil[3], rows: [{ label: evil[4], text: evil[0] }] }] };
  const p = page(encode(rep));
  assert.ok(p.res.ok);
  const text = p.app.textContent;
  for (const e of evil) assert.ok(text.includes(e), "drawn as text: " + e);
  const tags = new Set(p.created.map((n) => n.tag));
  for (const banned of ["script", "a", "img", "iframe", "style", "link", "object", "embed", "form", "input", "svg"]) assert.ok(!tags.has(banned), "no <" + banned + "> is ever made");
  assert.ok(p.created.every((n) => !("href" in n.attrs) && !("src" in n.attrs) && !Object.keys(n.attrs).some((k) => /^on/.test(k))), "no href, src or handler attribute is ever set");
});

test("opening a link draws the banner, the date, the sections and a Print button, then drops the fragment from the address bar", () => {
  const p = page(hashOf(FROZEN));
  assert.ok(p.res.ok);
  assert.equal(p.app.children[0].textContent, "Care team summary");
  assert.ok(p.app.textContent.includes("Made on the patient's phone with Eating Glasses. Eating Glasses has not checked this summary and cannot confirm who sent it. It is observations only, not advice. It is a shorter summary than the full report."));
  assert.ok(p.app.textContent.includes("Summary made on 2026-12-20."));
  for (const h of ["Measures", "Observations", "Questions for the visit"]) assert.ok(p.app.textContent.includes(h), h);
  assert.ok(!p.app.textContent.includes("Patient:"), "no name unless the link carries one");
  assert.deepEqual(p.calls.replace, [[{ egOpened: true }, "", "/r/"]], "fragment removed, path kept");
  const btn = all(p.app).find((n) => n.tag === "button");
  assert.equal(btn.textContent, "Print this page");
  btn.listeners.click[0]();
  assert.equal(p.calls.print, 1);
  assert.ok(p.app.children[0].focused, "focus lands on the heading");
  assert.ok(page(encode({ ...GOOD, name: "Sam" })).app.textContent.includes("Patient: Sam."));
});

test("a broken link keeps its fragment (nothing was shown from it) and draws a plain state, never a blank page", () => {
  const p = page("#v1.AAAAAAAA");
  assert.ok(!p.res.ok);
  assert.match(p.app.textContent, /This link could not be opened/);
  assert.match(p.app.textContent, /Ask for the PDF\./);
  assert.equal(p.calls.replace.length, 0, "a link that did not open is left in the address bar");
});

// ── the shape of the page ──────────────────────────────────────────────────────────────────────
test("the page is noindex, sets its own policy in meta tags, sends no referrer, and loads only its own files", () => {
  assert.match(HTML, /<meta name="robots" content="[^"]*noindex/);
  assert.match(HTML, /<meta name="referrer" content="no-referrer" \/>/);
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(HTML)?.[1] ?? "";
  for (const d of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'"]) assert.ok(csp.includes(d), d);
  assert.ok(!/unsafe-inline|unsafe-eval|https?:/.test(csp), "no inline code, no eval, no other origin");
  assert.ok(!/<script(?![^>]*\bsrc=)/i.test(HTML), "no inline script");
  assert.ok(!/\son[a-z]+=/i.test(HTML), "no inline handler");
  assert.ok(!/<style/i.test(HTML), "no inline style block (style-src 'self')");
  const urls = [...HTML.matchAll(/\b(?:src|href)="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(urls.length > 5);
  for (const u of urls) assert.ok(u.startsWith("/") || u.startsWith("#"), "same-site only: " + u);
  assert.ok(!/<(img|iframe|link)[^>]*(https?:)?\/\/(?!eatingglasses\.com)/i.test(HTML));
  assert.ok(!/google|analytics|gtag|plausible|facebook|sentry|segment|mixpanel|hotjar|cdn\./i.test(HTML + JS), "no analytics or third party anywhere");
  for (const u of urls.filter((u) => /\.(js|css)\b/.test(u))) assert.ok(readFileSync(path.join(ROOT, u.split("?")[0].slice(1))), u + " exists");
  for (const f of ["site.css", "r/r.css"]) assert.ok(!/url\(\s*(?!["']?(?:data:|\/))/.test(read(f)) && !/@import/.test(read(f)), f + " loads nothing but this site's own files");
});

test("the viewer script has no way to make a request", () => {
  for (const banned of [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /\bimport\s*\(/, /new\s+Image\b/, /importScripts/, /\bWorker\b/, /localStorage|sessionStorage|document\.cookie|indexedDB/, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function/])
    assert.ok(!banned.test(JS), String(banned));
});

test("the vendored inflate library is the unmodified fflate 0.8.4 file", () => {
  const body = read("r/fflate.min.js").replace(/^\/\*![^\n]*\*\/\n/, "");
  assert.equal(createHash("sha256").update(readFileSync(path.join(ROOT, "r/fflate.min.js"))).digest("hex"), "c5a5c21fa3b7cf545603414beb2720d623704a05b09cbb8c9d0d84116496e952");
  assert.ok(body.startsWith("!function(f){"), "the library body follows one header comment");
  assert.match(read("r/fflate.LICENSE.txt"), /MIT License/);
});

test("/r/ is in no sitemap and no llms.txt, and robots.txt disallows it", () => {
  for (const f of ["sitemap.xml", "llms.txt"]) assert.ok(!/eatingglasses\.com\/r\b|\/r\//.test(read(f)), f + " must not list /r/");
  assert.match(read("robots.txt"), /User-agent: \*\nAllow: \/\nDisallow: \/r\/\n/);
});

test("every word the page itself writes: no em dash, no en dash, no 'we', the founder's three actors", () => {
  const words = [JSON.stringify(V.WORDS), HTML.replace(/<!--[\s\S]*?-->/g, "").replace(/<meta[^>]*>/g, "")].join("\n");
  assert.ok(!/[\u2013\u2014]/.test(words), "no em or en dash");
  assert.ok(!/\bwe\b|\bour\b|\bus\b/i.test(JSON.stringify(V.WORDS)), "no 'we'");
  assert.ok(!/\bfirst\b|\bnobody\b|guarantee|diagnos/i.test(JSON.stringify(V.WORDS)), "no first/nobody/promise/diagnosis words");
  assert.ok(!/[\u2013\u2014]/.test(read("r/r.css")));
});

test("a link wrapped by a mail program, with spaces as %20 and trailing punctuation, still opens", () => {
  const h = hashOf(FROZEN);
  assert.ok(V.decodeFragment(h.replace(/(.{40})/g, "$1%0A%20%20")).ok, "percent-encoded whitespace");
  assert.ok(V.decodeFragment(h.replace(/(.{40})/g, "$1%0d%09")).ok, "percent-encoded CR and tab");
  for (const tail of [".", ",", ")", ">", ").", "'"]) assert.ok(V.decodeFragment(h + tail).ok, "trailing " + tail);
});

test("the strip list covers direction marks, zero width characters and line separators, and the date must be a real date that is not far ahead", () => {
  const r = V.decodeFragment(encode({ ...GOOD, name: "a\u200Eb\u200Fc\u200Bd\u2060g\u061Ch\u2028i\u2029j\u200De" }));
  assert.equal(r.report.name, "abcdghij\u200De", "joiners stay: names and emoji need them");
  for (const date of ["2026-99-99", "2026-02-31", "2026-00-10", "2099-01-01"]) assert.equal(V.decodeFragment(encode({ ...GOOD, date })).state, "broken", date);
  assert.ok(V.decodeFragment(encode({ ...GOOD, date: "2026-02-28" })).ok);
});

test("no reader script: its own state, not the 'cut off' one, and the address bar keeps the link", () => {
  const real = V.decodeFragment;
  const src = JS.replace('require("./fflate.min.js")', "undefined");
  const m = { exports: {} };
  new Function("module", "require", "self", src)(m, require, undefined);
  const r = m.exports.decodeFragment(hashOf(FROZEN));
  assert.equal(r.state, "noreader");
  assert.equal(V.WORDS.states.noreader.body, "Reload and open the link again.");
  assert.ok(real);
});
