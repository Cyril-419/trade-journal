const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../js/stats.js");

const t = (o) => S.normalizeTrade({ date: "2026-12-14", symbol: "ES", side: "long", qty: 1, entry: 6000, exit: 6000, fees: 0, ...o });

test("point values for every instrument", () => {
  // One point, one contract, no fees.
  const cases = { NQ: 20, MNQ: 2, ES: 50, MES: 5, GC: 100, MGC: 10 };
  for (const [sym, dollars] of Object.entries(cases)) {
    assert.equal(S.tradePnl(t({ symbol: sym, entry: 100, exit: 101 })), dollars, sym);
  }
});

test("long and short P&L with fees", () => {
  assert.equal(S.tradePnl(t({ side: "short", qty: 2, entry: 6000, exit: 5980 })), 2000); // 20 pts * 2 * $50
  assert.equal(S.tradePnl(t({ side: "long", qty: 3, symbol: "MNQ", entry: 21000, exit: 20990, fees: 2.22 })), -62.22);
  assert.equal(S.tradePnl(t({ symbol: "MGC", entry: 2650.5, exit: 2652.3, qty: 4, fees: 3.4 })), 68.6);
});

test("points, ticks and R multiple", () => {
  const trade = t({ symbol: "NQ", side: "long", entry: 21000, exit: 21030, stop: 20990, target: 21040 });
  assert.equal(S.tradePoints(trade), 30);
  assert.equal(S.tradeTicks(trade), 120);
  assert.equal(S.plannedRisk(trade), 200);
  assert.equal(S.plannedReward(trade), 800);
  assert.equal(S.rMultiple(trade), 3);
  assert.equal(S.rMultiple(t({ stop: null })), null);
});

test("stop and target on the wrong side are flagged", () => {
  assert.deepEqual(S.levelWarnings(t({ side: "long", entry: 6000, stop: 6010, target: 6020 })), ["Stop should be below entry for a long"]);
  assert.equal(S.levelWarnings(t({ side: "short", entry: 6000, stop: 6010, target: 6020 })).length, 1);
  assert.equal(S.plannedRisk(t({ side: "long", entry: 6000, stop: 6010 })), null);
});

test("symbol aliases and contract months", () => {
  assert.equal(S.canonicalSymbol("nqz6"), "NQ");
  assert.equal(S.canonicalSymbol("MESH27"), "MES");
  assert.equal(S.canonicalSymbol("gold"), "GC");
  assert.equal(S.canonicalSymbol("Micro Gold"), "MGC");
});

test("summary stats", () => {
  const trades = [t({ exit: 6002 }), t({ exit: 5999 }), t({ exit: 6000 }), t({ exit: 6004, stop: 5998 })];
  const s = S.summary(trades);
  assert.equal(s.totalTrades, 4);
  assert.equal(s.wins, 2);
  assert.equal(s.losses, 1);
  assert.equal(s.winRate, 66.67);
  assert.equal(s.netPnl, 250);
  assert.equal(s.profitFactor, 6);
  assert.equal(s.avgR, 2);
});

test("equity curve and drawdown", () => {
  const trades = [t({ date: "2026-12-02", exit: 5998 }), t({ date: "2026-12-01", exit: 6004 }), t({ date: "2026-12-03", exit: 6001 })];
  assert.deepEqual(S.equityCurve(trades, 1000).map((p) => p.balance), [1200, 1100, 1150]);
  assert.equal(S.maxDrawdown(trades), 100);
});

test("period ranges", () => {
  const now = new Date(2026, 11, 16, 15, 0); // Wed 16 Dec 2026
  assert.deepEqual(S.periodRange("day", now), { start: "2026-12-16", end: "2026-12-16" });
  assert.deepEqual(S.periodRange("week", now), { start: "2026-12-14", end: "2026-12-20" });
  assert.deepEqual(S.periodRange("month", now), { start: "2026-12-01", end: "2026-12-31" });
  assert.deepEqual(S.periodRange("year", now), { start: "2026-01-01", end: "2026-12-31" });
  const sunday = new Date(2026, 11, 20);
  assert.equal(S.periodRange("week", sunday).start, "2026-12-14");
});

