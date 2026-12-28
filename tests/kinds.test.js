// Forex and options next to futures: the money, the wording, what can be saved, and the CSV round trip.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");

const fx = (o) => S.normalizeTrade({ kind: "forex", symbol: "EUR/USD", side: "long", date: "2026-12-22", qty: 0.5, entry: 1.0842, exit: 1.0876, stop: 1.0825, fees: 3.5, ...o });
const opt = (o) => S.normalizeTrade({ kind: "options", symbol: "spy", opt_type: "call", strike: 690, expiry: "2026-12-24", side: "long", date: "2026-12-22", qty: 2, entry: 2.4, exit: 4.1, stop: 1.2, fees: 2.6, ...o });
const nq = (o) => S.normalizeTrade({ symbol: "NQ", side: "long", date: "2026-12-22", qty: 1, entry: 21400, exit: 21440, stop: 21380, fees: 2.25, ...o });

test("forex: pips and dollars, long and short", () => {
  assert.equal(S.tradePnl(fx()), 166.5);
  assert.equal(S.tradePips(fx()), 34);
  assert.equal(S.plannedRisk(fx()), 85);
  assert.equal(S.rMultiple(fx()), 1.96);
  assert.equal(S.tradePnl(fx({ side: "short", stop: null })), -173.5);
  assert.equal(S.outcome(fx({ exit: 1.0843, fees: 0 })), "win"); // one pip is not break even
});

test("forex: with the dollar first, profit comes back to dollars at the exit price", () => {
  const t = fx({ symbol: "USD/JPY", side: "short", entry: 156.42, exit: 156.05, stop: 156.62 });
  assert.equal(S.tradePips(t), 37);
  assert.equal(S.tradePnl(t), S.round2((0.37 * 50000) / 156.05 - 3.5));
  assert.equal(S.rMultiple({ ...t, exit: 156.62, fees: 0 }), -1);
});

test("options: 100 shares a contract, bought or sold, down to nothing", () => {
  assert.equal(S.tradePnl(opt()), 337.4);
  assert.equal(S.rMultiple(opt()), 1.41);
  assert.equal(S.tradePnl(opt({ exit: 0 })), -482.6);
  assert.equal(S.tradePnl(opt({ side: "short", exit: "0", stop: null })), 477.4);
  assert.equal(S.outcome(opt({ side: "short", exit: 0 })), "win");
});

test("futures still work the same, with or without a kind", () => {
  assert.equal(nq().kind, "futures");
  assert.equal(S.tradePnl(nq()), 797.75);
  const { kind, ...old } = nq();
  assert.equal(S.tradePnl(old), 797.75);
  assert.equal(S.groupOf(old), "NQ");
});

test("names: an option on a ticker that is also a future stays apart from it", () => {
  assert.equal(S.titleOf(opt()), "SPY 690 call");
  assert.equal(S.sideWord(opt({ side: "short" })), "sold");
  assert.equal(opt({ symbol: "gold" }).symbol, "GOLD"); // not turned into GC
  const lines = S.instrumentLines([nq({ symbol: "ES", entry: 6000, exit: 6001 }), opt({ symbol: "ES" })]);
  assert.deepEqual(lines.map((x) => x.symbol).sort(), ["ES", "ES options"]);
  assert.equal(S.instrumentLines([nq(), fx(), opt()], S.kindOf).length, 3);
  assert.deepEqual([S.moveText(fx(), true), S.moveText(opt(), true), S.moveText(nq(), true)], ["+34 pips", "+1.70", "+40"]);
  assert.equal(S.sizeText(fx()), "0.50 lots");
});

test("what can be saved", () => {
  for (const t of [fx(), opt(), opt({ exit: 0 }), nq(), fx({ qty: 0.01 })]) assert.equal(S.validateTrade(t), null);
  assert.match(S.validateTrade(opt({ exit: "" })), /exit premium is missing/);
  assert.match(S.validateTrade(opt({ expiry: "2026-12-21" })), /before the trade date/);
  assert.match(S.validateTrade(opt({ opt_type: "" })), /call or put/);
  assert.match(S.validateTrade(opt({ strike: "" })), /strike/);
  assert.match(S.validateTrade(opt({ qty: 1.5 })), /whole number/);
  assert.match(S.validateTrade(nq({ qty: 0.5 })), /whole number/);
  assert.match(S.validateTrade(nq({ exit: 0 })), /exit price/);
  assert.match(S.validateTrade(fx({ exit: 0 })), /exit price/);
  assert.match(S.validateTrade(fx({ symbol: "EUR/GBP" })), /seven majors/);
});

test("a pair is understood however it's written", () => {
  for (const s of ["eurusd", "EUR-USD", "EUR/USD"]) assert.equal(S.pairOf(s), "EUR/USD");
  assert.equal(S.pairOf("NQ"), null);
  assert.equal(S.normalizeTrade({ symbol: "usdjpy", qty: 1, entry: 1, exit: 1 }).kind, "forex");
});

test("options aren't called typos for doubling, forex is for a slipped digit", () => {
  assert.deepEqual(S.typoWarnings(opt({ exit: 9 }), [opt({ id: "x", entry: 20 })], "2026-12-22"), []);
  assert.equal(S.typoWarnings(fx({ exit: 1.8076 }), [], "2026-12-22").length, 1);
});

test("CSV round trip, and importing it again adds nothing", () => {
  const all = [fx(), opt(), opt({ exit: 0 }), nq()], back = S.fromCsv(S.toCsv(all));
  assert.deepEqual(back.errors, []);
  assert.deepEqual(back.trades.map(S.tradePnl).sort(), all.map(S.tradePnl).sort());
  assert.deepEqual(back.trades.map(S.titleOf).sort(), all.map(S.titleOf).sort());
  assert.equal(S.newFromOwnCsv(back.trades, all).length, 0);
  assert.equal(S.newFromOwnCsv(back.trades.map((t) => ({ ...t, source_id: null })), all).length, 0);
  const other = { ...opt({ strike: 700 }), source_id: null };
  assert.equal(S.newFromOwnCsv([other], all).length, 1);
});

test("copies of a forex trade merge without losing the odd hundredth of a lot", () => {
  const [m, ...rest] = S.collapseCopies([0.1, 0.2].map((qty) => fx({ qty, copy_group: "g" })));
  assert.equal(rest.length, 0);
  assert.equal(m.qty, 0.3);
});
