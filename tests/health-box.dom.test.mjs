// DOM tests for the health agreement box on /beta/: the real page and script in jsdom, a stand-in for the network. Nothing reaches a server.
//
//   JSDOM_DIR=<dir with jsdom in node_modules> node --test tests/health-box.dom.test.mjs
// Without JSDOM_DIR (or an installed jsdom) the DOM tests here are SKIPPED with "NO VERDICT".
//
// HELD HERE: the box holds the approved words, starts empty and is its own box; whoever is asked the health questions has to tick it; a person on Android
// or outside the US is shown no box, is asked no health question and ends after step 1; a server that still asks everyone gets the box and step 2 after all;
// a server that refuses says so beside the box.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const HTML = read("beta/index.html");
const SCRIPT = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];
const CHECK_JS = read("botcheck.js");
const WORDS = "I agree that Eating Glasses may collect my health answers (or my teen's, if I am signing them up) on the next step: my diabetes type, whether I take insulin, my CGM model and whether my readings show up in Apple Health. This is my own choice, separate from the terms, and I can take it back by emailing hello@eatingglasses.com. See the Health Data policy.";
const MISSING = "Check the health answers box to continue.";
const REFUSAL = "Tick the box so Eating Glasses may use your health answers."; // supabase beta-join, errors.health_ok
const VERSION = "beta-health-2026-12-28";
const HEALTH_KEYS = ["diabetes_type", "insulin", "cgm_model", "cgm_other", "apple_health", "health_ok", "health_ok_version"];
const OK = { status: "waitlist" };
const NOTIFY = { status: "notify" };
const ASKS_ALL = { status: "invalid", errors: { diabetes_type: "Choose one.", insulin: "Choose one.", cgm_model: "Choose one." } };

let JSDOM = null;
try {
  const base = process.env.JSDOM_DIR ? path.join(path.resolve(process.env.JSDOM_DIR), "noop.js") : import.meta.url;
  const mod = await import(pathToFileURL(createRequire(base).resolve("jsdom")).href);
  JSDOM = mod.JSDOM ?? mod.default?.JSDOM ?? null;
} catch { /* every DOM test below is skipped, loudly */ }
const skip = JSDOM ? false : "NO VERDICT: jsdom is not installed (see the install line at the top of this file)";

const settle = () => new Promise((r) => setImmediate(() => setImmediate(r)));

function page({ replies = [OK], key = null } = {}) {
  const dom = new JSDOM(HTML.replace(/<script[\s\S]*?<\/script>/g, ""), { url: "https://eatingglasses.com/beta/?ref=pa01", runScripts: "outside-only" });
  const w = dom.window, d = w.document;
  const calls = [];
  w.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (body.action === "visit") return { status: 200, json: async () => ({}) };
    calls.push(body);
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    return { status: reply.status === "invalid" ? 400 : 200, json: async () => reply };
  };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  const widgets = [];
  if (key) {
    w.turnstile = { render(el, options) { widgets.push({ el, options }); return "w" + (widgets.length - 1); }, reset() {} };
    w.eval(CHECK_JS.replace(/var SITEKEY = "[^"]*";/, `var SITEKEY = "${key}";`));
  }
  w.eval(SCRIPT);
  const $ = (id) => d.getElementById(id);
  const tap = (id) => $(id).click();
  return {
    w, d, $, calls, widgets, tap,
    step1({ phone = "ph-iphone", us = "us-yes", box = true, contact = true } = {}) {
      tap(phone); tap(us);
      $("first_name").value = "Sam"; $("email").value = "a@b.co";
      if (contact) tap("contact_ok");
      if (box && $("health_ok")) tap("health_ok");
    },
    step2() { tap("dt-type1"); tap("ins-yes"); $("cgm_model").value = "dexcom_g7"; },
    async next() { tap("toStep2"); await settle(); },
    async enter() { $("joinForm").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); await settle(); },
    onStep: () => [1, 2].filter((n) => $("step" + n).classList.contains("show")),
    headline: () => $("successHeadline").textContent,
    done: () => $("success").classList.contains("show"),
    error: () => ($("err-health_ok").hidden ? "" : $("err-health_ok").textContent),
  };
}