test("period stats for the share card", () => {
  const now = new Date(2026, 11, 16);
  const trades = [
    t({ date: "2026-12-16", exit: 6002 }),
    t({ date: "2026-12-16", exit: 5999 }),
    t({ date: "2026-12-15", exit: 6010 }),
    t({ date: "2026-11-30", exit: 6100 }),
  ];
  const day = S.periodStats(trades, "day", now);
  assert.equal(day.netPnl, 50);
  assert.deepEqual(day.curve, [0, 100, 50]);
  const week = S.periodStats(trades, "week", now);
  assert.equal(week.netPnl, 550);
  assert.equal(week.tradingDays, 2);
  assert.equal(week.greenDays, 2);
  assert.equal(S.periodStats(trades, "year", now).totalTrades, 4);
});

test("validation", () => {
  assert.equal(S.validateTrade(t({})), null);
  assert.match(S.validateTrade(t({ qty: 1.5 })), /whole number/);
  assert.match(S.validateTrade(t({ exit: 0 })), /exit/);
  assert.match(S.validateTrade(t({ stop: -1 })), /stop/);
  assert.match(S.validateTrade(t({ date: "12/16/2026" })), /date/);
});

test("CSV round trip keeps commas, quotes, newlines and levels", () => {
  const original = [t({ notes: 'Faded "the" open, then\nreclaimed, VWAP', setup: "ORB", stop: 5995, target: 6010, exit: 6008 })];
  const { trades, errors } = S.fromCsv(S.toCsv(original));
  assert.deepEqual(errors, []);
  assert.equal(trades[0].notes, original[0].notes);
  assert.equal(trades[0].stop, 5995);
  assert.equal(trades[0].target, 6010);
  assert.equal(S.tradePnl(trades[0]), 400);
});

test("CSV formula injection is neutralised on export and undone on import", () => {
  const csv = S.toCsv([t({ setup: "=HYPERLINK(\"x\")", notes: "@SUM(A1)" })]);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /'@SUM/);
  const back = S.fromCsv(csv).trades[0];
  assert.equal(back.notes, "@SUM(A1)");
});

test("CSV import reports bad rows and accepts a contracts column", () => {
  const csv = "date,symbol,side,contracts,entry,exit\n2026-12-01,NQ,long,1,21000,21010\nbad,NQ,long,1,1,1\n2026-12-01,MES,short,0,1,1";
  const { trades, errors } = S.fromCsv(csv);
  assert.equal(trades.length, 1);
  assert.equal(S.tradePnl(trades[0]), 200);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /^Row 3/);
});

test("prop account: trailing end-of-day drawdown, daily loss, target", () => {
  const acct = { id: "a1", size: 50000, max_dd: 2000, dd_type: "eod", dd_locks: true, daily_loss: 1000, profit_target: 3000 };
  const tr = (date, exit) => t({ date, account_id: "a1", symbol: "ES", entry: 6000, exit });
  const trades = [tr("2026-12-14", 6020), tr("2026-12-15", 6010), tr("2026-12-16", 5990), t({ date: "2026-12-16", exit: 5000 })];
  // +1000, +500, today -500. EOD peak (before today) = 51,500 -> floor 49,500 -> capped at 50,000.
  const s = S.accountStatus(acct, trades, "2026-12-16");
  assert.equal(s.balance, 51000);
  assert.equal(s.floor, 49500);
  assert.equal(s.ddRoom, 1500);
  assert.equal(s.todayPnl, -500);
  assert.equal(s.dailyRoom, 500);
  assert.equal(s.dailyUsedPct, 50);
  assert.equal(s.targetPct, 33.33);
  assert.equal(s.trades, 3);
  assert.equal(s.level, "ok");

  // Trailing locks at the starting balance once the peak is high enough.
  const big = [tr("2026-12-10", 6100)]; // +5000
  assert.equal(S.accountStatus(acct, big, "2026-12-16").floor, 50000);
  assert.equal(S.accountStatus({ ...acct, dd_locks: false }, big, "2026-12-16").floor, 53000);
  assert.equal(S.accountStatus({ ...acct, lock_buffer: 100 }, big, "2026-12-16").floor, 50100);
  // Static never moves; intraday uses the best closed balance including today.
  assert.equal(S.accountStatus({ ...acct, dd_type: "static" }, big, "2026-12-16").floor, 48000);
  assert.equal(S.accountStatus({ ...acct, dd_type: "intraday", dd_locks: false }, [tr("2026-12-16", 6030), tr("2026-12-16", 5990)], "2026-12-16").floor, 49500);

  const blown = S.accountStatus(acct, [tr("2026-12-16", 5975)], "2026-12-16");
  assert.equal(blown.dailyRoom, -250);
  assert.equal(blown.level, "breached");
});

