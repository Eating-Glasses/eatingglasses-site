// Tests for the care team summary viewer at eatingglasses.com/r/ (b1, S97): the logic of r/r.js and the shape of r/index.html.
//   node --test tests/viewer-page.test.mjs        (Node 18+; no dependencies, no network)
// The page script runs against a tiny stub DOM. The same page in a real DOM is held in viewer-page.dom.test.mjs (needs jsdom).
// HELD HERE: a real v1 link kept in the repo (tests/fixtures/viewer-v1-frozen.txt) opens FOREVER; every broken, cut, oversized, wrong-version or empty link says so in
// plain words and never draws a blank page or part of a report; a made-up payload (script tag, link, image) is drawn as TEXT only; the page makes no request and loads
// nothing from anywhere else; the page is noindex, off the sitemap and llms.txt, disallowed in robots.txt; and the page's own words carry no dash and no "we".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib"; // Node 22.2+
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const require = createRequire(import.meta.url);
const V = require("../r/r.js");
const fflate = require("../r/fflate.min.js");
const HTML = read("r/index.html");
const JS = read("r/r.js") ;
const SENTENCES = read("r/sentences.js");
const FROZEN = read("tests/fixtures/viewer-v1-frozen.txt").trim();

const TILE = { label: "Time in range", value: "71%" };
const hashOf = (link) => link.slice(link.indexOf("#"));
// What the app does (docs/care-link-format-v1.md): JSON, raw deflate, base64url with no padding.
const withCheck = (payload) => "#v1." + payload + "." + crc32(payload).toString(16).padStart(8, "0");
const encode = (obj, raw) => withCheck(Buffer.from(fflate.deflateSync(new TextEncoder().encode(raw ?? JSON.stringify(obj)), { level: 9 })).toString("base64url"));
// the app's own sentences (the page draws no others)
const LINE = "9 episodes >180 lasting >3 h.";
const Q = "Lows on ordinary nights with no trigger? Ask: \"what could be behind lows on nights with nothing unusual before them?\"";
const GOOD = { v: 1, date: "2026-12-20", tiles: [{ label: "Time in range", value: "71%" }], observations: [{ title: "Prolonged hyperglycemia", text: LINE }], questions: [{ text: Q }] };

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
  assert.equal(r.report.name, "Sam Sample");
  assert.equal(r.report.tiles.length, 8);
  assert.equal(r.report.tiles[0].label, "Date range");
  assert.equal(r.report.observations[0].title, "Nocturnal hypoglycemia");
  assert.match(r.report.observations.map((o) => o.text).join("\n"), /\n/, "a line break survives");
  assert.equal(r.report.questions.length, 4);
  assert.ok(FROZEN.startsWith("https://eatingglasses.com/r/#v1."), "the link shape the app builds");
});

test("a link built the way the app builds it round-trips (JSON, raw deflate, base64url, no padding)", () => {
  const h = encode(GOOD);
  assert.ok(!h.includes("="), "no padding");
  const r = V.decodeFragment(h);
  assert.ok(r.ok);
  assert.equal(r.report.name, undefined);
  assert.deepEqual(r.report.questions, [{ text: Q }]);
  assert.equal(V.decodeFragment(encode({ ...GOOD, name: "Sam" })).report.name, "Sam");
});

test("whitespace added by a mail program, a missing leading #, and unknown extra fields do not stop a link opening", () => {
  const h = encode({ ...GOOD, futureField: { a: 1 }, sections: [{ heading: "Anything", rows: [{ label: "a", text: "b" }] }], questions: [{ id: "q1", text: Q, extra: true }] });
  assert.equal(V.decodeFragment(h).report.sections, undefined, "a field the app does not send is ignored, never drawn");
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
  assert.equal(V.decodeFragment(flipped).state, "broken", "an altered link");
  for (const raw of ["not json", "[]", "null", "42", ""]) assert.equal(V.decodeFragment(encode(null, raw)).state, "broken", JSON.stringify(raw));
  const badUtf8 = withCheck(Buffer.from(fflate.deflateSync(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]))).toString("base64url"));
  assert.equal(V.decodeFragment(badUtf8).state, "broken");
});

test("oversized: a long payload, and a small payload that opens to a large one, are 'too large'", () => {
  assert.equal(V.decodeFragment("#v1." + "A".repeat(V.MAX_PAYLOAD_CHARS + 4)).state, "big");
  const packed = withCheck(Buffer.from(fflate.deflateSync(new Uint8Array(3 * 1024 * 1024), { level: 9 })).toString("base64url"));
  assert.ok(packed.length < V.MAX_PAYLOAD_CHARS, "under the payload limit, over the opened-size limit");
  assert.equal(V.decodeFragment(packed).state, "big");
});

