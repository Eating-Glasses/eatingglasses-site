// DOM tests for the robot check (botcheck.js) on the sign-up forms: the real pages and scripts in jsdom, a fake Turnstile, a fake fetch and a fake clock.
//
//   npm i --no-save --ignore-scripts --prefix <dir> jsdom
//   JSDOM_DIR=<dir> node --test tests/botcheck.dom.test.mjs
// Without JSDOM_DIR (or an installed jsdom) the DOM tests here are SKIPPED with "NO VERDICT". Nothing reaches the network.
//
// HELD HERE: with no Sitekey nothing changes and nothing is asked of Cloudflare; with one, the script is asked for only once a form is used; the token goes
// as "cf-turnstile-response", once; every way the check can fail keeps what was typed and says one next step.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const CHECK_JS = read("botcheck.js");
const NOTIFY_JS = read("notify.js");
const SITEKEY_LINE = /var SITEKEY = "([^"]*)";/g;
const withKey = (key) => CHECK_JS.replace(SITEKEY_LINE, `var SITEKEY = "${key}";`);
const KEY = "1x00000000000000000000AA"; // Cloudflare's published test Sitekey
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SERVER_WORDS = "This check did not finish. Reload the page and try again.";
const BLOCKED = "The security check did not load. Turn off any content blocker for this page, then press the button again.";
const UNSUPPORTED = "This browser cannot run the security check. Open this page in another browser.";
const UNFINISHED = "The check is not finished. Finish it, then press the button again.";
const ASK = "Finish the check above. Then the form sends by itself.";
const WAIT = "Checking. This takes a moment.";
const OPT_IN = "The App Store email is not turned on. Add your email on the home page to get it.";
const HOME_PAGES = ["index.html", "overnight-lows/index.html", "weekly-cgm-report/index.html", "cgm-data-chatbot/index.html"];

let JSDOM = null;
try {
  const base = process.env.JSDOM_DIR ? path.join(path.resolve(process.env.JSDOM_DIR), "noop.js") : import.meta.url;
  const mod = await import(pathToFileURL(createRequire(base).resolve("jsdom")).href);
  JSDOM = mod.JSDOM ?? mod.default?.JSDOM ?? null;
} catch { /* every DOM test below is skipped, loudly */ }
const skip = JSDOM ? false : "NO VERDICT: jsdom is not installed (see the install line at the top of this file)";

test("the Sitekey has one place, and a key comes with its sentence on the privacy page", () => {
  const lines = [...CHECK_JS.matchAll(SITEKEY_LINE)];
  assert.equal(lines.length, 1);
  if (lines[0][1]) assert.match(read("privacy.html"), /Cloudflare Turnstile/);
});

const settle = () => new Promise((r) => setImmediate(() => setImmediate(r)));
const OK = { status: 200, body: { ok: true, status: "listed" } };
const REFUSED = { status: 403, body: { ok: false, status: "error", message: SERVER_WORDS } };

function makePage(file, { key = KEY, replies = [OK], script = null } = {}) {
  const html = read(file);
  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ""), { url: "https://eatingglasses.com/x/", runScripts: "outside-only" });
  const w = dom.window;
  const calls = [];
  w.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (r instanceof Error) throw r;
    return { status: r.status, json: async () => r.body };
  };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  let now = 1000, seq = 0;
  const timers = new Map();
  w.setTimeout = (fn, ms = 0) => { timers.set(++seq, { at: now + ms, fn }); return seq; };
  w.clearTimeout = (id) => { timers.delete(id); };
  w.Date.now = () => now;
  async function tick(ms) {
    const end = now + ms;
    for (;;) {
      await settle();
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = Math.max(now, due[1].at);
      due[1].fn();
    }
    now = end;
    await settle();
  }

  // the fake Turnstile: it answers only when a test says so
  const widgets = [];
  const api = {
    render(el, options) { widgets.push({ el, options, resets: 0 }); return "w" + (widgets.length - 1); },
    reset(id) { widgets[Number(id.slice(1))].resets++; },
  };
  const tags = () => [...w.document.querySelectorAll("script")].filter((s) => s.src.startsWith("https://challenges.cloudflare.com"));
  const arrive = async () => { w.turnstile = api; for (const s of tags()) s.onload(); await settle(); };
  const block = async () => { for (const s of tags()) s.onerror(); await settle(); };

  w.eval(key === null ? CHECK_JS.replace(SITEKEY_LINE, 'var SITEKEY = "";') : withKey(key));
  w.eval(script ?? (file === "beta/index.html" ? [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1] : NOTIFY_JS));
  return { w, d: w.document, calls, widgets, tags, arrive, block, tick };
}

