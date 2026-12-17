// Tests for the "tell me when it's out" email form (S91).
//   node --test tests/notify-form.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(ROOT, p), "utf8");
const PAGES = [
  { file: "index.html", source: "home" },
  { file: "overnight-lows/index.html", source: "lp01" },
  { file: "weekly-cgm-report/index.html", source: "lp02" },
  { file: "cgm-data-chatbot/index.html", source: "lp03" },
];
const LINE = "Want a note when the app is in the App Store? Leave your email.";
const FINE = "You'll get a few emails about the release: pre-orders, the date if it moves, and launch day. Unsubscribe any time.";
const PRIVACY = "If you ask for a note about the App Store release, Eating Glasses keeps your email address at its email service provider, Resend, and uses it only to send those release emails. Every email has an unsubscribe link.";
const ENDPOINT = "https://pnnqxzqpfjsliwymmecv.supabase.co/functions/v1/notify-join";
const NOTIFY_JS = read("notify.js");

for (const { file, source } of PAGES) {
  const html = read(file);
  test(`${file}: the form carries the exact words, the source ${source} and the honeypot`, () => {
    assert.equal((html.match(/<form class="notify"/g) || []).length, 1);
    assert.ok(html.includes(`data-notify-source="${source}"`));
    assert.ok(html.includes(`>${LINE}<`));
    assert.ok(html.includes(`>${FINE}<`));
    assert.ok(html.includes(`>Email</label>`));
    assert.ok(html.includes(`>Tell me</button>`));
    assert.match(html, /<label for="notify-email-[a-z0-9]+">Email<\/label><input type="email" id="notify-email-[a-z0-9]+"/);
    assert.match(html, /<input type="text" class="hp-field" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" value="" \/>/);
    assert.match(html, /<p class="notify-status" role="status" aria-live="polite"><\/p>/);
    assert.ok(html.includes('<script src="/notify.js" defer></script>'));
  });
}

test("landing pages: the source matches the ref code the page's own button uses", () => {
  for (const { file, source } of PAGES.slice(1)) assert.ok(read(file).includes(`href="/beta/?ref=${source}"`));
});

test("privacy.html carries the exact release-email sentence", () => {
  assert.ok(read("privacy.html").includes(`<p>${PRIVACY}</p>`));
});

test("beta page: an UNTICKED optional checkbox with the exact words, and a second POST with source beta_form", () => {
  const html = read("beta/index.html");
  const m = html.match(/<input type="checkbox" id="notify_ok" name="notify_ok" \/>\s*<label for="notify_ok">([^<]*)<\/label>/);
  assert.ok(m, "checkbox present");
  assert.equal(m[1], "Also email me about the App Store release (optional)");
  assert.ok(!/id="notify_ok"[^>]*(checked|required)/.test(html));
  assert.ok(html.includes(`"${ENDPOINT}"`));
  assert.ok(html.includes('source: "beta_form", website: ""'));
  // the second call runs only on a successful sign-up, before showSuccess, and swallows its own failure
  assert.match(html, /status === "notify"\) \{\s*sendNotifyOptIn\(payload\.email\);\s*showSuccess\(/);
  assert.match(html, /try \{[\s\S]*?\}\)\.catch\(function \(\) \{\}\);\s*\} catch \(e\)/);
});

// run notify.js against a stub page, with a stub fetch (never the network)
function run(fetchImpl, emailValue = "a@b.co") {
  const handlers = {};
  const status = { textContent: "", className: "" };
  const email = { value: emailValue };
  const hp = { value: "" };
  const btn = { disabled: false };
  const form = {
    getAttribute: () => "home", setAttribute() {}, removeAttribute() {},
    addEventListener: (ev, fn) => { handlers[ev] = fn; },
    querySelector: (sel) => (sel.includes("email") ? email : sel.includes("website") ? hp : sel === "button" ? btn : status),
  };
  const calls = [];
  const ctx = {
    document: { querySelectorAll: () => [form] },
    AbortController, setTimeout, clearTimeout,
    fetch: (url, opts) => { calls.push({ url, opts }); return fetchImpl(); },
  };
  vm.runInNewContext(NOTIFY_JS, ctx);
  const submit = async () => { handlers.submit({ preventDefault() {} }); await new Promise((r) => setTimeout(r, 20)); };
  return { submit, status, btn, calls, email };
}
const reply = (data) => () => Promise.resolve({ json: () => Promise.resolve(data) });

