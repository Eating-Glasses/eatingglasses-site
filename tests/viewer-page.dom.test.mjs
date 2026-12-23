// DOM tests for the care team summary viewer at eatingglasses.com/r/ (b1, S97): the real page, the real r.js and the real fflate in a real DOM (jsdom)
//
//   npm i --no-save --ignore-scripts --prefix <dir> jsdom        (the prefix needs its own package.json)
//   JSDOM_DIR=<dir> node --test tests/viewer-page.dom.test.mjs
// Without JSDOM_DIR (or an installed jsdom) every test here is SKIPPED with "NO VERDICT": it never reports a pass it did not earn. The same logic runs without a DOM in
// viewer-page.test.mjs, which always runs.
//
// WHAT RUNS. r/index.html and its two scripts, in a jsdom window at https://eatingglasses.com/r/#v1.<payload>, with every network door replaced by a SPY.
// HELD HERE: the page makes ZERO requests for a link; the fragment is gone from the address bar afterwards; a made-up payload adds no script, link or image to the page;
// a reload says to open the link again; Print calls the browser's print.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { crc32 } from "node:zlib";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const HTML = read("r/index.html"), FFLATE = read("r/fflate.min.js"), JS = read("r/r.js"), SENTENCES = read("r/sentences.js");
const FROZEN = read("tests/fixtures/viewer-v1-frozen.txt").trim();
const HEADING = "Nocturnal hypoglycemia";
const QUESTION = "Lows on ordinary nights with no trigger? Ask: \"what could be behind lows on nights with nothing unusual before them?\"";
const fflate = createRequire(import.meta.url)("../r/fflate.min.js");

let JSDOM = null;
try {
  const base = process.env.JSDOM_DIR ? path.join(path.resolve(process.env.JSDOM_DIR), "noop.js") : import.meta.url;
  const mod = await import(pathToFileURL(createRequire(base).resolve("jsdom")).href);
  JSDOM = mod.JSDOM ?? mod.default?.JSDOM ?? null;
} catch { /* every test below is skipped, loudly */ }
const skip = JSDOM ? false : "NO VERDICT: jsdom is not installed (see the install line at the top of this file)";

const encode = (obj) => { const p = Buffer.from(fflate.deflateSync(new TextEncoder().encode(JSON.stringify(obj)), { level: 9 })).toString("base64url"); return "#v1." + p + "." + crc32(p).toString(16).padStart(8, "0"); };

function open(hash, state) {
  const html = HTML.replace(/<script[\s\S]*?<\/script>/g, "");
  const dom = new JSDOM(html, { url: "https://eatingglasses.com/r/" + hash, runScripts: "outside-only" });
  const win = dom.window, spy = { requests: [], prints: 0 };
  const door = (name) => () => { spy.requests.push(name); throw new Error("a request was made: " + name); };
  win.fetch = door("fetch"); win.XMLHttpRequest = function () { door("xhr")(); }; win.WebSocket = function () { door("websocket")(); };
  win.EventSource = function () { door("eventsource")(); }; win.Image = function () { door("image")(); };
  Object.defineProperty(win.navigator, "sendBeacon", { value: door("beacon"), configurable: true });
  win.print = () => { spy.prints++; };
  if (state) win.history.replaceState(state, "");
  const scriptsBefore = win.document.querySelectorAll("script").length;
  // the scripts the page itself names, in its order: the last one boots itself, as on the page
  for (const m of HTML.matchAll(/<script src="\/([^"?]+)/g)) win.eval(read(m[1]));
  return { win, doc: win.document, spy, app: win.document.getElementById("app"), scriptsBefore };
}

test("a real v1 link opens in a real page, makes ZERO requests, and the fragment leaves the address bar", { skip }, () => {
  const p = open(FROZEN.slice(FROZEN.indexOf("#")));
  assert.equal(p.app.querySelector("h1").textContent, "Care team summary");
  assert.match(p.app.textContent, new RegExp(HEADING));
  assert.ok(p.app.textContent.includes(QUESTION));
  assert.deepEqual(p.spy.requests, []);
  assert.equal(p.win.location.hash, "", "no # left in the address");
  assert.equal(p.win.location.href, "https://eatingglasses.com/r/");
  assert.equal(p.win.history.state.egOpened, true);
  assert.equal(p.doc.activeElement, p.app.querySelector("h1"), "focus on the heading");
});

test("a page that drew something no longer holds the late line", { skip }, () => {
  for (const h of [FROZEN.slice(FROZEN.indexOf("#")), "", "#v1.x"]) assert.equal(open(h).app.querySelector(".r-late"), null, JSON.stringify(h.slice(0, 8)));
});

