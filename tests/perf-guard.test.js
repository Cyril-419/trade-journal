// Guards against the phone slowdown fixed in PR 8 coming back.
// Each of these patterns once made every tap take seconds on a phone.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

test("sessions build one time-zone formatter per zone and cache their answers", () => {
  const Real = Intl.DateTimeFormat;
  let made = 0, parts = 0;
  Intl.DateTimeFormat = function (...args) {
    made++;
    const f = new Real(...args);
    const orig = f.formatToParts.bind(f);
    f.formatToParts = (d) => { parts++; return orig(d); };
    return f;
  };
  try {
    delete require.cache[require.resolve("../js/stats.js")];
    const S = require("../js/stats.js");
    const trades = Array.from({ length: 500 }, (_, i) => ({
      date: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}`,
      entry_time: `${String(i % 24).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`,
    }));
    trades.forEach((t) => S.sessionOf(t, "America/Chicago"));
    assert.ok(made <= 2, `built ${made} Intl.DateTimeFormat objects for 500 trades (should be 2 at most: one per time zone)`);
    const before = parts;
    for (let k = 0; k < 5; k++) trades.forEach((t) => S.sessionOf(t, "America/Chicago")); // like a table sort asking again and again
    assert.equal(parts, before, "sessions for the same trade were worked out again instead of coming from the cache");
  } finally {
    Intl.DateTimeFormat = Real;
    delete require.cache[require.resolve("../js/stats.js")];
  }
});

test("app.js redraws only the page on screen, and keeps its number formatters", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const body = src.slice(src.indexOf("function renderAll()"), src.indexOf("\n}\n", src.indexOf("function renderAll()")));
  const direct = ["renderHome", "renderJournal", "renderCalendar", "renderSettings", "renderAnalytics", "renderCrew"]
    .filter((fn) => new RegExp(`(^|[^\\w.])${fn}\\(\\)`, "m").test(body));
  assert.deepEqual(direct, [], `renderAll() calls ${direct.join(", ")} directly. It should draw only the active page.`);
  const perNumber = src.split("\n").filter((l) => /\b(?:Math\.abs\([^)]*\)|Number\([^)]*\)|\w+)\.toLocaleString\("en-US", \{ *(?:minimum|maximum)FractionDigits/.test(l));
  assert.deepEqual(perNumber, [], "formatting numbers with toLocaleString makes a new formatter every call; use the NF formatters");
});