test("the strict shape: wrong types, too many items, too-long strings, a missing date and an empty report are all refused whole", () => {
  const bad = [
    { ...GOOD, date: "20 Dec 2026" }, { ...GOOD, date: undefined }, { ...GOOD, tiles: "x" }, { ...GOOD, tiles: [{ label: 1, value: "2" }] },
    { ...GOOD, tiles: Array.from({ length: 25 }, () => TILE) },
    { ...GOOD, questions: [{ text: "x".repeat(401) }] }, { ...GOOD, questions: [{ text: 5 }] }, { ...GOOD, name: "x".repeat(81) }, { ...GOOD, name: 7 },
    { v: 1, date: "2026-12-20", tiles: [], observations: [], questions: [] },
    { v: 1, date: "2026-12-20", sections: [{ heading: "h", rows: [] }] },
  ];
  bad.forEach((b, i) => assert.equal(V.decodeFragment(encode(b)).state, "broken", "case " + i));
  const fit = Math.floor(901 / (LINE.length + 1));
  const at = (n) => V.decodeFragment(encode({ ...GOOD, observations: [{ title: "Prolonged hyperglycemia", text: Array(n).fill(LINE).join("\n") }] })).ok;
  assert.ok(at(fit) && !at(fit + 1), "the 900 character limit on a text holds");
});

test("control characters and reading-order reversers are removed from every string", () => {
  const r = V.decodeFragment(encode({ ...GOOD, observations: [{ title: "Prolonged\u202E hyper\u0000glycemia", text: "9 episodes >180\u2066 lasting\u200B >3 h.\r\n" + LINE }] }));
  assert.equal(r.report.observations[0].title, "Prolonged hyperglycemia");
  assert.equal(r.report.observations[0].text, LINE + "\n" + LINE);
});