test("copies count once for stats but dollars add up", () => {
  const base = { date: "2026-12-16", symbol: "MNQ", side: "long", qty: 2, entry: 21000, exit: 21010, fees: 1, stop: 20990, copy_group: "g1", user_id: "u" };
  const trades = [t({ ...base, account_id: "a" }), t({ ...base, account_id: "b" }), t({ ...base, account_id: "c" }), t({ exit: 5999 })];
  const c = S.collapseCopies(trades);
  assert.equal(c.length, 2);
  assert.equal(c[0].copies, 3);
  assert.equal(c[0].qty, 6);
  assert.equal(S.tradePnl(c[0]), S.round2(3 * S.tradePnl(trades[0])));
  assert.equal(S.summary(c).netPnl, S.summary(trades).netPnl);
  assert.equal(S.summary(c).totalTrades, 2);
  assert.equal(S.rMultiple(c[0]), S.rMultiple(trades[0]));
  // An edited copy that no longer matches stays separate.
  assert.equal(S.collapseCopies([t({ ...base }), t({ ...base, exit: 21012 })]).length, 2);
});

test("firm presets are complete and sane", () => {
  const P = require("../js/presets.js");
  assert.deepEqual(P.firms(), ["Lucid Trading", "Tradeify", "MyFundedFutures", "Apex", "Topstep"]);
  for (const p of P.PRESETS) {
    assert.ok(p.size > 0 && p.max_dd > 0 && p.max_dd < p.size, p.id);
    assert.ok(["eval", "funded"].includes(p.kind), p.id);
    if (p.kind === "eval" && p.profit_target) assert.ok(p.profit_target > p.max_dd, p.id);
  }
  assert.equal(new Set(P.PRESETS.map((p) => p.id)).size, P.PRESETS.length);
  const t = P.byId("tradeify|growtheval|50000");
  assert.deepEqual([t.profit_target, t.max_dd, t.daily_loss, t.dd_locks], [3000, 2000, 1250, false]);
});

test("sessions come from the New York clock, whatever time zone you trade in", () => {
  assert.equal(S.sessionAt("2026-12-15", "09:45", "America/New_York"), "nyam");
  assert.equal(S.sessionAt("2026-12-15", "08:45", "America/Chicago"), "nyam");
  assert.equal(S.sessionAt("2026-12-15", "15:45", "Europe/Berlin"), "nyam");
  assert.equal(S.sessionAt("2026-12-15", "13:00", "America/New_York"), "nypm");
  assert.equal(S.sessionAt("2026-12-15", "09:00", "Europe/London"), "london");
  assert.equal(S.sessionAt("2026-12-15", "20:30", "America/New_York"), "asia");
  assert.equal(S.sessionAt("2026-12-15", "01:00", "America/New_York"), "asia");
  // Summer time: New York is UTC-4 in July, London UTC+1.
  assert.equal(S.sessionAt("2026-07-15", "14:31", "Europe/London"), "nyam");
  assert.equal(S.sessionAt("2026-12-15", "", "America/New_York"), null);
  assert.equal(S.sessionOf({ session: "london", date: "2026-12-15", entry_time: "10:00" }, "America/New_York"), "london");
  assert.equal(S.normalizeTrade({ session: "bogus" }).session, null);
});

