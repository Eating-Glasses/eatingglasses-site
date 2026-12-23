// Tests for the stop page at eatingglasses.com/confirm (S96 step 2, section D4 of the sign-up sheet): the logic of confirm/confirm.js and the shape of confirm/index.html.
//   node --test tests/confirm-page.test.mjs        (Node 18+; no dependencies, no network)
// The page script runs against a tiny stub DOM and a MOCK fetch: nothing reaches the network. The same page in a real DOM is held in confirm-page.dom.test.mjs (needs jsdom).
// HELD HERE: opening the page (or a reload, a mail scanner) sends NOTHING; one tap sends ONE request; a ?t= link or a token of the wrong shape is "not working" and sends
// nothing; every server answer maps to the right state; and every word a person reads is the sheet's, character for character.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const HTML = read("confirm/index.html");
const JS = read("confirm/confirm.js");
const C = createRequire(import.meta.url)("../confirm/confirm.js");

// A token of the shape the server makes (BO/stop.ts STOP_RE): a uuid, a dot, 43 base64url characters. Made-up values only.
const TOKEN = "01234567-89ab-cdef-0123-456789abcdef." + "A".repeat(42) + "b";
const tick = () => new Promise((r) => setTimeout(r, 0));
const answer = (status, body) => ({ status, json: () => Promise.resolve(body) });

// ── a stub DOM, just enough for createDomUi ─────────────────────────────────────────────────────
function node(tag) {
  const n = { tag, children: [], attrs: {}, listeners: {}, _text: "", focused: false,
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); return c; },
    focus() { this.focused = true; },
    click() { if (this.attrs.disabled !== undefined) return; (this.listeners.click || []).forEach((f) => f()); },
    get firstChild() { return this.children[0] || null; },
    get disabled() { return this.attrs.disabled !== undefined; } };
  Object.defineProperty(n, "textContent", { get() { return this._text; }, set(v) { this._text = String(v); } });
  return n;
}
const all = (n, out = []) => { out.push(n); n.children.forEach((c) => all(c, out)); return out; };
function page({ search = "?s=" + TOKEN, handler = () => answer(200, { ok: true, status: "stopped" }) } = {}) {
  const mount = node("div");
  const calls = [];
  const win = { location: { search }, fetch: (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return Promise.resolve().then(() => handler(calls.length)); },
    document: { createElement: node, getElementById: () => mount } };
  const started = C.boot(win);
  return { mount, calls, started, h1: () => all(mount).find((n) => n.tag === "h1"), p: () => all(mount).find((n) => n.tag === "p"), btn: () => all(mount).find((n) => n.tag === "button") };
}
const words = (pg) => [pg.h1() && pg.h1().textContent, pg.p() && pg.p().textContent, pg.btn() ? pg.btn().textContent : null];

// ── opening sends nothing ────────────────────────────────────────────────────────────────────────

test("opening the page with a good link shows the question and the button, and sends NOTHING (scanner safe)", async () => {
  const pg = page();
  assert.equal(await pg.started, "ready");
  await tick();
  assert.equal(pg.calls.length, 0, "no request until a tap");
  assert.deepEqual(words(pg), ["Stop the install emails?", "Tap the button and Eating Glasses stops them. Nothing changes until you tap.", "Stop the emails"]);
  assert.equal(pg.h1().focused, true, "the heading takes focus");
});

