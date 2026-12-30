// Tests for the three landing pages (S89): /overnight-lows/, /weekly-cgm-report/, /cgm-data-chatbot/
//   node --test tests/landing-pages.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const PAGES = [
  { slug: "overnight-lows", ref: "lp01" },
  { slug: "weekly-cgm-report", ref: "lp02" },
  { slug: "cgm-data-chatbot", ref: "lp03" },
];
// the screenshot slot per page: the images already live on the sign-up page; weekly-cgm-report has no step screenshot yet, so its slot stays off
const SHOT = {
  "overnight-lows": { src: "/beta/img/beta-shot-overnight-750.webp", alt: "A pattern opened: going low overnight, shown with sample data." },
  "weekly-cgm-report": { src: "", alt: null },
  "cgm-data-chatbot": { src: "/beta/img/beta-shot-today-750.webp", alt: "The Today screen in Eating Glasses, shown with sample data." },
};
// the tester quote per page, word for word; an empty string means the page shows no quote
const QUOTE = {
  "overnight-lows": { text: "", by: "" },
  "weekly-cgm-report": {
    text: "[Eating Glasses] shows the... data that I already know, but it shows it in a way that I would not have seen.",
    by: "Jonah, beta tester. Testers get free access. He knew he might be quoted.",
  },
  "cgm-data-chatbot": {
    text: "I would download my data and I'll go plug it into [an AI chatbot]... And since getting this app, I haven't had to do that...",
    by: "Kabir, beta tester. Testers get free access.",
  },
};
const textOf = (html) => html
  .replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
  .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

for (const { slug, ref } of PAGES) {
  const html = read(`${slug}/index.html`);
  const url = `https://eatingglasses.com/${slug}/`;
  const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
  // the wellness line is the home page's own and says "only"; leave it out of the word checks
  const body = textOf(main.replace(/<div class="disclaimer">[\s\S]*?<\/div>/, ""));

  test(`${slug}: search basics`, () => {
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1, "one h1");
    const title = html.match(/<title>([^<]*)<\/title>/)[1];
    const desc = html.match(/<meta name="description" content="([^"]*)"/)[1];
    assert.ok(title.length <= 60, `title ${title.length}`);
    assert.ok(desc.length >= 120 && desc.length <= 160, `description ${desc.length}`);
    assert.ok(html.includes(`<link rel="canonical" href="${url}" />`));
    assert.ok(html.includes(`<meta property="og:url" content="${url}" />`));
    assert.ok(read("sitemap.xml").includes(`<loc>${url}</loc>`));
    assert.ok(read("llms.txt").includes(url));
    assert.ok(read("index.html").includes(`href="/${slug}/"`), "linked from home");
  });

  test(`${slug}: one call to action, counted by its own code`, () => {
    assert.match(ref, /^[a-z0-9]{2,8}$/);
    assert.ok(html.includes(`href="/beta/?ref=${ref}"`));
    assert.equal((html.match(/<a class="btn /g) || []).length, 1);
    // S91: the one approved exception is the "tell me when it's out" email form (tests/notify-form.test.mjs); any other form or input still fails
    const withoutNotify = html.replace(/<form class="notify"[\s\S]*?<\/form>/, "");
    assert.ok(!/<form|<input/i.test(withoutNotify), "no form");
  });

  test(`${slug}: plain and light`, () => {
    // The two approved script files are /botcheck.js and /notify.js (the email form); any other src still fails
    assert.ok(!/<script[^>]+src=/i.test(html.replace('<script src="/botcheck.js" defer></script>', "").replace('<script src="/notify.js" defer></script>', "")), "no script library");
    assert.ok(!/(googletagmanager|analytics|pixel|cookie)/i.test(html), "no tracker");
    assert.ok(!/[–—]/.test(html), "no dashes");
    assert.equal((html.match(/var SHOT_SRC = /g) || []).length, 1, "one screenshot constant");
    assert.ok(html.includes(`  var SHOT_SRC = ${JSON.stringify(SHOT[slug].src)};`), "screenshot constant is exactly the expected path");
    if (SHOT[slug].src) {
      assert.ok(existsSync(path.join(ROOT, SHOT[slug].src.slice(1))), "the screenshot file exists at that path");
      assert.ok(html.includes(`  var SHOT_ALT = ${JSON.stringify(SHOT[slug].alt)};`), "alt text is the sign-up page's words");
    }
    assert.ok(!/shot\.png|placeholder/i.test(html), "no placeholder file reference");
    assert.ok(!existsSync(path.join(ROOT, slug, "shot.png")), "no placeholder file shipped");
    assert.ok(!/<figure|<img[^>]*shot/i.test(main), "no screenshot block in the static page");
    assert.ok(html.includes('class="show no-shot" id="show"'), "the no-image layout is the default");
    assert.equal((html.match(/var TESTER_QUOTE = /g) || []).length, 1, "one quote constant");
    assert.ok(html.includes(`  var TESTER_QUOTE = ${JSON.stringify(QUOTE[slug].text)};\n`), "the quote is exactly the expected words");
    assert.ok(html.includes(`  var TESTER_QUOTE_BY = ${JSON.stringify(QUOTE[slug].by)};\n`), "the credit is exactly the expected words");
    assert.match(html, /id="testerQuote" hidden/);
  });

  test(`${slug}: copy rules`, () => {
    assert.ok(!/\b(first|only|nobody|revolutionary|best|we|our|us|let's)\b/i.test(body), "banned words");
    assert.ok(!/\b(fewer lows|better a1c|lower your|free app|everything stays)\b/i.test(body));
    assert.ok(!/\b(gemini|chatgpt|openai|claude)\b/i.test(body), "no chatbot is named");
    assert.ok(!/(better than|versus| vs\.? )/i.test(body), "no comparison");
    assert.ok(!/can.t really do anything|Clarity lets you see/i.test(html), "the cut Clarity sentence stays cut");
    assert.ok(!/not affiliated/i.test(body), "the affiliation sentence is added by script, not in the static page");
  });
}

test("the three ref codes are used nowhere else", () => {
  for (const f of ["index.html", "beta/index.html", "setup/index.html", "clinician/index.html", "support.html"]) {
    assert.ok(!/lp0[123]/.test(read(f)), f);
  }
});

test("page 2: trademark line stays, the affiliation line is on, behind a constant", () => {
  const html = read("weekly-cgm-report/index.html");
  assert.ok(textOf(html.slice(html.indexOf("<main"), html.indexOf("</main>"))).includes("Dexcom and Clarity are trademarks of Dexcom, Inc."));
  assert.match(html, /var NOT_AFFILIATED_CONFIRMED = true;/);
  assert.match(html, /not affiliated with Dexcom/);
  assert.ok(!/NOT_AFFILIATED_CONFIRMED/.test(read("overnight-lows/index.html")));
});
