"use strict";
const test = require("node:test");
const assert = require("node:assert");
const I = require("../js/insights.js");

const now = new Date(2026, 11, 23, 12); // a Wednesday
let n = 0;
const trade = (date, points, extra = {}) => ({ id: "t" + n++, created_at: String(1000 + n), kind: "futures", symbol: "NQ", side: "long", qty: 1, entry: 21000, exit: 21000 + points, fees: 0, date, entry_time: null, session: null, setup: "", ...extra });
const many = (count, date, points, extra) => Array.from({ length: count }, () => trade(date, points, extra));
const run = (trades, opts = {}) => I.report(trades, { tz: "America/New_York", now, ...opts });

test("no trades gives empty answers, not a crash", () => {
  const r = run([]);
  assert.deepEqual([r.week.length, r.lastWeek.length, r.best, r.worst], [0, 0, null, null]);
});

test("this week and last week start on Monday", () => {
  const r = run([trade("2026-12-21", 5), trade("2026-12-20", 5), trade("2026-12-14", 5), trade("2026-12-13", 5)]);
  assert.deepEqual([r.week.length, r.lastWeek.length], [1, 2]);
});

test("the best and the worst group are found, and both need five trades", () => {
  const r = run([...many(6, "2026-12-21", 10, { setup: "ORB" }), ...many(6, "2026-12-22", -10, { setup: "Fade", symbol: "ES" }), ...many(4, "2026-12-17", -500, { setup: "Rare", symbol: "GC" })]);
  assert.equal(r.best.trades.length, 6);
  assert.ok(r.best.net > 0 && r.worst.net < 0);
  assert.ok(!["setup:rare", "symbol:GC"].includes(r.worst.id)); // four trades: too few
});

test("a group with most of the trades isn't news", () => {
  const r = run([...many(9, "2026-12-21", 10, { setup: "ORB" }), trade("2026-12-22", 10)]);
  assert.equal(r.best, null);
});

test("a costly habit can be the worst, but a lucky one is never the best", () => {
  const spread = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"].map((d) => trade(d, -20, { setup: "s" + d }));
  assert.equal(run(spread, { mindOf: () => ({ plan: "no" }) }).worst.id, "broke");
  assert.notEqual(run(spread).worst?.id, "broke");
  const lucky = spread.map((t) => ({ ...t, exit: 21020 }));
  assert.notEqual(run(lucky, { mindOf: () => ({ plan: "no" }) }).best?.id, "broke");
});

test("looks at the last 30 days once there are enough trades in them", () => {
  const old = many(10, "2026-09-01", -50, { setup: "Old" });
  assert.equal(run([...old, ...many(5, "2026-12-21", 10)]).recent, false);
  const r = run([...old, ...many(10, "2026-12-21", 10, { setup: "A" }), ...many(10, "2026-12-22", 5, { setup: "B" })]);
  assert.equal(r.recent, true);
  assert.equal(r.worst, null);
});