test("payouts come off the account balance but not its trading P&L", () => {
  const acct = { id: "a", size: 50000, max_dd: 2000, dd_type: "eod", dd_locks: true, lock_buffer: 100 };
  const t = (date, exit) => S.normalizeTrade({ date, symbol: "NQ", side: "long", qty: 1, entry: 20000, exit, account_id: "a" });
  const trades = [t("2026-12-01", 20100), t("2026-12-02", 20050)]; // +2000, +1000
  const payouts = [S.normalizePayout({ account_id: "a", date: "2026-12-03", amount: 1500 }), S.normalizePayout({ account_id: "b", date: "2026-12-03", amount: 99 })];
  const st = S.accountStatus(acct, trades, "2026-12-10", payouts);
  assert.equal(st.net, 3000);
  assert.equal(st.paidOut, 1500);
  assert.equal(st.balance, 51500);
  assert.equal(st.floor, 50100); // locked at start + buffer
  assert.equal(st.ddRoom, 1400);
  assert.equal(S.validatePayout(S.normalizePayout({ date: "2026-12-03", amount: 0 })), "amount must be more than 0");
  assert.deepEqual(S.dailyPayouts(payouts)["2026-12-03"], { amount: 1599, count: 2 });
});

const nq = (date, pnl, x = {}) => S.normalizeTrade({ date, symbol: "NQ", side: "long", qty: 1, entry: 20000, exit: 20000 + pnl / 20, account_id: "a", ...x });
const prop = { id: "a", size: 50000, max_dd: 2000, dd_type: "eod", dd_locks: true, daily_loss: 1000 };

test("a blown account stays blown, whatever is won afterwards", () => {
  const s = S.accountStatus({ ...prop, daily_loss: null }, [nq("2026-12-14", -2100), nq("2026-12-15", 500), nq("2026-12-16", 5000)], "2026-12-16");
  assert.equal(s.level, "breached");
  assert.equal(s.blownOn, "2026-12-14");
  assert.equal(s.ddRoom, 0);
  assert.equal(s.dailyRoom, null);
  // Nothing is left for today either, even on a green day.
  const limited = S.accountStatus(prop, [nq("2026-12-14", -2100), nq("2026-12-16", 500)], "2026-12-16");
  assert.deepEqual([limited.dailyRoom, limited.dailyUsedPct], [0, 100]);
  // Close to the floor isn't blown.
  assert.equal(S.accountStatus(prop, [nq("2026-12-14", -900), nq("2026-12-15", -900)], "2026-12-16").blownOn, null);
  // Trailing: +1500 lifts the floor to 49,500, so a balance of 49,400 is blown.
  assert.equal(S.accountStatus(prop, [nq("2026-12-11", 1500), nq("2026-12-14", -900), nq("2026-12-15", -1200), nq("2026-12-16", 900)], "2026-12-16").blownOn, "2026-12-15");
});

