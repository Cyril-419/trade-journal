"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../js/odds.js");
const S = require("../js/stats.js");
const Presets = require("../js/presets.js");

const rules = (o) => ({ size: 50000, max_dd: 2000, dd_type: "static", dd_locks: true, lock_buffer: 0, daily_loss: null, profit_target: 3000, ...o });
const script = (...days) => { let i = 0; return (_, out) => { const d = days[i++ % days.length]; d.forEach((x, k) => (out[k] = x)); return d.length; }; };
const one = (r, days, o) => O.simulate({ rules: rules(r), day: script(...days), runs: 1, horizon: days.length, ...o });
const outcome = (r) => (r.passed ? "pass" : r.blown ? "blown" : "open");

test("a coin flip matches the exact gambler's ruin answer", () => {
  // Even $500 bets, $2000 to lose and $3000 to win: exactly 2000 / 5000 = 40%.
  const day = (rand, out) => { out[0] = rand() < 0.5 ? 500 : -500; return 1; };
  const r = O.simulate({ rules: rules(), day, horizon: 250, runs: 20000 });
  assert.ok(Math.abs(r.passed - 0.4) < 0.012, `got ${r.passed}`);
  assert.ok(r.open < 0.01);
});

test("trailing end of day moves only at the close, intraday moves right away", () => {
  const days = [[1500, -2100]];
  assert.equal(outcome(one({ dd_type: "intraday" }, days)), "blown"); // floor 49,500
  assert.equal(outcome(one({ dd_type: "eod" }, days)), "open"); // floor still 48,000
  assert.equal(outcome(one({ dd_type: "eod" }, [[1500], [-2100]])), "blown");
  assert.equal(outcome(one({ dd_type: "static" }, [[1500], [-2100]])), "open");
});

test("the trailing drawdown stops at the lock", () => {
  const days = [[2500], [-2100]]; // peak 52,500; locked floor 50,000, unlocked 50,500
  assert.equal(outcome(one({ dd_type: "eod" }, days)), "open");
  assert.equal(outcome(one({ dd_type: "eod", dd_locks: false }, days)), "blown");
});

test("the daily limit ends the day, or the account when the firm says so", () => {
  const days = [[-1200, 3500]];
  const r = one({ daily_loss: 1000 }, days, { bands: true });
  assert.equal(outcome(r), "open");
  assert.equal(r.bands[1].mid, 49000); // closed out at the limit, and the winner after it never happens
  assert.equal(outcome(one({ daily_loss: 1000, daily_fails: true }, days)), "blown");
  assert.equal(outcome(one({}, days, {})), "open");
});

test("the consistency rule keeps you trading until the best day is small enough", () => {
  assert.equal(outcome(one({}, [[3000]])), "pass");
  assert.equal(outcome(one({ consistency: 50 }, [[3000]])), "open");
  const r = one({ consistency: 50 }, [[2000], [1000], [500], [500]]);
  assert.equal(outcome(r), "pass");
  assert.equal(r.daysToPass, 4);
  assert.equal(outcome(one({ consistency: 50 }, [[1500]], { start: { net: 1500, balance: 51500, floor: 48000, bestDay: 1500 } })), "pass");
  assert.equal(outcome(one({ consistency: 50 }, [[1000]], { start: { net: 2000, balance: 52000, floor: 48000, bestDay: 2000 } })), "open");
});

test("carrying on from an account agrees with the account's own status", () => {
  // Same trades, same rules: the odds and Home must agree on what blows an account.
  let blown = 0;
  for (let k = 0; k < 300; k++) {
    let x = k * 7919 + 1;
    const rand = () => (x = (x * 16807) % 2147483647) / 2147483647;
    const a = { id: "a", ...rules({ dd_type: ["eod", "intraday", "static"][k % 3], dd_locks: k % 2 === 0, lock_buffer: 100, profit_target: 1e9 }) };
    const pnls = Array.from({ length: 12 }, () => [1, 2].map(() => Math.round((rand() - 0.5) * 40) * 50));
    const trades = pnls.flatMap((d, i) => d.map((p, j) => S.normalizeTrade({ account_id: "a", date: `2026-12-${String([1, 2, 3, 4, 7, 8, 9, 10, 11, 14, 15, 16][i]).padStart(2, "0")}`,
      symbol: "ES", qty: 1, entry: 6000, exit: 6000 + p / 50, created_at: `${i}`.padStart(2, "0") + j })));
    const before = S.accountStatus(a, trades.slice(0, 8), "2026-12-05");
    const all = S.accountStatus(a, trades, "2026-12-17");
    if (before.blownOn) continue;
    const r = one(a, pnls.slice(4), { start: before });
    assert.equal(outcome(r) === "blown", Boolean(all.blownOn), `case ${k}`);
    blown += r.blown;
  }
  assert.ok(blown > 20);
});

test("history groups by trading day and counts a copied trade once, at one account's size", () => {
  const t = (o) => S.normalizeTrade({ symbol: "ES", qty: 1, entry: 6000, exit: 6010, date: "2026-12-14", ...o });
  const g = "11111111-1111-4111-8111-111111111111";
  const days = O.historyDays([
    t({ copy_group: g, account_id: "a" }), t({ copy_group: g, account_id: "b" }),
    t({ date: "2026-12-15", exit: 5990, entry_time: "19:00" }), // after 6 PM New York: belongs to the 16th
    t({ date: "2026-12-16", exit: 6002, entry_time: "09:45" }),
  ], "America/New_York");
  assert.deepEqual(days, [[500], [-500, 100]]);
  const d = O.describe(days);
  assert.equal(d.trades, 3); assert.equal(d.avgWin, 300); assert.equal(d.avgLoss, 500); assert.equal(d.enough, false);
});

test("same numbers give the same odds, and a short history gives a wide range", () => {
  const day = O.fromNumbers({ winRate: 50, avgWin: 300, avgLoss: 200, perDay: 1.5 });
  const a = O.simulate({ rules: rules(), day }), b = O.simulate({ rules: rules(), day });
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.passed + a.blown + a.open - 1) < 1e-9);
  const days = Array.from({ length: 12 }, (_, i) => (i % 2 ? [400, -200] : [-300, 150]));
  const r = O.range(days, { rules: rules(), horizon: 40 });
  assert.ok(r.high - r.low > 0.1 && r.low >= 0 && r.high <= 1);
});

test("never claims 0% or 100%, and explains missing inputs", () => {
  assert.equal(O.percent(1), ">99%"); assert.equal(O.percent(0), "<1%"); assert.equal(O.percent(0.624), "62%");
  assert.match(O.problem({ rules: rules({ profit_target: null }), horizon: 40 }), /profit target/);
  assert.equal(O.problem({ rules: rules(), numbers: { winRate: 45, avgWin: 300, avgLoss: 200, perDay: 2 }, horizon: 40 }), null);
});

test("the consistency rule comes from the matching preset", () => {
  const p = Presets.byId("topstep|combine|50000");
  assert.equal(p.consistency, 50);
  assert.equal(Presets.consistencyFor({ ...p, name: "TS 50K" }), 50);
  assert.equal(Presets.consistencyFor({ ...p, firm: "Somewhere else" }), null);
});
