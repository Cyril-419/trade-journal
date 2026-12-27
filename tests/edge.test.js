"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");
const E = require("../js/edge.js");

let n = 0;
// One MNQ, no fees: 10 points = $20. A stop 10 points away makes that 1R.
const t = (points, over = {}) => S.normalizeTrade({ id: `t${++n}`, user_id: "me", date: "2026-12-01", symbol: "MNQ", side: "long", qty: 1, entry: 21000, exit: 21000 + points, stop: 20990, ...over });
const many = (wins, win, losses, loss, over) => [...Array.from({ length: wins }, () => t(win, over)), ...Array.from({ length: losses }, () => t(-loss, over))];
const plan = (yes) => (trade) => ({ plan: Number(trade.id.slice(1)) % 100 < yes ? "yes" : "no" });
const always = () => ({ plan: "yes" });
const part = (r, id) => r.parts.find((p) => p.id === id);

test("the weights add up to 100, whichever parts sit out", () => {
  assert.equal(E.PARTS.reduce((a, p) => a + p.weight, 0), 100);
  const sets = [[many(12, 20, 12, 10), always], [many(12, 20, 12, 10), null], [many(12, 20, 12, 10, { stop: null }), always], [many(12, 20, 12, 10, { stop: null }), null]];
  assert.deepEqual(sets.map(([trades, mind]) => E.report(trades, mind).parts.reduce((a, p) => a + p.max, 0)), [100, 100, 100, 100]);
});

test("the points on show add up to the score", () => {
  const r = E.report(many(12, 15, 12, 10), always);
  // 50% won = 13 of 20, profit factor 1.5 = 15 of 30, +0.25R = 13 of 25, plan every time = 25 of 25
  assert.deepEqual(r.parts.map((p) => p.points), [13, 15, 13, 25]);
  assert.equal(r.score, 66);
  assert.equal(r.label, "Solid edge");
  assert.equal(r.drag.id, "pf");
});

test("no score until there are 20 wins and losses; break even trades don't count", () => {
  assert.equal(E.report([]).score, null);
  const r = E.report([...many(10, 20, 9, 10), t(0), t(0)], always);
  assert.deepEqual([r.early, r.score, r.toGo, r.drag, r.label], [true, null, 1, null, "Too early to score"]);
  assert.ok(r.parts.every((p) => p.points === null));
  assert.equal(E.report([...many(10, 20, 10, 10)]).early, false);
});

test("without enough stops or plan answers, those parts sit out instead of scoring zero", () => {
  const trades = [...many(6, 20, 3, 10), ...many(6, 20, 9, 10, { stop: null })];
  const ids = new Set(trades.slice(0, 9).map((x) => x.id));
  const r = E.report(trades, (x) => (ids.has(x.id) ? { plan: "no" } : null));
  assert.deepEqual([part(r, "r").counted, part(r, "r").count, part(r, "r").points], [false, 9, null]);
  assert.deepEqual([part(r, "plan").counted, part(r, "plan").count, part(r, "plan").points], [false, 9, null]);
  assert.deepEqual([part(r, "win").max, part(r, "pf").max], [40, 60]);
});

test("focus ratings without a plan answer don't count as plan answers", () => {
  assert.equal(part(E.report(many(12, 20, 12, 10), () => ({ plan: null, focus: 4 })), "plan").count, 0);
});

test("someone else's score says nothing about their plan", () => {
  const r = E.report(many(12, 20, 12, 10));
  assert.equal(part(r, "plan"), undefined);
  assert.equal(r.followed, 0);
});

test("top marks, and a run with no losses, stay at 100", () => {
  const r = E.report(many(25, 20, 0, 10), always);
  assert.equal(part(r, "pf").value, Infinity);
  assert.deepEqual([r.score, r.drag, r.label], [100, null, "Strong edge"]);
});

test("losing money is never called an edge, however disciplined", () => {
  // 80% won, but each loss wipes out more than four wins; the plan was followed every time
  const r = E.report(many(24, 5, 6, 25), always);
  assert.equal(r.score, 45);
  assert.equal(r.label, "No clear edge yet");
});

test("breaking the plan shows up as the drag", () => {
  n = 100; // ids 101 on, so plan(12) marks the first 11 as followed
  const r = E.report(many(18, 20, 6, 10), plan(12));
  assert.equal(r.followed, 11);
  assert.deepEqual([r.drag.id, r.drag.points], ["plan", 0]);
});

test("a trade copied to several accounts counts once", () => {
  const copies = ["a", "b", "c"].flatMap((account_id) => Array.from({ length: 10 }, (_, i) => t(10, { account_id, copy_group: `g${i}`, date: "2026-12-02" })));
  assert.equal(E.report(S.collapseCopies(copies)).decided, 10);
});