test("Print calls the browser's print, and print hides the header, the footer and the button", { skip }, () => {
  const p = open(FROZEN.slice(FROZEN.indexOf("#")));
  p.app.querySelector("button").click();
  assert.equal(p.spy.prints, 1);
  assert.match(read("r/r.css"), /@media print\{[^}]*\.eg-head[^}]*\.r-noprint[^}]*display:none/);
});

test("a made-up payload adds no script, link, image or frame to the page, and none of its words are drawn", { skip }, () => {
  const bad = `<img src=x onerror=pwned()><script>pwned()</script><a href=//e>x</a>`;
  const p = open(encode({ v: 1, date: "2026-12-20", name: "<b>x</b><script>1</script>", tiles: [{ label: bad, value: bad, note: bad }], observations: [{ title: bad, text: bad }], questions: [{ text: bad }] }));
  assert.equal(typeof p.win.pwned, "undefined");
  for (const tag of ["script", "img", "a", "iframe", "object", "embed", "form", "input", "svg"]) assert.equal(p.app.querySelectorAll(tag).length, 0, tag);
  assert.equal(p.doc.querySelectorAll("script").length, p.scriptsBefore);
  assert.match(p.app.textContent, /This link could not be opened/);
  assert.ok(!p.app.textContent.includes("pwned"));
  assert.deepEqual(p.spy.requests, []);
});

test("no fragment, and a reload after viewing, each say what to do", { skip }, () => {
  const a = open("");
  assert.match(a.app.textContent, /This link is incomplete/);
  assert.match(a.app.textContent, /Ask for the PDF\./);
  const b = open("", { egOpened: true });
  assert.match(b.app.textContent, /This summary is closed/);
  assert.match(b.app.textContent, /Open the link again to see it\./);
  assert.deepEqual([...a.spy.requests, ...b.spy.requests], []);
});

test("broken, cut, wrong-version and oversized links each draw their own plain state in the real page", { skip }, () => {
  const h = FROZEN.slice(FROZEN.indexOf("#"));
  const cases = [[h.slice(0, 60), /could not be opened/], ["#v2.AAAA", /needs a newer page/], ["#v1." + "A".repeat(13000), /too large/], ["#nonsense", /could not be opened/]];
  for (const [hash, re] of cases) {
    const p = open(hash);
    assert.match(p.app.textContent, re, hash.slice(0, 20));
    assert.ok(p.app.querySelector("h1").textContent.length > 0);
    assert.equal(p.win.location.hash, hash, "a link that did not open stays in the address bar");
    assert.equal(p.win.history.state, null, "and is not marked as opened");
    assert.deepEqual(p.spy.requests, []);
  }
});

test("a second link pasted into the same tab opens that link's summary, not the first one's", { skip }, () => {
  const A = encode({ v: 1, date: "2026-12-20", name: "Alex Able", tiles: [{ label: "Time in range", value: "71%" }], observations: [], questions: [] });
  const B = encode({ v: 1, date: "2026-12-20", name: "Blair Baker", tiles: [{ label: "Time in range", value: "64%" }], observations: [], questions: [] });
  const p = open(A);
  assert.match(p.app.textContent, /Alex Able/);
  p.win.location.hash = B;
  p.win.dispatchEvent(new p.win.HashChangeEvent("hashchange"));
  assert.match(p.app.textContent, /Blair Baker/);
  assert.doesNotMatch(p.app.textContent, /Alex Able/);
  assert.equal(p.win.location.hash, "", "the second link is also removed from the address bar");
});

test("a link a mail program wrapped (the browser hands spaces over as %20) still opens", { skip }, () => {
  const h = FROZEN.slice(FROZEN.indexOf("#"));
  const p = open(h.replace(/(.{40})/g, "$1%0A%20%20"));
  assert.match(p.app.textContent, new RegExp(HEADING));
});

test("when the reader script did not load, the page says it is the page, and the link stays", { skip }, () => {
  const html = HTML.replace(/<script[\s\S]*?<\/script>/g, "");
  const h = FROZEN.slice(FROZEN.indexOf("#"));
  const dom = new JSDOM(html, { url: "https://eatingglasses.com/r/" + h, runScripts: "outside-only" });
  dom.window.eval(SENTENCES);
  dom.window.eval(JS); // no fflate
  const t = dom.window.document.getElementById("app").textContent;
  assert.match(t, /This page could not finish loading/);
  assert.doesNotMatch(t, /cut off or changed/);
  assert.equal(dom.window.location.hash, h);
});

test("'Skip to content' moves focus and leaves the summary on screen (it must not be read as a new link)", { skip }, async () => {
  const p = open(FROZEN.slice(FROZEN.indexOf("#")));
  p.doc.querySelector("a.skip").click();
  await new Promise((r) => p.win.setTimeout(r, 20)); // jsdom fires hashchange later
  assert.match(p.app.textContent, new RegExp(HEADING));
  assert.equal(p.win.location.hash, "");
  assert.equal(p.doc.activeElement, p.doc.getElementById("main"));
});
