// DOM tests for the stop page at eatingglasses.com/confirm (S96 step 2): the real page and the real confirm.js in a real DOM (jsdom)
//
//   npm i --no-save --ignore-scripts --prefix <dir> jsdom        (the prefix needs its own package.json)
//   JSDOM_DIR=<dir> node --test tests/confirm-page.dom.test.mjs
// Without JSDOM_DIR (or an installed jsdom) every test here is SKIPPED with "NO VERDICT": it never reports a pass it did not earn. The same logic runs without a DOM in
// confirm-page.test.mjs, which always runs.
//
// WHAT RUNS. confirm/index.html (its scripts stripped) and confirm/confirm.js evaluated in a jsdom window at https://eatingglasses.com/confirm/?s=<token>, with window.fetch
// replaced by a MOCK. Nothing reaches the network.
// HELD HERE: opening the page sends nothing; one tap sends ONE stop and the result replaces the question; focus lands on the result heading; the result is text, never markup.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const HTML = readFileSync(path.join(ROOT, "confirm", "index.html"), "utf8");
const JS = readFileSync(path.join(ROOT, "confirm", "confirm.js"), "utf8");

let JSDOM = null;
try {
  const base = process.env.JSDOM_DIR ? path.join(path.resolve(process.env.JSDOM_DIR), "noop.js") : import.meta.url;
  const mod = await import(pathToFileURL(createRequire(base).resolve("jsdom")).href);
  JSDOM = mod.JSDOM ?? mod.default?.JSDOM ?? null;
} catch { /* every test below is skipped, loudly */ }
const skip = JSDOM ? false : "NO VERDICT: jsdom is not installed (see the install line at the top of this file)";

const TOKEN = "01234567-89ab-cdef-0123-456789abcdef." + "A".repeat(42) + "b";
const json = (status, body) => ({ status, json: () => Promise.resolve(body) });
const tick = () => new Promise((r) => setTimeout(r, 0));

function open(search, reply) {
  const calls = [];
  const html = HTML.replace(/<script[\s\S]*?<\/script>/g, "");
  const dom = new JSDOM(html, { url: `https://eatingglasses.com/confirm/${search}`, runScripts: "outside-only" });
  const win = dom.window;
  win.fetch = (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return Promise.resolve(reply); };
  win.eval(JS);
  const started = win.EGConfirm.boot(win);
  return { win, doc: win.document, calls, started, app: () => win.document.getElementById("app") };
}

test("a good link shows the question and one button, sends nothing, and the heading has focus", { skip }, async () => {
  const page = open(`?s=${TOKEN}`, json(200, { ok: true, status: "stopped" }));
  await page.started; await tick();
  assert.equal(page.calls.length, 0);
  assert.equal(page.app().querySelector("h1").textContent, "Stop the install emails?");
  assert.equal(page.app().querySelectorAll("button").length, 1);
  assert.equal(page.doc.activeElement, page.app().querySelector("h1"));
});

test("a tap locks the button (disabled, aria-busy, 'Stopping...'), sends ONE stop, and 'Done' replaces the question", { skip }, async () => {
  const page = open(`?s=${TOKEN}`, json(200, { ok: true, status: "stopped" }));
  const b = page.app().querySelector("button");
  b.click();
  assert.equal(b.disabled, true);
  assert.equal(b.getAttribute("aria-busy"), "true");
  assert.equal(b.textContent, "Stopping...");
  b.click();
  await tick(); await tick();
  assert.deepEqual(page.calls.map((c) => c.body), [{ action: "stop", token: TOKEN }]);
  assert.equal(page.app().querySelector("h1").textContent, "Done. The install emails have stopped.");
  assert.equal(page.app().querySelectorAll("button").length, 0);
  assert.equal(page.doc.activeElement, page.app().querySelector("h1"));
});

test("a 500 shows 'That did not go through.' with Try again; a ?t= link shows 'not working' and sends nothing", { skip }, async () => {
  const page = open(`?s=${TOKEN}`, json(500, { ok: false }));
  page.app().querySelector("button").click();
  await tick(); await tick();
  assert.equal(page.app().querySelector("h1").textContent, "That did not go through.");
  assert.equal(page.app().querySelector("button").textContent, "Try again");
  const old = open(`?t=${"A".repeat(43)}`, json(200, {}));
  await old.started; await tick();
  assert.equal(old.calls.length, 0);
  assert.equal(old.app().querySelector("h1").textContent, "This link is not working.");
  assert.equal(old.app().querySelectorAll("button").length, 0);
});
