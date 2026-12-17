// Tests for the sign-up with no approval step (S96): the page after Submit, the moved questions, the form's small fixes, the home button.
//   node --test tests/signup-open-entry.test.mjs        (Node 18+; no dependencies, no network)
// The beta page script runs in a vm with a stub DOM and a stub fetch (never the network). The words are the founder-approved sheet's, character for character.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const BETA = read("beta/index.html");
const HOME = read("index.html");
const SCRIPT = [...BETA.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];
const TF = "https://testflight.apple.com/join/yFRJ9hD2";

const RADIO_GROUPS = new Set(["iphone", "in_us", "heard_from", "diabetes_type", "insulin"]);
const ANSWERS = { iphone: "yes", in_us: "yes", diabetes_type: "type1", insulin: "yes", cgm_model: "dexcom_g7", heard_from: "friend" };

// Fills in the form like a visitor and presses Submit; resolves with the stub page once the answer has been handled.
async function submit({ answers = {}, reply = { status: "waitlist", position: 7, message: "x" }, checks = {}, script = SCRIPT, reject = false } = {}) {
  const ans = { ...ANSWERS, ...answers };
  const els = {};
  const classes = (set) => ({ add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) });
  const mk = (id) => {
    const set = new Set();
    return { id, checked: false, hidden: false, value: "", textContent: "", className: "", disabled: false, href: "#", style: {}, classList: classes(set), _set: set,
      addEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() { this.focused = true; }, scrollIntoView() { this.scrolled = (this.scrolled || 0) + 1; }, querySelector: () => null, querySelectorAll: () => [], appendChild() {} };
  };
  const getEl = (id) => (els[id] ||= mk(id));
  const handlers = {};
  const form = getEl("joinForm");
  form.addEventListener = (ev, fn) => { handlers[ev] = fn; };
  form.querySelector = (sel) => {
    const name = (sel.match(/name="([a-z_]+)"/) || [])[1];
    if (/^input\[name="[a-z_]+"\]$/.test(sel)) return getEl("radio-" + name); // the first chip of a radio group (focus target)
    if (!name || !(name in ans) || ans[name] === null) return null;
    return /^select/.test(sel) ? (name === "cgm_model" ? { value: ans[name] } : null) : name === "cgm_model" ? null : { value: ans[name] };
  };
  form.querySelectorAll = (sel) => (sel === ".errtext" ? Object.values(els).filter((e) => e.id.startsWith("err-")) : []);
  getEl("first_name").value = "Sam";
  getEl("email").value = "sam@example.com";
  getEl("is_adult").checked = checks.is_adult !== false;
  getEl("contact_ok").checked = checks.contact_ok !== false;
  getEl("step1").classList.remove("show");
  const fetched = [];
  const ctx = {
    document: { getElementById: (id) => (RADIO_GROUPS.has(id) ? null : getEl(id)), // a radio question has no element of its own with that id, as on the real page
      querySelectorAll: () => [], createElement: () => mk("new") },
    window: { matchMedia: () => ({ matches: false }) },
    location: { search: "" }, URLSearchParams, sessionStorage: { getItem: () => null, setItem() {} }, setTimeout, navigator: {},
    fetch: (url, opts) => { fetched.push(JSON.parse(opts.body)); return reject ? Promise.reject(new TypeError("x")) : Promise.resolve({ json: () => Promise.resolve(reply) }); },
  };
  vm.runInNewContext(script, ctx);
  handlers.submit({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 30));
  return { els, fetched, text: (id) => els[id].textContent, success: els.success._set.has("show") };
}

// ── W3: the page after Submit ────────────────────────────────────────────────────────────────

test("US iPhone sign-up: 'You're in!', the install button with the TestFlight link, and the two approved lines", async () => {
  const r = await submit();
  assert.equal(r.fetched.length, 1);
  assert.equal(r.success, true);
  assert.equal(r.text("successHeadline"), "You're in!");
  assert.equal(r.els.installNow.hidden, false);
  assert.equal(r.els.installBtn.href, TF);
  assert.equal(r.text("successBody"), "The button above works on its own. Eating Glasses also emails you this link; if it has not arrived in a few minutes, use the button.");
  assert.equal(r.els.successHeadline.focused, true, "the headline takes focus so a screen reader announces it");
});

