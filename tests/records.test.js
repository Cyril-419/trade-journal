"use strict";
const test = require("node:test");
const assert = require("node:assert");
const Records = require("../js/records.js");

let n = 0;
// An NQ long. `points` decides the result; a point is $20 and the stop is 10 points away.
const trade = (date, points, extra = {}) => ({ id: String(++n), date, symbol: "NQ", side: "long", qty: 1, entry: 100, exit: 100 + points, stop: 90, fees: 0, entry_time: "", created_at: String(n).padStart(4, "0"), ...extra });
const utc = (s) => Date.parse(s + "Z");

test("bests pick the biggest trade, day and week", () => {
  const b = Records.bests([trade("2026-12-14", 10), trade("2026-12-14", 15), trade("2026-12-15", 20), trade("2026-12-21", 30), trade("2026-12-22", -25)]);
  assert.equal(b.trade.date, "2026-12-21");
  assert.deepEqual([b.day.start, b.day.net], ["2026-12-21", 600]);
  assert.deepEqual([b.week.start, b.week.net, b.week.trades.length], ["2026-12-14", 900, 3]);
  assert.equal(b.r.date, "2026-12-21");
});

test("a week runs Monday to Sunday", () => {
  const w = Records.weeks([trade("2026-12-14", 1), trade("2026-12-20", 1), trade("2026-12-21", 1)]);
  assert.deepEqual(w.map((x) => [x.start, x.trades.length]), [["2026-12-14", 2], ["2026-12-21", 1]]);
});

test("a losing trader has no bests, only empty ones", () => {
  const b = Records.bests([trade("2026-12-14", -10), trade("2026-12-15", -5)]);
  assert.deepEqual(b, { trade: null, r: null, day: null, week: null, wins: [], greenDays: [] });
  assert.equal(Records.bests([]).trade, null);
});

test("runs end on a loss, and break even neither adds nor ends", () => {
  const b = Records.bests([trade("2026-12-14", 5), trade("2026-12-15", 0), trade("2026-12-16", 5), trade("2026-12-17", -5), trade("2026-12-18", 5)]);
  assert.deepEqual(b.wins.map((t) => t.date), ["2026-12-14", "2026-12-16"]);
  assert.deepEqual(b.greenDays.map((d) => d.start), ["2026-12-14", "2026-12-16"]);
});

test("a day is in the order the trades were taken, not logged", () => {
  const [d] = Records.days([trade("2026-12-14", 5, { entry_time: "11:00" }), trade("2026-12-14", -5, { entry_time: "09:35" })]);
  assert.deepEqual(d.trades.map((t) => t.entry_time), ["09:35", "11:00"]);
  assert.equal(d.net, 0);
});

test("break-even win rate comes from the average win and loss", () => {
  assert.equal(Records.breakEvenRate({ avgWin: 300, avgLoss: -100 }), 25);
  assert.equal(Records.breakEvenRate({ avgWin: 300, avgLoss: 0 }), null);
  assert.equal(Records.breakEvenRate({ avgWin: 0, avgLoss: -100 }), null);
});

test("below the high is 0 at a new high and negative under it", () => {
  assert.deepEqual(Records.belowHigh([trade("2026-12-14", 10), trade("2026-12-15", -5), trade("2026-12-16", 20)]), [0, -100, 0]);
  assert.deepEqual(Records.belowHigh([trade("2026-12-14", -5)]), [-100]);
});

test("the session clock follows New York time, winter and summer", () => {
  const winter = Records.sessionClock(utc("2026-12-22T14:42:00")); // Tuesday 9:42 in New York
  assert.deepEqual([winter.state, winter.id, (winter.until - utc("2026-12-22T14:42:00")) / 60000], ["open", "nyam", 138]);
  assert.deepEqual(winter.sessions.map((s) => Math.round(s.done * 100)), [100, 100, 8, 0]);
  assert.equal(Records.sessionClock(utc("2026-07-14T13:42:00")).id, "nyam"); // 9:42 in New York again
});

test("Asia belongs to the next trading day and runs past midnight", () => {
  const c = Records.sessionClock(utc("2026-12-22T01:00:00")); // Monday 20:00 in New York
  assert.deepEqual([c.state, c.id, c.until], ["open", "asia", utc("2026-12-22T08:00:00")]);
});

test("the last session ends at the 17:00 break, and trading is back at 18:00", () => {
  assert.equal(Records.sessionClock(utc("2026-12-22T21:59:00")).until, utc("2026-12-22T22:00:00"));
  const c = Records.sessionClock(utc("2026-12-22T22:30:00")); // Tuesday 17:30
  assert.deepEqual([c.state, c.until], ["break", utc("2026-12-22T23:00:00")]);
});

test("from Friday 17:00 to Sunday 18:00 the market is closed", () => {
  const sunday = utc("2026-12-20T23:00:00");
  for (const now of ["2026-12-18T22:00:00", "2026-12-18T22:30:00", "2026-12-18T23:30:00", "2026-12-19T15:00:00", "2026-12-20T22:59:00"]) {
    const c = Records.sessionClock(utc(now));
    assert.deepEqual([c.state, c.until], ["closed", sunday], now);
  }
  assert.equal(Records.sessionClock(sunday).id, "asia");
});

test("a weekend with a clock change still opens at 18:00 New York", () => {
  assert.equal(Records.sessionClock(utc("2026-03-07T15:00:00")).until, utc("2026-03-08T22:00:00")); // summer time starts
});
