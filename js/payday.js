// Payout tracker: can a funded account ask for a payout yet, and if not, what's missing.
// No DOM, no storage, so it can be tested with Node.
//
// Rules as each firm published them around December 2026. Firms change them often, so the
// tracker always tells people to check their dashboard.
//   days + dayMin   winning days needed since the last payout, and the profit that makes a day count
//   tradeDays       days with at least one trade since the last payout
//   wait            calendar days since the last payout (or the first trade)
//   consistency     the best day can't be more than this % of the profit since the last payout
//   goal            profit needed since the last payout; one for each payout, the last one repeats
//   buffer          profit that has to stay in the account
//   minProfit       profit the account needs before you can ask (it doesn't have to stay in)
//   share           % of the account's profit you can take at once
//   double          you can take at most twice what you made since the last payout
//   min, caps       smallest payout, and the largest for each payout (the last one repeats)
//   last            how many payouts the plan has
// `consistency` can also be a list, one for each payout.
"use strict";

(function (root) {
  const node = typeof module !== "undefined" && module.exports;
  const S = node ? require("./stats.js") : root.Stats;
  const Presets = node ? require("./presets.js") : root.Presets;

  const SIZES = [25000, 50000, 100000, 150000];
  // The same rules for every size, with the values that differ given per size (undefined = not sold in that size).
  const bySize = (same, each) => Object.fromEntries(SIZES.map((size, i) => {
    const own = Object.fromEntries(Object.entries(each).map(([k, list]) => [k, list[i]]));
    return Object.values(own).includes(undefined) ? null : [size, { ...same, ...own }];
  }).filter(Boolean));
  const _ = undefined;

  // presets: the account presets (presets.js) this plan belongs to.
  const PLANS = [
    { id: "lucid-flex", firm: "Lucid Trading", name: "LucidFlex", presets: ["Lucid funded"],
      sizes: bySize({ days: 5, share: 50, min: 500, last: 5 }, { dayMin: [100, 150, 200, 250], caps: [[1000], [2000], [2500], [3000]] }) },
    { id: "lucid-pro", firm: "Lucid Trading", name: "LucidPro", presets: ["Lucid funded"],
      sizes: bySize({ days: 5, tradeDays: 10, consistency: 35, min: 500 },
        { dayMin: [_, 200, 250, 300], buffer: [_, 2100, 3100, 4600], caps: [_, [1500, 1500, 2500, 2500, 3500], [2000, 2000, 3000, 3000, 4000], [3000, 3000, 4000, 4000, 5000]] }) },
    { id: "lucid-direct", firm: "Lucid Trading", name: "LucidDirect", presets: ["LucidDirect"],
      sizes: bySize({ tradeDays: 10, consistency: 20, min: 500 },
        { goal: [_, [3000, 2500], _, [9000, 4500]], caps: [_, [2000, 2000, 2000, 2500], _, [3000, 3000, 3000, 3500]] }) },

    { id: "tradeify-flex", firm: "Tradeify", name: "Select Flex", presets: ["Select Flex funded"],
      sizes: bySize({ days: 5, share: 50, min: 250 }, { dayMin: [100, 150, 200, 250], caps: [[1250], [2500], [3500], [4500]] }) },
    { id: "tradeify-daily", firm: "Tradeify", name: "Select Daily", presets: ["Select Daily funded"],
      sizes: bySize({ double: true, min: 250 }, { buffer: [1100, 2100, 2600, 3600], caps: [[600], [1250], [1750], [2500]] }) },
    { id: "tradeify-growth", firm: "Tradeify", name: "Growth", presets: ["Growth funded"],
      sizes: bySize({ days: 5, consistency: 35 },
        { dayMin: [100, 150, 200, 250], minProfit: [1500, 3000, 4500, 6500], min: [250, 500, 1000, 1500], caps: [[1000], [1500, 2000, 2500, 3000], [2000, 2500, 3000, 4000], [2500, 3000, 4000, 5000]] }) },
    { id: "tradeify-lightning", firm: "Tradeify", name: "Lightning", presets: ["Lightning funded"],
      sizes: bySize({ consistency: [20, 25, 30], min: 1000 },
        { goal: [[1500, 1000], [3000, 2000], [6000, 3500], [9000, 4500]], caps: [[1000], [2000, 2000, 2000, 2500], [2500, 2500, 2500, 3000], [3000, 3000, 3000, 3500]] }) },

    { id: "mffu-rapid", firm: "MyFundedFutures", name: "Rapid", presets: ["Rapid funded"],
      sizes: bySize({ min: 500 }, { buffer: [_, 2100, 3100, 4600] }) },
    { id: "mffu-pro", firm: "MyFundedFutures", name: "Pro", presets: ["Pro funded"],
      sizes: bySize({ wait: 14, min: 1000 }, { buffer: [_, 2100, 3100, 4600] }) },

    { id: "apex-eod", firm: "Apex", name: "EOD", presets: ["EOD funded (PA)"],
      sizes: bySize({ days: 5, consistency: 50, min: 500, last: 6 },
        { dayMin: [100, 250, 300, 350], buffer: [1100, 2100, 3100, 4100],
          caps: [[1000], [1500, 1500, 2000, 2500, 2500, 3000], [2000, 2500, 2500, 3000, 4000, 4000], [2500, 3000, 3000, 3000, 4000, 5000]] }) },
    { id: "apex-intraday", firm: "Apex", name: "Intraday", presets: ["Intraday funded (PA)"],
      sizes: bySize({ days: 5, consistency: 50, min: 500, last: 6 },
        { dayMin: [100, 200, 250, 300], buffer: [1100, 2100, 3100, 4100],
          caps: [[1000], [1500, 2000, 2500, 2500, 3000, 3000], [2000, 2500, 3000, 3000, 4000, 4000], [2500, 3000, 3000, 4000, 4000, 5000]] }) },

    { id: "topstep-standard", firm: "Topstep", name: "Standard", presets: ["Express Funded", "Express Funded + daily limit"],
      sizes: bySize({ days: 5, share: 50, min: 125 }, { dayMin: [_, 150, 150, 150], caps: [_, [2000], [3000], [5000]] }) },
    { id: "topstep-consistency", firm: "Topstep", name: "Consistency", presets: ["Express Funded", "Express Funded + daily limit"],
      sizes: bySize({ tradeDays: 3, consistency: 40, share: 50, min: 125 }, { caps: [_, [3000], [4000], [6000]] }) },
  ];

  // The rules you can type in yourself, for a firm or a plan that isn't in the list.
  const CUSTOM = ["days", "dayMin", "consistency", "buffer", "min", "cap"];
  // { plan } or { plan: "custom", days, ... }, or null. Anything else is dropped.
  function normalizeRules(r) {
    if (!r || typeof r !== "object") return null;
    if (r.plan !== "custom") return PLANS.some((p) => p.id === r.plan) ? { plan: r.plan } : null;
    const out = { plan: "custom" };
    for (const k of CUSTOM) { const n = Number(r[k]); if (Number.isFinite(n) && n > 0) out[k] = n; }
    if (out.days) out.days = Math.min(60, Math.round(out.days));
    if (out.consistency > 100) out.consistency = 100;
    return out;
  }

  // The plans an account could be on: the ones that match its limits, or else all of its firm's in that size.
  function plansFor(account) {
    const sold = PLANS.filter((p) => p.firm === account.firm && p.sizes[Number(account.size)]);
    const names = new Set(Presets.matching(account).map((p) => p.plan));
    const fits = sold.filter((p) => p.presets.some((n) => names.has(n)));
    return fits.length ? fits : sold;
  }

  // The rules an account goes by, or null when we have to ask.
  function rulesFor(account) {
    const own = normalizeRules(account.payout_rules);
    if (own?.plan === "custom") return { ...own, name: "Your rules", caps: own.cap ? [own.cap] : undefined };
    const options = plansFor(account);
    const plan = own ? PLANS.find((p) => p.id === own.plan) : options.length === 1 ? options[0] : null;
    const rules = plan?.sizes[Number(account.size)];
    return rules ? { ...rules, plan: plan.id, name: `${plan.firm} ${plan.name}` } : null;
  }

  const at = (list, n) => (Array.isArray(list) ? list[Math.min(n, list.length - 1)] : list);
  const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const plural = (n, word) => `${n} more ${word}${n === 1 ? "" : "s"}`;
  const usd = (n) => "$" + Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const nice = (ymd) => new Date(`${ymd}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  // Where an account stands on its next payout.
  // `st` is Stats.accountStatus for it, `today` a trading day, `tz` the time zone its trade times are in.
  // Returns { state: "ready" | "close" | "done" | "broken", title, note, amount, meters }.
  function status(account, rules, st, trades, payouts, today, tz) {
    const paid = payouts.filter((p) => p.account_id === account.id).sort((a, b) => a.date.localeCompare(b.date));
    const n = paid.length, last = paid.at(-1)?.date || "";
    if (st.blownOn) return { state: "broken", title: "This account hit its drawdown", note: "No more payouts from it.", amount: 0, meters: [] };
    if (rules.last && n >= rules.last) return { state: "done", title: "All payouts taken", note: `This plan ends after ${rules.last} payouts.`, amount: 0, meters: [] };

    // The day you asked for the last payout doesn't count toward the next one.
    const perDay = new Map();
    let first = "";
    for (const { t, day } of S.byTradingDay(trades.filter((t) => t.account_id === account.id), tz)) {
      first ||= day;
      if (day > last) perDay.set(day, S.round2((perDay.get(day) || 0) + S.tradePnl(t)));
    }
    const daily = [...perDay.values()], made = S.round2(daily.reduce((a, b) => a + b, 0)), best = Math.max(0, ...daily);
    const profit = S.round2(st.balance - Number(account.size));
    const limit = at(rules.consistency, n), goal = at(rules.goal, n), cap = at(rules.caps, n) ?? Infinity;
    const min = rules.min || 0, buffer = rules.buffer || 0, meters = [];

    // ----- days
    const won = rules.days ? daily.filter((d) => d > 0 && d >= (rules.dayMin || 0)).length : 0;
    const winLeft = Math.max(0, (rules.days || 0) - won), tradeLeft = Math.max(0, (rules.tradeDays || 0) - perDay.size);
    if (rules.days) meters.push({ kind: "days", label: "Winning days", have: Math.min(won, rules.days), need: rules.days });
    if (rules.tradeDays) meters.push({ kind: "days", label: "Trading days", have: Math.min(perDay.size, rules.tradeDays), need: rules.tradeDays });
    const from = last || first, opens = rules.wait && from ? addDays(from, rules.wait) : null;

    // ----- money: how much more profit each rule still asks for. The biggest one decides.
    const asks = [];
    const ask = (more, why) => { if (more > 0.004) asks.push({ more, why }); };
    if (goal) ask(goal - made, `You need ${usd(goal)} of profit ${n ? "since your last payout" : "for your first payout"}.`);
    if (rules.minProfit) ask(rules.minProfit - profit, `The account needs ${usd(rules.minProfit)} of profit before you can ask.`);
    ask(buffer + min - profit, buffer ? `${usd(buffer)} of profit has to stay in the account.` : `The smallest payout is ${usd(min)}.`);
    if (rules.share) ask((min * 100) / rules.share - profit, `You can take ${rules.share}% of your profit, and the smallest payout is ${usd(min)}.`);
    if (rules.double) ask(min / 2 - made, "You can take up to twice what you made since your last payout.");
    ask(made > 0 ? 0 : 1 - made, n ? "You have to be up since your last payout." : "The account has to be in profit.");
    if (limit && best > 0) ask((best * 100) / limit - Math.max(0, made), `Your best day (${usd(best)}) can't be more than ${limit}% of your profit.`);
    asks.sort((a, b) => b.more - a.more);
    const more = asks.length ? Math.ceil(asks[0].more) : 0;

    if (limit) meters.push({ kind: "limit", label: `Best day, limit ${limit}%`, pct: made > 0 ? Math.min(100, Math.round((best / made) * 100)) : 0, none: made <= 0, limit });
    const target = goal || rules.minProfit || (buffer ? buffer + min : 0);
    if (target) { const have = Math.max(0, goal ? made : profit); meters.push({ kind: "money", label: "Profit", have, need: target, pct: Math.min(100, (have / target) * 100) }); }

    const days = tradeLeft > winLeft ? plural(tradeLeft, "trading day") : winLeft ? plural(winLeft, "winning day") : "";
    const dayNote = winLeft && rules.dayMin ? `A day counts from ${usd(rules.dayMin)} of profit.` : winLeft ? "Any green day counts." : "One trade makes a day count.";
    if (days || more) {
      return { state: "close", amount: 0, meters, more, winLeft, tradeLeft,
        title: days && more ? `${days} and ${usd(more)} more` : days || `Make ${usd(more)} more`,
        note: more ? asks[0].why : dayNote };
    }
    if (opens && today < opens) return { state: "close", amount: 0, meters, more: 0, winLeft, tradeLeft, opens, title: `You can ask from ${nice(opens)}`, note: `This plan pays every ${rules.wait} days.` };
    const amount = Math.floor(Math.min(profit - buffer, rules.share ? (profit * rules.share) / 100 : Infinity, rules.double ? made * 2 : Infinity, cap));
    return { state: "ready", amount, meters, more: 0, winLeft, tradeLeft, title: "You can ask for a payout", note: `Up to ${usd(amount)}${buffer ? `. ${usd(buffer)} stays in the account` : ""}.` };
  }

  const api = { PLANS, CUSTOM, normalizeRules, plansFor, rulesFor, status };
  if (node) module.exports = api; else root.Payday = api;
})(typeof window !== "undefined" ? window : globalThis);
