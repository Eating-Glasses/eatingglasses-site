/* eatingglasses.com/confirm: the page the stop link in a tester's email opens (S96 step 2, section D4 of the sign-up sheet).
 *
 * The day-2 install email ends "Stop these emails with one tap: https://eatingglasses.com/confirm/?s=<token>" (the page also reads #s=<token>). This page shows one button. OPENING THE PAGE SENDS NOTHING
 * (a mail scanner or a link preview opens links; a reload costs nothing): ONLY a tap on the button sends ONE request, a POST {action:"stop", token} to the
 * beta-onboarding Edge Function, which pauses that person (paused, never deleted).
 *
 * THE PAGE HOLDS NO SECRET AND NO TOKEN OF ITS OWN. The publishable key below is public by design (it is also in /beta, /feedback and /approve); the function is deployed
 * without JWT verification and checks the signed token. The token is read from the address, held in memory, and sent only to beta-onboarding. A token that does not have
 * the shape the server makes (STOP_RE in supabase-functions/beta-onboarding/stop.ts) is never sent. The older ?t= link of the approval emails is not a stop link:
 * it shows "not working" and sends nothing. Everything is put on the page with textContent, never as HTML. The page keeps nothing in storage.
 *
 * What the server answers (handler.ts stopEmails): 200 stopped; 404 invalid; 500 error; 503 stopping is switched off; 403 refused. Anything else, and a failed fetch,
 * is "did not go through" with a Try again button.
 *
 * One file with no build step, like the rest of the site, loadable in Node for tests (module.exports) as well as in the browser (window.EGConfirm).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EGConfirm = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // PRD Supabase project.
  var API_URL = "https://pnnqxzqpfjsliwymmecv.supabase.co/functions/v1/beta-onboarding";
  var PUBLISHABLE_KEY = "sb_publishable_eI0ziX_WG6M2UepQG4lM7Q_i8IbS3Dk";
  // The same shape as STOP_RE in supabase-functions/beta-onboarding/stop.ts: a row id (uuid), a dot, a 43 character keyed hash.
  var STOP_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/;

  // The seven states of section D4. Every word a person reads on this page is here, copied from the sheet.
  var STATES = {
    ready: { title: "Stop the install emails?", body: "Tap the button and Eating Glasses stops them. Nothing changes until you tap.", button: "Stop the emails" },
    sending: { button: "Stopping..." },
    stopped: { title: "Done. The install emails have stopped.", body: "If you asked for the App Store email, you will still get it. Changed your mind? Reply to the email with this link." },
    invalid: { title: "This link is not working.", body: "Reply to the email with this link and say stop. No email to reply to? Write to support@eatingglasses.com." },
    failed: { title: "That did not go through.", body: "The emails have not stopped yet. Tap Try again in a minute, or reply to the email with this link and say stop.", button: "Try again" },
    off: { title: "That did not go through.", body: "The emails have not stopped. Reply to the email with this link and say stop." },
    noscript: "This page needs JavaScript. Reply to the email with this link and say stop."
  };

  // ── the link ──────────────────────────────────────────────────────────────────────────────────────────────────
  // The token in ?s=, or null when it is missing or not the shape the server makes. A ?t= link (the approval emails) never counts.
  function tokenFromSearch(search) {
    var s = null;
    try { s = new URLSearchParams(search || "").get("s"); } catch (e) { return null; }
    return typeof s === "string" && STOP_RE.test(s) ? s : null;
  }

  // ── the server ────────────────────────────────────────────────────────────────────────────────────────────────
  // Maps what the server did to one of the states. The HTTP status decides; a 200 also needs the server's own {ok:true, status:"stopped"}, so a proxy page cannot say "Done".
  function classify(http, j) {
    j = j || {};
    if (http === 200) return j.ok === true && j.status === "stopped" ? "stopped" : "failed";
    if (http === 404) return "invalid";
    if (http === 503 || http === 403) return "off";
    return "failed"; // 500, any other status, a non-JSON answer
  }

  function createApi(fetchFn, cfg) {
    cfg = cfg || {};
    var url = cfg.url || API_URL;
    var key = cfg.key || PUBLISHABLE_KEY;
    return {
      stop: function (token) {
        return fetchFn(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "apikey": key, "Authorization": "Bearer " + key },
          body: JSON.stringify({ action: "stop", token: token })
        }).then(function (res) {
          return res.json().then(function (j) { return classify(res.status, j); }, function () { return classify(res.status, null); });
        }, function () { return "failed"; }); // the fetch itself failed: the stop may or may not have landed
      }
    };
  }

  // ── the flow ──────────────────────────────────────────────────────────────────────────────────────────────────
  // ui: { show(stateName, onPress) renders a state (a state with a button calls onPress when it is tapped), busy(true|false) }
  // Returns the state the page first shows. Nothing is sent here.
  function start(opts) {
    var ui = opts.ui, api = opts.api, token = opts.token;
    if (!token) { ui.show("invalid"); return "invalid"; }
    var sending = false;
    function press() {
      if (sending) return Promise.resolve(null); // one tap sends exactly one request
      sending = true;
      ui.busy(true);
      return api.stop(token).then(function (state) {
        sending = false;
        ui.busy(false);
        ui.show(state, press);
        return state;
      });
    }
    ui.show("ready", press);
    return "ready";
  }

  // ── the DOM ─────────────────────────────────────────────────────────────────────────────────────────────────
  function createDomUi(doc, mount) {
    function el(tag, attrs) {
      var n = doc.createElement(tag);
      Object.keys(attrs || {}).forEach(function (k) {
        if (k === "text") n.textContent = attrs[k];
        else if (attrs[k] !== false && attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
      });
      return n;
    }
    function clear() { while (mount.firstChild) mount.removeChild(mount.firstChild); }
    var button = null;
    return {
      show: function (name, onPress) {
        var st = STATES[name];
        clear();
        button = null;
        var box = el("div", { class: "fb-msg" + (name === "stopped" ? " ok" : "") });
        var h = el("h1", { class: "fb-title", text: st.title });
        box.appendChild(h);
        box.appendChild(el("p", { text: st.body }));
        if (st.button && onPress) {
          var row = el("div", { class: "ap-actions" });
          button = el("button", { type: "button", class: "btn btn-primary", "data-action": "stop", text: st.button });
          button.addEventListener("click", function () { onPress(); });
          row.appendChild(button);
          box.appendChild(row);
        }
        mount.appendChild(box);
        // the heading takes focus (and the mount is a live region), so a screen reader announces the result and a keyboard user starts at it
        h.setAttribute("tabindex", "-1");
        if (h.focus) h.focus();
      },
      busy: function (on) {
        if (!button) return;
        if (on) {
          button.setAttribute("disabled", "");
          button.setAttribute("aria-busy", "true");
          button.textContent = STATES.sending.button;
        } else {
          button.removeAttribute("disabled");
          button.removeAttribute("aria-busy");
        }
      }
    };
  }

  // The link token may sit after "#" (a part of the address that is never sent to a server) or after "?" (earlier links).
  function tokenFromAddress(location) {
    return tokenFromSearch("?" + String((location && location.hash) || "").slice(1)) || tokenFromSearch(location && location.search);
  }

  // The address is the link. "Skip to content" moves the focus and leaves the address alone; another link opened in this tab starts the page again with it.
  function keepLink(win, read) {
    var doc = win.document, skip = doc.querySelector && doc.querySelector("a.skip"), main = doc.getElementById("main"), opened = read();
    if (skip && main) skip.addEventListener("click", function (e) { e.preventDefault(); main.setAttribute("tabindex", "-1"); main.focus(); });
    if (win.addEventListener) win.addEventListener("hashchange", function () { if (read() !== opened) win.location.reload(); });
  }

  function boot(win) {
    win = win || window;
    keepLink(win, function () { return tokenFromAddress(win.location); });
    return start({
      token: tokenFromAddress(win.location),
      api: createApi(function (u, o) { return win.fetch(u, o); }),
      ui: createDomUi(win.document, win.document.getElementById("app"))
    });
  }

  return { API_URL: API_URL, STOP_RE: STOP_RE, STATES: STATES, tokenFromSearch: tokenFromSearch, classify: classify, createApi: createApi, start: start, createDomUi: createDomUi, boot: boot };
});