function use(p, el) { el.dispatchEvent(new p.w.Event("focusin", { bubbles: true })); }
function homeForm(p, form = p.d.querySelector("form.notify")) {
  const email = form.querySelector('input[type="email"]');
  const button = form.querySelector("button");
  return {
    form, email, button,
    type() { use(p, email); email.value = "a@b.co"; },
    async press() { form.dispatchEvent(new p.w.Event("submit", { bubbles: true, cancelable: true })); await settle(); },
    status: () => form.querySelector(".notify-status").textContent,
    line: () => form.querySelector(".botcheck-line")?.textContent,
  };
}
function betaForm(p) {
  const $ = (id) => p.d.getElementById(id);
  const pick = (id) => { $(id).checked = true; };
  return {
    $,
    fillStep1({ optIn = false } = {}) {
      use(p, $("first_name"));
      pick("ph-iphone"); pick("us-yes"); $("first_name").value = "Sam"; $("email").value = "a@b.co"; pick("contact_ok"); pick("health_ok");
      $("notify_ok").checked = optIn;
    },
    async next() { $("toStep2").click(); await settle(); },
    fillStep2() { pick("dt-type1"); pick("ins-yes"); $("cgm_model").value = "dexcom_g7"; },
    async press() { $("joinForm").dispatchEvent(new p.w.Event("submit", { bubbles: true, cancelable: true })); await settle(); },
    banner: () => $("statusBanner").textContent,
    line: () => p.d.querySelector("#step2 .botcheck-line")?.textContent,
  };
}
const answer = async (widget, token) => { widget.options.callback(token); await settle(); };

// ── no Sitekey ──────────────────────────────────────────────────────────────
for (const file of HOME_PAGES) {
  test(`no Sitekey, ${file}: nothing is added, nothing is asked of Cloudflare, the form posts at once`, { skip }, async () => {
    const p = makePage(file, { key: null });
    const before = p.d.body.innerHTML;
    const f = homeForm(p);
    f.type();
    assert.equal(p.d.body.innerHTML, before);
    assert.equal(p.tags().length, 0);
    await f.press();
    assert.deepEqual(p.calls.map((c) => Object.keys(c.body).sort()), [["email", "source", "website"]]);
    assert.equal(f.status(), "You're on the list.");
    assert.equal(p.tags().length, 0);
  });
}
test("no Sitekey, the beta form: nothing is added, the sign-up and the release opt-in post at once without a token", { skip }, async () => {
  const p = makePage("beta/index.html", { key: null, replies: [{ status: 200, body: { status: "waitlist" } }] });
  const count = p.d.querySelectorAll("*").length;
  const b = betaForm(p);
  b.fillStep1({ optIn: true }); await b.next(); b.fillStep2();
  assert.equal(p.d.querySelectorAll("*").length, count);
  await b.press();
  assert.equal(p.calls.length, 2);
  for (const c of p.calls) assert.ok(!("cf-turnstile-response" in c.body));
  assert.equal(b.$("successHeadline").textContent, "You're in!");
  assert.equal(p.tags().length, 0);
});

