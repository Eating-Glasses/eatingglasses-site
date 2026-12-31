// install-code.test.mjs (S99): the code on the "You're in!" screen opens the SAME page as the install button.
// It is read here the way a camera reads it, so a new TESTFLIGHT_URL with an old code fails this test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGE = readFileSync(new URL("../beta/index.html", import.meta.url), "utf8");

// A reader for the small codes only (versions 2 to 6, byte text, one block of data): enough for a link, and it throws on anything else.
function readCode(d, side) {
  const n = side - 8, on = Array.from({ length: n }, () => Array(n).fill(false));
  for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < +w; i++) on[+y - 4][+x - 4 + i] = true;
  const version = (n - 17) / 4;
  assert.ok(Number.isInteger(version) && version >= 2 && version <= 6, "size " + n);
  const format = [0, 1, 2, 3, 4, 5, 7].map((c) => on[8][c]).concat(on[8][8]).reduce((v, b) => v * 2 + (b ? 1 : 0), 0) >> 3 ^ 0b10101; // the first five bits, unmasked
  const level = format >> 3, mask = format & 7;
  const flip = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
    (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2][mask];
  const align = 4 * version + 10;
  const fixed = (r, c) => (r < 9 && c < 9) || (r < 9 && c >= n - 8) || (r >= n - 8 && c < 9) || r === 6 || c === 6 || (Math.abs(r - align) <= 2 && Math.abs(c - align) <= 2);
  const bits = [];
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const k of [c, c - 1]) if (!fixed(r, k)) bits.push(on[r][k] !== (flip(r, k) === 0) ? 1 : 0); }
  }
  const take = (from, count) => bits.slice(from, from + count).reduce((v, b) => v * 2 + b, 0);
  assert.equal(take(0, 4), 4, "byte text");
  const length = take(4, 8);
  return { text: Array.from({ length }, (_, i) => String.fromCharCode(take(12 + 8 * i, 8))).join(""), level, version };
}

const svg = /<svg viewBox="0 0 (\d+) \1"[^>]*>(?:(?!<\/svg>)[\s\S])*<path id="installCode"[^>]* d="([^"]+)"/.exec(PAGE);
const link = /var TESTFLIGHT_URL = "([^"]+)"/.exec(PAGE)[1];

test("the code reads as the install button's own link", () => {
  assert.ok(svg, "the code is on the page");
  const code = readCode(svg[2], +svg[1]);
  assert.equal(code.text, link);
  assert.equal(code.level, 0, "level M: it still reads with a smudge or a glare on it");
});

test("control: one changed module in the text makes it read as something else", () => {
  const n = +svg[1], first = /M(\d+) (\d+)h(\d+)v1h-\d+z/g, runs = [...svg[2].matchAll(first)].map((m) => m[0]);
  const at = runs.findIndex((r) => { const [, x, y, w] = /M(\d+) (\d+)h(\d+)/.exec(r).map(Number); return y >= n - 8 && x + w >= n - 5; }); // the bottom right corner holds the first letters
  assert.ok(at >= 0);
  const other = readCode(runs.filter((_, i) => i !== at).join(""), n);
  assert.notEqual(other.text, link);
});

test("a computer sees the code, a phone sees the button and its line", () => {
  assert.match(PAGE, /\.install \.scan\{ display:none; \}/);
  const rule = /@media \(hover:hover\) and \(pointer:fine\)\{([\s\S]*?)\n  \}/.exec(PAGE)[1];
  assert.match(rule, /\.install \.scan\{ display:flex; flex-wrap:wrap;/); // a narrow window puts the words under the code
  assert.match(rule, /\.install \.ontap\{ display:none; \}/);
  assert.match(PAGE, /<svg [^>]*role="img" aria-label="[^"]{20,}"[^>]*><rect/);
});
