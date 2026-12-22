// Is any page broken? Policy, scripts, local links, forms, link tokens, and the marks the uptime check reads.
//   node --test tests/pages.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { htmlFiles, inlineScripts, hashOf, policyFor, BACKEND } from "../scripts/csp.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const PAGES = htmlFiles();
const OWN_POLICY = (f) => f.startsWith("r/"); // that page has its own, stricter policy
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
    if (!OWN_POLICY(file)) assert.equal(policy, policyFor(html), "out of date: run node scripts/csp.mjs");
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

  test(`${file}: no form can put what was typed into the address`, () => {
    for (const [tag] of markup(html).matchAll(/<form\b[^>]*>/g)) assert.match(tag, /\smethod="post"/, tag);
  });
}

test("every script file parses", () => {
  const files = ["notify.js", ...["feedback", "confirm", "approve"].map((d) => `${d}/${d}.js`)];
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
    assert.equal(status.textContent, "This form did not load. Reload the page and try again.");
    assert.equal(status.className, "notify-status is-error");
    assert.ok(read(file).includes("<noscript><p class=\"notify-status is-error\">This form needs JavaScript. Turn it on and reload the page.</p></noscript>"));
  });
}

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
    assert.match(read(file), /tokenFromAddress\(win\.location\)/, file + ": boot reads the address");
  }
  const approve = reader("approve/approve.js", "paramsFromAddress");
  const plain = (v) => ({ token: v.token, pick: v.pick });
  assert.deepEqual(plain(approve({ hash: `#t=${A}&do=decline`, search: "" })), { token: A, pick: "decline" });
  assert.deepEqual(plain(approve({ hash: "#main", search: `?t=${A}` })), { token: A, pick: "approve" });
  assert.match(read("approve/approve.js"), /paramsFromAddress\(win\.location\)/);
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
