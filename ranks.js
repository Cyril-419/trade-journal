// Crew ranks and the check-in before trading: points, ranks, streaks, daily challenges, and how you
// trade on the days you showed up rough or sharp. No DOM, no storage, so it can be tested with Node.
// Points are worked out from what's in the journal, never stored. Profit earns nothing, and neither
// does taking more trades: every line below is paid at most once a day.
// Pass trades through Stats.collapseCopies first: a trade copied to several accounts counts once.

(function (root) {
  "use strict";
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;

  const RANKS = [
    { name: "Rookie", at: 0 },
    { name: "Grinder", at: 200 },
    { name: "Tape Reader", at: 600 },
    { name: "Cold Blood", at: 1300 },
    { name: "Sniper", at: 2500 },
    { name: "Closer", at: 4500 },
    { name: "Floor Boss", at: 7500 },
    { name: "Market Maker", at: 11500 },
    { name: "Ghost", at: 17000 },
    { name: "Untouchable", at: 25000 },
  ];

  const LOG_DAYS = 7; // a trade earns points if it's logged within a week, so importing old years doesn't buy a rank
  const STREAK_EVERY = 5;
  const EARN = [
    { id: "checkin", points: 20, name: "Check in", how: "before you log your first trade of the day" },
    { id: "logged", points: 20, name: "Log your trades", how: `within ${LOG_DAYS} days` },
    { id: "stop", points: 15, name: "Stop on every trade", how: "an actual price, not a feeling" },
    { id: "respected", points: 10, name: "Respect the stop", how: "no loss runs past it" },
    { id: "honest", points: 15, name: "Say if you followed your plan", how: "on every trade, and yes or no pays the same" },
    { id: "review", points: 10, name: "Leave a note or a chart", how: "on at least one trade" },
    { id: "challenge", points: 25, name: "Daily challenge", how: "a new one each day" },
    { id: "satout", points: 45, name: "Sit out", how: "check in, then take no trades that day" },
    { id: "streak", points: 50, name: "Streak", how: `every ${STREAK_EVERY} trading days in a row` },
  ];
  const PAY = Object.fromEntries(EARN.map((e) => [e.id, e.points]));

  const all = (list, fn) => list.length > 0 && list.every(fn);
  const CHALLENGES = [
    { id: "chart", name: "Show the chart", what: "Put a screenshot on a trade.", done: (ts) => ts.some((t) => t.screenshot) },
    { id: "three", name: "Three and done", what: "Take three trades or fewer.", done: (ts) => ts.length > 0 && ts.length <= 3, open: true },
    { id: "write", name: "Write it down", what: "Leave a real note on a trade, a sentence or two.", done: (ts) => ts.some((t) => String(t.notes || "").trim().length >= 40) },
    { id: "exit", name: "Know your exit", what: "Have a stop and a target on every trade.", done: (ts) => all(ts, (t) => t.stop > 0 && t.target > 0) },
    { id: "setup", name: "Name the setup", what: "Put a setup on every trade.", done: (ts) => all(ts, (t) => String(t.setup || "").trim()) },
    { id: "clock", name: "Watch the clock", what: "Put the entry and exit time on every trade.", done: (ts) => all(ts, (t) => t.entry_time && t.exit_time) },
  ];

  // ---- Days -------------------------------------------------------------------
  // The day a trade or check-in belongs to is the date its owner wrote, with weekends moved to Monday.
  // Nobody's time zone is needed, so everyone sees the same score.
  const dayOf = (date) => S.tradingDay({ date });
  const dayNumber = (day) => Math.round(Date.parse(day + "T00:00:00Z") / 86400000);
  const addDays = (day, n) => new Date((dayNumber(day) + n) * 86400000).toISOString().slice(0, 10);
  const nextDay = (day) => dayOf(addDays(day, 1));
  const weekOf = (day) => Math.floor((dayNumber(day) + 3) / 7); // Monday to Sunday
  const challengeFor = (day) => CHALLENGES[dayNumber(day) % CHALLENGES.length];

  // Futures are shut from Friday 5 PM to Sunday 6 PM New York. The check-in opens an hour early on Sunday.
  function marketShut(now = Date.now()) {
    const utc = new Date(now).toISOString();
    const { date, minutes } = S.nyClock(utc.slice(0, 10), utc.slice(11, 16), "UTC"), wd = new Date(date + "T00:00:00Z").getUTCDay();
    return wd === 6 || (wd === 5 && minutes >= 17 * 60) || (wd === 0 && minutes < 17 * 60);
  }

  // ---- Points -----------------------------------------------------------------
  const inTime = (t) => !t.created_at || Date.parse(t.created_at) < Date.parse(t.date + "T00:00:00Z") + (LOG_DAYS + 1) * 86400000;

  // A loss that ran past its stop by more than normal slippage (a tenth of the risk, at least 4 ticks).
  function ranPastStop(t) {
    const risk = S.plannedRisk(t) === null ? null : Math.abs(t.entry - t.stop);
    if (risk === null) return false;
    const past = (t.side === "short" ? t.exit - t.stop : t.stop - t.exit);
    return past > Math.max(risk * 0.1, 4 * S.tickSize(t.symbol)) + 1e-9;
  }

  // What one day earned: { checkin: 20, logged: 20, ... }. `checkedAt` is when they checked in, or undefined.
  function scoreDay(day, trades, { checkedAt, answered, over }) {
    const got = {}, give = (id) => { got[id] = PAY[id]; };
    const checked = checkedAt !== undefined;
    const early = checked && !trades.some((t) => t.created_at && Date.parse(t.created_at) < Date.parse(checkedAt));
    if (early) give("checkin");
    if (!trades.length) {
      if (checked && over) give("satout");
      return got;
    }
    if (!all(trades, inTime)) return got;
    const ch = challengeFor(day);
    give("logged");
    if (all(trades, (t) => t.stop > 0)) {
      give("stop");
      if (!trades.some(ranPastStop)) give("respected");
    }
    if (all(trades, answered)) give("honest");
    if (trades.some((t) => t.screenshot || String(t.notes || "").trim())) give("review");
    if (ch.done(trades) && (!ch.open || over)) give("challenge"); // an open one can still be lost before the day ends
    return got;
  }

  // effort: { checkins: [{ day, at }], answered: [trade ids] }, from Store.crewEffort for one person.
  // today: the viewer's own date, "YYYY-MM-DD".
  function score(trades, effort, today) {
    const now = dayOf(today), byDay = new Map(), checked = new Map();
    for (const t of trades) {
      const d = dayOf(t.date);
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push(t);
    }
    for (const c of effort.checkins) checked.set(c.day, c.at);
    const answered = effort.answered;
    const active = [...new Set([...byDay.keys(), ...checked.keys()])].filter((d) => d <= now).sort();

    const days = new Map();
    let points = 0, streak = 0, best = 0, restWeek = null;
    if (active.length) for (let d = active[0]; d <= now; d = nextDay(d)) {
      const list = byDay.get(d) || [], has = list.length > 0 || checked.has(d);
      const got = has ? scoreDay(d, list, { checkedAt: checked.get(d), answered, over: d < now }) : {};
      // Showing up is trades logged in time, or a check-in. One missed day a week is forgiven (holidays, a day off).
      if (checked.has(d) || got.logged) {
        streak++;
        best = Math.max(best, streak);
        if (streak % STREAK_EVERY === 0) got.streak = PAY.streak;
      } else if (d < now && streak) {
        if (restWeek === weekOf(d)) streak = 0;
        else restWeek = weekOf(d);
      }
      const total = Object.values(got).reduce((a, b) => a + b, 0);
      if (total) days.set(d, { got, total });
      points += total;
    }
    const week = [...days].filter(([d]) => weekOf(d) === weekOf(now)).reduce((a, [, x]) => a + x.total, 0);
    return { points, week, streak, best, day: now, today: days.get(now) || { got: {}, total: 0 }, days, ...rankFor(points) };
  }

  function rankFor(points) {
    let level = 0;
    while (level + 1 < RANKS.length && points >= RANKS[level + 1].at) level++;
    const rank = RANKS[level], next = RANKS[level + 1] || null;
    return { level, rank: rank.name, next, toNext: next ? next.at - points : 0, progress: next ? ((points - rank.at) / (next.at - rank.at)) * 100 : 100 };
  }

  // ---- Check-in -----------------------------------------------------------------
  const RATINGS = [
    { id: "energy", name: "Energy", hint: "1 running on fumes, 5 fully rested" },
    { id: "focus", name: "Focus", hint: "1 all over the place, 5 locked in" },
    { id: "calm", name: "Calm", hint: "1 want it all back now, 5 no rush" },
  ];
  const DEFAULT_CHECKS = ["I know what news is out today", "My levels are marked", "I know which setup I'm waiting for", "I know the loss that ends my day"];
  const MAX_CHECKS = 8, CHECK_LENGTH = 80;

  // The plan for the day is optional: which way you lean, your levels, and the one rule that matters today.
  const BIASES = [{ id: "bullish", name: "Bullish" }, { id: "bearish", name: "Bearish" }, { id: "neutral", name: "Neutral" }];
  const RULE_IDEAS = ["Two trades max", "Only A+ setups", "Stop after two losses", "No trades into news", "Full size only on my best setup"];
  const LEVELS_LENGTH = 200, RULE_LENGTH = 120;
  function normalizePlan(p) {
    const text = (v, max) => String(v || "").trim().slice(0, max);
    return { bias: BIASES.some((b) => b.id === p?.bias) ? p.bias : null, levels: text(p?.levels, LEVELS_LENGTH), rule: text(p?.rule, RULE_LENGTH) };
  }
  const hasPlan = (c) => Boolean(c && (c.plan.bias || c.plan.levels || c.plan.rule));
  const biasName = (c) => BIASES.find((b) => b.id === c.plan.bias)?.name || "";

  // { day, energy, focus, calm: 1-5 | null, checks: [{ text, done }], plan: { bias, levels, rule } }
  function normalizeCheckin(c = {}) {
    const rate = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };
    const checks = (Array.isArray(c.checks) ? c.checks : [])
      .map((x) => ({ text: String(x?.text || "").trim().slice(0, CHECK_LENGTH), done: x?.done === true }))
      .filter((x) => x.text).slice(0, MAX_CHECKS);
    return { day: String(c.day || "").slice(0, 10), energy: rate(c.energy), focus: rate(c.focus), calm: rate(c.calm), checks, plan: normalizePlan(c.plan), created_at: c.created_at || null };
  }
  const rated = (c) => RATINGS.every((r) => c[r.id] !== null);
  const ready = (c) => S.round2(RATINGS.reduce((a, r) => a + c[r.id], 0) / RATINGS.length);
  // One 1 or 2 matters more than a good average: tired but calm is still tired.
  function band(c) {
    const low = Math.min(...RATINGS.map((r) => c[r.id]));
    return ready(c) >= 4 && low >= 3 ? "Sharp" : ready(c) < 2.75 || low === 1 ? "Rough" : "Okay";
  }

  function group(trades) {
    const s = S.summary(trades);
    return { trades: s.totalTrades, decided: s.wins + s.losses, winRate: s.winRate, net: s.netPnl, avg: s.avgPnl };
  }

  // How you trade by how you showed up. `checkins` is a Map of day to check-in.
  function report(trades, checkins) {
    const rows = trades.map((t) => ({ t, c: checkins.get(dayOf(t.date)) || null }));
    const pick = (fn) => group(rows.filter((r) => fn(r.c)).map((r) => r.t));
    const ticked = (c) => c.checks.length > 0 && c.checks.every((x) => x.done);
    return {
      days: new Set(rows.filter((r) => r.c).map((r) => r.c.day)).size,
      bands: ["Sharp", "Okay", "Rough"].map((name) => ({ name, ...pick((c) => c && band(c) === name) })),
      none: pick((c) => !c),
      ratings: RATINGS.map((r) => ({ ...r, low: pick((c) => c && c[r.id] <= 2), high: pick((c) => c && c[r.id] >= 4) })),
      full: pick((c) => c && ticked(c)),
      partial: pick((c) => c && c.checks.length > 0 && !ticked(c)),
    };
  }

  const api = { RANKS, EARN, CHALLENGES, RATINGS, DEFAULT_CHECKS, MAX_CHECKS, CHECK_LENGTH, BIASES, RULE_IDEAS, LEVELS_LENGTH, RULE_LENGTH, hasPlan, biasName, LOG_DAYS, dayOf, challengeFor, marketShut, ranPastStop, score, rankFor, normalizeCheckin, rated, band, report };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Ranks = api;
})(typeof window !== "undefined" ? window : globalThis);