test("notify.js: success says the exact words, posts the contract, button disabled while sending", async () => {
  const r = run(reply({ ok: true, status: "listed", message: "x" }));
  r.btn.disabled = false;
  const p = r.submit();
  assert.equal(r.btn.disabled, true);
  await p;
  assert.equal(r.status.textContent, "You're on the list.");
  assert.equal(r.btn.disabled, false);
  assert.equal(r.calls[0].url, ENDPOINT);
  assert.deepEqual(JSON.parse(r.calls[0].opts.body), { email: "a@b.co", source: "home", website: "" });
  assert.equal(r.calls[0].opts.headers.apikey, r.calls[0].opts.headers.Authorization.replace("Bearer ", ""));
});

for (const message of ["Enter a valid email address.", "Too many sign-ups right now. Please try again in an hour.", "Something went wrong. Please try again in a moment."]) {
  test(`notify.js: shows the server's own message: ${message}`, async () => {
    const r = run(reply({ ok: false, message }));
    await r.submit();
    assert.equal(r.status.textContent, message);
    assert.match(r.status.className, /is-error/);
  });
}

test("notify.js: a network failure says the fallback words and re-enables the button", async () => {
  const r = run(() => Promise.reject(new Error("offline")));
  await r.submit();
  assert.equal(r.status.textContent, "Something went wrong. Please try again in a moment.");
  assert.equal(r.btn.disabled, false);
});

test("notify.js: a 15 second limit aborts a hung request and ends in the fallback words", () => {
  assert.match(NOTIFY_JS, /var TIMEOUT_MS = 15000;/);
  assert.ok(NOTIFY_JS.includes("new AbortController()"));
  assert.ok(NOTIFY_JS.includes("signal: ctl ? ctl.signal : undefined"));
  assert.ok(NOTIFY_JS.includes("setTimeout(function () { if (ctl) { ctl.abort(); } }, TIMEOUT_MS)"));
  assert.ok(NOTIFY_JS.includes("clearTimeout(timer);"));
});

test("notify.js: a request that never answers is aborted by the timer", async () => {
  const realSet = globalThis.setTimeout;
  let abort;
  const r = (() => {
    const handlers = {}; const status = { textContent: "", className: "" }; const btn = { disabled: false };
    const form = { getAttribute: () => "home", setAttribute() {}, removeAttribute() {}, addEventListener: (e, f) => { handlers[e] = f; },
      querySelector: (sel) => (sel.includes("email") ? { value: "a@b.co" } : sel.includes("website") ? { value: "" } : sel === "button" ? btn : status) };
    const ctx = {
      document: { querySelectorAll: () => [form] },
      AbortController,
      setTimeout: (fn, ms) => { abort = { fn, ms }; return 1; }, clearTimeout() {},
      fetch: (u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(new Error("aborted")))),
    };
    vm.runInNewContext(NOTIFY_JS, ctx);
    return { handlers, status, btn };
  })();
  r.handlers.submit({ preventDefault() {} });
  assert.equal(r.btn.disabled, true);
  assert.equal(abort.ms, 15000);
  abort.fn();
  await new Promise((res) => realSet(res, 20));
  assert.equal(r.status.textContent, "Something went wrong. Please try again in a moment.");
  assert.equal(r.btn.disabled, false);
});

test("notify.js: makes no request except to the endpoint", () => {
  assert.deepEqual([...NOTIFY_JS.matchAll(/https?:\/\/[^"'\s)]+/g)].map((m) => m[0]), [ENDPOINT]);
});

test("copy rules: no em or en dashes, no we/our/us in what this change added", () => {
  const added = [LINE, FINE, PRIVACY, "Also email me about the App Store release", "Email", "Tell me", "You're on the list."].join(" | ");
  assert.ok(!/[\u2013\u2014]/.test(added + NOTIFY_JS));
  assert.ok(!/\b(we|our|us)\b/i.test(added));
  for (const f of ["notify.js"]) assert.ok(!/[\u2013\u2014]/.test(read(f)));
  assert.ok(!/\b(first|only|safe|diabetics|free)\b/i.test(LINE + FINE + "Also email me about the App Store release") );
});
