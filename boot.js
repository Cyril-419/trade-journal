// Loads first. If anything stops the app from starting (an old cached file, an
// unsupported browser, a script error), show a message instead of a blank page.
"use strict";
(function () {
  function fail(msg) {
    if (!document.body || !document.body.classList.contains("booting")) return;
    document.body.classList.remove("booting");
    var box = document.getElementById("bootError");
    if (box) {
      box.querySelector("[data-msg]").textContent = msg;
      box.querySelector("[data-reload]").onclick = function () { location.reload(); };
      box.classList.remove("hidden");
    }
  }
  window.addEventListener("error", function (e) {
    fail("Something went wrong while loading: " + (e.message || "a file didn't load") + ".");
  });
  window.addEventListener("DOMContentLoaded", function () {
    if (!window.HTMLDialogElement || !window.ResizeObserver || ![].at) {
      fail("This browser is too old for the journal. Update it, or try Chrome or Safari.");
    }
  });
  setTimeout(function () { fail("The journal is taking too long to start."); }, 8000);
})();
