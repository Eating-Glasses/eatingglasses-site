/* The care team summary viewer at eatingglasses.com/r/ (b1: the report travels inside the link, after the #).
 *
 * The part of a link after the # is never sent to any server, so this page reads it, opens it here, and draws it. Format: docs/care-link-format-v1.md.
 * HELD HERE: the page makes NO request of any kind (no fetch, no XHR, no beacon, no image, no font from elsewhere); every word from the link is drawn with
 * textContent, never as markup and never as a link; a link that cannot be opened says so in plain words (never a blank page); version 1 links open FOREVER
 * (later versions are additive, tests/fixtures/viewer-v1-frozen.txt must keep opening); the decoded report lives in memory only.
 *
 * One file with no build step, loadable in Node for tests (module.exports) as well as in the browser (window.EGViewer). Inflate comes from the vendored fflate.min.js.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fflate.min.js"));
  else root.EGViewer = factory(root.fflate);
})(typeof self !== "undefined" ? self : this, function (fflate) {
  "use strict";

  var MAX_PAYLOAD_CHARS = 12000; // the link's text after "#v1."; the app's own ceiling is about 2,300 bytes
  var MAX_INFLATED_BYTES = 65536; // a compressed link can claim far more than it holds: more than this is refused (the library hands the output over in one piece, so the 12,000 character cap above is what bounds memory)

  // Every word a person reads on this page that the page itself wrote (not the report's words). Copied into the PR for the founder's reading.
  var WORDS = {
    pageTitle: "Care team summary",
    banner: "Made on the patient's phone with Eating Glasses. Eating Glasses has not checked this summary and cannot confirm who sent it. It is observations only, not advice. It is a shorter summary than the full report.",
    madeOn: "Summary made on ",
    patient: "Patient: ",
    measures: "Measures",
    observations: "Observations",
    questions: "Questions for the visit",
    print: "Print this page",
    strip: "Not checked by Eating Glasses",
    states: {
      empty: { title: "This link is incomplete", body: "This page has no summary in it. Ask for the PDF." },
      closed: { title: "This summary is closed", body: "Open the link again to see it." },
      broken: { title: "This link could not be opened", body: "Part of the link may have been cut off or changed on the way. Ask for the PDF." },
      newer: { title: "This link needs a newer page", body: "This page cannot read this link. Ask for the PDF." },
      big: { title: "This link is too large to open", body: "Ask for the PDF." },
      noreader: { title: "This page could not finish loading", body: "Reload and open the link again." },
      framed: { title: "Open this link on its own", body: "This summary does not open inside another page." }
    }
  };

  // ---- the sentences the app can put in a link -------------------------------------------------------------------------------------------------------
  // A link carries text, so without this list anyone could make a link that shows any words here, a dose included, under the Eating Glasses name (security review S98).
  // Only the app's own sentences are drawn. A link with one other line is not opened at all (the page never shows part of a report). Sources, in the app repo: engine/clinicalSummary.js,
  // utils/clinicianTiles.ts, engine/guidedActions.js (the first care team question). Patterns: # a number, [x] optional, {a|b} one of.
  // ⛔ NEVER REMOVE OR NARROW AN ENTRY: links already sent must keep opening. New app wording is ADDED here, and live on the site, BEFORE an app update sends it
  // (the app's components/careteam/CareSend.render.test.ts and utils/careShareLink.test.ts run this file and fail until it is).
  var APP = {
    observations: {
      "Nocturnal hypoglycemia": { lines: ["Sustained sensor glucose <70 (>=15 min, compression artifacts excluded) on #/# nights (#%); # {event|events}[, ~# min total <70]; # Level-2 (<54 sustained >=15 min).[{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]", "Typical onset ~{#:00|overnight}; lows concentrate ~{#:00|overnight}."], finding: "Counts are sustained CGM events per consensus (Battelino 2019, PMID 31177185; ADA 2026): general-adult targets are time <70 under 4%, time <54 under 1%." },
      "Hypoglycemia burden": { lines: ["Time below 70: #%; # {sustained event|sustained events}[, ~# min total <70], # Level-2 (<54 sustained >=15 min)[; {clustering predominantly {overnight|morning|afternoon|evening|in the early hours}|biggest share of events {overnight|in the {early hours|morning|afternoon|evening}}}].[{ Time-below-70 share is unfiltered: # of # {reading|readings} under 70 {sits|sit} inside a compression-shaped stretch (event counts on this line exclude them).| Event counts on this line exclude compression-flagged readings.}][{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]"], finding: "Counts are sustained CGM events (>=15 min) per consensus (Battelino 2019): general-adult targets are <70 under 4%, <54 under 1%." },
      "Frequent hypoglycemia exposure": { lines: ["# {episode|episodes} <54; time <70 #%; #% of lows nocturnal.[ Time-below-70 share is unfiltered: # of # {reading|readings} under 70 {sits|sit} inside a compression-shaped stretch.]"], finding: "Frequent and nocturnal hypoglycemia is associated with impaired awareness (ADA 2026). Awareness not formally assessed by Eating Glasses." },
      "Post-hypoglycemia rebound": { lines: ["# {instance|instances} of a low (<70) followed by >180 within 2 hours."], finding: "One possible reason is more carbohydrate than the low needed, and another is a sensor reading low from pressure if a pump pauses insulin for it; the readings do not show what was taken, what the pump did or why (ADA 2026 15-15; smaller carbohydrate amounts noted for automated systems)." },
      "Overnight glucose trend": { lines: ["Mean overnight slope # mg/dL per hour (#:00-#:00), averaged across all # nights{; # of those # moved in that direction.|.}"] },
      "Morning rise around waking": { lines: ["Mean glucose ~# mg/dL higher in the 2 h after wake than in the 2 h ending 1 h before wake, on ~#% of mornings[ (pronounced)]. Wake-anchored windows, not fixed clock hours."], finding: "In two insulin-pump trials (33 people with type 1, dawn defined by a rise in overnight insulin requirement, not by glucose), 52% met that definition (Ostrovski 2020, PMID 31630987). Eating Glasses counts a morning as risen when its wake-window mean exceeds its preceding-window mean by more than 10 mg/dL, and surfaces this pattern only when that holds on at least 30% of classified mornings with a mean rise of at least 15 mg/dL: its own deliberately conservative detection floor for observation, not a cited clinical threshold." },
      "Prolonged hyperglycemia": { lines: ["# {episode|episodes} >180 lasting >3 h."], finding: "Infusion-site failure in insulin-pump users: 41.4% reported at least one failure per month in a self-reported survey (Hughes et al., Diabetes Technol Ther 2023, PMID 36856574)." },
      "Sustained nocturnal hyperglycemia": { lines: ["Mean ~# mg/dL[ (#:00-#:00)]."] },
      "Evening highs": { lines: ["Mean ~# at #:00 vs ~# daytime; in-range #% that hour."], finding: "Post-meal walking lowered the post-meal rise ~59% in a 12-adult T1D crossover, using 33.5-minute walking bouts at 1.9 km/h (Manohar 2012, PMID 22875231)." },
      "Activity-associated nocturnal hypoglycemia": { lines: ["Overnight low on #% of nights after higher-activity afternoons vs #% otherwise."], finding: "Late-onset post-exercise hypoglycemia, more frequent after afternoon than morning activity, is documented in T1D (Gomez et al., J Diabetes Sci Technol 2015, PMID 25555390); the overnight clustering above is from this patient's own data." },
      "Recent elevation": { lines: ["Last-7-day mean ~# vs baseline ~# mg/dL."] },
      "Low-glucose index": { lines: ["{LBGI # ({minimal|low|moderate|high} band)|Depth-weighted low-glucose index computed for this window; the index value is not stated in this export}[; time below 70 over the same window #%].[ Time-below-70 share is unfiltered: # of # {reading|readings} under 70 {sits|sit} inside a compression-shaped stretch.]"], finding: "LBGI weights hypoglycemia by how deep it runs as well as how often, so a small time-below-70 share does not exclude a raised index. The index was validated in adults with insulin-dependent (type 1) diabetes against severe hypoglycemia (Kovatchev 1998, PMID 9802735: N=96). That paper classified patients by LBGI into low- (under 2.5), moderate- (2.5 to 5) and high- (above 5) risk groups, and those groups went on to report 0.4, 2.3 and 5.2 severe-hypoglycemia episodes respectively over the following six months (P = 0.001). The 2.5 and 5 boundaries of the band stated above are that paper's risk-group strata; the further split below 2.5 is Eating Glasses' own grouping. An index of exactly 5 is placed in the high band by this app, not in the moderate group named above. The strata were derived from self-monitored blood glucose, 135 +/- 53 readings per patient-month, rather than from CGM, so they are cited as that study's risk groups and not as CGM-validated thresholds, and this CGM-derived index is not presented as having that study's exact predictive performance. Those episode counts describe that study's cohort, not this patient. Eating Glasses surfaces this pattern at an index of 2.5 or above; electing that boundary as the app's observation floor is this app's decision." },
      "Clustering of hypoglycemic events": { lines: ["{On # of # consecutive event pairs (#%) the next sustained low began within 24 h of the end of the previous one, across # sustained events (>=15 min under 70, compression artifacts excluded).|# consecutive event pairs had the next sustained low begin within 24 h of the end of the previous one.|Sustained lows recurred within 24 h of a previous low in this window.}[ Eating Glasses' coarse chance-level comparator, from the event count and window length alone, is #%; it is an input to Eating Glasses' firing floor, not a statistical test.]"], finding: "Antecedent hypoglycemia can blunt both the counter-regulatory response to, and the awareness of, a subsequent low (hypoglycemia-associated autonomic failure; Cryer 2005, PMID 16306382, a mechanism review: well established in type 1 diabetes, and it also affects those with advanced type 2 diabetes). The counts above are a retrospective description of this patient's own events, not a risk estimate. Eating Glasses surfaces this pattern only at 4 or more sustained events, at least 2 clustered pairs, a clustered share of at least 40%, and that share at least 1.5 times the larger of its chance-level comparator and 10%: its detection floors for observation, not cited clinical thresholds." },
      "Prolonged Level-2 hypoglycemia": { lines: ["{Longest sustained stretch under 54: about # min (rounded to the nearest 10 min; compression artifacts excluded).|A sustained stretch under 54 was recorded in this window (compression artifacts excluded); its duration is not stated in this export.}[{ A run of sensor-floor (LO) readings longer than 4 hours is counted as 4 hours here; it can be a sensor problem, and the sensor does not report how low glucose went.| A long run of sensor-floor (LO) readings in this window entered and left faster than glucose usually moves, a shape that can come from pressure on the sensor; a real low can look the same, and the sensor does not report how low glucose went.}]"], finding: "Sensor glucose sustained under 54 is the consensus Level-2 hypoglycemia definition (Battelino 2019, PMID 31177185). The duration of a single episode is not a consensus time-share metric and is not graded against a consensus target here. Eating Glasses surfaces this pattern when the longest such stretch reaches 30 minutes: its own detection floor for observation, not a cited clinical threshold." },
      "Prolonged hyperglycemia above 250": { lines: ["{# {episode|episodes} above 250 spanning at least 3 h.|Episode(s) above 250 spanning at least 3 h were recorded in this window.}", "On the days the sensor reads every 15 minutes, readings up to # min apart are merged into one episode."], finding: "Time above 250 is a reported consensus CGM metric (Battelino 2019, PMID 31177185); that metric is a share of the window and sets no threshold for the length of a single episode. An episode here is the span from the first to the last sensor reading above 250 in a run where consecutive readings above 250 are no more than 15 min apart (or the longer gap stated in the facts above, for a sensor that reads every 15 minutes), so it can bridge brief returns below 250; the 3-hour span is Eating Glasses' own detection floor for observation, not a cited clinical threshold." },
      "Slower resolution of hyperglycemia": { lines: ["{Median duration of episodes above 180 (each spanning at least 15 min): about # min over the last 7 recorded days[ across # {episode|episodes}], versus about # min over the earlier recorded days of the same window.|Episodes above 180 (each spanning at least 15 min) lasted longer over the last 7 recorded days[ across # {episode|episodes}] than over the earlier recorded days of the same window; the medians are not stated in this export.}", "On the days the sensor reads every 15 minutes, readings up to # min apart are merged into one episode."], finding: "This is a comparison of the patient against their own earlier episodes in the same window, and it is not graded against a consensus target. An episode here is the span from the first to the last sensor reading above 180 in a run where consecutive readings above 180 are no more than 15 min apart (or the longer gap stated in the facts above, for a sensor that reads every 15 minutes), so it can bridge brief returns below 180. Eating Glasses surfaces the pattern only when the recent median is at least 1.5 times the earlier median AND at least 45 minutes longer, over a window of at least 21 days carrying at least 5 earlier and 3 recent episodes: its detection floors for observation, not cited clinical thresholds." }
    },
    questions: [
      "Lows on ordinary nights with no trigger? Ask: \"what could be behind lows on nights with nothing unusual before them?\"",
      "Lows at the same time every day? Bring the exact time. Ask: \"can you look at that time of day?\"",
      "Not sure you always feel them anymore? Ask: \"can you talk with me about my hypoglycemia awareness?\"",
      "If an insulin correction came before the low, ask: \"can you help me understand what happens in the hours after my low?\"",
      "Drift shows up on your ordinary nights too? Bring the trend. Ask: \"my glucose drifts the same way on the nights I would call ordinary. Is that part of the same pattern?\"",
      "Bring the timing, how often, and whether the rise survived your earlier-dinner nights. Ask: \"my glucose rises into my early waking hours. Can you help me understand why?\"",
      "Highs stay up for hours? Ask: \"Is there a pattern to when my highs run long?\"",
      "Every dinner runs high overnight, whatever the size? Ask: \"what do the nights that stay high have in common?\"",
      "Spike tracks with dinner size? Ask: \"what do the evenings that spike have in common?\"",
      "Active nights keep ending low? Ask: \"can you help me understand why active days end in a low night?\"",
      "Elevation continues with no clear reason? Say: \"my glucose has been running higher than usual for several days without an obvious cause.\""
    ],
    tiles: {
      "Date range": { value: "{Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec} #[, #] to {Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec} #, #[ · # {day|days}]", notes: [""] },
      "Time in range": { value: "{#%|<0.1%}", notes: ["#-# · patient-set range[ · not graded for this export]", "70-180 · general-adult target >70%", "70-180 · not graded for this export"] },
      "Time in patient-set range": { value: "{#%|<0.1%}", notes: ["#-# · patient-set range[ · not graded for this export]"] },
      "Tight range": { value: "{#%|<0.1%}", notes: ["70-140"] },
      "Below range": { value: "{#%|<0.1%}[ / {#%|<0.1%}]", notes: ["<70 / <54 · general-adult target <4% / <1%[{ · counts every reading, incl. # of # under 70[ and # of # under 54] in a compression-shaped stretch; neither figure is graded| · <54 counts every reading, incl. # of # in a compression-shaped stretch; neither figure is graded| · artifact counts are absent from this export, so neither figure is graded}]", "<70 / <54 · not graded for this export[{ · counts every reading, incl. # of # under 70[ and # of # under 54] in a compression-shaped stretch; neither figure is graded| · <54 counts every reading, incl. # of # in a compression-shaped stretch; neither figure is graded}]"] },
      "Above range": { value: "{#%|<0.1%}[ / {#%|<0.1%}]", notes: [">180 / >250 · general-adult target <25% / <5%", ">180 / >250 · not graded for this export"] },
      "Mean glucose": { value: "#", notes: ["mg/dL"] },
      "GMI": { value: "#%", notes: ["≈ A1c proxy"] },
      "Variability": { value: "#%", notes: ["CV · general-adult target at or under 36%", "CV · not graded for this export"] }
    }
  };

  function compile(p) {
    var re = p.replace(/[.*+?^$()\\]/g, "\\$&").replace(/\[/g, "(?:").replace(/\]/g, ")?").replace(/\{/g, "(?:").replace(/\}/g, ")").replace(/#/g, "-?\\d{1,7}(?:\\.\\d{1,16})?");
    return new RegExp("^" + re + "$");
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function matches(patterns, s) { return patterns.some(function (p) { return compile(p).test(s); }); }
  function appTile(t) {
    if (!has(APP.tiles, t.label)) return false;
    var a = APP.tiles[t.label];
    return compile(a.value).test(t.value) && (t.note === "" || matches(a.notes, t.note));
  }
  function appObservation(o) {
    if (!has(APP.observations, o.title)) return false;
    var a = APP.observations[o.title];
    return o.text.split("\n").every(function (line) { return line === a.finding || matches(a.lines, line); });
  }

  // A name is letters and a little punctuation. The app applies the SAME rule before it puts a name in a link (utils/careShare/summary.ts NAME_REFUSED).
  var NAME_REFUSED = /[\u0000-\u001F0-9!"#$%&*+\/:;<=>?@\[\\\]^_`{|}~\u00A1-\u00B6\u00B8-\u00BF\u00D7\u00F7\u2012-\u2017\u201A-\u2027\u2030-\u2BFF\u3001-\u3020\uD835\uD83C-\uD83E\uFF01-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]|\b(?:insulin|units?|dose[sd]?|dosage|bolus|basal|inject|tonight|bedtime|verified|confirmed|approved|checked)\b|eating[^a-z]*glasses/i;

  // ---- decode -----------------------------------------------------------------------------------------------------------------------------------------

  var CLEAN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2060\u2066-\u2069\u061C\uFEFF]/g; // controls, the characters that reverse or hide reading order (not U+200C and U+200D, which real names and emoji need)
  function clean(s) { return s.replace(CLEAN, "").replace(/\r\n?/g, "\n").replace(/(\p{M}{4})\p{M}+/gu, "$1"); } // at most 4 stacked marks: more draws over the warning
  function isStr(s, max) { return typeof s === "string" && s.length <= max; }
  // A calendar date that exists ("2026-99-99" and "2026-02-31" do not) and is not far in the future (two days of slack for time zones and a phone clock).
  function realDate(s) {
    var p = s.split("-"), t = Date.UTC(+p[0], +p[1] - 1, +p[2]), d = new Date(t);
    return d.getUTCFullYear() === +p[0] && d.getUTCMonth() === +p[1] - 1 && d.getUTCDate() === +p[2] && t <= Date.now() + 2 * 86400000;
  }
  function isObj(o) { return o !== null && typeof o === "object" && !Array.isArray(o); }

  // Returns { ok: true, report } or { ok: false, state } where state is a key of WORDS.states.
  // hash is location.hash (with or without the #).
  function decodeFragment(hash) {
    if (String(hash || "").length > 5 * MAX_PAYLOAD_CHARS) return { ok: false, state: "big" }; // length first: the patterns below are slow on a huge string
    var h = String(hash || "").replace(/^#/, "").replace(/%(?:20|09|0A|0D)/gi, "").replace(/\s+/g, ""); // a mail client may wrap a long link (a browser hands spaces over as %20): whitespace is not part of it; so is punctuation a mail or chat program adds after a link (the format never ends in any)
    if (!h) return { ok: false, state: "empty" };
    var m = /^v(\d{1,3})\.(.*)$/.exec(h);
    if (!m) return { ok: false, state: "broken" };
    if (m[1] !== "1") return { ok: false, state: Number(m[1]) > 1 ? "newer" : "broken" };
    var payload = m[2].replace(/[.,;:)>\]'"]+$/, ""); // punctuation a mail or chat program puts after a link (the payload never ends in any)
    if (typeof fflate === "undefined" || !fflate || !fflate.Inflate) return { ok: false, state: "noreader" }; // the reader script did not load: the page is at fault, not the link
    if (!payload) return { ok: false, state: "empty" };
    if (payload.length > MAX_PAYLOAD_CHARS) return { ok: false, state: "big" };
    if (!/^[A-Za-z0-9_-]+$/.test(payload) || payload.length % 4 === 1) return { ok: false, state: "broken" };
    var bin;
    try { bin = atob(payload.replace(/-/g, "+").replace(/_/g, "/")); } catch (e) { return { ok: false, state: "broken" }; }
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var parts = [], total = 0, tooBig = false;
    try {
      var inf = new fflate.Inflate(function (chunk) {
        total += chunk.length;
        if (total > MAX_INFLATED_BYTES) { tooBig = true; throw new Error("big"); }
        parts.push(chunk);
      });
      inf.push(bytes, true);
    } catch (e) { return { ok: false, state: tooBig ? "big" : "broken" }; }
    var all = new Uint8Array(total), at = 0;
    for (var j = 0; j < parts.length; j++) { all.set(parts[j], at); at += parts[j].length; }
    var text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(all); } catch (e) { return { ok: false, state: "broken" }; }
    var raw;
    try { raw = JSON.parse(text); } catch (e) { return { ok: false, state: "broken" }; }
    var report = validate(raw);
    return report ? { ok: true, report: report } : { ok: false, state: "broken" };
  }

  function list(a, maxN, each) {
    if (a === undefined) return [];
    if (!Array.isArray(a) || a.length > maxN) return null;
    var out = [];
    for (var i = 0; i < a.length; i++) { var v = each(a[i]); if (!v) return null; out.push(v); }
    return out;
  }

  // The strict v1 shape. Unknown extra fields are ignored (later versions only add). Returns the cleaned report or null.
  function validate(r) {
    if (!isObj(r) || r.v !== 1) return null;
    if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
    if (!realDate(r.date)) return null;
    var out = { v: 1, date: r.date };
    if (r.name !== undefined) { if (!isStr(r.name, 80)) return null; out.name = clean(r.name).trim(); if (NAME_REFUSED.test(out.name)) return null; }
    var tiles = list(r.tiles, 24, function (t) {
      if (!isObj(t) || !isStr(t.label, 120) || !isStr(t.value, 80)) return null;
      if (t.note !== undefined && !isStr(t.note, 240)) return null;
      return { label: clean(t.label), value: clean(t.value), note: t.note === undefined ? "" : clean(t.note) };
    });
    var obs = list(r.observations, 12, function (o) {
      if (!isObj(o) || !isStr(o.title, 160) || !isStr(o.text, 900)) return null;
      return { title: clean(o.title), text: clean(o.text) };
    });
    var qs = list(r.questions, 12, function (q) {
      if (!isObj(q) || !isStr(q.text, 400)) return null;
      return { text: clean(q.text) };
    });
    if (!tiles || !obs || !qs) return null;
    out.tiles = tiles; out.observations = obs; out.questions = qs;
    if (!out.tiles.every(appTile) || !out.observations.every(appObservation) || !out.questions.every(function (q) { return APP.questions.indexOf(q.text) >= 0; })) return null; // one line the app did not write: the whole link is refused
    if (!out.tiles.length && !out.observations.length && !out.questions.length) return null; // nothing to show is "incomplete", not an empty report
    return out;
  }

  // ---- draw (textContent only) ------------------------------------------------------------------------------------------------------------------------

  function el(doc, tag, text, cls) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function drawState(doc, app, key) {
    clear(app);
    var s = WORDS.states[key];
    var wrap = el(doc, "div", undefined, "fb-msg");
    var h = el(doc, "h1", s.title, "fb-title");
    h.setAttribute("tabindex", "-1");
    wrap.appendChild(h);
    wrap.appendChild(el(doc, "p", s.body));
    if (s.hint) wrap.appendChild(el(doc, "p", s.hint, "hint"));
    app.appendChild(wrap);
    return h;
  }

  function section(doc, app, title) {
    var s = el(doc, "section", undefined, "r-sec");
    s.appendChild(el(doc, "h2", title, "r-h2"));
    app.appendChild(s);
    return s;
  }

  function drawReport(doc, app, report, onPrint) {
    clear(app);
    var h = el(doc, "h1", WORDS.pageTitle, "fb-title");
    h.setAttribute("tabindex", "-1");
    app.appendChild(h);
    app.appendChild(el(doc, "p", WORDS.strip, "r-strip")); // stays at the top of the screen: a link can be made to open scrolled past the banner
    app.appendChild(el(doc, "p", WORDS.banner, "rehearsal"));
    app.appendChild(el(doc, "p", WORDS.madeOn + report.date + ".", "step-sub"));
    if (report.name) app.appendChild(el(doc, "p", WORDS.patient + "\u201C" + report.name + "\u201D", "step-sub")); // the name on its own line, quoted: it is the patient's text, not the page's
    if (report.tiles.length) {
      var t = section(doc, app, WORDS.measures);
      var dl = el(doc, "dl", undefined, "r-tiles");
      report.tiles.forEach(function (x) {
        var d = el(doc, "div", undefined, "r-tile");
        d.appendChild(el(doc, "dt", x.label));
        d.appendChild(el(doc, "dd", x.value));
        if (x.note) d.appendChild(el(doc, "dd", x.note, "r-note"));
        dl.appendChild(d);
      });
      t.appendChild(dl);
    }
    if (report.observations.length) {
      var o = section(doc, app, WORDS.observations);
      report.observations.forEach(function (x) {
        var b = el(doc, "div", undefined, "r-obs");
        b.appendChild(el(doc, "h3", x.title, "r-h3"));
        b.appendChild(el(doc, "p", x.text));
        o.appendChild(b);
      });
    }
    if (report.questions.length) {
      var q = section(doc, app, WORDS.questions);
      var ol = el(doc, "ol", undefined, "r-q");
      report.questions.forEach(function (x) { ol.appendChild(el(doc, "li", x.text)); });
      q.appendChild(ol);
    }
    var actions = el(doc, "div", undefined, "ap-actions r-noprint");
    var btn = el(doc, "button", WORDS.print, "btn btn-secondary");
    btn.setAttribute("type", "button");
    btn.addEventListener("click", onPrint);
    actions.appendChild(btn);
    app.appendChild(actions);
    return h;
  }

  // ---- boot ---------------------------------------------------------------------------------------------------------------------------------------------

  // Reads the fragment once, then removes it from the address bar and this tab's history entry (a shoulder-surf, a screenshot or a copied address after
  // viewing does not carry the data). history.state marks "this tab opened a summary" so a reload says to open the link again instead of showing nothing.
  function boot(win) {
    var doc = win.document;
    var app = doc.getElementById("app");
    var hash = win.location.hash;
    var heading;
    // inside another website the warning can be cropped away (a meta policy cannot forbid framing), so nothing is drawn there
    if (win.top && win.top !== win) { heading = drawState(doc, app, "framed"); return { ok: false, state: "framed" }; }
    if (!hash || hash === "#") {
      var was = win.history && win.history.state && win.history.state.egOpened;
      heading = drawState(doc, app, was ? "closed" : "empty");
      if (heading.focus) heading.focus();
      return { ok: false, state: was ? "closed" : "empty" };
    }
    var res = decodeFragment(hash);
    // Only a link that opened is removed from the address bar. A link that did not open stays, so the member can copy it, retry it, or reload after the page loads.
    if (res.ok) { try { win.history.replaceState({ egOpened: true }, "", win.location.pathname + win.location.search); } catch (e) { /* the browser refused: the page still works */ } }
    heading = res.ok ? drawReport(doc, app, res.report, function () { win.print(); }) : drawState(doc, app, res.state);
    if (heading.focus) heading.focus();
    return res;
  }

  var api = { WORDS: WORDS, decodeFragment: decodeFragment, validate: validate, drawReport: drawReport, drawState: drawState, boot: boot, MAX_PAYLOAD_CHARS: MAX_PAYLOAD_CHARS, MAX_INFLATED_BYTES: MAX_INFLATED_BYTES };
  if (typeof document !== "undefined" && typeof module === "undefined" && document.getElementById && document.getElementById("app")) {
    boot(root_());
    // "Skip to content" points at #main. Following it would change the #, which this page reads as a link (the summary would be replaced by "could not be opened"), so it only moves focus.
    var skip = document.querySelector(".skip"), main = document.getElementById("main");
    if (skip && main) skip.addEventListener("click", function (e) { e.preventDefault(); main.setAttribute("tabindex", "-1"); main.focus(); });
    // A second link pasted into the same tab only changes the # (no reload): read it again, so one patient's summary is never left under another's link.
    if (root_().addEventListener) root_().addEventListener("hashchange", function () { boot(root_()); });
  }
  function root_() { return typeof window !== "undefined" ? window : self; }
  return api;
});
