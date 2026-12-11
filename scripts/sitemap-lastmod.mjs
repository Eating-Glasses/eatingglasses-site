// Rewrites every <lastmod> in sitemap.xml to the date the page's file last changed.
//   node scripts/sitemap-lastmod.mjs          (Node 18+, needs git, no network, no dependencies)
//
// Rule: a file with committed history gets the date of its last commit (git log -1 --format=%cs -- <file>).
// A file with uncommitted changes (or not yet committed) gets TODAY's date, the date the commit that
// carries the change will have. So the order is: edit the pages, run this script, commit pages and
// sitemap.xml together. After that commit, running it again changes nothing.
// URL to file: / is index.html, /x/ is x/index.html, /x.html is x.html.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://eatingglasses.com";

export function fileForUrl(loc) {
  if (!loc.startsWith(SITE + "/")) throw new Error(`not a site URL: ${loc}`);
  const p = loc.slice(SITE.length);
  if (p === "/") return "index.html";
  if (p.endsWith("/")) return p.slice(1) + "index.html";
  return p.slice(1);
}
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
const today = () => { const d = new Date(); const z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };

export function dateFor(file) {
  const dirty = git("status", "--porcelain", "--", file) !== "";
  const committed = git("log", "-1", "--format=%cs", "--", file);
  return dirty || !committed ? today() : committed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const smPath = path.join(ROOT, "sitemap.xml");
  const xml = readFileSync(smPath, "utf8");
  let changed = 0;
  const out = xml.replace(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g, (m, loc, old) => {
    const file = fileForUrl(loc);
    const next = dateFor(file);
    if (next !== old) { console.log(`${loc}  ${old} -> ${next}  (${file})`); changed++; }
    return `<url><loc>${loc}</loc><lastmod>${next}</lastmod></url>`;
  });
  if (changed) writeFileSync(smPath, out);
  console.log(changed ? `${changed} lastmod value(s) changed` : "sitemap.xml already current");
}
