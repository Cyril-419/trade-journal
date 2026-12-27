"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");
const R = require("../js/ranks.js");

let n = 0;
// Thursday 3 December 2026 unless told otherwise, logged that evening.
const t = (over = {}) => {
  const date = over.date || "2026-12-03";
  return S.normalizeTrade({ id: `t${++n}`, user_id: "me", date, symbol: "MNQ", side: "long", qty: 1, entry: 21000, exit: 21010, created_at: `${date}T21:00:00Z`, ...over });
};
const score = (trades, { checkins = {}, answered = [], today = "2026-12-03" } = {}) =>
  R.score(S.collapseCopies(trades), { checkins: Object.entries(checkins).map(([day, at]) => ({ day, at: at === 1 ? `${day}T10:00:00Z` : at })), answered: (x) => answered.includes(x.id) }, today);
const got = (s, day = "2026-12-03") => s.days.get(day)?.got || {};

test("taking more trades never earns more, and neither does winning", () => {
  const one = score([t()]).points;
  assert.equal(score(Array.from({ length: 12 }, () => t())).points, one);
  assert.equal(score([t({ exit: 20900 })]).points, one);
  assert.equal(one, 20);
});

test("a full day pays every line once", () => {
  const day = "2026-12-04", trade = t({ date: day, stop: 20990, target: 21020, notes: "Waited for the sweep of the London low, then took it.", setup: "Sweep", screenshot: "me/a.jpg", entry_time: "09:40", exit_time: "09:55" });
  const s = score([trade], { checkins: { [day]: 1 }, answered: [trade.id], today: "2026-12-07" });
  assert.deepEqual(got(s, day), { checkin: 20, logged: 20, stop: 15, respected: 10, honest: 15, review: 10, challenge: 25 });
  assert.equal(s.points, 115);
});

test("a check-in only pays if it came before the day's first logged trade", () => {
  assert.equal(got(score([t()], { checkins: { "2026-12-03": "2026-12-03T10:00:00Z" } })).checkin, 20);
  assert.equal(got(score([t()], { checkins: { "2026-12-03": "2026-12-03T22:00:00Z" } })).checkin, undefined);
});

test("sitting out pays once the day is over", () => {
  const c = { checkins: { "2026-12-03": 1 } };
  assert.equal(got(score([], c)).satout, undefined);
  assert.equal(got(score([], { ...c, today: "2026-12-04" })).satout, 45);
});

test("one trade without a stop loses the stop points; a loss far past its stop loses the respect points", () => {
  assert.equal(got(score([t({ stop: 20990 }), t()])).stop, undefined);
  const slipped = got(score([t({ stop: 20990, exit: 20989.5 })])), blown = got(score([t({ stop: 20990, exit: 20970 })]));
  assert.deepEqual([slipped.stop, slipped.respected], [15, 10]);
  assert.deepEqual([blown.stop, blown.respected], [15, undefined]);
  assert.ok(R.ranPastStop(t({ side: "short", stop: 21010, exit: 21030 })));
  assert.ok(!R.ranPastStop(t({ side: "short", stop: 21010, exit: 20980 })));
});

test("importing old trades doesn't buy points or a streak", () => {
  const old = Array.from({ length: 28 }, (_, i) => t({ date: `2025-06-${String(i + 1).padStart(2, "0")}`, created_at: "2026-12-03T12:00:00Z", stop: 20990 }));
  const s = score(old);
  assert.equal(s.points, 0);
  assert.equal(s.best, 0);
});

test("streaks skip weekends, forgive one missed day a week, and break on the second", () => {
  const on = (...days) => Object.fromEntries(days.map((d) => [d, 1]));
  // Thursday, Friday, Monday
  assert.equal(score([], { checkins: on("2026-12-03", "2026-12-04", "2026-12-07"), today: "2026-12-07" }).streak, 3);
  // Tuesday missed
  assert.equal(score([], { checkins: on("2026-12-07", "2026-12-09", "2026-12-10"), today: "2026-12-10" }).streak, 3);
  // Tuesday and Wednesday missed
  assert.equal(score([], { checkins: on("2026-12-07", "2026-12-10"), today: "2026-12-10" }).streak, 1);
  // Today isn't missed until it's over
  assert.equal(score([], { checkins: on("2026-12-07", "2026-12-08"), today: "2026-12-09" }).streak, 2);
  const five = score([], { checkins: on("2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"), today: "2026-12-11" });
  assert.equal(got(five, "2026-12-11").streak, 50);
  assert.equal(got(five, "2026-12-10").streak, undefined);
});

test("a trade copied to several accounts counts once, and any copy's answer will do", () => {
  const a = t({ copy_group: "g", stop: 20990 }), b = t({ copy_group: "g", stop: 20990 });
  const s = score([a, b], { answered: [a.id] });
  assert.equal(got(s).honest, 15);
  assert.equal(got(s).logged, 20);
});

