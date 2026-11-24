// Tests for beta/index.html: what a ?ref= code may and may not do (S89).
//   node --test tests/beta-page.test.mjs        (Node 18+; no dependencies, no network)
// Held here: a valid ref code never answers "How did you hear about Eating Glasses?" for the visitor
// (podcast, landing page and Facebook codes look exactly like printed-card codes, and the site has no list that tells them apart),
// while the code is still sent as ref in the visit ping and in the sign-up payload. The page script runs in a vm with a stub DOM.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(path.join(ROOT, "beta", "index.html"), "utf8");
const SCRIPT = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];

function run(search, script = SCRIPT) {
  const els = {};
  const mk = (id) => ({ id, checked: false, hidden: false, value: "", textContent: "", className: "", style: {}, classList: { add() {}, remove() {} }, addEventListener() {}, setAttribute() {}, scrollIntoView() {}, querySelector: () => null, querySelectorAll: () => [], appendChild() {} });
  const getEl = (id) => (els[id] ||= mk(id));
  const pings = [];
  const form = getEl("joinForm");
  form.querySelector = () => null;
  const ctx = {
    document: { getElementById: getEl, querySelectorAll: () => [], createElement: () => mk("new") },
    location: { search },
    URLSearchParams,
    sessionStorage: { getItem: () => null, setItem() {} },
    fetch: (url, opts) => { pings.push(JSON.parse(opts.body)); return Promise.resolve({ json: () => Promise.resolve({}) }); },
    setTimeout,
    navigator: {},
  };
  vm.runInNewContext(script, ctx);
  return { els, pings };
}

for (const code of ["sm01", "ms01", "bn01", "ds01", "lp01", "ou"]) {
  test(`?ref=${code}: nothing is pre-selected, the code is still sent as ref`, () => {
    const { els, pings } = run("?ref=" + code);
    for (const id of ["hf-flyer", "hf-support_group", "hf-event", "hf-friend", "hf-clinician", "hf-other"]) {
      assert.notEqual(els[id]?.checked, true, id + " must not be pre-selected");
    }
    assert.deepEqual(pings, [{ action: "visit", ref: code }]);
  });
}
test("no ref and a malformed ref: no ping, nothing selected", () => {
  for (const s of ["", "?ref=", "?ref=A", "?ref=toolongcode1", "?ref=a-b"]) {
    const { els, pings } = run(s);
    assert.notEqual(els["hf-flyer"]?.checked, true);
    assert.equal(pings.length, 0);
  }
});
test("the sign-up payload still carries ref: flyerRef, and the endpoint is unchanged", () => {
  assert.match(SCRIPT, /ref: flyerRef\s*\n?\s*};/);
  assert.match(SCRIPT, /https:\/\/pnnqxzqpfjsliwymmecv\.supabase\.co\/functions\/v1\/beta-join/);
});
test("the pre-select line is gone from the page source", () => {
  assert.doesNotMatch(SCRIPT, /hf-flyer/);
  assert.doesNotMatch(SCRIPT, /radio\.checked\s*=\s*true/);
});
