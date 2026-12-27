// Is any page broken? Policy, scripts, local links, forms, link tokens, and the marks the uptime check reads.
//   node --test tests/pages.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { htmlFiles, inlineScripts, hashOf, policyFor, BACKEND } from "../scripts/csp.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const PAGES = htmlFiles();
const OWN_POLICY = (f) => f.startsWith("r/"); // that page has its own, stricter policy
// The policy in words, the hashes taken out. scripts/csp.mjs writes the policy, so it cannot also judge it: a change there has to be made here too.
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src https://pnnqxzqpfjsliwymmecv.supabase.co; base-uri 'none'; form-action 'none'";
// The pages with a sign-up form, and only they, may also run and frame the robot check.
const CHECKED = ["beta/index.html", "cgm-data-chatbot/index.html", "index.html", "overnight-lows/index.html", "weekly-cgm-report/index.html"];
const CHECKED_POLICY = POLICY.replace("script-src 'self';", "script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com;");
const NOT_LOADED = "This form did not load. Reload the page and try again.";
const markup = (html) => html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g, "$1</script>").replace(/<!--[\s\S]*?-->/g, "");

test("the pages are found", () => {
  for (const f of ["index.html", "beta/index.html", "feedback/index.html", "confirm/index.html", "privacy.html"]) assert.ok(PAGES.includes(f), f);
});

