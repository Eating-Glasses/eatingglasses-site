// Writes the content security policy into every page.
//   node scripts/csp.mjs        (Node 18+; no dependencies, no network)
//
// Each page may run only the site's own script files and its own inline scripts, named by their hashes.
// So after ANY edit inside an inline <script>, run this and commit the page. tests/pages.test.mjs fails if a hash is out of date
// (the browser would not run that script). A page in r/ carries its own, stricter policy and is left alone.
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BACKEND = "https://pnnqxzqpfjsliwymmecv.supabase.co";
export const CHECK = "https://challenges.cloudflare.com"; // the robot check, only on the pages that load /botcheck.js
const OWN_POLICY = ["r/"];
const SKIP = new Set([".git", "node_modules"]);

export function htmlFiles(dir = "") {
  return readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = dir ? `${dir}/${name}` : name;
    if (SKIP.has(name)) return [];
    if (statSync(path.join(ROOT, rel)).isDirectory()) return htmlFiles(rel);
    return name.endsWith(".html") ? [rel] : [];
  });
}

// The inline scripts a browser would run (data blocks such as JSON-LD are not scripts). Line ends as the browser hashes them.
export function inlineScripts(html) {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(([, attrs]) => !/\ssrc=/.test(attrs) && !/type="(?!text\/javascript|module)/.test(attrs))
    .map((m) => m[2].replace(/\r\n?/g, "\n"));
}

export const hashOf = (code) => `'sha256-${createHash("sha256").update(code, "utf8").digest("base64")}'`;

export function policyFor(html) {
  const checked = /<script\b[^>]*\ssrc="\/botcheck\.js"/.test(html);
  const scripts = ["'self'", ...new Set(inlineScripts(html).map(hashOf)), ...(checked ? [CHECK] : [])].join(" ");
  const frames = checked ? ` frame-src ${CHECK};` : "";
  return `default-src 'none'; script-src ${scripts};${frames} style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src ${BACKEND}; base-uri 'none'; form-action 'none'`;
}

const META = /<meta http-equiv="Content-Security-Policy" content="[^"]*" \/>/;

export function withPolicy(html) {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policyFor(html)}" />`;
  if (META.test(html)) return html.replace(META, () => tag);
  const eol = html.includes("\r\n") ? "\r\n" : "\n";
  if (!/<meta charset="utf-8"\s*\/?>/i.test(html)) throw new Error('no <meta charset="utf-8"> to put the policy after');
  return html.replace(/<meta charset="utf-8"\s*\/?>/i, (m) => m + eol + tag);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let changed = 0;
  for (const file of htmlFiles()) {
    if (OWN_POLICY.some((p) => file.startsWith(p))) continue;
    const full = path.join(ROOT, file);
    const html = readFileSync(full, "utf8");
    const next = withPolicy(html);
    if (next !== html) { writeFileSync(full, next); console.log(`policy written: ${file}`); changed++; }
  }
  console.log(changed ? `${changed} page(s) changed` : "every policy already current");
}