test("the install block's own words: heading, button, and the line under the button", () => {
  const block = BETA.slice(BETA.indexOf('<div class="install" id="installNow" hidden>'), BETA.indexOf('<p id="successBody">'));
  assert.match(block, /<h3>Install it now<\/h3>/);
  assert.match(block, /<a class="btn btn-primary" id="installBtn" href="#">Install on TestFlight<\/a>/);
  assert.match(block, /<p>Open this page on your iPhone and tap the button\.<\/p>/);
  assert.ok(!/Spam|Junk|Promotions|invite is also on its way/.test(BETA), "the old spam line is gone");
  assert.ok(!/id="successNum"|You're #|#" \+ position|on the list/.test(BETA), "no place in a list anywhere on the page");
});

test("a repeat sign-up is answered exactly like a new one: no number, no 'already', the same screen", async () => {
  const fresh = await submit({ reply: { status: "waitlist", position: 41, message: "You're on the list." } });
  const again = await submit({ reply: { status: "waitlist", position: 3, message: "You're already on the list." } });
  for (const id of ["successHeadline", "successBody"]) assert.equal(again.text(id), fresh.text(id), id);
  assert.equal(again.els.installBtn.href, TF);
  assert.equal(again.els.installNow.hidden, false);
  const everything = Object.values(again.els).map((e) => e.textContent).join(" ");
  assert.ok(!/#\s?\d|already|position/i.test(everything), everything);
});

test("Android or outside the US: 'Thanks, you're signed up.', the approved paragraph, and no install link", async () => {
  for (const answers of [{ iphone: "no" }, { in_us: "no" }]) {
    const r = await submit({ answers, reply: { status: "notify", position: 9, message: "x" } });
    assert.equal(r.text("successHeadline"), "Thanks, you're signed up.");
    assert.equal(r.text("successBody"), "The beta is US and iPhone only for now. Eating Glasses will email you the day Android or your country opens up. Nothing else to do.");
    assert.equal(r.els.installNow.hidden, true);
    assert.ok(!r.els.installBtn || r.els.installBtn.href === "#", "the link is never put on the button");
  }
});

test("a repeat Android sign-up reads the same as a new one", async () => {
  const a = await submit({ reply: { status: "notify", position: 1, message: "a" } });
  const b = await submit({ reply: { status: "notify", position: 2, message: "You're already on the list." } });
  assert.equal(a.text("successBody"), b.text("successBody"));
  assert.equal(a.text("successHeadline"), b.text("successHeadline"));
});

test("with no usable TestFlight link on the page: no button, no promise about one, the page still works", async () => {
  const r = await submit({ script: SCRIPT.replace(`var TESTFLIGHT_URL = "${TF}";`, 'var TESTFLIGHT_URL = "";') });
  assert.notEqual(r.text("successHeadline"), "", "headline");
  assert.equal(r.success, true);
  assert.equal(r.els.installNow.hidden, true);
  assert.equal(r.text("successBody"), "");
  const other = await submit({ script: SCRIPT.replace(`var TESTFLIGHT_URL = "${TF}";`, 'var TESTFLIGHT_URL = "https://example.com/join/abc";') });
  assert.equal(other.els.installNow.hidden, true, "any other host is ignored");
});

test("the server's own message and position are never shown on the success screen", async () => {
  const r = await submit({ reply: { status: "waitlist", position: 12345, message: "SERVER-WORDS-12345" } });
  assert.ok(!Object.values(r.els).some((e) => /12345|SERVER-WORDS/.test(String(e.textContent))));
});

// ── W5.3: iPhone and US questions at the top of the form ──────────────────────────────────

test("iPhone and US are the first questions of step 1, with the not-eligible note, and no longer on step 2", () => {
  const step1 = BETA.slice(BETA.indexOf('<div class="step show" id="step1"'), BETA.indexOf('<div class="step" id="step2"'));
  const step2 = BETA.slice(BETA.indexOf('<div class="step" id="step2"'), BETA.indexOf("</form>"));
  const at = (s, needle) => { const i = s.indexOf(needle); assert.ok(i >= 0, needle); return i; };
  assert.ok(at(step1, 'id="lbl-iphone"') < at(step1, 'id="lbl-in_us"'));
  assert.ok(at(step1, 'id="lbl-in_us"') < at(step1, 'id="notifyNote"'));
  assert.ok(at(step1, 'id="notifyNote"') < at(step1, 'for="first_name"'));
  assert.ok(!/name="iphone"|name="in_us"|lbl-iphone|lbl-in_us|notifyNote|err-iphone|err-in_us/.test(step2));
  assert.ok(at(step1, 'role="radiogroup" aria-labelledby="lbl-iphone"') > 0 && at(step1, 'role="radiogroup" aria-labelledby="lbl-in_us"') > 0, "screen readers get a labelled group");
  assert.match(BETA, /id="notifyNote" role="status" aria-live="polite" hidden>\s*The beta is US and iPhone only for now\. Eating Glasses will email you the day Android or your country opens up\.\s*<\/div>/);
});

test("step 1 will not continue without iPhone and US answered, and step 2 no longer asks", async () => {
  for (const missing of ["iphone", "in_us"]) {
    const r = await submit({ answers: { [missing]: null } });
    assert.equal(r.fetched.length, 0, "nothing is sent");
    assert.equal(r.text("err-" + missing), "Choose one.");
    assert.equal(r.els.step1._set.has("show"), true, "the visitor is brought back to the question");
  }
  const ok = await submit();
  assert.equal(ok.text("err-iphone"), "");
  assert.equal(ok.text("err-in_us"), "");
  assert.deepEqual([ok.fetched[0].iphone, ok.fetched[0].in_us], [true, true], "the payload the server validates is unchanged");
  const android = await submit({ answers: { iphone: "no", in_us: "no" } });
  assert.deepEqual([android.fetched[0].iphone, android.fetched[0].in_us], [false, false]);
});

test("the server's own errors for iphone and in_us bring the visitor back to step 1", async () => {
  const r = await submit({ reply: { status: "invalid", errors: { iphone: "Choose one." } } });
  assert.equal(r.els.step1._set.has("show"), true);
  assert.equal(r.text("err-iphone"), "Choose one.");
});

// ── W5.4: error handling and the boxes ────────────────────────────────────────────────────────

test("the first two boxes are required, the third is marked optional and never required", async () => {
  assert.match(BETA, /<label for="notify_ok">Also email me about the App Store release \(optional\)<\/label>/);
  assert.ok(!/id="notify_ok"[^>]*required/.test(BETA));
  assert.match(BETA, /id="is_adult" name="is_adult" required/);
  assert.match(BETA, /id="contact_ok" name="contact_ok" required/);
  for (const checks of [{ is_adult: false }, { contact_ok: false }, { is_adult: false, contact_ok: false }]) {
    const r = await submit({ checks });
    assert.equal(r.fetched.length, 0);
    assert.equal(r.text("err-checks"), "Check the first two boxes to continue.");
    assert.equal(r.els["err-checks"].hidden, false);
  }
  assert.ok(!BETA.includes("Both boxes above are required"));
  const adultOnly = await submit({ checks: { is_adult: false } });
  assert.equal(adultOnly.els.is_adult.focused, true, "S96 fix: the first unticked required box takes focus, so a keyboard or screen reader user is taken to it");
  const contactOnly = await submit({ checks: { contact_ok: false } });
  assert.equal(contactOnly.els.contact_ok.focused, true);
  assert.notEqual(contactOnly.els.is_adult.focused, true);
});

test("an error scrolls into view: the banner for a server answer, the first message for a form problem", async () => {
  const thr = await submit({ reply: { status: "throttled", message: "Too many sign-ups right now. Please try again in an hour." } });
  assert.equal(thr.text("statusBanner"), "Too many sign-ups right now. Please try again in an hour.");
  assert.ok(thr.els.statusBanner.scrolled >= 1, "banner scrolled");
  const net = await submit({ reject: true });
  assert.equal(net.text("statusBanner"), "Couldn't reach the server. Check your connection and try again.");
  assert.ok(net.els.statusBanner.scrolled >= 1);
  const bad = await submit({ checks: { is_adult: false } });
  assert.ok(bad.els["err-checks"].scrolled >= 1, "the form problem is brought into view");
  assert.match(BETA, /id="statusBanner" class="status-banner" role="alert"/);
});

test("a page without scrollIntoView still shows its errors (the helper never throws)", async () => {
  const r = await submit({ script: SCRIPT.replace('typeof el.scrollIntoView === "function"', "false"), reply: { status: "throttled", message: "x" } });
  assert.equal(r.text("statusBanner"), "x");
});

// ── W5.1: the swipe story ──────────────────────────────────────────────────────────────────────

test("the sign-up page's first screen has a 'Join the beta' button to the form, and the counters say 'of 4'", () => {
  const sw1 = BETA.slice(BETA.indexOf('<section class="sw-slide" id="sw1">'), BETA.indexOf('<article class="sw-frame"'));
  assert.match(sw1, /<p class="sw-kk">1 of 4<\/p><h2>Evenings tend to run high\.<\/h2><a class="btn sw-btn" href="#join">Join the beta<\/a>/);
  assert.ok(BETA.includes('<p class="sw-kk">2 of 4</p>') && BETA.includes('<p class="sw-kk">3 of 4 · sample data</p>'));
  assert.ok(!/of 3/.test(BETA.slice(BETA.indexOf('id="swStory"'), BETA.indexOf('id="swDots"'))));
  assert.equal((BETA.match(/<a class="btn sw-btn" href="#join">Join the beta<\/a>/g) || []).length, 2, "first and last page");
  assert.ok(BETA.includes('<div class="panel" id="join">'), "the target exists");
});

// ── W5.2: the home page ─────────────────────────────────────────────────────────────────────────

test("home: the main button is 'Join the beta on iPhone' to /beta/, 'private beta' is gone, and the App Store form stays", () => {
  assert.match(HOME, /<a class="btn btn-primary" href="\/beta\/">Join the beta on iPhone<\/a>/);
  assert.ok(!/private beta/i.test(HOME));
  assert.equal((HOME.match(/in beta now\. Public launch planned for early 2027\./g) || []).length, 3, "the visible line, the page's JSON-LD answer and the Questions answer");
  assert.ok(HOME.includes(">Tell me</button>"));
  const hero = HOME.slice(HOME.indexOf('class="band band-or on-or hero"'), HOME.indexOf('<form class="notify"'));
  assert.ok(hero.indexOf("Join the beta on iPhone") > hero.indexOf('<p class="lead">') && hero.indexOf("Join the beta on iPhone") > 0, "the button sits with the hero text, above the notify form");
});

// ── copy rules for every string added here ─────────────────────────────────────────────────────────

test("copy rules on the new strings: no dash, no 'we', 'our' or 'us' as a word, none of the banned claims", () => {
  const strings = [
    "You're in!", "Thanks, you're signed up.", "Open this page on your iPhone and tap the button.",
    "The button above works on its own. Eating Glasses also emails you this link; if it has not arrived in a few minutes, use the button.",
    "The beta is US and iPhone only for now. Eating Glasses will email you the day Android or your country opens up. Nothing else to do.",
    "The beta is US and iPhone only for now. Eating Glasses will email you the day Android or your country opens up.",
    "Check the first two boxes to continue.", "Also email me about the App Store release (optional)", "Join the beta on iPhone", "On iPhone, in beta now. Public launch planned for early 2027.",
  ];
  for (const s of strings) {
    assert.ok(!/[–—]/.test(s), s);
    assert.ok(!/\b(we|our|us|safe|diabetics|free|first|only)\b/.test(s.replace(/\bfirst two boxes\b/, "").replace(/US and iPhone only for now/g, "")), s);
  }
});

// -- S96 finish: no "round" line, "beta" not "private beta", and focus plus announcement on a form error --

test("the setup step no longer says anything about rounds, and keeps its heading", () => {
  assert.ok(!BETA.includes("right round"));
  assert.match(BETA, /<legend>Your setup<\/legend>/);
});

test("no member-facing page says private beta", () => {
  for (const f of ["index.html", "beta/index.html", "cgm-data-chatbot/index.html", "overnight-lows/index.html", "weekly-cgm-report/index.html", "clinicians.html", "llms.txt"]) {
    assert.ok(!/private beta/i.test(read(f)), f);
  }
});

test("every error message is announced (role alert) and a radio question's error moves focus to its first chip", async () => {
  for (const m of BETA.matchAll(/<span class="errtext" id="err-[a-z_]+"[^>]*>/g)) assert.match(m[0], /role="alert"/);
  const r = await submit({ answers: { iphone: null } });
  assert.equal(r.fetched.length, 0);
  assert.equal(r.text("err-iphone"), "Choose one.");
  assert.equal(r.els["radio-iphone"].focused, true, "keyboard and VoiceOver focus land on the first chip of the question with the error");
});