// ── with a Sitekey ──────────────────────────────────────────────────────────
for (const file of HOME_PAGES) {
  test(`${file}: the script is asked for only when the form is used, then the token goes with the form`, { skip }, async () => {
    const p = makePage(file);
    await p.tick(60000);
    assert.equal(p.tags().length, 0, "not on page load");
    const f = homeForm(p);
    f.type(); use(p, f.email);
    assert.deepEqual(p.tags().map((s) => s.src), [SRC]);
    await p.arrive();
    assert.equal(p.widgets.length, 1);
    const o = p.widgets[0].options;
    assert.deepEqual([o.sitekey, o.appearance, o.size, o.theme, o["response-field"], o["refresh-expired"]], [KEY, "interaction-only", "flexible", "light", false, "manual"]);
    const box = f.form.querySelector(".botcheck");
    assert.equal(box.previousElementSibling.className, "notify-row", "under the button, so the button does not move");
    assert.equal(box.textContent, "");
    await answer(p.widgets[0], "tok-1");
    await f.press();
    assert.equal(p.calls[0].body["cf-turnstile-response"], "tok-1");
    assert.equal(f.status(), "You're on the list.");
    assert.equal(f.line(), "");
  });
}

test("a token is used once: after every answer a new one is fetched", { skip }, async () => {
  const p = makePage("index.html", { replies: [{ status: 429, body: { ok: false, message: "Too many." } }, new Error("offline"), OK] });
  const f = homeForm(p);
  f.type(); await p.arrive();
  await answer(p.widgets[0], "tok-1");
  await f.press();
  assert.equal(p.widgets[0].resets, 1);
  await f.press();
  assert.equal(p.calls.length, 1, "the used token is not sent again");
  assert.equal(f.line(), WAIT);
  assert.equal(f.button.disabled, true);
  await answer(p.widgets[0], "tok-2");
  assert.equal(p.calls[1].body["cf-turnstile-response"], "tok-2");
  assert.equal(f.status(), "Something went wrong. Please try again in a moment.");
  assert.equal(p.widgets[0].resets, 2, "a new one after a lost request too");
});

test("an expired token is not sent", { skip }, async () => {
  for (const how of ["callback", "clock"]) {
    const p = makePage("index.html");
    const f = homeForm(p);
    f.type(); await p.arrive();
    await answer(p.widgets[0], "old");
    if (how === "callback") p.widgets[0].options["expired-callback"](); else await p.tick(300000);
    await f.press();
    assert.equal(p.calls.length, 0, how);
    assert.equal(p.widgets[0].resets, 1, how);
    await answer(p.widgets[0], "new");
    assert.equal(p.calls[0].body["cf-turnstile-response"], "new", how);
  }
});

test("two forms on one page have their own checks and tokens", { skip }, async () => {
  const p = makePage("index.html", { script: "0" });
  const first = p.d.querySelector("form.notify");
  first.after(first.cloneNode(true));
  p.w.eval(NOTIFY_JS);
  const [a, b] = [...p.d.querySelectorAll("form.notify")].map((form) => homeForm(p, form));
  a.type(); b.type(); await p.arrive();
  assert.equal(p.tags().length, 1, "one script for the page");
  assert.equal(p.widgets.length, 2);
  await answer(p.widgets[0], "for-a");
  await answer(p.widgets[1], "for-b");
  await a.press(); await b.press();
  assert.deepEqual(p.calls.map((c) => c.body["cf-turnstile-response"]), ["for-a", "for-b"]);
});

for (const [name, fail] of [["the script is blocked", (p) => p.block()], ["the script never arrives", (p) => p.tick(10000)]]) {
  test(`${name}: the form is sent without a token; refused, the address stays and one next step shows; a new press tries again`, { skip }, async () => {
    const p = makePage("index.html", { replies: [REFUSED] });
    const f = homeForm(p);
    f.type(); await f.press();
    assert.equal(f.line(), WAIT);
    await fail(p);
    assert.equal(p.calls.length, 1);
    assert.ok(!("cf-turnstile-response" in p.calls[0].body));
    assert.equal(f.status(), BLOCKED);
    assert.equal(f.email.value, "a@b.co");
    assert.equal(f.button.disabled, false);
    assert.equal(p.tags().length, 0);
    await f.press();
    assert.equal(p.tags().length, 1, "asked for again");
  });
}