for (const file of PAGES) {
  const html = read(file);

  test(`${file}: the policy is there, early, and lets the page's own scripts run`, () => {
    const metas = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/g)];
    assert.equal(metas.length, 1, "one policy");
    const policy = metas[0][1];
    const first = html.search(/<(script|link|style|img)\b/i);
    assert.ok(first < 0 || metas[0].index < first, "the policy comes before anything it governs");
    if (!OWN_POLICY(file)) {
      assert.equal(policy, policyFor(html), "out of date: run node scripts/csp.mjs");
      assert.equal(policy.replace(/ 'sha256-[A-Za-z0-9+/=]+'/g, ""), CHECKED.includes(file) ? CHECKED_POLICY : POLICY, "the policy allows something else");
      assert.equal(html.includes('src="/botcheck.js"'), CHECKED.includes(file), "the check belongs on the pages with a sign-up form");
    }
    const scriptSrc = policy.match(/script-src ([^;]*)/)[1];
    assert.ok(!/unsafe-/.test(scriptSrc), "no unsafe script source");
    for (const code of inlineScripts(html)) assert.ok(scriptSrc.includes(hashOf(code)), "an inline script would be refused: run node scripts/csp.mjs");
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /form-action 'none'/);
  });

  test(`${file}: nothing the policy would refuse, every script parses, every local file exists`, () => {
    assert.match(html.trimEnd(), /<\/html>$/i, "the page is cut short");
    const body = markup(html);
    assert.ok(!/<[^>]+\son[a-z]+\s*=/i.test(body), "no inline event handler");
    assert.ok(!/(href|src|action)="javascript:/i.test(body), "no javascript: address");
    for (const code of inlineScripts(html)) assert.doesNotThrow(() => new vm.Script(code, { filename: file }));
    for (const [, src] of html.matchAll(/<script\b[^>]*\ssrc="([^"]*)"/g)) assert.ok(src.startsWith("/") && !src.startsWith("//"), "a script from somewhere else: " + src);
    for (const [, url] of body.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      if (!url || /^([a-z]+:|#|\/\/)/i.test(url)) continue;
      const clean = url.split(/[?#]/)[0];
      let target = clean.startsWith("/") ? path.join(ROOT, clean) : path.join(ROOT, path.dirname(file), clean);
      if (existsSync(target) && statSync(target).isDirectory()) target = path.join(target, "index.html");
      assert.ok(existsSync(target), `${url} has no file`);
    }
  });

  test(`${file}: no form can put what was typed into the address, and a form whose script is missing says so`, () => {
    const forms = [...markup(html).matchAll(/<form\b[^>]*>/g)];
    for (const [tag] of forms) assert.match(tag, /\smethod="post"/, tag);
    if (forms.length) assert.ok(inlineScripts(html.split("</head>")[0]).some((code) => code.includes(NOT_LOADED)), "the script in the head that says so");
  });
}

test("every script file parses", () => {
  const files = ["notify.js", "botcheck.js", ...["feedback", "confirm", "approve"].map((d) => `${d}/${d}.js`)];
  if (existsSync(path.join(ROOT, "r"))) files.push(...readdirSync(path.join(ROOT, "r")).filter((f) => f.endsWith(".js")).map((f) => "r/" + f));
  for (const f of files) assert.doesNotThrow(() => new vm.Script(read(f), { filename: f }), f);
});

test("every address a script posts to is one the policy allows", () => {
  for (const f of ["notify.js", "feedback/feedback.js", "confirm/confirm.js", "approve/approve.js", "beta/index.html"]) {
    const urls = [...read(f).matchAll(/var [A-Z_]*URL = "(https:[^"]*\/functions\/[^"]*)"/g)].map((m) => m[1]);
    assert.ok(urls.length > 0, f + ": no address found");
    for (const u of urls) assert.ok(u.startsWith(BACKEND + "/"), u);
  }
});

// A stand-in element, for scripts that only need somewhere to put things. It keeps its listeners in `on`.
const el = () => ({
  on: {}, attrs: {}, style: {}, classList: { add() {}, remove() {}, contains: () => false }, textContent: "", className: "", firstChild: null,
  addEventListener(type, fn) { this.on[type] = fn; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute() {}, appendChild(c) { return c; },
  querySelector: () => null, querySelectorAll: () => [], focus() { this.focused = true; }, scrollIntoView() { this.inView = true; }
});

const NOTIFY_PAGES = ["index.html", "overnight-lows/index.html", "weekly-cgm-report/index.html", "cgm-data-chatbot/index.html"];
for (const file of NOTIFY_PAGES) {
  test(`${file}: when /notify.js did not load, a press says so and sends nothing`, () => {
    const code = inlineScripts(read(file)).find((c) => c.includes('addEventListener("submit"'));
    let listener;
    vm.runInNewContext(code, { window: { addEventListener: (type, fn) => { assert.equal(type, "submit"); listener = fn; } } });
    const status = { textContent: "", className: "notify-status" };
    let prevented = 0;
    const press = (handled) => listener({ defaultPrevented: handled, preventDefault: () => prevented++, target: { querySelector: () => status } });
    press(true); // notify.js ran and took the press: this script stays out of it
    assert.deepEqual([prevented, status.textContent], [0, ""]);
    press(false);
    assert.equal(prevented, 1);
    assert.equal(status.textContent, NOT_LOADED);
    assert.equal(status.className, "notify-status is-error");
    // a slow connection: the press came first, then the file arrives and the form works, so the line goes
    const form = Object.assign(el(), { getAttribute: () => "home", querySelector: (sel) => (sel === ".notify-status" ? status : el()) });
    vm.runInNewContext(read("notify.js"), { document: { querySelectorAll: () => [form] } });
    assert.deepEqual([status.textContent, status.className], ["", "notify-status"]);
    if (file === "index.html") assert.match(read(file), /\.hero \.notify \.is-error\{[^}]*background:#fef2f2/, "red words on the orange panel need a light box behind them");
    assert.ok(read(file).includes("<noscript><p class=\"notify-status is-error\">This form needs JavaScript. Turn it on and reload the page.</p></noscript>"));
  });
}

test("beta/index.html: when the form's own script did not run, a press says so and sends nothing", () => {
  const html = read("beta/index.html");
  const guard = inlineScripts(html).find((c) => c.includes(NOT_LOADED));
  assert.ok(guard && html.indexOf(NOT_LOADED) < html.indexOf("</head>"), "it is in the page before the form is");
  for (const [, id] of guard.matchAll(/getElementById\("([^"]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  const nodes = { joinForm: Object.assign(el(), { contains: (n) => n.inForm }), statusBanner: el() };
  const document = Object.assign(el(), { getElementById: (id) => (nodes[id] ||= el()), createElement: el });
  const context = vm.createContext({ window: {}, document, location: { search: "" }, URLSearchParams });
  vm.runInContext(guard, context);
  const banner = nodes.statusBanner;
  const press = (type, tag, inForm = true) => {
    let stopped = 0;
    Object.assign(banner, { textContent: "", className: "status-banner", inView: false });
    document.on[type]({ type, target: { inForm, closest: (sel) => (sel === tag ? {} : null) }, preventDefault: () => stopped++ });
    return [stopped, banner.textContent];
  };
  assert.deepEqual(press("click", "input"), [0, ""], "an answer is not a press");
  assert.deepEqual(press("click", "button", false), [0, ""], "the rest of the page is left alone");
  assert.deepEqual(press("submit", "form"), [1, NOT_LOADED], "Enter");
  assert.deepEqual(press("click", "button"), [1, NOT_LOADED], "Next: your setup");
  assert.deepEqual([banner.className, banner.inView], ["status-banner show err", true]);
  const main = inlineScripts(html).pop();
  assert.throws(() => vm.runInContext(main.replace('form.addEventListener("submit"', 'stopHere("submit"'), context), /stopHere is not defined/); // a script that stops half way is not ready
  assert.deepEqual(press("click", "button"), [1, NOT_LOADED]);
  vm.runInContext(main, context); // a slow connection: the script arrives after the press, so the line goes and the guard stays out of it
  assert.deepEqual([banner.textContent, banner.className], ["", "status-banner"]);
  assert.deepEqual(press("click", "button"), [0, ""]);
  assert.ok(html.includes('<noscript><p class="errtext">This form needs JavaScript. Turn it on and reload the page.</p></noscript>'));
});

const uuid = "01234567-89ab-cdef-0123-456789abcdef.";
const LINK_PAGES = [
  { dir: "feedback", name: "EGFeedback", key: "t", id: "", words: NOT_LOADED },
  { dir: "confirm", name: "EGConfirm", key: "s", id: uuid, words: "This page did not load. Reload the page, or reply to the email with this link and say stop." },
  { dir: "approve", name: "EGApprove", key: "t", id: "", words: "This page did not load. Reload the page and try again." }
];
for (const { dir, name, key, id, words } of LINK_PAGES) {
  test(`${dir}/index.html: when its script file did not load, the card says so`, () => {
    const start = inlineScripts(read(`${dir}/index.html`)).pop();
    const run = (globals) => {
      const card = el();
      const window = { document: { getElementById: (x) => (x === "app" ? card : null) }, ...globals };
      try { vm.runInNewContext(start, Object.assign(window, { window })); } catch { /* it goes on to the console */ }
      return [card.textContent, card.className];
    };
    assert.deepEqual(run({}), [words, "status-banner err show"]);
    assert.deepEqual(run({ [name]: { boot() { throw new Error("stopped"); } } }), [words, "status-banner err show"]);
    let booted = 0;
    assert.deepEqual(run({ [name]: { boot(win) { booted += win[name] ? 1 : 0; } } }), ["", ""]);
    assert.equal(booted, 1);
  });

  test(`${dir}/: the link after # opens, "Skip to content" keeps it in the address, and a second link in the same tab opens`, async () => {
    const link = (letter) => `#${key}=${id}${letter.repeat(43)}`;
    const nodes = { "a.skip": el(), main: el(), app: el() };
    const on = {}, asked = [];
    let reloads = 0;
    const win = {
      location: { hash: link("A"), search: `?${key}=cut`, reload: () => reloads++ }, addEventListener: (type, fn) => { on[type] = fn; },
      fetch: (url, init) => { asked.push(JSON.parse(init.body).token); return new Promise(() => {}); },
      document: { querySelector: (sel) => nodes[sel] || null, getElementById: (x) => nodes[x] || null, createElement: el, createTextNode: el }
    };
    const started = createRequire(import.meta.url)(`../${dir}/${dir}.js`).boot(win);
    if (dir === "confirm") assert.equal(await started, "ready"); // that page asks the server nothing until the button is pressed
    assert.deepEqual(asked, dir === "confirm" ? [] : ["A".repeat(43)], "the link after # is the one that opens");
    let stopped = 0;
    nodes["a.skip"].on.click({ preventDefault: () => stopped++ });
    assert.deepEqual([stopped, nodes.main.focused, nodes.main.attrs.tabindex], [1, true, "-1"], "the focus moves, the address stays");
    const go = (hash) => { win.location.hash = hash; on.hashchange(); return reloads; };
    assert.equal(go(link("A") + "&x=1"), 0, "the same link: what was typed stays");
    assert.equal(go(link("B")), 1, "another link");
    assert.equal(go(`#${key}=cut`), 2, "a link that opens nothing must not stay under the first one's answer");
    if (dir === "approve") assert.equal(go(link("A") + "&do=decline"), 3, "the same sign-up, another answer");
  });
}

test("confirm/index.html: the card is not empty while its script is on the way", () => {
  assert.match(read("confirm/index.html"), /#app:empty::before\{ content:"Loading\.\.\."/);
});

// The address readers are inside each script; load the file with the one reader added to what it hands out.
function reader(file, name) {
  const source = read(file);
  assert.ok(source.includes("return { API_URL"), file);
  const module = { exports: {} };
  vm.runInNewContext(source.replace("return { API_URL", `return { reader: ${name}, API_URL`), { module, URLSearchParams });
  return module.exports.reader;
}

test("link tokens are read from after # and, for earlier links, from after ?", () => {
  const A = "A".repeat(43), B = "B".repeat(43), uuid = "01234567-89ab-cdef-0123-456789abcdef.";
  for (const [file, key, T, U] of [["feedback/feedback.js", "t", A, B], ["confirm/confirm.js", "s", uuid + A, uuid + B]]) {
    const from = reader(file, "tokenFromAddress");
    assert.equal(from({ hash: `#${key}=${T}`, search: "" }), T, file);
    assert.equal(from({ hash: "", search: `?${key}=${T}` }), T, file);
    assert.equal(from({ search: `?${key}=${T}` }), T, file);
    assert.equal(from({ hash: "#main", search: `?${key}=${T}` }), T, file);
    assert.equal(from({ hash: `#${key}=${T}`, search: `?${key}=${U}` }), T, file);
    assert.equal(from({ hash: "#main", search: "" }), null, file);
  }
  const approve = reader("approve/approve.js", "paramsFromAddress");
  const plain = (v) => ({ token: v.token, pick: v.pick });
  assert.deepEqual(plain(approve({ hash: `#t=${A}&do=decline`, search: "" })), { token: A, pick: "decline" });
  assert.deepEqual(plain(approve({ hash: "#main", search: `?t=${A}` })), { token: A, pick: "approve" });
});

test("the uptime check runs on a schedule, a wrong page counts as down, and its marks are in the pages today", () => {
  const yml = read(".github/workflows/uptime.yml");
  assert.match(yml, /^ {4}- cron: '[1-9]\d?,[1-9]\d? \* \* \* \*'/m, "twice an hour, away from the start of the hour, when GitHub drops the most runs");
  assert.ok(yml.includes('if [ "$apex" = "200" ] && [ -z "$wrong" ]; then echo "ok=true"'), "a page without its mark is not ok");
  const marks = [...yml.matchAll(/^\s*has (\S+)\s+'([^']*)'/gm)].map(([, url, mark]) => [url, mark]);
  assert.deepEqual(marks, [
    ["/", 'data-notify-source="home"'],
    ["/notify.js", "pnnqxzqpfjsliwymmecv.supabase.co/functions/v1/notify-join"],
    ["/beta/", 'id="joinForm"'],
    ["/beta/", "pnnqxzqpfjsliwymmecv.supabase.co/functions/v1/beta-join"],
    ["/feedback/", "/feedback/feedback.js"],
    ["/confirm/", "/confirm/confirm.js"],
    ["/privacy.html", "Privacy"]
  ]);
  for (const [url, mark] of marks) assert.ok(read(url.endsWith("/") ? url.slice(1) + "index.html" : url.slice(1)).includes(mark), `${url}: ${mark}`);
  for (const [, action] of yml.matchAll(/uses: (\S+)/g)) assert.match(action, /^actions\/github-script@[0-9a-f]{40}$/, "a step that can write is named by its full commit id");
});

test("every pull request and every push to main runs every test file", () => {
  const yml = read(".github/workflows/test.yml");
  assert.match(yml, /^on:\r?\n {2}pull_request:\r?\n {2}push:\r?\n {4}branches: \[main\]\r?$/m);
  assert.match(yml, /^ {6}- run: JSDOM_DIR="\$RUNNER_TEMP\/dom" node --test --test-concurrency=1 tests\/\*\.test\.mjs\r?$/m);
});

test("security.txt names a contact and has not run out", () => {
  const txt = read(".well-known/security.txt");
  assert.match(txt, /^Contact: mailto:support@eatingglasses\.com$/m);
  assert.ok(Date.parse(txt.match(/^Expires: (.+)$/m)[1]) > Date.now(), "set a new Expires date, at most a year ahead");
});
