// The robot check (Cloudflare Turnstile) for the sign-up forms. Used by notify.js and by /beta/.
// It asks Cloudflare for nothing until a person starts to use a form. The token goes with the sign-up as "cf-turnstile-response" and the server judges it:
// whenever no token can be had, the form is still sent without one, so that the server decides.
(function () {
  "use strict";
  // The public Sitekey of the Turnstile widget (widget mode: Managed). This is its only place. Empty: the check is off and the forms work without it.
  var SITEKEY = "";
  if (!SITEKEY) { return; }

  var SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  var LOAD_MS = 10000;    // for Cloudflare's script to arrive
  var ANSWER_MS = 15000;  // for a check that asks nothing of the person
  var PERSON_MS = 90000;  // for a person to finish a check that asks
  var FRESH_MS = 290000;  // a token lives 300 seconds
  var WORDS = {
    wait: "Checking. This takes a moment.",
    ask: "Finish the check above. Then the form sends by itself.",
    unfinished: "The check is not finished. Finish it, then press the button again.",
    blocked: "The security check did not load. Turn off any content blocker for this page, then press the button again.",
    unsupported: "This browser cannot run the security check. Open this page in another browser.",
    optIn: "The App Store email is not turned on. Add your email on the home page to get it."
  };

  var loading = null;
  function load() {
    if (window.turnstile) { return Promise.resolve(true); }
    if (!loading) {
      loading = new Promise(function (done) {
        var script = document.createElement("script");
        var timer = setTimeout(fail, LOAD_MS);
        function fail() {
          clearTimeout(timer);
          loading = null; // the next press tries again
          if (script.parentNode) { script.parentNode.removeChild(script); }
          done(false);
        }
        script.onload = function () {
          if (!window.turnstile) { fail(); return; }
          clearTimeout(timer);
          done(true);
        };
        script.onerror = fail;
        script.async = true;
        script.src = SRC;
        document.head.appendChild(script);
      });
    }
    return loading;
  }

  // One check for one form. options.after: the element the check goes under (so the button does not move when it shows).
  // options.shown: false while that place is hidden. options.unfinished: other words for a check the person did not finish.
  window.egBotCheck = function (form, options) {
    var box = document.createElement("div");
    var slot = document.createElement("div"); // Cloudflare draws here, and only when it needs the person
    var line = document.createElement("p");
    box.className = "botcheck";
    box.setAttribute("tabindex", "-1");
    line.className = "botcheck-line";
    line.setAttribute("role", "status");
    line.setAttribute("aria-live", "polite");
    line.style.margin = "0";
    box.appendChild(slot);
    box.appendChild(line);
    options.after.parentNode.insertBefore(box, options.after.nextSibling);

    var id = null, token = "", got = 0, failed = false, unsupported = false, asking = false, waiting = null;

    // A light box, so the words read on the white cards and on the orange panel alike.
    function say(text, isError) {
      line.textContent = text;
      line.style.cssText = text
        ? "margin:10px 0 0;padding:12px 14px;border-radius:14px;font-size:16px;font-weight:600;line-height:1.45;"
          + (isError ? "background:#fef2f2;border:2px solid #b91c1c;color:#991b1b" : "background:#fff1e6;border:2px solid #c2410c;color:#14110f")
        : "margin:0";
    }
    function reset() {
      token = ""; failed = false; asking = false;
      slot.style.margin = "0";
      if (id !== null) { try { window.turnstile.reset(id); } catch (e) { /* the next press finds no token and the server decides */ } }
    }
    function render() {
      var width = options.after.parentNode.clientWidth;
      try {
        var made = window.turnstile.render(slot, {
          sitekey: SITEKEY,
          theme: "light", // the site is light in every system setting
          size: width && width < 300 ? "compact" : "flexible",
          appearance: "interaction-only",
          "response-field": false,
          "refresh-expired": "manual",
          callback: function (value) {
            token = value; got = Date.now(); failed = false;
            if (waiting) { waiting.done(""); } else if (line.textContent === WORDS.unfinished) { say(""); }
          },
          "error-callback": function () {
            token = ""; failed = true;
            if (waiting) { waiting.done("no_answer"); }
            return true;
          },
          "expired-callback": reset,
          "timeout-callback": function () { token = ""; },
          "unsupported-callback": function () {
            unsupported = true;
            if (waiting) { waiting.done("unsupported"); }
          },
          "before-interactive-callback": function () {
            asking = true;
            slot.style.margin = "10px 0 0";
            if (waiting) { waiting.ask(); }
          },
          "after-interactive-callback": function () {
            asking = false;
            slot.style.margin = "0";
          }
        });
        id = made === undefined || made === null ? null : made;
      } catch (e) { id = null; }
    }
    function start() {
      return load().then(function (ok) {
        if (ok && id === null && options.shown()) { render(); }
        return ok;
      });
    }
    if (form) {
      form.addEventListener("focusin", function () { start(); });
      form.addEventListener("input", function () { start(); });
    }

    // Called on a press. Answers { token, why, stop }: stop means do not send (the person still has a check to finish).
    function take() {
      return new Promise(function (resolve) {
        var timer = null;
        var mine = {
          done: function (why) {
            if (waiting !== mine) { return; }
            waiting = null;
            clearTimeout(timer);
            var stop = why === "person";
            if (stop) { say(options.unfinished || WORDS.unfinished, true); } else { say(""); }
            resolve({ token: why ? "" : token, why: why, stop: stop });
          },
          ask: function () {
            clearTimeout(timer);
            timer = setTimeout(function () { mine.done("person"); }, PERSON_MS);
            say(WORDS.ask, false);
            try { box.focus(); box.scrollIntoView({ block: "nearest" }); } catch (e) { /* a nicety */ }
          }
        };
        waiting = mine;
        if (token && Date.now() - got < FRESH_MS) { mine.done(""); return; }
        if (token) { reset(); }
        say(WORDS.wait, false);
        start().then(function (ok) {
          if (waiting !== mine) { return; }
          if (!ok || id === null) { mine.done("blocked"); return; }
          if (unsupported) { mine.done("unsupported"); return; }
          if (failed) { reset(); }
          if (waiting !== mine) { return; }
          if (asking) { mine.ask(); } else { timer = setTimeout(function () { mine.done("no_answer"); }, ANSWER_MS); }
        });
      });
    }

    return {
      take: take,
      used: reset, // a token works once: get a new one after every answer of the server
      say: say,
      words: WORDS,
      // What to say in place of the server's words when the server refused a form that had to go without a token. "" keeps the server's words.
      refused: function (result, status) {
        return status === 403 && result && (result.why === "blocked" || result.why === "unsupported") ? WORDS[result.why] : "";
      }
    };
  };
})();