test("the script is blocked and the server's check is off: the sign-up goes through", { skip }, async () => {
  const p = makePage("index.html");
  const f = homeForm(p);
  f.type(); await p.block(); await f.press(); await p.block();
  assert.equal(f.status(), "You're on the list.");
});

test("no network at all: the words for a lost request, and the address stays", { skip }, async () => {
  const p = makePage("index.html", { replies: [new Error("offline")] });
  const f = homeForm(p);
  f.type(); await p.block(); await f.press(); await p.block();
  assert.equal(f.status(), "Something went wrong. Please try again in a moment.");
  assert.equal(f.email.value, "a@b.co");
});

for (const [name, run] of [
  ["a check that never answers", (p) => p.tick(15000)],
  ["a check that reports an error", async (p) => { p.widgets[0].options["error-callback"]("300030"); await settle(); }],
]) {
  test(`${name}: sent without a token, and a refusal shows the server's words`, { skip }, async () => {
    const p = makePage("index.html", { replies: [REFUSED] });
    const f = homeForm(p);
    f.type(); await p.arrive(); await f.press();
    assert.equal(p.calls.length, 0);
    await run(p);
    assert.equal(p.calls.length, 1);
    assert.ok(!("cf-turnstile-response" in p.calls[0].body));
    assert.equal(f.status(), SERVER_WORDS);
    assert.equal(f.email.value, "a@b.co");
    assert.equal(f.button.disabled, false);
  });
}

test("a refused token: the server's words, the address stays, and the next press carries a new token", { skip }, async () => {
  const p = makePage("index.html", { replies: [REFUSED, OK] });
  const f = homeForm(p);
  f.type(); await p.arrive(); await answer(p.widgets[0], "bad"); await f.press();
  assert.equal(f.status(), SERVER_WORDS);
  assert.equal(f.email.value, "a@b.co");
  assert.equal(p.widgets[0].resets, 1);
  await answer(p.widgets[0], "good");
  await f.press();
  assert.equal(p.calls[1].body["cf-turnstile-response"], "good");
  assert.equal(f.status(), "You're on the list.");
});

test("a browser Turnstile cannot run in: refused, it says to use another one", { skip }, async () => {
  const p = makePage("index.html", { replies: [REFUSED] });
  const f = homeForm(p);
  f.type(); await p.arrive(); await f.press();
  p.widgets[0].options["unsupported-callback"](); await settle();
  assert.equal(f.status(), UNSUPPORTED);
});

test("a check that needs the person: it says so, then sends by itself", { skip }, async () => {
  const p = makePage("index.html");
  const f = homeForm(p);
  f.type(); await p.arrive();
  p.widgets[0].options["before-interactive-callback"]();
  await f.press();
  assert.equal(f.line(), ASK);
  assert.equal(p.d.activeElement, f.form.querySelector(".botcheck"));
  assert.equal(p.widgets[0].el.style.margin, "10px 0px 0px");
  await p.tick(60000);
  assert.equal(p.calls.length, 0, "not sent while the person is still at it");
  await answer(p.widgets[0], "solved");
  assert.equal(p.calls[0].body["cf-turnstile-response"], "solved");
});

test("a check the person leaves: nothing is sent, the button works again, and finishing it clears the words", { skip }, async () => {
  const p = makePage("index.html");
  const f = homeForm(p);
  f.type(); await p.arrive(); await f.press();
  p.widgets[0].options["before-interactive-callback"]();
  await p.tick(90000);
  assert.equal(p.calls.length, 0);
  assert.equal(f.line(), UNFINISHED);
  assert.equal(f.button.disabled, false);
  assert.equal(f.email.value, "a@b.co");
  await answer(p.widgets[0], "late");
  assert.equal(f.line(), "");
  await f.press();
  assert.equal(p.calls[0].body["cf-turnstile-response"], "late");
});