test("the daily loss limit runs from 6 PM New York, and holds until the next one", () => {
  const evening = nq("2026-12-23", -900, { entry_time: "19:00" });
  assert.equal(S.tradingDay(evening, "America/New_York"), "2026-12-24");
  assert.equal(S.tradingDay(nq("2026-12-24", 1, { entry_time: "00:30" }), "Africa/Lagos"), "2026-12-24"); // 18:30 New York on the 23rd
  assert.equal(S.tradingDay(nq("2026-12-23", 1, { entry_time: "23:30" }), "Africa/Lagos"), "2026-12-23"); // 17:30 New York
  assert.equal(S.tradingDay(nq("2026-12-20", 1, { entry_time: "19:00" }), "America/New_York"), "2026-12-21"); // Sunday night is Monday
  assert.equal(S.tradingToday(Date.parse("2026-12-23T22:59:00Z")), "2026-12-23");
  assert.equal(S.tradingToday(Date.parse("2026-12-23T23:00:00Z")), "2026-12-24");
  assert.equal(S.accountStatus(prop, [evening], "2026-12-24", [], "America/New_York").dailyRoom, 100);
  // Hit it, then win it back: still done for the day, fine tomorrow.
  const day = [nq("2026-12-23", -1100, { entry_time: "10:00" }), nq("2026-12-23", 600, { entry_time: "11:00" })];
  const hit = S.accountStatus(prop, day, "2026-12-23", [], "America/New_York");
  assert.deepEqual([hit.dailyHit, hit.dailyRoom, hit.level, hit.blownOn], [true, 0, "breached", null]);
  assert.equal(S.accountStatus(prop, day, "2026-12-24", [], "America/New_York").level, "ok");
  // Logged in the wrong order: the entry times still tell the real one.
  assert.equal(S.accountStatus(prop, [day[1], day[0]], "2026-12-23", [], "America/New_York").dailyHit, true);
});

test("break even with fees is not a loss", () => {
  const be = nq("2026-12-16", 0, { fees: 4.5 });
  assert.equal(S.outcome(be), "be");
  const s = S.summary([be, nq("2026-12-16", 500)]);
  assert.deepEqual([s.winRate, s.wins, s.losses, s.netPnl, s.avgLoss], [100, 1, 0, 495.5, 0]);
});