test("a made-up payload (script, link, image, markup) in any field is refused whole, and nothing of it is drawn", () => {
  const evil = [`<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `<a href="https://evil.example/">tap</a>`, `javascript:alert(1)`, `&lt;b&gt;`];
  for (const e of evil) {
    const madeUp = [{ ...GOOD, name: e }, { ...GOOD, tiles: [{ ...TILE, label: e }] }, { ...GOOD, tiles: [{ ...TILE, value: e }] }, { ...GOOD, tiles: [{ ...TILE, note: e }] },
      { ...GOOD, observations: [{ title: e, text: LINE }] }, { ...GOOD, observations: [{ title: "Prolonged hyperglycemia", text: e }] }, { ...GOOD, questions: [{ text: e }] }];
    madeUp.forEach((f, i) => {
      const p = page(encode(f));
      assert.equal(p.res.state, "broken", "field " + i + ": " + e);
      assert.ok(!p.app.textContent.includes(e), "not drawn: " + e);
    });
  }
  const p = page(hashOf(FROZEN));
  const tags = new Set(p.created.map((n) => n.tag));
  for (const banned of ["script", "a", "img", "iframe", "style", "link", "object", "embed", "form", "input", "svg"]) assert.ok(!tags.has(banned), "no <" + banned + "> is ever made");
  assert.ok(p.created.every((n) => !("href" in n.attrs) && !("src" in n.attrs) && !Object.keys(n.attrs).some((k) => /^on/.test(k))), "no href, src or handler attribute is ever set");
});

// ── the page draws only what the app writes ────
test("a link with any text the app does not write is not opened: a tile, a name, a heading, one extra line, another observation's line", () => {
  const dose = "Take 6 units of insulin tonight.";
  const bad = {
    tile: { ...GOOD, tiles: [{ label: "Recommended dose", value: "6 units" }] },
    note: { ...GOOD, tiles: [{ ...TILE, note: dose }] },
    oneLine: { ...GOOD, observations: [{ title: "Prolonged hyperglycemia", text: LINE + "\n" + dose }] },
    tail: { ...GOOD, observations: [{ title: "Prolonged hyperglycemia", text: LINE + " " + dose }] },
    wrongHeading: { ...GOOD, observations: [{ title: "Evening highs", text: LINE }] },
    title: { ...GOOD, observations: [{ title: "Eating Glasses dose advice", text: LINE }] },
    proto: { ...GOOD, observations: [{ title: "__proto__", text: LINE }] },
    protoTile: { ...GOOD, tiles: [{ label: "constructor", value: "1" }] },
    question: { ...GOOD, questions: [{ text: "Should the evening dose go up by 2 units?" }] },
    blankLines: { ...GOOD, observations: [{ title: "Prolonged hyperglycemia", text: LINE + "\n\n\n" + LINE }] },
  };
  for (const [k, v] of Object.entries(bad)) assert.equal(V.decodeFragment(encode(v)).state, "broken", k);
  for (const name of ["Take 6 units tonight", "Verified by Eating Glasses", "EATING-GLASSES", "A: your dose is 6", "call 555 0100", "evil.example/x", "Sam\nTake insulin"]) assert.equal(V.decodeFragment(encode({ ...GOOD, name })).state, "broken", JSON.stringify(name));
  for (const name of ["Alex Doe", "Mary-Jane O'Neil", "Jos\u00e9 (Pepe) N\u00fa\u00f1ez, Jr.", "\u0645\u062d\u0645\u062f", "\u674e\u96f7"]) assert.equal(V.decodeFragment(encode({ ...GOOD, name })).report?.name, name);
  assert.equal(V.decodeFragment(encode({ ...GOOD, name: "Z" + "\u0301".repeat(60) + "o" })).report.name, "Z" + "\u0301".repeat(4) + "o", "at most 4 stacked marks are kept on a letter");
});

test("a huge fragment is turned away by length before any pattern runs over it", () => {
  const t = Date.now();
  assert.equal(V.decodeFragment("#v1." + "A".repeat(400000) + "!").state, "big");
  assert.ok(Date.now() - t < 1000);
});

test("inside another page the summary is not drawn", () => {
  const app = node("div");
  const doc = { createElement: node, getElementById: () => app };
  const win = { document: doc, location: { hash: hashOf(FROZEN), pathname: "/r/", search: "" }, history: { state: null, replaceState: () => {} }, print() {} };
  win.top = {};
  assert.equal(V.boot(win).state, "framed");
  assert.match(app.textContent, /Open this link on its own/);
  assert.doesNotMatch(app.textContent, /Sam Sample|Measures/);
  win.top = win;
  assert.ok(V.boot(win).ok, "opened on its own it draws");
});

test("the warning stays at the top of the screen, and long words cannot push the page sideways", () => {
  const p = page(hashOf(FROZEN));
  const strip = p.app.children[1];
  assert.deepEqual([strip.className, strip.textContent], ["r-strip", "Not checked by Eating Glasses"]);
  const css = read("r/r.css");
  assert.match(css, /\.r-strip\{[^}]*position:sticky; top:0/);
  assert.match(css, /#app\{ overflow-wrap:anywhere; \}/);
  assert.match(HTML, /<meta name="format-detection" content="telephone=no, date=no, address=no, email=no" \/>/);
});

test("opening a link draws the banner, the date, the sections and a Print button, then drops the fragment from the address bar", () => {
  const p = page(hashOf(FROZEN));
  assert.ok(p.res.ok);
  assert.equal(p.app.children[0].textContent, "Care team summary");
  assert.ok(p.app.textContent.includes("This page shows what is inside the link. Eating Glasses has not checked it and cannot confirm who made it or who sent it. A summary from Eating Glasses holds observations only, never advice and never a dose. It is a shorter summary than the full report."));
  assert.ok(p.app.textContent.includes("Summary made on 2026-12-20."));
  for (const h of ["Measures", "Observations", "Questions for the visit"]) assert.ok(p.app.textContent.includes(h), h);
  assert.ok(p.app.textContent.includes("Patient: \u201CSam Sample\u201D"), "the name on its own line, in quotes");
  assert.ok(!page(encode(GOOD)).app.textContent.includes("Patient:"), "no name unless the link carries one");
  assert.deepEqual(p.calls.replace, [[{ egOpened: true }, "", "/r/"]], "fragment removed, path kept");
  const btn = all(p.app).find((n) => n.tag === "button");
  assert.equal(btn.textContent, "Print this page");
  btn.listeners.click[0]();
  assert.equal(p.calls.print, 1);
  assert.ok(p.app.children[0].focused, "focus lands on the heading");
  assert.ok(page(encode({ ...GOOD, name: "Sam" })).app.textContent.includes("Patient: \u201CSam\u201D"));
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
  assert.ok(!/google|analytics|gtag|plausible|facebook|sentry|segment|mixpanel|hotjar|cdn\./i.test(HTML + JS + SENTENCES), "no analytics or third party anywhere");
  for (const u of urls.filter((u) => /\.(js|css)\b/.test(u))) assert.ok(readFileSync(path.join(ROOT, u.split("?")[0].slice(1))), u + " exists");
  for (const f of ["site.css", "r/r.css"]) assert.ok(!/url\(\s*(?!["']?(?:data:|\/))/.test(read(f)) && !/@import/.test(read(f)), f + " loads nothing but this site's own files");
});

test("the viewer script has no way to make a request", () => {
  for (const banned of [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /\bimport\s*\(/, /new\s+Image\b/, /importScripts/, /\bWorker\b/, /localStorage|sessionStorage|document\.cookie|indexedDB/, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function/])
    assert.ok(!banned.test(JS) && !banned.test(SENTENCES), String(banned));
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

test("every word the page itself writes: no em dash, no en dash, no 'we', the three actors", () => {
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
  assert.equal(r.report.name, "abcdghij\u200De", "joiners stay: names need them");
  for (const date of ["2026-99-99", "2026-02-31", "2026-00-10", "2099-01-01"]) assert.equal(V.decodeFragment(encode({ ...GOOD, date })).state, "broken", date);
  assert.ok(V.decodeFragment(encode({ ...GOOD, date: "2026-02-28" })).ok);
});

test("no reader script: its own state, not the 'cut off' one, and the address bar keeps the link", () => {
  const real = V.decodeFragment;
  const src = JS.replace('require("./fflate.min.js"), require("./sentences.js")', "undefined, {}");
  const m = { exports: {} };
  new Function("module", "require", "self", src)(m, require, undefined);
  const r = m.exports.decodeFragment(hashOf(FROZEN));
  assert.equal(r.state, "noreader");
  assert.equal(V.WORDS.states.noreader.body, "Reload and open the link again.");
  assert.ok(real);
});

// ── the check value ─────────────────────────────────────────────────────────────────────────────
test("every one-character change to the frozen link is refused: none opens, so none shows a different number", () => {
  const h = hashOf(FROZEN);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.";
  const good = JSON.stringify(V.decodeFragment(h).report);
  let tried = 0;
  for (let i = 4; i < h.length; i++) {
    for (const c of alphabet) {
      if (c === h[i]) continue;
      tried++;
      const r = V.decodeFragment(h.slice(0, i) + c + h.slice(i + 1));
      if (r.ok) assert.equal(JSON.stringify(r.report), good, "position " + i + " " + c); // punctuation after a link is dropped, never read
      assert.ok(!r.ok, "position " + i + " " + c);
    }
  }
  assert.ok(tried > 100000, tried + " changes tried");
  assert.equal(V.decodeFragment(h.slice(0, h.lastIndexOf("."))).state, "broken", "no check value");
  assert.equal(V.checkValue("123456789"), "cbf43926", "CRC-32's published check value");
});

// ── the list: nothing removed, nothing that reads as an instruction ─────────────────────────────
const LIST = require("../r/sentences.js");
const canon = (v) => (Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v));
// the app repo pins the same hash of its copy; the number is the ?v= the page loads the list with, so a changed list is never served under an old number
const PIN = { v: 4, sha256: "c2cb0f5908ec01d1d1902c45bec768a99e1e7576e1292a8a2a98e302ace7a5fd" };

test("the list is the one both sides pinned, loaded under its own version number", () => {
  assert.equal(createHash("sha256").update(canon(LIST)).digest("hex"), PIN.sha256, "the list changed: raise ?v= in r/index.html, pin both here, and pin the same hash in the app");
  assert.ok(HTML.includes('<script src="/r/sentences.js?v=' + PIN.v + '"></script>'));
});

test("no entry is ever removed or narrowed: the frozen list stays a subset", () => {
  const frozen = JSON.parse(read("tests/fixtures/viewer-sentences-frozen.json"));
  for (const [title, a] of Object.entries(frozen.observations)) {
    const now = LIST.observations[title];
    assert.ok(now, title);
    for (const line of [...a.lines, a.finding].filter(Boolean)) assert.ok([...now.lines, now.finding].includes(line), title + ": " + line);
  }
  for (const [label, a] of Object.entries(frozen.tiles)) {
    assert.equal(LIST.tiles[label]?.value, a.value, label);
    for (const note of a.notes) assert.ok(LIST.tiles[label].notes.includes(note), label + ": " + note);
  }
  for (const q of frozen.questions) assert.ok(LIST.questions.includes(q), q);
});

test("a link draws the morning sections: beside another section, on their own, and as an older link worded them", () => {
  const NEW_RISE = "Mean glucose ~60 mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, with the last 30 min of the 2 h no more than 10 mg/dL under the first 30, on ~60% of mornings (pronounced). Wake-anchored windows, not fixed clock hours.";
  const NEW_FINDING = "In two insulin-pump trials (33 people with type 1, dawn defined by a rise in overnight insulin requirement, not by glucose), 52% met that definition (Ostrovski 2020, PMID 31630987). Eating Glasses counts a morning as risen when its wake-window mean exceeds its preceding-window mean by more than 10 mg/dL and the last 30 min of the wake window are not more than 10 mg/dL under the first 30 min. It surfaces this pattern only when that holds on at least 30% of the mornings read, on more of them than were up around the wake time and coming down by the end of that window, with a mean rise of at least 15 mg/dL that continues past the wake time: its own deliberately conservative detection floor for observation, not a cited clinical threshold.";
  const DOWN = "On ~60% of mornings, glucose was already up at the wake time and coming down over the next 2 h: the 30 min around the wake time averaged ~22 mg/dL higher than the 2 h ending 1 h before it, and the last 30 min of the 2 h were more than 10 mg/dL under the first 30. Wake-anchored windows, not fixed clock hours.";
  const OLD_RISE = "Mean glucose ~42 mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, on ~80% of mornings. Wake-anchored windows, not fixed clock hours.";
  const rise = { title: "Morning rise around waking", text: NEW_RISE };
  const cases = [
    [...GOOD.observations, rise],
    [rise],
    [{ title: "Already up by morning, then comes down", text: DOWN }],
    [{ title: rise.title, text: NEW_FINDING }],
    [{ title: "Morning rise around waking", text: OLD_RISE + "\n" + LIST.observations["Morning rise around waking"].finding }],
  ];
  for (const observations of cases) {
    const p = page(hashOf(encode({ ...GOOD, observations })));
    assert.ok(p.res.ok, observations.map((o) => o.title).join(", "));
    const drawn = p.app.textContent;
    for (const o of observations) for (const line of [o.title, ...o.text.split("\n")]) assert.ok(drawn.includes(line), line);
  }
  assert.ok(!V.decodeFragment(hashOf(encode({ ...GOOD, observations: [{ title: rise.title, text: "Mornings look fine." }] }))).ok, "a sentence the app did not write is refused");
});

test("no entry in the list holds a dose, unit or instruction word outside a few named phrases", () => {
  const ALLOWED = ["insulin-pump", "insulin requirement", "insulin-dependent", "insulin correction", "pauses insulin", "patient-set", "does not exclude a raised index", "lowered the post-meal rise"];
  const WORDS = /\b(?:units?|dos(?:e[sd]?|age|ing)|bolus\w*|basal|insulin|inject\w*|take|takes|taking|increase|decrease|reduce|raise|lower|adjust|change|eat|skip|stop|start|add|give|should|must|try|consider|tonight|bedtime)\b/i;
  const all = [];
  for (const [title, a] of Object.entries(LIST.observations)) all.push(title, ...a.lines, a.finding || "");
  for (const [label, t] of Object.entries(LIST.tiles)) all.push(label, t.value, ...t.notes);
  all.push(...LIST.questions);
  assert.ok(all.length > 50, "PRECONDITION: the list is read");
  for (const entry of all) assert.doesNotMatch(ALLOWED.reduce((s, p) => s.split(p).join(" "), entry), WORDS, entry);
});

test("a number slot takes a number and nothing else", () => {
  const obs = (text) => V.decodeFragment(encode({ ...GOOD, observations: [{ title: "Prolonged hyperglycemia", text }] })).ok;
  assert.ok(obs("12 episodes >180 lasting >3 h."));
  for (const n of ["Take six", "9 units and 9", "", "1e9", "nine", "12345678"]) assert.ok(!obs(n + " episodes >180 lasting >3 h."), JSON.stringify(n));
  for (const value of ["six units%", "take 6%", "%"]) assert.equal(V.decodeFragment(encode({ ...GOOD, tiles: [{ label: "Time in range", value }] })).state, "broken", value);
});

test("the name rule refuses each dose and checked word, spelled out, joined or in wide letters, and keeps real names", () => {
  const name = (n) => V.decodeFragment(encode({ ...GOOD, name: n })).ok;
  for (const w of ["insulin", "humalog", "novolog", "lispro", "aspart", "glargine", "degludec", "detemir", "lantus", "basaglar", "tresiba", "toujeo", "levemir", "fiasp", "lyumjev", "humulin", "novolin", "unit", "units", "dose", "dosed", "dosage", "dosing", "bolus", "boluses", "basal", "inject", "injecting", "tonight", "bedtime", "verified", "confirmed", "approved", "checked", "Eating Glasses"]) {
    for (const n of ["Sam " + w, "Sam " + w.toUpperCase(), "Sam " + [...w.replace(/ /g, "")].join("."), "Sam " + [...w.replace(/ /g, "")].join(" "), "Sam " + w.slice(0, 2) + "\u200D" + w.slice(2)]) assert.ok(!name(n), JSON.stringify(n));
  }
  for (const n of ["20", "\u0662\u0660", "Ins\u0443lin", "\u0422ake", "ins\u3164ulin", "un\u0301\u05D5\u0301ts", "\u3164", "\uff29\uff4e\uff53\uff55\uff4c\uff49\uff4e"]) assert.ok(!name(n), JSON.stringify(n));
  for (const n of ["\u4f50\u3005\u6728", "O\u0060Brien", "Smith\u2013Jones", "Ann & Bob Lee", "J. R. Smith", "\u0418\u0432\u0430\u043d", "Unitas Meyer", "Fiaspa Lantusi", "Aspartin Reed"]) assert.ok(name(n), n);
});

// ── the warning stays: on screen, on paper, and on every width ──────────────────────────────────
const CSS = read("r/r.css") + read("site.css");
const rules = [...CSS.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

test("nothing hides the strip, at any width or in print", () => {
  const strip = rules.filter((r) => /\.r-strip\b/.test(r.sel));
  assert.ok(strip.length >= 2, "PRECONDITION: the screen rule and the print rule");
  for (const r of strip) assert.doesNotMatch(r.body, /display:\s*none|visibility:\s*hidden|opacity:\s*0|height:\s*0|font-size:\s*0|left:\s*-\d|color:\s*transparent/, r.sel);
  assert.doesNotMatch(read("r/r.js"), /r-strip[^\n]*(?:hidden|display)/);
});

test("nothing around the strip clips or scrolls, which would stop it staying at the top", () => {
  const around = /(?:^|[\s,>])(?:html|body|main|#main|#app|\.panel|\.fb-field|\.wrap|\.narrow|\.band-or|\.on-or)(?![\w-])[^,]*(?:,|$)/;
  for (const r of rules) if (around.test(r.sel)) assert.doesNotMatch(r.body, /overflow(?:-x|-y)?:\s*(?:hidden|auto|scroll)/, r.sel);
});

test("in print the strip repeats at the top of every page", () => {
  const print = read("r/r.css").slice(read("r/r.css").indexOf("@media print"));
  assert.match(print, /#app\{ display:table;/);
  assert.match(print, /\.r-strip\{ display:table-header-group; break-inside:avoid;/);
});

test("with JavaScript off, the opening line is not shown above the line that says it needs JavaScript", () => {
  assert.match(HTML, /<p class="fb-loading r-wait">Opening the summary\.<\/p>/);
  assert.match(HTML, /<noscript><link rel="stylesheet" href="\/r\/noscript\.css" \/>/);
  assert.match(read("r/noscript.css"), /\.r-wait\{ display:none; \}/);
});

test("if the viewer itself never arrives, the opening line is followed after a while by the line that says so", () => {
  const said = V.WORDS.states.noreader.title + ". " + V.WORDS.states.noreader.body;
  assert.ok(HTML.includes('<div id="app"><p class="fb-loading r-wait">Opening the summary.</p><p class="fb-loading r-late">' + said + "</p></div>"), "inside #app, so drawing clears it");
  const css = read("r/r.css");
  assert.match(css, /\.r-late\{ visibility:hidden; animation:r-late 0s 10s forwards !important; \}/, "!important: site.css turns animations off under reduced motion");
  assert.match(css, /@keyframes r-late\{ to\{ visibility:visible; \} \}/);
  assert.match(read("r/noscript.css"), /\.r-late\{ display:none; \}/);
});

test("the page loads the reader, the list and then the viewer", () => {
  assert.deepEqual([...HTML.matchAll(/<script src="\/r\/([^"?]+)/g)].map((m) => m[1]), ["fflate.min.js", "sentences.js", "r.js"]);
});

// ── the name line: letters, spacing and marks ───────────────────────────────────────────────────
const drawnName = (name) => V.decodeFragment(encode({ ...GOOD, name })).report?.name;

test("name rule: a Latin letter outside a to z counts as any letter of a checked word, and i and l count as each other", () => {
  const letters = [];
  for (let c = 0x80; c < 0x20000; c++) { const s = String.fromCodePoint(c); if (/\p{Script=Latin}/u.test(s) && /\p{L}/u.test(s)) letters.push(s); }
  const through = [];
  for (const word of ["insulin", "units", "dose", "bolus", "basal", "bedtime", "confirmed", "injector"]) {
    for (let i = 0; i < word.length; i++) {
      for (const c of letters) {
        const plain = c.normalize("NFKD").replace(/\p{M}/gu, "");
        if (/^[a-z]+$/i.test(plain) && plain.toLowerCase() !== word[i]) continue; // that is another plain word
        const n = "Sam " + word.slice(0, i) + c + word.slice(i + 1);
        if (!V.nameRefused(n)) through.push(n);
      }
    }
  }
  assert.ok(letters.length > 1000, "PRECONDITION: the letters were listed");
  assert.deepEqual([through.length, through.slice(0, 5)], [0, []]);
  for (const n of ["unlt", "lnsulin", "Eating GIasses"]) assert.equal(drawnName(n), undefined, n);
});

test("name rule: punctuation inside a checked word does not split it", () => {
  for (const n of ["in-sulin", "un'its", "do.se", "bo\u00B7lus", "ba\u00B4sal", "un\u02C8its", "Eat-ing Glas'ses"]) assert.equal(drawnName(n), undefined, JSON.stringify(n));
});

test("name rule: letters of another alphabet are not mixed with Latin ones", () => {
  for (const n of ["Sam \u03A9", "Sam \u0416", "Sam \u0540", "Sam \u13A0", "Ann\u2C92", "Ann\u144C", "Ann\u2D4F", "\uA4F4\uA4E0\uA4F2\uA4D4"]) assert.equal(drawnName(n), undefined, JSON.stringify(n));
});

test("name rule: real names are drawn, with every kind of space and the marks names are written with", () => {
  // [as the link carries it, as the page draws it]
  const spaced = [["\u5C71\u7530\u3000\u592A\u90CE", "\u5C71\u7530 \u592A\u90CE"], ["Marie\u00A0Dupont", "Marie Dupont"], ["Marie\u202FDupont", "Marie Dupont"]];
  for (const [given, shown] of spaced) assert.equal(drawnName(given), shown, JSON.stringify(given));
  const plain = ["\u05D1\u05DF\u05BE\u05D2\u05D5\u05E8\u05D9\u05D5\u05DF", "\u0F56\u0F66\u0F9F\u0F53\u0F0B\u0F60\u0F5B\u0F72\u0F53", "\u738B\u2027\u5C0F\u660E", "\u30B8\u30E3\u30F3\u30A0\u30DD\u30FC\u30EB", "\u5C71\u7530\uFF08\u592A\u90CE\uFF09",
    "I\u015F\u0131l Y\u0131ld\u0131z", "K\u0131l\u0131\u00E7", "\u018Fliyev", "K\u0254fi", "\u0190si", "\u0141ukasz W\u0142odarczyk", "S\u00F8ren Kj\u00E6r", "\u00DE\u00F3r\u00F0ur", "Wei\u00DF", "\u00D8yvind \u00D8deg\u00E5rd", "\u0110\u1EB7ng", "Bj\u00F8rn", "\u0181ala",
    "Basil Dow", "Rose Lind", "Bill Till", "Dosil Ruiz", "Lise Holm", "\u674E\u96F7 (Ray Li)", "\u1403\u14C4\u1483 (Inuk)", "Mary-Jane O'Neil"];
  for (const n of plain) assert.equal(drawnName(n), n, JSON.stringify(n));
});

test("name rule: inside one word, a Latin letter does not touch a letter of another alphabet, whichever alphabet it is", () => {
  const through = new Set();
  let tried = 0;
  for (let c = 0x80; c < 0x20000; c++) {
    const s = String.fromCodePoint(c);
    if (!/\p{L}/u.test(s)) continue;
    const plain = s.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "");
    for (const w of ["insulin", "units", "dose", "glasses"]) {
      for (const i of [1, 2]) {
        if (/^[a-z]+$/i.test(plain) && plain.toLowerCase() !== w[i]) continue; // that is another plain word
        tried++;
        if (!V.nameRefused((w === "glasses" ? "Eating " : "Sam ") + w.slice(0, i) + s + w.slice(i + 1))) through.add(s);
      }
    }
  }
  assert.ok(tried > 500000, "PRECONDITION: the letters were tried");
  // what is left reads, once folded, as a space or as an accent, tone or length mark that every alphabet shares
  const other = [...through].filter((s) => !/^(?:\s|(?=\p{Lm})[\p{Script=Common}\p{Script=Inherited}])*$/u.test(s.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "")));
  assert.deepEqual([other.length, other.slice(0, 5).map((s) => s.codePointAt(0).toString(16))], [0, []]);
});

test("name rule: a mark from another alphabet does not stand between Latin letters", () => {
  const through = [];
  let tried = 0;
  for (let c = 0x300; c < 0x20000; c++) {
    const s = String.fromCodePoint(c);
    if (!/\p{M}/u.test(s) || /[\p{Script=Latin}\p{Script=Inherited}]/u.test(s)) continue;
    tried++;
    for (const n of ["Sam un" + s + "ts", "Sam un" + s + "its", "Sam un\u0301" + s + "its"]) if (!V.nameRefused(n)) { through.push(c.toString(16)); break; }
  }
  assert.ok(tried > 1000, "PRECONDITION: the marks were tried");
  assert.deepEqual([through.length, through.slice(0, 5)], [0, []]);
});

test("name rule: another alphabet's letter is found through punctuation inside a word", () => {
  for (const n of ["un'\u05D5'ts", "d.\u05D5.se", "\u05D5-nsulin", "bo-\u3163-us", "Sam\u05D5", "\u05D5Sam"]) assert.equal(drawnName(n), undefined, JSON.stringify(n));
});

test("name rule: two alphabets side by side with a space, a bracket or a comma between them are drawn", () => {
  for (const n of ["\u674E\u96F7(Ray Li)", "\uAE40\uBBFC\uC900(Minjun Kim)", "\u5C71\u7530\uFF08Taro\uFF09", "\u9673\u5927\u6587 David", "\u674E\u96F7,Ray", "\u30B8\u30E7\u30F3\u30FBSmith"]) assert.equal(drawnName(n), n, JSON.stringify(n));
});

// ── the warning strip can be read ───────────────────────────────────────────────────────────────
test("the strip is white on dark, above the page, and sticky at every screen width", () => {
  const screen = read("r/r.css").slice(0, read("r/r.css").indexOf("@media print"));
  const strips = [...screen.matchAll(/\.r-strip\{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(strips.length, 1, "one screen rule, none that changes it at some width");
  for (const d of [/position:sticky; top:0;/, /z-index:2;/, /background:var\(--ink\);/, /color:#fff;/]) assert.match(strips[0], d);
  assert.match(read("site.css"), /--ink:\s*#(?!fff)/i, "the strip's ground is not white");
});

// ── paper ──────────────────────────────────────────────────────────────────────────────────────
test("in print the card's frames are off and a heading stays with what follows it", () => {
  const print = read("r/r.css").slice(read("r/r.css").indexOf("@media print"));
  assert.match(print, /\.panel\{[^}]*border:0;/);
  assert.match(print, /\.band-or > \.wrap\{ border:0 !important; border-radius:0; padding:0 !important; \}/);
  assert.match(print, /\.r-h2, \.r-h3\{ break-after:avoid; \}/);
});

// ── what mail and chat programs put after a link ───────────────────────────────────────────────
test("marks added after a link are dropped, typed or percent-encoded", () => {
  const h = hashOf(FROZEN);
  for (const tail of ["!", "?", "*", "}", "\u2026", "\u201D", "\u2019", "\u00BB", "%22", "%3E", "%29", "%E2%80%A6", "%E2%80%9D", "!).", "_", "~", "_."]) assert.ok(V.decodeFragment(h + tail).ok, "trailing " + tail);
});

test("a long run of punctuation is answered at once", () => {
  const t = Date.now();
  assert.equal(V.decodeFragment("#v1." + ")".repeat(59990) + "A").state, "big");
  assert.equal(V.decodeFragment("#v1." + "%29".repeat(19990) + "A").state, "big");
  assert.ok(Date.now() - t < 1000, Date.now() - t + " ms");
});