test("the page source has no fetch outside the button's handler: boot never calls the server by itself", () => {
  assert.equal((JS.match(/fetchFn\(/g) || []).length, 1, "one call site, inside api.stop");
  assert.ok(!/addEventListener\(\s*["'](load|DOMContentLoaded)/.test(JS));
});

// ── one tap, one request ─────────────────────────────────────────────────────────────────────────

test("a tap sends exactly ONE request, POST {action:'stop', token} to beta-onboarding; more taps while it sends add none", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const pg = page({ handler: () => gate.then(() => answer(200, { ok: true, status: "stopped" })) });
  const b = pg.btn();
  b.click();
  assert.equal(b.disabled, true, "the button is off at once");
  assert.equal(b.attrs["aria-busy"], "true");
  assert.equal(b.textContent, "Stopping...");
  b.click(); b.click();
  (b.listeners.click || []).forEach((f) => f()); // even a handler call that skips the disabled check
  release();
  await tick(); await tick();
  assert.equal(pg.calls.length, 1);
  assert.equal(pg.calls[0].url, C.API_URL);
  assert.ok(C.API_URL.endsWith("/functions/v1/beta-onboarding"));
  assert.equal(pg.calls[0].init.method, "POST");
  assert.deepEqual(pg.calls[0].body, { action: "stop", token: TOKEN });
  assert.match(pg.calls[0].init.headers.apikey, /^sb_publishable_/);
});

// ── the seven states ─────────────────────────────────────────────────────────────────────────────

const DONE = ["Done. The install emails have stopped.", "If you asked for the App Store email, you will still get it. Changed your mind? Reply to the email with this link.", null];
const NOT_WORKING = ["This link is not working.", "Reply to the email with this link and say stop. No email to reply to? Write to support@eatingglasses.com.", null];
const FAILED = ["That did not go through.", "The emails have not stopped yet. Tap Try again in a minute, or reply to the email with this link and say stop.", "Try again"];
const OFF = ["That did not go through.", "The emails have not stopped. Reply to the email with this link and say stop.", null];

test("handler answers map to states: 200 stopped (3); 404 not working (4); 500 and anything else did not go through (5); 503 and 403 switched off (6)", async () => {
  const cases = [
    [() => answer(200, { ok: true, status: "stopped" }), DONE],
    [() => answer(404, { ok: false, status: "invalid" }), NOT_WORKING],
    [() => answer(500, { ok: false, status: "error", message: "x" }), FAILED],
    [() => answer(502, null), FAILED],
    [() => answer(429, { x: 1 }), FAILED],
    [() => answer(409, { ok: false, status: "used" }), FAILED],
    [() => answer(503, { ok: false, status: "paused", mode: "off" }), OFF],
    [() => answer(403, { ok: false }), OFF],
  ];
  for (const [handler, expected] of cases) {
    const pg = page({ handler });
    pg.btn().click();
    await tick(); await tick();
    assert.deepEqual(words(pg), expected);
    assert.equal(pg.calls.length, 1);
    assert.equal(pg.h1().focused, true, "the result heading takes focus");
  }
});

test("a thrown fetch is state 5 with Try again; a 200 that is not the server's own 'stopped' never says Done; a non-JSON 200 is state 5", async () => {
  const thrown = page({ handler: () => { throw new TypeError("network"); } });
  thrown.btn().click(); await tick(); await tick();
  assert.deepEqual(words(thrown), FAILED);
  for (const handler of [() => answer(200, { ok: true, status: "other" }), () => answer(200, null), () => ({ status: 200, json: () => Promise.reject(new SyntaxError("html")) })]) {
    const pg = page({ handler });
    pg.btn().click(); await tick(); await tick();
    assert.deepEqual(words(pg), FAILED);
  }
});

test("Try again sends one more request, and a second tap on 'stopped' state has no button to send with", async () => {
  const pg = page({ handler: (n) => (n === 1 ? answer(500, null) : answer(200, { ok: true, status: "stopped" })) });
  pg.btn().click(); await tick(); await tick();
  assert.equal(pg.btn().textContent, "Try again");
  assert.equal(pg.btn().disabled, false, "the button is back");
  pg.btn().click(); await tick(); await tick();
  assert.equal(pg.calls.length, 2, "one tap, one request, each time");
  assert.deepEqual(words(pg), DONE);
  assert.equal(pg.btn(), undefined, "nothing left to tap");
});

test("states 4 and 6 have no button; state 3 has none either", () => {
  for (const name of ["invalid", "off", "stopped"]) assert.ok(!C.STATES[name].button, name);
  assert.ok(C.STATES.ready.button && C.STATES.failed.button);
});

// ── a link that is not a stop link ───────────────────────────────────────────────────────────────

test("a missing link, a ?t= link (the approval emails), a token of the wrong shape, an empty token: 'not working', NOTHING sent, no button", async () => {
  const bad = ["", "?t=" + TOKEN, "?t=" + "A".repeat(43), "?s=", "?s=abc", "?s=" + TOKEN + "x", "?s=" + TOKEN.toUpperCase(), "?s=" + "A".repeat(43), "?s=%00", "?x=" + TOKEN];
  for (const search of bad) {
    const pg = page({ search });
    assert.equal(await pg.started, "invalid", search);
    await tick();
    assert.equal(pg.calls.length, 0, search + ": nothing sent");
    assert.deepEqual(words(pg), NOT_WORKING, search);
  }
  const both = page({ search: "?t=" + TOKEN });
  assert.equal(both.calls.length, 0);
});

test("a ?s= token wins over a stray ?t=; only the s value is ever sent", async () => {
  const pg = page({ search: "?t=ignored&s=" + TOKEN });
  pg.btn().click(); await tick(); await tick();
  assert.deepEqual(pg.calls.map((c) => c.body.token), [TOKEN]);
});

test("the token shape is the server's STOP_RE (read from the functions code when it is next door)", () => {
  assert.equal(C.STOP_RE.source, "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[A-Za-z0-9_-]{43}$");
  assert.ok(C.STOP_RE.test(TOKEN));
});

// ── text only ────────────────────────────────────────────────────────────────────────────────────

test("nothing is ever put on the page as markup, and the server's answer is never shown", async () => {
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(JS));
  const pg = page({ handler: () => answer(500, { ok: false, message: "<img src=x onerror=alert(1)> SERVER-WORDS" }) });
  pg.btn().click(); await tick(); await tick();
  const shown = all(pg.mount).map((n) => n.textContent).join(" ");
  assert.ok(!/SERVER-WORDS|<img/.test(shown));
  assert.ok(all(pg.mount).every((n) => n.tag !== "img"));
});

// ── the HTML ─────────────────────────────────────────────────────────────────────────────────────

test("the page is noindex, no-referrer, titled as the sheet says, loads confirm.js, and holds the noscript line", () => {
  assert.match(HTML, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.match(HTML, /<meta name="referrer" content="no-referrer" \/>/);
  assert.match(HTML, /<title>Stop the install emails \| Eating Glasses<\/title>/);
  assert.match(HTML, /<script src="\/confirm\/confirm\.js\?v=1"><\/script>\s*<script>\s*try \{ EGConfirm\.boot\(window\); \}/);
  assert.match(HTML, /<noscript><p class="fb-loading">This page needs JavaScript\. Reply to the email with this link and say stop\.<\/p><\/noscript>/);
  assert.match(HTML, /<div id="app" aria-live="polite"><\/div>/, "a live region, empty until the script fills it");
  assert.ok(!/canonical|og:|application\/ld\+json/.test(HTML), "a mail-link page carries no share or index markup");
  assert.ok(!/approve/i.test(HTML.replace(/the same look as \/approve/, "")), "nothing left over from the approval page");
});

test("the page and script hold no secret beyond the publishable key", () => {
  assert.ok(!/sb_secret|service_role|eyJ[A-Za-z0-9_-]{20,}|re_[A-Za-z0-9]{20,}/.test(JS + HTML));
  assert.equal((JS.match(/sb_publishable_[A-Za-z0-9_]+/g) || []).length, 1);
  assert.equal((read("approve/approve.js").match(/sb_publishable_[A-Za-z0-9_]+/)[0]), JS.match(/sb_publishable_[A-Za-z0-9_]+/)[0], "the same public key as the approval page");
});

// ── the words ────────────────────────────────────────────────────────────────────────────────────

test("every word a person reads is the sheet's, with no dash, no 'we', 'our' or 'us'", () => {
  const sheet = {
    ready: ["Stop the install emails?", "Tap the button and Eating Glasses stops them. Nothing changes until you tap.", "Stop the emails"],
    sending: "Stopping...",
  };
  assert.deepEqual([C.STATES.ready.title, C.STATES.ready.body, C.STATES.ready.button], sheet.ready);
  assert.equal(C.STATES.sending.button, sheet.sending);
  assert.deepEqual([C.STATES.stopped.title, C.STATES.stopped.body], DONE.slice(0, 2));
  assert.deepEqual([C.STATES.invalid.title, C.STATES.invalid.body], NOT_WORKING.slice(0, 2));
  assert.deepEqual([C.STATES.failed.title, C.STATES.failed.body, C.STATES.failed.button], FAILED);
  assert.deepEqual([C.STATES.off.title, C.STATES.off.body], OFF.slice(0, 2));
  assert.equal(C.STATES.noscript, "This page needs JavaScript. Reply to the email with this link and say stop.");
  const strings = [];
  for (const st of Object.values(C.STATES)) strings.push(...(typeof st === "string" ? [st] : Object.values(st)));
  for (const s of strings) {
    assert.ok(!/[–—]/.test(s), s);
    assert.ok(!/\b(we|our|us)\b/i.test(s), s);
  }
});
