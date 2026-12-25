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
  "not used to train",
  "does not retain the input",
  "They never include glucose values",
  "For some sessions",
  "are filtered out of both before they are sent",
  "sent to a large-language model or any third party",
  "built to meet the requirements of the FTC",
  "used only to invite you",
  "only to decide who to invite",
  "a one-page summary",
  "processed transiently",
  "never stored)",
  "NOT retained",
  "to train third-party AI models",
  "or to any third party. The engine",
  "scrubbed of health data",
];

const REQUIRED = {
  "privacy.html": [
    "Eating Glasses does not store the photo; only the resulting estimated nutrition is saved to your meal history.",
    "The App removes glucose, carb and insulin numbers before a report is sent. It can miss some. A crash that closes the App at once does not pass this check.",
    "It also records each time the App is opened and how long it stays open.",
    "RevenueCat also receives an Apple device identifier for Eating Glasses, the phone model, the iOS and app versions and the language setting.",
    "App version, a random ID for this copy of the App, and error text after a crash at start",
    "Your time zone is saved with your account.",
    "account identifiers are kept for the life of your account and deleted on account deletion (backups within 90 days, except the records Section 11 says are kept)",
    "Testers who opt in send outcome results: the pattern, the step, whether it helped and by about how much, how insulin is taken (automated pump, injections or not known) and the app version. A result carries no name, email or account ID.",
    "Eating Glasses uses these answers to decide who to invite to the beta and when, to run the beta, and to email you about it.",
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
    "the App never sends your glucose to any artificial-intelligence/large-language-model service (a check on our server refuses any AI request",
    "to process it to provide and improve the App's features to you.",
    "material changes will be communicated by posting the new version on eatingglasses.com",
    "where the law requires it, we will ask for your consent again before the change takes effect",
    "We provide legal notices by posting them on eatingglasses.com and, where we have a deliverable email address for you, by email",
    "The price of your plan will not go up for one year after you subscribe. The first renewal of a yearly plan is at the same price.",
  ],
  "chd.html": [
    "Food photos are processed by the AI provider (Google Gemini) to estimate nutrition. Eating Glasses does not store them or use them for advertising.",
    "(receives the food photo to estimate nutrition; never your glucose)",
    "Outcome results, from testers who opt in: the pattern, the step, whether it helped and by about how much, how insulin is taken (automated pump, injections or not known) and the app version. A result carries no name, email or account ID.",
    "Eating Glasses uses these answers to decide who to invite to the beta and when, to run the beta, and to email you about it.",
    "On your request, or when you delete your account in the App, we remove your account and the consumer health data tied to it from our active systems promptly.",
    "use Settings → Account actions → Delete account in the app",
    "We encrypt consumer health data in transit. The glucose data the App keeps on your phone is encrypted by the App, except the home-screen widget summary",
    "For material changes affecting consumer health data, we will ask for your consent again where the law requires it.",
  ],
  "clinicians.html": [
    "Glucose is never sent to a large-language model.",
    "What Eating Glasses does with health data is in the Consumer Health Data Privacy Policy and the Privacy Policy",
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
  "your-data/index.html": [
    "Usage counts carry no account, so they are not part of a deletion.",
    "It also gets timing data, such as how long the app takes to open. The app filters glucose, carb and insulin numbers and email addresses out of both. It can miss some.",
    "In Settings you can export a copy of your data. Saved meal scans are not in it.",
    "The app sends nothing else from your account to an AI model.",
    "The summary for the Home Screen widget is not encrypted by the app.",
  ],
  "beta/index.html": ["Your answers are used to run the beta and to email you about it.", "writes a report you can bring to your care team."],
  "support.html": ["Please do not send your Dexcom or Libre password. Eating Glasses does not need it."],
  "setup/index.html": ["Something look off? In TestFlight, tap Send Beta Feedback and describe it in your own words. If a screen shows your glucose numbers, leave the screenshot out."],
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
