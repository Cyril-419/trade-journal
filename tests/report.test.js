"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../js/stats.js");
const R = require("../js/report.js");

let n = 0;
const trade = (o) => S.normalizeTrade({ user_id: "me", date: "2026-03-10", symbol: "MNQ", side: "long", qty: 1, entry: 100, exit: 150, fees: 1, created_at: String(n++), ...o });
const payout = (o) => S.normalizePayout({ user_id: "me", date: "2026-05-01", amount: 1000, ...o });
const accounts = [
  { id: "e", name: "Eval", firm: "Apex", kind: "eval", active: true },
  { id: "f", name: "Funded", firm: "Topstep", kind: "funded", active: true },
  { id: "x", name: "Blown", firm: "Topstep", kind: "funded", active: false },
  { id: "p", name: "Mine", firm: "", kind: "personal", active: true },
  { id: "idle", name: "Idle", firm: "", kind: "eval", active: true },
];
const copy = { copy_group: "g" };
const trades = [
  trade({ account_id: "e", ...copy }), trade({ account_id: "f", ...copy }), // the same trade on two accounts
  trade({ account_id: "x", exit: 60, date: "2026-01-05" }), trade({ account_id: "p", date: "2026-12-31" }),
  trade({ account_id: null, date: "2026-07-04", symbol: "ES", exit: 99 }), trade({ account_id: "gone", date: "2026-07-04" }),
  trade({ account_id: "f", date: "2025-12-31" }), trade({ account_id: "f", date: "2027-01-01" }),
];
const payouts = [payout({ account_id: "f" }), payout({ account_id: "p", amount: 250.5 }), payout({ account_id: "x", date: "2025-06-01", amount: 9999 }), payout({ account_id: null, amount: 10 })];
const make = (o) => R.model({ trades, payouts, accounts, year: 2026, name: "Cyril", now: new Date(2026, 11, 26), ...o });
const add = (list, k) => S.round2(list.reduce((a, r) => a + r[k], 0));

test("the year's P&L is the one Home shows, and every table adds up to it", () => {
  const m = make(), home = S.periodStats(S.collapseCopies(trades), "year", new Date(2026, 11, 26));
  assert.equal(m.net, home.netPnl);
  assert.equal(m.net, S.accountTotals(trades, payouts, accounts, "year", new Date(2026, 11, 26)).total.net);
  assert.equal(m.stats.totalTrades, home.totalTrades);
  assert.equal(m.stats.winRate, home.winRate);
  for (const list of [m.groups, m.months, m.instruments]) { assert.equal(add(list, "net"), m.net); assert.equal(add(list, "fees"), m.fees); }
  assert.equal(add(m.months, "trades"), m.stats.totalTrades);
  for (const list of [m.groups, m.months]) assert.equal(add(list, "paidOut"), m.paidOut);
});

test("only this year's payouts count, by the kind of account they came from", () => {
  const m = make(), by = Object.fromEntries(m.groups.map((g) => [g.id, g.paidOut]));
  assert.equal(m.paidOut, 1260.5);
  assert.deepEqual(by, { funded: 1000, personal: 250.5, eval: 0, none: 10 });
  assert.equal(m.personalPaid, 250.5);
});

test("a copied trade counts once, with its dollars on every account", () => {
  const m = make();
  assert.equal(m.stats.totalTrades, 5);
  assert.equal(m.months[2].net, 198); // $99 on each of two accounts
  assert.equal(m.groups.find((g) => g.id === "eval").net, 99);
  assert.ok(m.hasCopies);
});

test("inactive accounts are in, unused ones are out, deleted ones go under no account", () => {
  const m = make();
  assert.deepEqual(m.accounts.map((a) => a.label), ["Blown", "Funded", "Mine", "Eval"]);
  assert.equal(m.groups.find((g) => g.id === "none").net, S.round2(-51 + 99));
});

test("years with trades or payouts, newest first; an empty year is all zeros", () => {
  assert.deepEqual(R.years(trades, payouts), [2027, 2026, 2025]);
  const m = make({ year: 2020 });
  assert.equal(m.net, 0); assert.equal(m.paidOut, 0); assert.deepEqual(m.groups, []); assert.equal(m.bestDay, null);
});
