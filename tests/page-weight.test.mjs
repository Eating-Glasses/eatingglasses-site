// page-weight.test.mjs: the screenshots a visitor downloads stay small (the sign-up page sent 1.4 MB of them to a phone until 2026-12-29), and every one a page names is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";

const PAGES = ["beta/index.html", "overnight-lows/index.html", "cgm-data-chatbot/index.html"];
const shotsOf = (page) => [...new Set(readFileSync(new URL(`../${page}`, import.meta.url), "utf8").match(/\/beta\/img\/beta-shot-[\w-]+\.\w+/g) ?? [])];

test("each screenshot a page loads exists and is under 60 KB", () => {
  for (const page of PAGES) {
    const shots = shotsOf(page);
    assert.ok(shots.length > 0, `${page} names no screenshot: this check reads nothing`);
    for (const src of shots) {
      const file = new URL(`..${src}`, import.meta.url);
      assert.ok(existsSync(file), `${page}: ${src} is not in the repository`);
      assert.ok(statSync(file).size < 60 * 1024, `${page}: ${src} is ${Math.round(statSync(file).size / 1024)} KB`);
    }
  }
});

test("the sign-up page's three screenshots wait until they are near the screen, and keep their place while they load", () => {
  const imgs = readFileSync(new URL("../beta/index.html", import.meta.url), "utf8").match(/<img[^>]+beta-shot-[^>]+>/g) ?? [];
  assert.equal(imgs.length, 3);
  for (const img of imgs) for (const part of ['loading="lazy"', 'width="480"', 'height="1039"', "alt=\""]) assert.ok(img.includes(part), `${part} is missing: ${img}`);
});