test("weekday chart shows Sunday when there are Sunday trades", () => {
  assert.deepEqual(S.weekdayBars([nq("2026-12-20", 500)]).map((x) => x[0]), ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri"]);
  assert.deepEqual(S.weekdayBars([nq("2026-12-21", 500)]).map((x) => x[0]), ["Mon", "Tue", "Wed", "Thu", "Fri"]);
});

test("re-importing the journal's own CSV adds nothing twice", () => {
  const a = nq("2026-12-16", 500, { notes: "line one\nline two", setup: "ORB" }), b = nq("2026-12-16", 500, { notes: "line one\nline two", setup: "ORB" }), c = nq("2026-12-17", -100);
  const rows = S.fromCsv(S.toCsv([a, b, c], () => "Apex 50K")).trades;
  assert.equal(rows[0].platform_account, "Apex 50K");
  assert.equal(S.newFromOwnCsv(rows, [a, b, c]).length, 0);
  assert.equal(S.newFromOwnCsv(rows, [{ ...a, notes: "edited since" }, b, c]).length, 0); // same id
  assert.equal(S.newFromOwnCsv(rows, [a, c]).length, 1); // b was deleted, so it comes back
  assert.equal(S.newFromOwnCsv(rows, []).length, 3);
  // Exports from before ids were added.
  const old = rows.map((r) => ({ ...r, source_id: null }));
  assert.equal(S.newFromOwnCsv(old, [a, b, c]).length, 0);
  assert.equal(S.newFromOwnCsv(old, [a, c]).length, 1);
});

test("likely typos are flagged, normal trades aren't", () => {
  const ok = nq("2026-12-16", 2000);
  assert.deepEqual(S.typoWarnings(ok, [ok], "2026-12-16"), []);
  assert.match(S.typoWarnings({ ...ok, exit: 2000 }, [], "2026-12-16")[0], /90% away/);
  assert.match(S.typoWarnings({ ...ok, entry: 2000, exit: 2001, id: "x" }, [ok], "2026-12-16")[0], /last NQ trade/);
  assert.match(S.typoWarnings({ ...ok, date: "2027-12-16" }, [], "2026-12-16")[0], /future/);
});

test("the accounts list on Home adds up to the big P&L in every period", () => {
  const now = new Date(2026, 11, 16, 20);
  const accounts = [{ id: "a" }, { id: "b", active: true }, { id: "old", active: false }];
  const trades = [nq("2026-12-16", 500), nq("2026-12-16", -200, { account_id: "b" }), nq("2026-12-16", 100, { account_id: null }),
    nq("2026-12-14", 300, { account_id: "old" }), nq("2026-12-02", 700), nq("2026-11-10", 900, { account_id: null }), nq("2025-06-02", 5000)];
  const payouts = [{ account_id: "a", amount: 1000 }, { account_id: null, amount: 250 }, { account_id: "old", amount: 50 }];
  for (const period of ["day", "week", "month", "year"]) {
    const r = S.accountTotals(trades, payouts, accounts, period, now);
    const parts = [...r.byAccount.values(), r.other.none, r.other.inactive];
    const sum = (k) => parts.reduce((x, g) => x + g[k], 0);
    assert.equal(r.total.net, S.periodStats(trades, period, now).netPnl, period);
    assert.equal(r.total.today, S.periodStats(trades, "day", now).netPnl, period);
    for (const k of ["net", "today", "paidOut", "trades"]) assert.equal(sum(k), r.total[k], `${period} ${k}`);
    assert.equal(r.total.paidOut, 1300);
  }
  const m = S.accountTotals(trades, payouts, accounts, "month", now);
  assert.deepEqual([m.byAccount.get("a").net, m.other.none.net, m.other.inactive.net], [1200, 100, 300]);
});

test("a new payout starts on the likely account, and never quietly on none", () => {
  const ev = { id: "e", kind: "eval" }, f1 = { id: "f1", kind: "funded" }, f2 = { id: "f2", kind: "funded" };
  assert.equal(S.defaultPayoutAccount([], []), null);
  assert.equal(S.defaultPayoutAccount([ev], []), "e");
  assert.equal(S.defaultPayoutAccount([ev, f1], []), "f1");
  assert.equal(S.defaultPayoutAccount([ev, f1, f2], []), undefined);
  const paid = [{ account_id: "f2", created_at: "2026-12-02" }, { account_id: "f1", created_at: "2026-12-01" }, { account_id: null, created_at: "2026-12-05" }, { account_id: "gone", created_at: "2026-12-06" }];
  assert.equal(S.defaultPayoutAccount([ev, f1, f2], paid), "f2");
});

// ---- when you trade best
const at = (date, entry_time, pts, o) => t({ date, entry_time, exit: 6000 + pts, ...o }); // $50 a point

test("weekday by session grid groups by the trade's date and New York session", () => {
  const list = [at("2026-12-14", "09:45", 2), at("2026-12-14", "10:00", -1), at("2026-12-15", "13:00", 4), at("2026-12-13", "19:00", 1), at("2026-12-16", "", 9)];
  const { days, cells } = S.weekdaySessionGrid(list, "America/New_York");
  assert.deepEqual(days.map((d) => d.name), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sun"]);
  assert.equal(cells.get("nyam1").net, 50);
  assert.equal(cells.get("nyam1").trades.length, 2);
  assert.equal(cells.get("nypm2").net, 200);
  assert.equal(cells.get("asia0").net, 50);
  assert.equal(cells.size, 3); // the trade with no time or session isn't guessed at
});

test("half hours use the New York clock, run from 18:00 and skip untimed trades", () => {
  const list = [at("2026-12-14", "15:30", 2), at("2026-12-14", "15:59", 1), at("2026-12-14", "17:00", -3), at("2026-12-14", "", 5)]; // Lagos: 6 hours ahead in December
  const { slots, untimed } = S.halfHours(list, () => "Africa/Lagos");
  assert.deepEqual(slots.map((s) => [s.start, s.net, s.trades.length]), [[570, 150, 2], [600, 0, 0], [630, 0, 0], [660, -150, 1]]);
  assert.equal(untimed, 1);
  const night = S.halfHours([at("2026-12-14", "18:10", 1), at("2026-12-15", "00:10", 1)], () => "America/New_York").slots;
  assert.equal(night[0].start, 1080);
  assert.equal(night.at(-1).start, 0);
  assert.deepEqual(S.halfHours([], () => ""), { slots: [], untimed: 0 });
});

test("standout prefers groups with enough trades and says when it's early", () => {
  const g = (net, n) => ({ net, trades: Array(n).fill(0) });
  assert.equal(S.standout([g(900, 1), g(200, 3)]).net, 200);
  assert.equal(S.standout([g(900, 1), g(200, 2)]).early, true);
  assert.equal(S.standout([g(-10, 3), g(-90, 3)], -1).net, -90);
  assert.equal(S.standout([g(-10, 3)]), null);
});

test("R spread: a stop plus fees is still -1R, break even by price, no stop left out", () => {
  const r = (pts, o) => t({ exit: 6000 + pts, stop: 5990, fees: 4, ...o });
  const s = S.rSpread([r(-10), r(-25), r(-2), r(0), r(2), r(10), r(20), r(30), r(80), t({ exit: 6010 })]);
  assert.deepEqual(s.bands.map((b) => b.trades.length), Array(9).fill(1));
  assert.equal(s.counted, 9);
  assert.equal(s.noStop, 1);
  assert.equal(S.rSpread([]).avgWin, null);
});

test("streak goes by entry time and looks through break even", () => {
  const list = [at("2026-12-14", "11:00", 3), at("2026-12-14", "09:40", -1), at("2026-12-15", "10:00", 0), at("2026-12-16", "10:00", 2)];
  assert.deepEqual(S.streak(list, "America/New_York"), { kind: "win", count: 2 });
  assert.deepEqual(S.streak([], "America/New_York"), { kind: null, count: 0 });
});

test("weeks in a month are cut at its edges and add up to it", () => {
  const list = [at("2026-11-30", "", 9), at("2026-12-01", "", 1), at("2026-12-06", "", 2), at("2026-12-07", "", -1), at("2026-12-31", "", 4), at("2027-01-01", "", 9)];
  const w = S.monthWeeks(list, [{ date: "2026-12-20", amount: 500 }], 2026, 11);
  assert.deepEqual(w.map((x) => [x.start, x.end, x.net, x.paidOut]), [["2026-12-01", "2026-12-06", 150, 0], ["2026-12-07", "2026-12-13", -50, 0], ["2026-12-14", "2026-12-20", 0, 500], ["2026-12-28", "2026-12-31", 200, 0]]);
});

test("a line per instrument adds up, and shows how its newest trades went", () => {
  const run = (symbol, points) => points.map((p, i) => t({ symbol, date: `2026-12-${String(i + 1).padStart(2, "0")}`, entry: 100, exit: 100 + p }));
  const [es, nq] = S.instrumentLines([...run("NQ", [1, -2]), ...run("ES", [4, 4, 4, 4, 4, -1, -1, -1, -1, -1])]);
  assert.deepEqual([es.symbol, es.net, es.curve.length, es.curve.at(-1)], ["ES", 750, 11, 750]);
  assert.deepEqual(es.recent, { count: 5, net: -250 });
  assert.deepEqual([nq.net, nq.recent], [-20, null]);
  assert.deepEqual(S.instrumentLines([]), []);
});

test("after losses in a row, it looks back at what the next trade did", () => {
  const seq = (s) => [...s].map((c, i) => t({ date: `2026-11-${String(i + 1).padStart(2, "0")}`, exit: c === "W" ? 6010 : c === "L" ? 5990 : 6000 }));
  assert.equal(S.afterLosses(seq("WLLW")), null); // the streak is over
  assert.equal(S.afterLosses(seq("WL")), null);
  const x = S.afterLosses(seq("LLWLLWLLWLLLWLL"));
  assert.deepEqual([x.count, x.after, x.next.length], [2, 2, 5]);
  assert.equal(x.next.filter((r) => S.outcome(r) === "win").length, 4);
  assert.equal(x.next.length + x.rest.length, 15);
  assert.equal(x.lastDate, "2026-11-15");
  // Four in a row has never happened before, so it looks at two or more instead. Break even doesn't end a streak.
  const y = S.afterLosses(seq("LLWLLWLLWLLBLL"));
  assert.deepEqual([y.count, y.after], [4, 2]);
});
