"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");
const P = require("../js/payday.js");

const TOP = { id: "a", firm: "Topstep", kind: "funded", size: 50000, max_dd: 2000, dd_type: "eod", dd_locks: true, lock_buffer: 0, daily_loss: null, profit_target: null };
// One MNQ trade a day: a point is $2.
const day = (date, pnl, account_id = "a") => S.normalizeTrade({ id: `${account_id}${date}`, user_id: "me", date, symbol: "MNQ", side: "long", qty: 1, entry: 21000, exit: 21000 + pnl / 2, fees: 0, account_id });
const days = (...pnl) => pnl.map((p, i) => day(`2026-12-${String(i + 1 + (i > 3 ? 2 : 0)).padStart(2, "0")}`, p)); // Dec 1 is a Tuesday
const check = (account, trades, payouts = [], today = "2026-12-22") =>
  P.status(account, P.rulesFor(account), S.accountStatus(account, trades, today, payouts, "America/New_York"), trades, payouts, today, "America/New_York");
const on = (plan, over = {}) => ({ ...TOP, ...over, payout_rules: { plan } });

test("an account whose limits fit one plan needs no question, one that fits two does", () => {
  const rapid = { firm: "MyFundedFutures", kind: "funded", size: 50000, max_dd: 2000, dd_type: "intraday" };
  assert.equal(P.rulesFor(rapid).plan, "mffu-rapid");
  assert.equal(P.rulesFor(TOP), null);
  assert.deepEqual(P.plansFor(TOP).map((p) => p.id), ["topstep-standard", "topstep-consistency"]);
  assert.equal(P.rulesFor(on("topstep-standard")).days, 5);
  assert.equal(P.rulesFor({ ...TOP, firm: "Somewhere else" }), null);
});

test("winning days need the minimum, and the payout is half the profit up to the cap", () => {
  const a = on("topstep-standard");
  const four = check(a, days(200, 200, 100, 200, 200));
  assert.equal(four.state, "close");
  assert.equal(four.title, "1 more winning day", "the $100 day doesn't count");
  const ready = check(a, days(200, 200, 200, 200, 200));
  assert.equal(ready.state, "ready");
  assert.equal(ready.amount, 500);
  assert.equal(check(a, days(2000, 2000, 2000, 2000, 2000)).amount, 2000, "capped");
});

test("days start over after a payout, and the day you asked doesn't count", () => {
  const a = on("topstep-standard");
  const trades = days(200, 200, 200, 200, 200, 200); // Dec 1 to 4, then 7 and 8
  const st = check(a, trades, [{ account_id: "a", date: "2026-12-07", amount: 400 }]);
  assert.equal(st.winLeft, 4);
  assert.equal(st.meters[0].have, 1);
});

test("one big day asks for more profit until it fits the consistency rule", () => {
  const st = check(on("topstep-consistency"), days(780, 400, 320));
  assert.equal(st.state, "close");
  assert.equal(st.more, 450); // 780 is 40% of 1,950, and there's 1,500
  assert.match(st.note, /best day \(\$780\)/);
  assert.equal(st.meters.find((m) => m.kind === "limit").pct, 52);
});

test("the buffer stays in the account", () => {
  const a = { id: "a", firm: "MyFundedFutures", kind: "funded", size: 50000, max_dd: 2000, dd_type: "intraday", dd_locks: true, lock_buffer: 100 };
  assert.equal(check(a, days(1000, 1000)).more, 600); // 2,100 buffer + 500 smallest payout
  const st = check(a, days(1500, 1500));
  assert.equal(st.state, "ready");
  assert.equal(st.amount, 900);
});

test("a plan that pays every two weeks says the date", () => {
  const a = { id: "a", firm: "MyFundedFutures", kind: "funded", size: 50000, max_dd: 2000, dd_type: "eod", dd_locks: true, lock_buffer: 100 };
  assert.equal(check(a, days(2000, 2000), [], "2026-12-10").title, "You can ask from Dec 15");
  assert.equal(check(a, days(2000, 2000), [], "2026-12-15").state, "ready");
});

test("goals, consistency and caps move on with each payout", () => {
  const a = on("tradeify-lightning", { firm: "Tradeify", daily_loss: 1250 });
  assert.equal(check(a, days(600, 600, 600, 600, 600)).amount, 2000);
  const second = check(a, [...days(600, 600, 600, 600, 600), day("2026-12-14", 400)], [{ account_id: "a", date: "2026-12-08", amount: 1000 }]);
  assert.equal(second.meters.find((m) => m.kind === "limit").limit, 25);
  assert.equal(second.more, 1600);
});

test("a blown account and a finished plan say so", () => {
  assert.equal(check(on("topstep-standard"), days(-2500)).state, "broken");
  const paid = Array.from({ length: 5 }, (_, i) => ({ account_id: "a", date: `2026-12-0${i + 1}`, amount: 1 }));
  assert.equal(check(on("lucid-flex", { firm: "Lucid Trading" }), days(200), paid).state, "done");
});

test("no trades yet doesn't break anything, for every plan and size", () => {
  for (const p of P.PLANS) for (const size of Object.keys(p.sizes)) {
    const st = check(on(p.id, { firm: p.firm, size: Number(size) }), []);
    assert.equal(st.state, "close", `${p.id} ${size}`);
    assert.doesNotMatch(st.title + st.note, /NaN|undefined|Infinity/);
  }
});

test("your own rules are cleaned up", () => {
  assert.deepEqual(P.normalizeRules({ plan: "custom", days: "5", dayMin: 150, consistency: 400, min: -1, junk: 9 }), { plan: "custom", days: 5, dayMin: 150, consistency: 100 });
  assert.equal(P.normalizeRules({ plan: "nope" }), null);
  const st = check({ ...TOP, payout_rules: { plan: "custom", days: 2, min: 100, cap: 300 } }, days(200, 200));
  assert.equal(st.amount, 300);
});