test("the beta form: drawn on step 2 only, under the buttons, and the token goes with the sign-up", { skip }, async () => {
  const p = makePage("beta/index.html", { replies: [{ status: 200, body: { status: "waitlist" } }] });
  assert.equal(p.tags().length, 0);
  const b = betaForm(p);
  b.fillStep1(); await p.arrive();
  assert.equal(p.widgets.length, 0, "not in a hidden step");
  await b.next(); b.fillStep2();
  assert.equal(p.widgets.length, 1);
  assert.ok(p.widgets[0].el.closest("#step2"));
  assert.ok(p.d.querySelector("#step2 .botcheck").previousElementSibling.classList.contains("actions"));
  await answer(p.widgets[0], "tok");
  await b.press();
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0].body["cf-turnstile-response"], "tok");
  assert.equal(b.$("successHeadline").textContent, "You're in!");
});

test("the beta form: a refusal keeps every answer and frees the button", { skip }, async () => {
  for (const [how, words] of [["token", SERVER_WORDS], ["blocked", BLOCKED]]) {
    const p = makePage("beta/index.html", { replies: [REFUSED] });
    const b = betaForm(p);
    b.fillStep1(); await b.next(); b.fillStep2();
    if (how === "token") { await p.arrive(); await answer(p.widgets[0], "bad"); }
    await b.press();
    if (how === "blocked") await p.block();
    assert.equal(b.banner(), words, how);
    assert.equal(b.$("first_name").value, "Sam");
    assert.equal(b.$("cgm_model").value, "dexcom_g7");
    assert.equal(b.$("submitBtn").disabled, false);
    assert.equal(b.$("submitBtn").textContent, "Join the beta");
  }
});

test("the beta form: a check the person leaves sends nothing", { skip }, async () => {
  const p = makePage("beta/index.html");
  const b = betaForm(p);
  b.fillStep1(); await p.arrive(); await b.next(); b.fillStep2(); await b.press();
  p.widgets[0].options["before-interactive-callback"]();
  await p.tick(90000);
  assert.equal(p.calls.length, 0);
  assert.equal(b.line(), UNFINISHED);
  assert.equal(b.$("submitBtn").disabled, false);
});

test("the release opt-in gets a token of its own, and says so when it is not turned on", { skip }, async () => {
  for (const [second, words] of [[OK, ""], [REFUSED, OPT_IN], [new Error("offline"), OPT_IN]]) {
    const p = makePage("beta/index.html", { replies: [{ status: 200, body: { status: "waitlist" } }, second] });
    const b = betaForm(p);
    b.fillStep1({ optIn: true }); await p.arrive(); await b.next(); b.fillStep2();
    await answer(p.widgets[0], "for-signup");
    await b.press();
    await p.tick(1);
    assert.equal(p.widgets.length, 2);
    assert.ok(p.widgets[1].el.closest("#success"), "on the screen the person now sees");
    assert.equal(p.calls.length, 1);
    await answer(p.widgets[1], "for-release");
    assert.equal(p.calls[1].body["cf-turnstile-response"], "for-release");
    assert.equal(p.calls[1].body.source, "beta_form");
    assert.equal(p.d.querySelector("#success .botcheck-line").textContent, words);
  }
});

test("copy rules: no dashes and no we in the words of the check", () => {
  for (const words of [BLOCKED, UNSUPPORTED, UNFINISHED, ASK, WAIT, OPT_IN]) {
    assert.ok(CHECK_JS.includes(`"${words}"`), words);
    assert.ok(!/[\u2013\u2014]/.test(words) && !/\b(we|our|us)\b/i.test(words), words);
  }
  assert.ok(!/[\u2013\u2014]/.test(CHECK_JS));
});