test("a challenge that can still be lost only pays when the day is over", () => {
  const day = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].find((d) => R.challengeFor(d).id === "three");
  const trade = t({ date: day });
  assert.equal(got(score([trade], { today: day }), day).challenge, undefined);
  assert.equal(got(score([trade], { today: "2026-12-18" }), day).challenge, 25);
});

test("the week's challenges are all different", () => {
  for (const mon of ["2026-12-07", "2026-12-14", "2026-12-21"]) {
    const ids = [0, 1, 2, 3, 4].map((i) => R.challengeFor(`2026-12-${String(Number(mon.slice(8)) + i).padStart(2, "0")}`).id);
    assert.equal(new Set(ids).size, 5);
  }
});

test("ranks climb at their thresholds and stop at the top", () => {
  assert.deepEqual([0, 199, 200, 1e9].map((p) => R.rankFor(p).rank), ["Rookie", "Rookie", "Grinder", "Untouchable"]);
  assert.equal(R.rankFor(150).toNext, 50);
  assert.equal(R.rankFor(1e9).next, null);
});

test("the market is shut from Friday 5 PM to Sunday 5 PM New York", () => {
  const at = (iso) => R.marketShut(Date.parse(iso));
  assert.deepEqual(["2026-12-04T21:59:00Z", "2026-12-04T22:01:00Z", "2026-12-05T15:00:00Z", "2026-12-06T21:00:00Z", "2026-12-06T22:30:00Z"].map(at), [false, true, true, true, false]);
});

test("check-ins are cleaned, and one very low rating makes a rough day", () => {
  const c = R.normalizeCheckin({ day: "2026-12-03", energy: "5", focus: 9, calm: 4, checks: [{ text: " Levels ", done: true }, { text: "" }, null, { text: "News", done: "yes" }] });
  assert.equal(c.focus, null);
  assert.ok(!R.rated(c));
  assert.deepEqual(c.checks, [{ text: "Levels", done: true }, { text: "News", done: false }]);
  const band = (energy, focus, calm) => R.band({ energy, focus, calm });
  assert.deepEqual([band(5, 4, 4), band(5, 5, 2), band(1, 5, 5), band(3, 3, 3), band(2, 3, 3)], ["Sharp", "Okay", "Rough", "Okay", "Rough"]);
});

test("results are split by how you showed up", () => {
  const checkins = new Map([["2026-12-03", { energy: 5, focus: 5, calm: 4, checks: [{ text: "a", done: true }] }], ["2026-12-04", { energy: 1, focus: 2, calm: 2, checks: [{ text: "a", done: false }] }]]
    .map(([day, c]) => [day, R.normalizeCheckin({ day, ...c })]));
  const r = R.report([t(), t({ date: "2026-12-04", exit: 20980 }), t({ date: "2026-12-08" })], checkins);
  assert.deepEqual(r.bands.map((b) => [b.name, b.net]), [["Sharp", 20], ["Okay", 0], ["Rough", -40]]);
  assert.deepEqual([r.days, r.none.net, r.full.net, r.partial.net], [2, 20, 20, -40]);
});

test("the detailed check-in: old ones with three ratings still count, new ones need all six", () => {
  const old = R.normalizeCheckin({ day: "2026-12-03", energy: 5, focus: 4, calm: 4 });
  assert.ok(!R.rated(old));
  assert.deepEqual([R.band(old), R.ready(old), old.sleep, old.pulls], ["Sharp", 4.33, null, []]);
  const c = R.normalizeCheckin({ day: "2026-12-03", energy: 5, focus: 4, patience: 2, calm: 4, confidence: 4, headspace: 5, sleep: "7to8", pulls: ["bored", "hack", "loss"] });
  assert.ok(R.rated(c));
  assert.deepEqual([R.band(c), c.sleep, c.pulls], ["Okay", "7to8", ["loss", "bored"]]);
  assert.equal(R.normalizeCheckin({ sleep: "12", pulls: "loss" }).sleep, null);
});

test("the weak spot is the lowest rating, and only when it's below 4", () => {
  const six = (energy, focus, patience, calm, confidence, headspace) => ({ energy, focus, patience, calm, confidence, headspace });
  assert.equal(R.weakest(six(5, 4, 2, 4, 2, 5)).id, "patience");
  assert.equal(R.weakest(six(5, 4, 4, 4, 4, 5)), null);
});

test("your usual needs three full check-ins before that day", () => {
  const days = new Map(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((day, i) => [day, R.normalizeCheckin({ day, energy: i + 1, focus: 3, patience: 3, calm: 3, confidence: 3, headspace: 3 })]));
  assert.equal(R.usual(days, "2026-12-03"), null);
  assert.equal(R.usual(days, "2026-12-04").energy, 2);
});
