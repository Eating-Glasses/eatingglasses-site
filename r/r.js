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
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fflate.min.js"), require("./sentences.js"));
  else root.EGViewer = factory(root.fflate, root.egSentences);
})(typeof self !== "undefined" ? self : this, function (fflate, APP) {
  "use strict";

  var MAX_PAYLOAD_CHARS = 12000; // the link's text after "#v1."; the app's own ceiling is about 2,300 bytes
  var MAX_INFLATED_BYTES = 65536; // the most a link may open to (the library hands the output over in one piece, so the 12,000 character cap above is what bounds memory)

  // Every word a person reads on this page that the page itself wrote (not the report's words).
  var WORDS = {
    pageTitle: "Care team summary",
    banner: "This page shows what is inside the link. Eating Glasses has not checked it and cannot confirm who made it or who sent it. A summary from Eating Glasses holds observations only, never advice and never a dose. It is a shorter summary than the full report.",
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

  // The only words drawn from a link are the app's own (r/sentences.js). Patterns: # a number, [x] optional, {a|b} one of.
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

  // A name is letters and a little punctuation, in any script. The app holds the SAME rule (utils/careShare/summary.ts) and applies it before it puts a name in a link; its tests compare the two.
  var NAME_OK = /^[\p{L}\p{M}\u200C\u200D .,'()&\-\u0060\u00B4\u2018\u2019\u2010\u2011\u2013\u00B7\u30FB\u05F3\u05F4\u05BE\u0F0B\u2027\u30A0\uFF07\uFF08\uFF09\uFF0C\uFF0D\uFF0E]+$/u;
  var NAME_BLANK = /[\u115F\u1160\u3164\uFFA0]/; // letters that draw nothing
  var NAME_LATIN = /\p{Script=Latin}/u;
  var NAME_LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}]/u; // not beside Latin letters in one name
  var NAME_TOUCHING = /\p{Script=Latin}(?!\p{Script=Latin}|\p{Script=Inherited}|(?=\p{Lm})\p{Script=Common})\p{L}|(?!\p{Script=Latin}|\p{Script=Inherited}|(?=\p{Lm})\p{Script=Common})\p{L}\p{Script=Latin}|\p{Script=Latin}(?![\p{Script=Latin}\p{Script=Inherited}])\p{M}|(?![\p{Script=Latin}\p{Script=Inherited}])\p{M}\p{Script=Latin}/u; // inside one word, a Latin letter does not touch a letter or a mark of another alphabet
  var NAME_NEVER = /\p{Script=Lisu}/u;
  // The words a name may not hold. A Latin letter that is not a to z once accents are off (HOLE) counts as whichever letter the word needs, and i and l count as each other.
  var HOLE = "\u0001";
  function spelled(w) { return w.replace(/[a-z]/g, function (c) { return "[" + (c === "i" || c === "l" ? "il" : c) + HOLE + "]"; }); }
  var NAME_WORD_LIST = /insulin humalog novolog lispro aspart glargine degludec detemir lantus basaglar tresiba toujeo levemir fiasp lyumjev humulin novolin unit units dose doses dosed dosage dosing bolus boluses basal tonight bedtime verified confirmed approved checked/.source; // words a name may not hold, never words the page says
  var NAME_WORDS = new RegExp("(?:^|[^a-z" + HOLE + "])(?:(?:" + NAME_WORD_LIST.split(" ").map(spelled).join("|") + ")(?![a-z" + HOLE + "])|" + spelled(/inject/.source) + ")|" + spelled("eating") + "[^a-z" + HOLE + "]*" + spelled("glasses"), "i");
  // "U.n.i.t.s" and "u n i t s" read as one word
  function joinSingles(s) {
    var out = "", single = false;
    s.split(/[^A-Za-z\u0001]+/).forEach(function (t) {
      if (!t) return;
      out += (single && t.length === 1) || !out ? t : " " + t;
      single = t.length === 1;
    });
    return out;
  }
  // accents, joiners and wide forms taken out
  function folded(s) { return s.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, ""); }
  // every Latin letter that is not a to z once accents are off, marked before anything else is done to it
  function holed(s) { return s.replace(/\p{Script=Latin}/gu, function (c) { return /^[a-z]+$/i.test(folded(c)) ? c : HOLE; }); }
  function nameRefused(n) {
    if (!NAME_OK.test(n) || NAME_BLANK.test(n) || NAME_NEVER.test(n)) return true;
    var f = folded(n);
    var closed = n.replace(/[^\p{L}\p{M}\p{Zs}]|\p{Lm}/gu, ""); // the same with punctuation inside a word taken out
    if (NAME_LATIN.test(f) && NAME_LOOKALIKE.test(f)) return true;
    // a space, a bracket or a comma ends a word here; a hyphen, a stop or an apostrophe does not. Inherited marks (accents) are taken out first, the other alphabets' marks stay.
    var inWord = n.replace(/[^\p{L}\p{M}\p{Zs}(),&\u30FB\uFF08\uFF09\uFF0C]|\p{Lm}/gu, "");
    if ([n, inWord].some(function (v) { return NAME_TOUCHING.test(v.normalize("NFKD").replace(/[\p{Script=Inherited}\p{Cf}]/gu, "")); })) return true;
    return [n, closed].some(function (v) {
      return [folded(v), holed(folded(holed(v)))].some(function (x) { return NAME_WORDS.test(x) || NAME_WORDS.test(joinSingles(x)); });
    });
  }
  var NAME_RULE = { ok: NAME_OK, blank: NAME_BLANK, latin: NAME_LATIN, lookalike: NAME_LOOKALIKE, touching: NAME_TOUCHING, never: NAME_NEVER, words: NAME_WORDS };

  // The check value at the end of a link (CRC-32 of the payload's characters, 8 hex digits): a link changed on the way is refused, never drawn with a different number.
  function checkValue(s) {
    var c = 0xffffffff;
    for (var i = 0; i < s.length; i++) {
      c ^= s.charCodeAt(i) & 0xff;
      for (var k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ("0000000" + ((c ^ 0xffffffff) >>> 0).toString(16)).slice(-8);
  }

  // ---- decode -----------------------------------------------------------------------------------------------------------------------------------------

  var CLEAN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2060\u2066-\u2069\u061C\uFEFF]/g; // controls, the characters that reverse or hide reading order (not U+200C and U+200D, which real names and emoji need)
  function clean(s) { return s.replace(CLEAN, "").replace(/\r\n?/g, "\n").replace(/(\p{M}{4})\p{M}+/gu, "$1"); } // at most 4 stacked marks on one letter
  function plainSpaces(s) { return s.replace(/\p{Zs}/gu, " "); } // a full width or no-break space in a name is a space
  function isStr(s, max) { return typeof s === "string" && s.length <= max; }
  // A calendar date that exists ("2026-99-99" and "2026-02-31" do not) and is not far in the future (two days of slack for time zones and a phone clock).
  function realDate(s) {
    var p = s.split("-"), t = Date.UTC(+p[0], +p[1] - 1, +p[2]), d = new Date(t);
    return d.getUTCFullYear() === +p[0] && d.getUTCMonth() === +p[1] - 1 && d.getUTCDate() === +p[2] && t <= Date.now() + 2 * 86400000;
  }
  function isObj(o) { return o !== null && typeof o === "object" && !Array.isArray(o); }

  // Punctuation a mail or chat program puts after a link, typed or percent-encoded (a link never ends in any, and never holds a %). One pass from the end.
  var TAIL = ".,;:!?*)>]}'\"\u201D\u2019\u00BB\u2026_~";
  function trimTail(s) {
    var end = s.length;
    for (;;) {
      if (end > 0 && TAIL.indexOf(s.charAt(end - 1)) >= 0) end--;
      else if (end > 2 && s.charAt(end - 3) === "%" && /^[0-9A-Fa-f]{2}$/.test(s.slice(end - 2, end))) end -= 3;
      else return s.slice(0, end);
    }
  }

  // Returns { ok: true, report } or { ok: false, state } where state is a key of WORDS.states.
  // hash is location.hash (with or without the #).
  function decodeFragment(hash) {
    if (String(hash || "").length > 5 * MAX_PAYLOAD_CHARS) return { ok: false, state: "big" }; // length first, before any pattern
    var h = String(hash || "").replace(/^#/, "").replace(/%(?:20|09|0A|0D)/gi, "").replace(/\s+/g, ""); // a mail client may wrap a long link (a browser hands spaces over as %20): whitespace is not part of it; so is punctuation a mail or chat program adds after a link (the format never ends in any)
    if (!h) return { ok: false, state: "empty" };
    var m = /^v(\d{1,3})\.(.*)$/.exec(h);
    if (!m) return { ok: false, state: "broken" };
    if (m[1] !== "1") return { ok: false, state: Number(m[1]) > 1 ? "newer" : "broken" };
    var body = trimTail(m[2]);
    var checked = /^([^.]*)\.([0-9a-f]{8})$/.exec(body), payload = checked ? checked[1] : body;
    if (!APP || typeof fflate === "undefined" || !fflate || !fflate.Inflate) return { ok: false, state: "noreader" }; // the reader script did not load: the page is at fault, not the link
    if (!body) return { ok: false, state: "empty" };
    if (payload.length > MAX_PAYLOAD_CHARS) return { ok: false, state: "big" };
    if (!checked || !/^[A-Za-z0-9_-]+$/.test(payload) || payload.length % 4 === 1 || checkValue(payload) !== checked[2]) return { ok: false, state: "broken" };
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
    if (r.name !== undefined) { if (!isStr(r.name, 80)) return null; var name = plainSpaces(clean(r.name)).trim(); if (name) { if (nameRefused(name)) return null; out.name = name; } }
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
    app.appendChild(el(doc, "p", WORDS.strip, "r-strip")); // stays at the top of the screen while the page scrolls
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
    // the summary is drawn only when this page is open on its own, never inside another page (a meta policy cannot say so, so the script does)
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

  var api = { WORDS: WORDS, NAME_RULE: NAME_RULE, nameRefused: nameRefused, checkValue: checkValue, decodeFragment: decodeFragment, validate: validate, drawReport: drawReport, drawState: drawState, boot: boot, MAX_PAYLOAD_CHARS: MAX_PAYLOAD_CHARS, MAX_INFLATED_BYTES: MAX_INFLATED_BYTES };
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
