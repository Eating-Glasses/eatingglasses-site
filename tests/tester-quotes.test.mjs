// Tests for the tester quotes on the site: the exact words, the credit, the place on the page, and what the page draws.
//   node --test tests/tester-quotes.test.mjs        (Node 18+; no dependencies, no network)
// A quote is a person's own words. Change one here only together with the page, and only to match what the person said.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const FREE = "Testers get free access.";

// The home page line says "I would pay", so its credit also names the discount testers were offered.
const HOME_TOP = {
  text: "I would pay for [Eating Glasses]... it's actually useful... I don't know what I expected, but it was a lot smarter than I thought it would be.",
  by: "Mary, beta tester. Testers get free access, then a discount.",
};
const HOME_FOOT = {
  text: "[Eating Glasses is] a great idea and it's something that I've always wished existed.",
  by: `Kabir, beta tester. ${FREE}`,
};
const JOIN = {
  text: "I thought [Eating Glasses] was really cool. And I'm going to share it with my friend...",
  by: `Mary, beta tester. ${FREE}`,
};
// pages whose script draws the quote: `after` and `before` are what the quote sits between
const DRAWN = {
  "beta/index.html": {
    text: "I've been experiencing a lot of overnight lows... I hadn't noticed a pattern off the top of my head... What [Eating Glasses] did a really, really good job of is actually quantifying the exact time that [the low] was happening.",
    by: `Kabir, beta tester. ${FREE}`,
    after: '<p class="fine">Shown with sample data.</p>', before: '<h2 class="k" id="who-h">Who can join</h2>',
  },
  "cgm-data-chatbot/index.html": {
    text: "I would download my data and I'll go plug it into [an AI chatbot]... And since getting this app, I haven't had to do that...",
    by: `Kabir, beta tester. ${FREE}`,
    after: "If your CGM shares with Apple Health, there is no file to export.", before: "<h3>Where your data goes</h3>",
  },
  "weekly-cgm-report/index.html": {
    text: "[Eating Glasses] shows the... data that I already know, but it shows it in a way that I would not have seen.",
    by: `Jonah, beta tester. ${FREE} He knew he might be quoted.`,
    after: "It suggests small steps, most of them drawn from published research", before: "<h3>Alongside Dexcom Clarity</h3>",
  },
};
const ALL = [HOME_TOP, HOME_FOOT, JOIN, ...Object.values(DRAWN)];

const figure = (html, cls) => {
  const found = [...html.matchAll(new RegExp(`<figure class="${cls}">([\\s\\S]*?)</figure>`, "g"))];
  assert.equal(found.length, 1, `one ${cls} figure`);
  const m = found[0][1].match(/^\s*<blockquote class="quote">\u201c([^<]*)\u201d<\/blockquote>\s*<figcaption class="who k">([^<]*)<\/figcaption>\s*$/);
  assert.ok(m, `${cls}: a blockquote, then its credit, and nothing else`);
  return { text: m[1], by: m[2], at: found[0].index };
};
const inOrder = (html, ...parts) => {
  let at = -1;
  for (const p of parts) { const i = html.indexOf(p, at + 1); assert.ok(i > at, `in order: ${p}`); at = i; }
};

test("home: the quote at the top, word for word, above the email form", () => {
  const html = read("index.html");
  const q = figure(html, "tester-quote");
  assert.deepEqual({ text: q.text, by: q.by }, HOME_TOP);
  inOrder(html, 'href="/beta/">Join the beta on iPhone</a>', '<div class="hero-side">', '<figure class="tester-quote">', '<form class="notify"', "</section>");
});

test("home: the quote in About Eating Glasses, word for word, just before the contact line", () => {
  const html = read("index.html");
  const q = figure(html, "say-quote");
  assert.deepEqual({ text: q.text, by: q.by }, HOME_FOOT);
  inOrder(html, ">About Eating Glasses</h2>", '<figure class="say-quote">', "</figure>\n          <p>Questions or press:");
});

test("sign-up: Mary's quote, word for word, at the top of the form and above every question", () => {
  const html = read("beta/index.html");
  const q = figure(html, "say join-quote");
  assert.deepEqual({ text: q.text, by: q.by }, JOIN);
  inOrder(html, '<div class="panel" id="join">\n        <figure class="say join-quote">', "</figure>", '<form id="joinForm"');
});

