// The words of the public pages: sentences that must stand, and sentences that must not come back.
//   node --test tests/legal-words.test.mjs        (Node 18+; no dependencies, no network)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { htmlFiles } from "../scripts/csp.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
// what a reader reads: tags out, entities for "&" back, one space between words
const words = (html) => html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, " ").replace(/<\/(p|li|h[1-6]|tr|td|div)>|<hr>/g, " ").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const BANNED = [
  "runtime guard",
  "Row-Level Security: your records",
  "instruct our processors",
  "direct our processors",
  "all parts of our systems",
  "via an in-app notice",
  "primarily via in-app message",
  "renewed opt-in consent",
  "obtain renewed consent",
  "solely to provide the App's features",
  "in transit and at rest to recognized standards",
  "Data in transit and at rest is encrypted",
  "row-level isolated",
  "Settings → Delete Account",
  "diabetes profile settings are stored",
  "Anonymous usage counts",
  "one-pager your patient brings",
  "this one-pager",
  "Bring the one-page summary",
  "the one question the person wants to ask",
  "Take a screenshot inside the app",
  "find patterns, try a step, see what changed",
  "Overnight lows: see when they happen",
];

const REQUIRED = {
  "privacy.html": [
    "If you open a link that carries a code, Eating Glasses counts the visit. It uses a scrambled form of your internet address and browser that changes every day, so a quick repeat is not counted twice.",
    "(A check on our server refuses any AI request that looks like it contains glucose, and glucose is not uploaded to our servers in the first place.)",
    "Access to your records is limited to your signed-in account by row-level rules in the database and by checks in our API server.",
    "Sign in with Apple (sign-in, and asking Apple to revoke it when you delete your account)",
    "a check on our server refuses any AI request that looks like it contains glucose, and glucose is not uploaded to our servers. Food photos",
    "Usage events, outcome results, flyer visit counts, subscription events and a daily count of AI requests: none of them carries your name or email",
    "We do not send deletion requests to our processors, and emails you sent to our support mailbox stay there.",
    "Settings → Account actions → Delete account, which completes within the App on its own",
    "we will tell you about material changes by posting the new version on eatingglasses.com and, where we have a deliverable email address for you, by email.",
    "where the law requires it, we will ask for your consent again before the change takes effect",
    "Your CGM readings are analyzed on your phone, and Eating Glasses does not upload them.",
  ],
  "terms.html": [
    "the App never sends your glucose to any artificial-intelligence/large-language-model service or any third party (a check on our server refuses any AI request",
    "to process it to provide and improve the App's features to you.",
    "material changes will be communicated by posting the new version on eatingglasses.com",
    "where the law requires it, we will ask for your consent again before the change takes effect",
    "We provide legal notices by posting them on eatingglasses.com and, where we have a deliverable email address for you, by email",
    "The price of your plan will not go up for one year after you subscribe. The first renewal of a yearly plan is at the same price.",
  ],
  "chd.html": [
    "On your request, or when you delete your account in the App, we remove your account and the consumer health data tied to it from our active systems promptly.",
    "use Settings → Account actions → Delete account in the app",
    "We encrypt consumer health data in transit. The glucose data the App keeps on your phone is encrypted by the App, except the home-screen widget summary",
    "For material changes affecting consumer health data, we will ask for your consent again where the law requires it.",
  ],
  "clinicians.html": [
    "Data is encrypted in transit. The app encrypts the glucose it keeps on the phone, except the home-screen widget summary",
    "Access to records is limited to the patient's account by row-level rules in the database and by checks in the API server.",
    "The report your patient brings",
    "turns it into the profile above and this report.",
  ],
  "clinician/index.html": [
    "The account is stored on an Eating Glasses server. The diabetes profile is kept on the phone.",
    "and up to four questions to discuss, each with boxes to tick.",
    "Bring the report to the visit.",
  ],
  "your-data/index.html": ["Usage counts carry no account, so they are not part of a deletion."],
  "setup/index.html": ["Something look off? In TestFlight, tap Share Beta Feedback and describe it in your own words. If a screen shows your glucose numbers, leave the screenshot out."],
  "index.html": ["Eating Glasses app: find the patterns in your CGM data"],
  "overnight-lows/index.html": ["Low blood sugar at night: when does it happen?"],
};

test("old sentences stay off every page", () => {
  const found = [];
  for (const f of htmlFiles()) {
    const html = read(f);
    for (const s of BANNED) if (html.includes(s) || words(html).includes(s)) found.push(`${f}: ${s}`);
  }
  assert.deepEqual(found, []);
});

for (const [file, sentences] of Object.entries(REQUIRED)) {
  test(`${file}: the approved sentences are on the page`, () => {
    const html = read(file);
    const seen = words(html) + " " + html;
    assert.deepEqual(sentences.filter((s) => !seen.includes(s)), []);
  });
}

test("the pages a person fills in or sets up from link the health data page", () => {
  for (const f of ["approve/index.html", "clinician/index.html", "confirm/index.html", "feedback/index.html", "setup/index.html"]) {
    assert.match(read(f).split("<footer")[1] || "", /<a href="\/chd\.html">Health Data<\/a>/, f);
  }
});
