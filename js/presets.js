// Prop firm account presets. Picking one fills in the account form; every value stays editable.
// Rules as published around December 2026. Firms change them often, so the form tells people
// to check their dashboard. lock_buffer: the drawdown stops trailing at starting balance + this.
// consistency: in the evaluation, the best day can't be more than this % of total profit (null = no such rule).
"use strict";

(function (root) {
  const P = [];
  const add = (firm, plan, kind, size, o) => P.push({
    id: `${firm}|${plan}|${size}`.toLowerCase().replace(/[^a-z0-9|]/g, ""),
    label: `${plan} ${size / 1000}K`, plan, firm, kind, size,
    dd_type: "eod", dd_locks: true, lock_buffer: 100, daily_loss: null, profit_target: null, consistency: null, ...o,
  });

  // Lucid Trading (Rithmic / Tradovate). Trails end of day, locks at start + $100.
  const lucidDD = { 25000: 1000, 50000: 2000, 100000: 3000, 150000: 4500 };
  for (const size of [25000, 50000, 100000, 150000]) {
    add("Lucid Trading", "LucidFlex eval", "eval", size, { consistency: 50, max_dd: lucidDD[size], profit_target: size === 50000 ? 3000 : null });
    add("Lucid Trading", "LucidPro eval", "eval", size, { max_dd: lucidDD[size], profit_target: size === 50000 ? 3000 : null });
    add("Lucid Trading", "Lucid funded", "funded", size, { max_dd: lucidDD[size] });
    add("Lucid Trading", "LucidDirect", "funded", size, {
      max_dd: { 25000: 1000, 50000: 2000, 100000: 3500, 150000: 5000 }[size], daily_loss: size === 50000 ? 1200 : null });
  }

  // Tradeify (Tradovate / Rithmic). Evaluation drawdowns never stop trailing; funded locks at start + $100.
  const T = {
    growthEval:  { 25000: [1500, 1000, 600], 50000: [3000, 2000, 1250], 100000: [6000, 3500, 2500], 150000: [9000, 5000, 3750] },
    selectEval:  { 25000: [1500, 1000, null], 50000: [3000, 2000, null], 100000: [6000, 3000, null], 150000: [9000, 4500, null] },
    growthFund:  { 25000: [1000, 600], 50000: [2000, 1250], 100000: [3500, 2500], 150000: [5000, 3750] },
    flexFund:    { 25000: [1000, null], 50000: [2000, null], 100000: [3000, null], 150000: [4500, null] },
    dailyFund:   { 25000: [1000, 500], 50000: [2000, 1000], 100000: [2500, 1250], 150000: [3500, 1750] },
    lightning:   { 25000: [1000, null], 50000: [2000, 1250], 100000: [4000, 2500], 150000: [5250, 3000] },
  };
  for (const size of [25000, 50000, 100000, 150000]) {
    const [gt, gd, gl] = T.growthEval[size], [st, sd] = T.selectEval[size];
    add("Tradeify", "Growth eval", "eval", size, { profit_target: gt, max_dd: gd, daily_loss: gl, dd_locks: false, lock_buffer: 0 });
    add("Tradeify", "Select eval", "eval", size, { consistency: 40, profit_target: st, max_dd: sd, dd_locks: false, lock_buffer: 0 });
    add("Tradeify", "Growth funded", "funded", size, { max_dd: T.growthFund[size][0], daily_loss: T.growthFund[size][1] });
    add("Tradeify", "Select Flex funded", "funded", size, { max_dd: T.flexFund[size][0] });
    add("Tradeify", "Select Daily funded", "funded", size, { max_dd: T.dailyFund[size][0], daily_loss: T.dailyFund[size][1] });
    add("Tradeify", "Lightning funded", "funded", size, { max_dd: T.lightning[size][0], daily_loss: T.lightning[size][1] });
  }

  // MyFundedFutures (Tradovate / NinjaTrader / Rithmic). Locks at start + $100.
  const M = { 50000: [3000, 2000], 100000: [6000, 3000], 150000: [9000, 4500] };
  for (const size of [50000, 100000, 150000]) {
    const [tgt, dd] = M[size];
    add("MyFundedFutures", "Rapid eval", "eval", size, { consistency: 50, profit_target: tgt, max_dd: dd });
    add("MyFundedFutures", "Rapid funded", "funded", size, { max_dd: dd, dd_type: "intraday" });
    add("MyFundedFutures", "Pro eval", "eval", size, { consistency: 50, profit_target: tgt, max_dd: dd });
    add("MyFundedFutures", "Pro funded", "funded", size, { max_dd: dd });
  }
  add("MyFundedFutures", "Rapid EOD eval", "eval", 50000, { consistency: 50, profit_target: 3000, max_dd: 2000 });
  add("MyFundedFutures", "Builder eval", "eval", 50000, { profit_target: 3000, max_dd: 2000, daily_loss: 1000 });

  // Apex (Rithmic / Tradovate / WealthCharts), plans sold since March 2026. Intraday
  // evaluations have no daily loss limit. Evaluations keep trailing on Tradovate (Rithmic stops at the target); funded locks at start + $100.
  // Funded daily limits grow with profit; these are the first level.
  const A = { 25000: [1500, 1000, 500, 500], 50000: [3000, 2000, 1000, 1000], 100000: [6000, 3000, 1500, 1750], 150000: [9000, 4000, 2000, 2500] };
  for (const size of [25000, 50000, 100000, 150000]) {
    const [tgt, dd, dll, paDll] = A[size];
    add("Apex", "EOD eval", "eval", size, { profit_target: tgt, max_dd: dd, daily_loss: dll, dd_locks: false, lock_buffer: 0 });
    add("Apex", "Intraday eval", "eval", size, { profit_target: tgt, max_dd: dd, dd_type: "intraday", dd_locks: false, lock_buffer: 0 });
    add("Apex", "EOD funded (PA)", "funded", size, { max_dd: dd, daily_loss: paDll });
    add("Apex", "Intraday funded (PA)", "funded", size, { max_dd: dd, dd_type: "intraday", daily_loss: paDll });
  }

  // Topstep (TopstepX). Trails end of day and locks at the starting balance. The daily limit is an option
  // you choose when you buy, so each plan comes with and without it.
  const TS = { 50000: [3000, 2000, 1000], 100000: [6000, 3000, 2000], 150000: [9000, 4500, 3000] };
  for (const size of [50000, 100000, 150000]) {
    const [tgt, dd, dll] = TS[size];
    add("Topstep", "Combine", "eval", size, { consistency: 50, profit_target: tgt, max_dd: dd, lock_buffer: 0 });
    add("Topstep", "Combine + daily limit", "eval", size, { consistency: 50, profit_target: tgt, max_dd: dd, daily_loss: dll, lock_buffer: 0 });
    add("Topstep", "Express Funded", "funded", size, { max_dd: dd, lock_buffer: 0 });
    add("Topstep", "Express Funded + daily limit", "funded", size, { max_dd: dd, daily_loss: dll, lock_buffer: 0 });
  }

  // The presets with the same firm and limits as an account.
  function matching(a) {
    const same = (x, y) => (Number(x) || 0) === (Number(y) || 0);
    return P.filter((p) => p.firm === a.firm && p.kind === a.kind && p.dd_type === a.dd_type &&
      ["size", "max_dd", "daily_loss", "profit_target"].every((k) => same(p[k], a[k])));
  }
  // Accounts don't store the evaluation's consistency rule, so look it up from the matching presets.
  // null when nothing matches, or when matching plans disagree.
  function consistencyFor(a) {
    const found = new Set(matching(a).map((p) => p.consistency));
    return found.size === 1 ? [...found][0] : null;
  }

  const api = { matching, consistencyFor, PRESETS: P, byId: (id) => P.find((p) => p.id === id) || null, firms: () => [...new Set(P.map((p) => p.firm))] };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Presets = api;
})(typeof window !== "undefined" ? window : globalThis);
