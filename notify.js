// "Tell me when it's out" form: posts one email address to the notify-join function.
// Used on the home page and the three landing pages. The beta page has its own checkbox and second POST.
(function () {
  "use strict";
  var URL = "https://pnnqxzqpfjsliwymmecv.supabase.co/functions/v1/notify-join";
  var PUBLISHABLE_KEY = "sb_publishable_eI0ziX_WG6M2UepQG4lM7Q_i8IbS3Dk";
  var SUCCESS = "You're on the list.";
  var TIMEOUT_MS = 15000;
  var FALLBACK = "Something went wrong. Please try again in a moment.";

  function wire(form) {
    var email = form.querySelector('input[type="email"]');
    var hp = form.querySelector('input[name="website"]');
    var btn = form.querySelector("button");
    var status = form.querySelector(".notify-status");
    var source = form.getAttribute("data-notify-source");

    function say(text, isError) {
      status.textContent = text;
      status.className = "notify-status" + (isError ? " is-error" : " is-ok");
    }
    // a press made before this file arrived may have left "did not load" up (the script in the page's head): the form works now, so take it down
    status.textContent = "";
    status.className = "notify-status";

    // the robot check (botcheck.js). null while it is off: then the form posts at once, as it always has.
    var check = typeof window !== "undefined" && window.egBotCheck
      ? window.egBotCheck(form, { after: form.querySelector(".notify-row"), shown: function () { return true; } })
      : null;

    function release() {
      btn.disabled = false;
      form.removeAttribute("aria-busy");
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (btn.disabled) { return; }
      btn.disabled = true;
      form.setAttribute("aria-busy", "true");
      status.textContent = "";
      status.className = "notify-status";

      if (!check) { send(null); return; }
      check.take().then(function (result) {
        if (result.stop) { release(); return; }
        send(result);
      });
    });

    function send(result) {
      var body = { email: email.value.trim(), source: source, website: hp ? hp.value : "" };
      if (result && result.token) { body["cf-turnstile-response"] = result.token; }
      var httpStatus = 0;

      var ctl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) { ctl.abort(); } }, TIMEOUT_MS);

      fetch(URL, {
        signal: ctl ? ctl.signal : undefined,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": PUBLISHABLE_KEY,
          "Authorization": "Bearer " + PUBLISHABLE_KEY
        },
        body: JSON.stringify(body)
      })
        .then(function (res) { httpStatus = res.status; return res.json().then(function (data) { return data || {}; }, function () { return {}; }); })
        .then(function (data) {
          if (data.ok === true) {
            say(SUCCESS, false);
            email.value = "";
          } else {
            var other = check ? check.refused(result, httpStatus) : "";
            say(other || (typeof data.message === "string" && data.message ? data.message : FALLBACK), true);
          }
        })
        .catch(function () { say(FALLBACK, true); })
        .then(function () {
          clearTimeout(timer);
          if (check) { check.used(); }
          release();
        });
    }
  }

  var forms = document.querySelectorAll("form[data-notify-source]");
  for (var i = 0; i < forms.length; i++) { wire(forms[i]); }
})();
