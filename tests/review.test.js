"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");
const R = require("../js/ranks.js");
const V = require("../js/review.js");

let n = 0;
const t = (date, exit = 21010, over = {}) => S.normalizeTrade({ id: `v${++n}`, user_id: "me", date, symbol: "MNQ", side: "long", qty: 1, entry: 21000, exit, ...over });
const book = (...keys) => new Map(keys.map((k) => { const [period, start] = k.split(":"); return [k, V.normalize({ period, start, score: 3 })]; }));

test("a review is cleaned up, and a week always starts on its Monday", () => {
  const r = V.normalize({ period: "week", start: "2026-12-24", score: "4", worked: "  waited ", focus: "x".repeat(500) });
  assert.deepEqual([r.start, r.score, r.worked, r.focus.length], ["2026-12-21", 4, "waited", V.MAX_FOCUS]);
  assert.equal(V.normalize({ start: "2026-12-24", score: 9 }).score, null);
  assert.equal(V.mondayOf("2026-12-27"), "2026-12-21"); // a Sunday
  assert.equal(V.normalize({ start: "nope" }).start, "");
});

test("a Sunday night trade is reviewed with Monday, and the week adds its days up", () => {
  const rows = [t("2026-12-20"), t("2026-12-21"), t("2026-12-24", 20990), t("2026-12-28")];
  assert.equal(V.tradesFor({ period: "day", start: "2026-12-21" }, rows).length, 2);
  const week = V.tradesFor({ period: "week", start: "2026-12-21" }, rows);
  assert.equal(week.length, 3);
  const answers = new Map([[rows[0].id, { plan: "yes" }], [rows[1].id, { plan: "no" }]]);
  const x = V.numbers(week, (tr) => answers.get(tr.id));
  assert.deepEqual([x.trades, x.wins, x.losses, x.kept, x.answered], [3, 2, 1, 1, 2]);
  assert.equal(V.numbers([], null).winRate, null);
});

test("days off never break a streak, a missed day does, and today has until it's over", () => {
  const rows = [t("2026-12-16"), t("2026-12-18"), t("2026-12-21"), t("2026-12-22")];
  const all = book("day:2026-12-16", "day:2026-12-18", "day:2026-12-21");
  assert.equal(V.streaks(rows, all, "2026-12-22").days, 3);
  assert.equal(V.streaks(rows, all, "2026-12-23").days, 0); // the 22nd went by without one
  assert.equal(V.streaks(rows, book("day:2026-12-16", "day:2026-12-21"), "2026-12-22").days, 1);
  assert.equal(V.streaks(rows, book("week:2026-12-14"), "2026-12-22").weeks, 1);
  assert.equal(V.streaks([], new Map(), "2026-12-22").days, 0);
});

test("today is offered once you've traded, and the week once the market shuts", () => {
  const rows = [t("2026-12-22"), t("2026-12-25")];
  assert.equal(V.due(rows, new Map(), "2026-12-23", false), null);
  assert.deepEqual(V.due(rows, new Map(), "2026-12-22", false), { period: "day", start: "2026-12-22" });
  assert.equal(V.due(rows, book("day:2026-12-22"), "2026-12-22", false), null);
  assert.deepEqual(V.due(rows, new Map(), "2026-12-26", true), { period: "week", start: "2026-12-21" });
  assert.equal(V.due(rows, book("week:2026-12-21"), "2026-12-27", true), null);
  assert.equal(V.due([], new Map(), "2026-12-26", true), null);
});

test("last week's focus comes back this week", () => {
  const m = new Map([["week:2026-12-14", V.normalize({ period: "week", start: "2026-12-14", score: 2, focus: "One trade a day" })]]);
  assert.equal(V.focusFor(m, "2026-12-21"), "One trade a day");
  assert.equal(V.focusFor(m, "2026-12-28"), "");
});

test("a check-in keeps its plan, and an old one without a plan still opens", () => {
  const c = R.normalizeCheckin({ day: "2026-12-22", plan: { bias: "bearish", levels: " 21,450 ", rule: "Two trades max", junk: 1 } });
  assert.deepEqual(c.plan, { bias: "bearish", levels: "21,450", rule: "Two trades max" });
  assert.ok(R.hasPlan(c));
  assert.equal(R.biasName(c), "Bearish");
  assert.ok(!R.hasPlan(R.normalizeCheckin({ day: "2026-12-22" })));
  assert.ok(R.RULE_IDEAS.every((x) => x.length <= R.RULE_LENGTH));
});
