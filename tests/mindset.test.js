"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");
const M = require("../js/mindset.js");

const TZ = "America/New_York";
let n = 0;
// One MNQ, no fees: 10 points = $20.
const t = (points, over = {}) => S.normalizeTrade({ id: `t${++n}`, user_id: "me", date: "2026-12-01", symbol: "MNQ", side: "long", qty: 1, entry: 21000, exit: 21000 + points,
  created_at: `2026-12-01T00:00:${String(n % 60).padStart(2, "0")}Z`, ...over });
const report = (trades, answers = {}) => {
  const byId = new Map(Object.entries(answers).map(([id, a]) => [id, M.normalize(a)]));
  return M.report(S.collapseCopies(trades), M.lookup(byId, trades), TZ);
};

test("answers are cleaned: bad values dropped, reasons only kept on a broken plan", () => {
  assert.deepEqual(M.normalize({ plan: "no", broke: "size,hack revenge", focus: "4", confidence: 9 }), { plan: "no", broke: ["size", "revenge"], focus: 4, confidence: null });
  assert.deepEqual(M.normalize({ plan: "yes", broke: ["size"] }).broke, []);
  assert.ok(M.isEmpty(M.normalize({ plan: "maybe", focus: "" })));
});

test("breaking the plan is priced from the trades marked as breaking it", () => {
  const a = t(10), b = t(-20), c = t(5), d = t(-5);
  const r = report([a, b, c, d], { [a.id]: { plan: "yes" }, [b.id]: { plan: "no", broke: ["size", "chased"] }, [c.id]: { plan: "no", broke: ["chased"] } });
  assert.equal(r.answered, 3);
  assert.equal(r.followed.net, 20);
  assert.equal(r.broke.net, -30);
  assert.deepEqual(r.breaks.map((x) => [x.id, x.trades, x.net]), [["size", 1, -40], ["chased", 2, -30]]);
});

test("a trade copied to several accounts counts once, with answers from any copy", () => {
  const copies = ["a", "b", "c"].map((account_id) => t(-10, { account_id, copy_group: "g" }));
  const r = report(copies, { [copies[1].id]: { plan: "no" } });
  assert.equal(r.broke.trades, 1);
  assert.equal(r.broke.net, -60);
  assert.equal(r.afterLoss.trades, 0, "a copy isn't the next trade after itself");
});

test("the next trade is looked up within one trading day", () => {
  const r = report([
    t(-10, { entry_time: "10:00" }), t(10, { entry_time: "11:00" }), t(-10, { entry_time: "12:00" }),
    t(10, { date: "2026-12-02", entry_time: "10:00" }), // a new day, not "after a loss"
  ]);
  assert.equal(r.first.trades, 2);
  assert.deepEqual([r.afterLoss.trades, r.afterLoss.winRate], [1, 100]);
  assert.deepEqual([r.afterWin.trades, r.afterWin.winRate], [1, 0]);
});

test("entry times decide the order, not the order trades were logged", () => {
  const r = report([t(10, { entry_time: "11:00" }), t(-10, { entry_time: "10:00" })]);
  assert.equal(r.afterLoss.trades, 1);
  assert.equal(r.afterWin.trades, 0);
});

test("revenge: within 15 minutes of the loss closing, or tagged", () => {
  const loss = { entry_time: "10:00", exit_time: "10:30" };
  assert.equal(report([t(-10, loss), t(-10, { entry_time: "10:45" })]).revenge.trades, 1);
  assert.equal(report([t(-10, loss), t(-10, { entry_time: "10:46" })]).revenge.trades, 0);
  assert.equal(report([t(-10, loss), t(-10, { entry_time: "10:20" })]).revenge.trades, 0, "opened before the loss closed");
  assert.equal(report([t(10, loss), t(-10, { entry_time: "10:31" })]).revenge.trades, 0, "after a win");
  assert.equal(report([t(-10, { entry_time: "10:00" }), t(-10, { entry_time: "10:10" })]).revenge.trades, 1, "no exit time: entry to entry");
  assert.equal(report([t(-10, { entry_time: "23:50", exit_time: "00:05" }), t(5, { date: "2026-12-02", entry_time: "00:10" })]).revenge.trades, 1, "past midnight");
  const a = t(-10), b = t(-10);
  assert.equal(report([a, b]).revenge.trades, 0, "no times: nothing is guessed");
  assert.equal(report([a, b], { [b.id]: { plan: "no", broke: ["revenge"] } }).revenge.trades, 1);
});

test("mindset answers survive the CSV round trip", () => {
  const a = t(10), b = t(-10);
  const m = M.normalize({ plan: "no", broke: ["size", "stop"], focus: 2, confidence: 5 });
  const back = S.fromCsv(S.toCsv([a, b], () => "", (x) => (x.id === a.id ? m : null)));
  assert.deepEqual(back.errors, []);
  assert.deepEqual(M.normalize(back.trades[0].mindset), m);
  assert.equal(back.trades[1].mindset, undefined);
});