// Runs the page's own quote code against a small stand-in for the document.
function draw(html, quote) {
  const from = html.indexOf('  var box = document.getElementById("testerQuote");');
  const inBeta = html.indexOf('    var q = (TESTER_QUOTE || "").trim();\n    var box = ');
  const start = inBeta > -1 ? inBeta : from;
  assert.ok(start > -1, "the quote code is on the page");
  const code = html.slice(start, html.indexOf("box.hidden = false;", start) + "box.hidden = false;".length);
  const box = { hidden: true, kids: [], appendChild(k) { this.kids.push(k); } };
  const document = { getElementById: (id) => (id === "testerQuote" ? box : null), createElement: (tag) => ({ tag, className: "", textContent: "" }) };
  new Function("document", "TESTER_QUOTE", "TESTER_QUOTE_BY", code)(document, quote.text, quote.by);
  return box;
}

for (const [file, want] of Object.entries(DRAWN)) {
  const html = read(file);

  test(`${file}: the quote and its credit, word for word`, () => {
    assert.equal((html.match(/var TESTER_QUOTE = /g) || []).length, 1);
    assert.equal((html.match(/var TESTER_QUOTE_BY = /g) || []).length, 1);
    assert.ok(html.includes(`\n  var TESTER_QUOTE = ${JSON.stringify(want.text)};\n`), "quote");
    assert.ok(html.includes(`\n  var TESTER_QUOTE_BY = ${JSON.stringify(want.by)};\n`), "credit");
  });

  test(`${file}: the quote sits in its place`, () => {
    assert.equal((html.match(/id="testerQuote"/g) || []).length, 1);
    inOrder(html, want.after, '<div class="say tester-quote" id="testerQuote" hidden></div>', want.before);
  });

  test(`${file}: the page draws a quote element, then the credit, and shows the box`, () => {
    const box = draw(html, want);
    assert.equal(box.hidden, false);
    assert.deepEqual(box.kids.map((k) => [k.tag, k.textContent]), [["blockquote", `\u201c${want.text}\u201d`], ["p", want.by]]);
    const none = draw(html, { text: "", by: "" });
    assert.equal(none.hidden, true, "no quote, no box");
    assert.equal(none.kids.length, 0);
  });
}

test("every credit is a first name, the role, then the free access line", () => {
  for (const q of ALL) assert.match(q.by, /^[A-Z][a-z]+, beta tester\. Testers get free access(, then a discount)?\.( (He|She) knew (he|she) might be quoted\.)?$/);
});

test("the quotes hold no dash, no digit, no dose word and no chatbot by name", () => {
  for (const q of ALL) {
    assert.ok(!/[\u2013\u2014]/.test(q.text + q.by), q.text);
    assert.ok(!/[0-9]/.test(q.text + q.by), q.text);
    assert.ok(!/\b(insulin|dose|doses|dosing|units?|ratio|a1c|gemini|chatgpt|openai|claude|copilot)\b/i.test(q.text + q.by), q.text);
  }
});

test("a quote is never on the site without its credit, and is on one page only", () => {
  const pages = readdirSync(ROOT, { recursive: true }).map((f) => String(f).replace(/\\/g, "/"))
    .filter((f) => f.endsWith(".html") && !f.startsWith(".git") && !f.includes("node_modules"));
  assert.ok(pages.length >= 14, "found the pages");
  for (const q of ALL) {
    const on = pages.filter((f) => read(f).includes(q.text));
    assert.equal(on.length, 1, q.text);
    const html = read(on[0]);
    assert.equal(html.split(q.text).length, 2, "once on the page");
    const gap = html.slice(html.indexOf(q.text) + q.text.length, html.indexOf(q.by, html.indexOf(q.text)));
    assert.ok(html.includes(q.by) && gap.length < 80, "the credit comes right after");
  }
  assert.ok(/would pay/.test(HOME_TOP.text) && /then a discount/.test(HOME_TOP.by), "a line about paying names the discount");
  // structured data and llms.txt carry no quote, because the credit would be lost there
  for (const f of pages) for (const m of read(f).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.ok(!/beta tester/i.test(m[1]), f);
  assert.ok(!/beta tester/i.test(read("llms.txt")));
});