test("the box: the approved words, empty at the start, its own box beside the two others, both links", () => {
  const d = HTML.replace(/<script[\s\S]*?<\/script>/g, "");
  const m = d.match(/<input type="checkbox" id="health_ok" name="health_ok"([^>]*)\/>\s*<label for="health_ok">([\s\S]*?)<\/label>/);
  assert.ok(m, "the box and its label");
  assert.ok(!/\bchecked\b/.test(m[1]), "starts empty");
  assert.match(m[1], /\brequired\b/);
  assert.match(m[1], /autocomplete="off"/, "a reload does not tick it");
  assert.equal(m[2].replace(/<[^>]+>/g, ""), WORDS);
  assert.match(m[2], /<a href="mailto:hello@eatingglasses\.com">/);
  assert.match(m[2], /<a href="\/chd\.html" target="_blank" rel="noopener">Health Data policy<\/a>/);
  for (const id of ["contact_ok", "health_ok", "notify_ok"]) assert.equal(d.split(`id="${id}"`).length, 2, id);
  assert.ok(d.indexOf('id="err-checks"') < d.indexOf('id="healthRow"'), "the other box's message stays beside its own box");
  assert.ok(d.indexOf('id="healthRow"') < d.indexOf('id="err-health_ok"'));
  assert.ok(!/[\u2013\u2014]/.test(m[2] + MISSING));
});

test("box empty: step 2 does not open, nothing is sent, it says what is missing and the focus is on the box", { skip }, async () => {
  for (const press of ["next", "enter"]) {
    const p = page();
    p.step1({ box: false });
    assert.equal(p.$("health_ok").checked, false);
    await p[press]();
    assert.deepEqual(p.onStep(), [1], press);
    assert.equal(p.calls.length, 0);
    assert.equal(p.error(), MISSING);
    assert.equal(p.d.activeElement, p.$("health_ok"));
    assert.equal(p.$("health_ok").getAttribute("aria-describedby"), "err-health_ok");
    assert.equal(p.$("err-health_ok").getAttribute("role"), "alert");
    assert.equal(p.$("err-checks").hidden, true);
    p.tap("health_ok");
    assert.equal(p.error(), "", "ticking it takes the message away");
  }
});

test("box ticked: step 2, and the sign-up carries health_ok with the name of these words", { skip }, async () => {
  const p = page();
  p.step1();
  await p.next();
  assert.deepEqual(p.onStep(), [2]);
  p.step2();
  await p.enter();
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0].health_ok, true);
  assert.equal(p.calls[0].health_ok_version, VERSION);
  assert.match(VERSION, /^[A-Za-z0-9._-]{1,40}$/);
  assert.equal(p.calls[0].diabetes_type, "type1");
  assert.equal(p.calls[0].ref, "pa01");
  assert.equal(p.headline(), "You're in!");
});

for (const [who, choice] of [["Android", { phone: "ph-android" }], ["outside the US", { us: "us-no" }]]) {
  test(`${who}: no box, no health question, the sign-up ends after step 1 with no health answer in it`, { skip }, async () => {
    for (const press of ["next", "enter"]) {
      const p = page({ replies: [NOTIFY] });
      p.step1({ ...choice, box: false });
      assert.equal(p.$("healthRow").hidden, true);
      assert.equal(p.$("toStep2").textContent, "Join the beta");
      assert.equal(p.d.querySelector("#step1 .progress").hidden, true, "there is no step 2 to count");
      await p[press]();
      assert.equal(p.calls.length, 1, press);
      for (const k of HEALTH_KEYS) assert.ok(!(k in p.calls[0]), k + " must not be sent");
      assert.equal(p.calls[0].email, "a@b.co");
      assert.equal(p.calls[0].contact_ok, true);
      assert.equal(p.calls[0].ref, "pa01");
      assert.equal(p.headline(), "Thanks, you're signed up.");
      assert.equal(p.done(), true);
    }
  });
}

