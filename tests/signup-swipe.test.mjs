// Tests for the swipe story at the top of /beta/ (S91, drawing 3).
//   node --test tests/signup-swipe.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(path.join(ROOT, "beta", "index.html"), "utf8");
const STORY = HTML.slice(HTML.indexOf('<section class="sw-stage"'), HTML.indexOf("</section>", HTML.indexOf('id="swDots"')) + 10);
const textOf = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<svg[\s\S]*?<\/svg>/gi, (m) => " " + [...m.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]).join(" ") + " ").replace(/<[^>]+>/g, " ").replace(/&larr;|&rarr;/g, " ").replace(/\s+/g, " ").trim();
const WORDS = textOf(STORY.replace(/<script[\s\S]*$/, ""));

test("the story comes first, then the sign-up form, which is still there", () => {
  assert.ok(HTML.indexOf('class="sw-stage"') > 0 && HTML.indexOf('class="sw-stage"') < HTML.indexOf('id="joinForm"'));
  assert.equal((HTML.match(/<h1[ >]/g) || []).length, 1);
  assert.ok(HTML.includes('<div class="panel" id="join">'));
});

test("the four pages carry the approved words", () => {
  for (const w of [
    "Join the beta", "Swipe", "1 of 4", "Evenings tend to run high.", "The pattern", "Example", "Evenings, 7 to 10 pm",
    "Last 14 days, sample data. Each grey line is one day.", "2 of 4", "One small step you choose.", "The step", "A walk after dinner",
    "A step you could choose. Source: published research.",
    "Walking soon after taking insulin can make a low more likely. Follow your care team's plan.",
    "Eating Glasses follows it in the background. No manual logging.", "3 of 4 · sample data",
    "Eating Glasses shows your own numbers, compared with before you started.", "The comparison", "Evenings, compared with before", "Before", "After",
    "mg/dL average before, 7 to 10 pm", "mg/dL average after, 7 to 10 pm",
    "Sample data, not a real person. Your numbers will differ, and this is not a guarantee. Many things affect glucose.",
    "Then", "Eating Glasses never suggests an insulin dose.",
  ]) assert.ok(WORDS.includes(w), w);
  assert.ok(/<b>200<\/b>/.test(STORY) && /<b>177<\/b>/.test(STORY));
  assert.equal((STORY.match(/<a class="btn sw-btn" href="#join">Join the beta<\/a>/g) || []).length, 2, "a Join button on the first page and on the last");
});

test("four dots, two arrows, charts are inline SVG, no image files", () => {
  assert.equal((STORY.match(/<section class="sw-slide/g) || []).length, 4);
  assert.equal((STORY.match(/<a [^>]*href="#sw[1-4]"[^>]*aria-label="Page [1-4]"/g) || []).length, 4);
  assert.equal((STORY.match(/<svg viewBox="0 0 300 138"/g) || []).length, 2);
  assert.ok(!/<img/i.test(STORY));
  assert.equal((STORY.match(/aria-label="Sample glucose chart, not from a real person"/g) || []).length, 2);
});

test("swipe, dots, arrow keys and reduced motion are wired", () => {
  assert.match(HTML, /scroll-snap-type:x mandatory/);
  assert.match(HTML, /e\.key === "ArrowRight"/);
  assert.match(HTML, /e\.key === "ArrowLeft"/);
  assert.match(HTML, /prefers-reduced-motion: reduce/);
  assert.match(HTML, /id="swTrack" tabindex="0"/);
});

test("the refusal fallback says the approved words", () => {
  assert.ok(HTML.includes('"Too many sign-ups right now. Please try again in an hour."'));
});

test("the live-call idea stays out", () => {
  assert.ok(!/live on video|live call|ask me about cgm/i.test(HTML));
});

test("copy rules for the story words", () => {
  assert.ok(!/[\u2013\u2014]/.test(STORY));
  assert.ok(!/\b(we|our|us|first|only|safe|diabetics|free)\b/i.test(WORDS), "banned words");
});