test("a box ticked before Android was chosen is not sent", { skip }, async () => {
  const p = page({ replies: [NOTIFY] });
  p.step1();
  p.tap("ph-android");
  await p.next();
  assert.ok(!("health_ok" in p.calls[0]));
});

test("back to iPhone and US: the box and 'Next: your setup' come back", { skip }, () => {
  const p = page();
  p.tap("ph-android"); p.tap("us-yes");
  p.tap("ph-iphone");
  assert.equal(p.$("healthRow").hidden, false);
  assert.equal(p.$("toStep2").textContent, "Next: your setup");
  assert.equal(p.d.querySelector("#step1 .progress").hidden, false);
});

test("switch off (the server still asks everyone the health questions): the box appears and is asked for, then step 2", { skip }, async () => {
  const p = page({ replies: [ASKS_ALL, NOTIFY] });
  p.step1({ phone: "ph-android", box: false });
  await p.next();
  assert.deepEqual(p.onStep(), [1]);
  assert.equal(p.$("healthRow").hidden, false);
  assert.equal(p.error(), MISSING);
  assert.equal(p.d.activeElement, p.$("health_ok"));
  assert.equal(p.$("toStep2").disabled, false);
  assert.equal(p.$("toStep2").textContent, "Next: your setup");
  await p.next();
  assert.deepEqual(p.onStep(), [1], "not without the tick");
  p.tap("health_ok");
  await p.next();
  assert.deepEqual(p.onStep(), [2]);
  p.step2();
  await p.enter();
  assert.equal(p.calls.length, 2);
  assert.equal(p.calls[1].health_ok, true);
  assert.equal(p.calls[1].iphone, false);
  assert.equal(p.calls[1].diabetes_type, "type1");
  assert.equal(p.headline(), "Thanks, you're signed up.");
});

test("switch off, box already ticked: straight on to step 2", { skip }, async () => {
  const p = page({ replies: [ASKS_ALL] });
  p.step1();
  p.tap("us-no");
  await p.next();
  assert.equal(p.calls.length, 1, "the short sign-up was tried first");
  assert.ok(!("diabetes_type" in p.calls[0]));
  assert.deepEqual(p.onStep(), [2]);
});

test("a step 1 error from the server on the short sign-up stays on step 1 and asks nothing about health", { skip }, async () => {
  const p = page({ replies: [{ status: "invalid", errors: { ...ASKS_ALL.errors, email: "Enter a valid email address." } }] });
  p.step1({ phone: "ph-android", box: false });
  await p.next();
  assert.deepEqual(p.onStep(), [1]);
  assert.equal(p.$("healthRow").hidden, true);
  assert.equal(p.$("err-email").textContent, "Enter a valid email address.");
  assert.equal(p.$("toStep2").textContent, "Join the beta");
});

test("server refuses: its words are beside the box, on step 1, with the focus on the box", { skip }, async () => {
  const p = page({ replies: [{ status: "invalid", errors: { health_ok: REFUSAL } }] });
  p.step1(); await p.next(); p.step2(); await p.enter();
  assert.deepEqual(p.onStep(), [1]);
  assert.equal(p.error(), REFUSAL);
  assert.equal(p.d.activeElement, p.$("health_ok"));
  assert.equal(p.$("submitBtn").disabled, false);
});

test("the robot check on the short sign-up is under the step 1 button, and its token goes with it", { skip }, async () => {
  const p = page({ replies: [NOTIFY], key: "1x00000000000000000000AA" });
  p.step1({ phone: "ph-android", box: false });
  await p.next();
  assert.equal(p.widgets.length, 1);
  assert.ok(p.widgets[0].el.closest("#step1"));
  assert.equal(p.calls.length, 0);
  p.widgets[0].options.callback("tok"); await settle();
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0]["cf-turnstile-response"], "tok");
});
