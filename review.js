// Reviews: looking back at a trading day or a week. What a review is, the numbers it starts from,
// which one is due, and how many you've done in a row. No DOM, no storage, so it can be tested with Node.
// Pass trades through Stats.collapseCopies first: a trade copied to several accounts counts once.

(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const S = node ? require("./stats.js") : root.Stats;
  const R = node ? require("./ranks.js") : root.Ranks;

  const MAX_TEXT = 1000, MAX_FOCUS = 160;
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
  const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const mondayOf = (day) => addDays(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
  const weekDays = (monday) => [0, 1, 2, 3, 4].map((n) => addDays(monday, n));
  const keyOf = (r) => `${r.period}:${r.start}`;

  // { period: "day" | "week", start: the day, or the week's Monday, score: 1-5 | null, worked, change, focus }
  function normalize(r = {}) {
    const period = r.period === "week" ? "week" : "day", n = Number(r.score);
    const day = String(r.start || "").slice(0, 10), start = !isDate(day) ? "" : period === "week" ? mondayOf(day) : day;
    const text = (v, max) => String(v || "").trim().slice(0, max);
    return { period, start, score: Number.isInteger(n) && n >= 1 && n <= 5 ? n : null,
      worked: text(r.worked, MAX_TEXT), change: text(r.change, MAX_TEXT), focus: text(r.focus, MAX_FOCUS),
      created_at: r.created_at || null, updated_at: r.updated_at || r.created_at || null };
  }

  // Weekend trades belong to Monday, like the check-in, so a day's plan and its review always match up.
  const tradesFor = (r, rows) => {
    const days = new Set(r.period === "week" ? weekDays(r.start) : [r.start]);
    return rows.filter((t) => days.has(R.dayOf(t.date)));
  };

  // The numbers a review starts from. `answers` looks up a trade's mindset answers, or is null.
  function numbers(trades, answers) {
    const s = S.summary(trades), said = answers ? trades.map(answers).filter((m) => m?.plan) : [];
    return { trades: trades.length, net: s.netPnl, wins: s.wins, losses: s.losses, winRate: s.wins + s.losses ? s.winRate : null,
      kept: said.filter((m) => m.plan === "yes").length, answered: said.length };
  }

  const tradedDays = (rows) => [...new Set(rows.map((t) => R.dayOf(t.date)))].sort();

  // Days and weeks reviewed in a row. Only ones you traded count, so a day off never breaks it, and
  // the current day or week doesn't break it until it's over. `reviews` is a Map by keyOf.
  function streaks(rows, reviews, today) {
    const now = R.dayOf(today), days = tradedDays(rows).filter((d) => d <= now);
    const run = (period, list, open) => {
      let n = 0;
      for (const start of list.reverse()) {
        if (reviews.has(keyOf({ period, start }))) n++;
        else if (start !== open) break;
      }
      return n;
    };
    return { days: run("day", [...days], now), weeks: run("week", [...new Set(days.map(mondayOf))], mondayOf(today)) };
  }

  // The review to offer now, or null: today once you've traded, then the whole week once the market shuts for it.
  function due(rows, reviews, today, shut) {
    const days = new Set(tradedDays(rows)), day = { period: "day", start: today }, week = { period: "week", start: mondayOf(today) };
    if (days.has(today) && !reviews.has(keyOf(day))) return day;
    if (shut && weekDays(week.start).some((d) => days.has(d)) && !reviews.has(keyOf(week))) return week;
    return null;
  }

  // What you said you'd focus on this week, from last week's review.
  const focusFor = (reviews, week) => reviews.get(keyOf({ period: "week", start: addDays(week, -7) }))?.focus || "";
  const newest = (reviews) => [...reviews.values()].sort((a, b) => b.start.localeCompare(a.start) || b.period.localeCompare(a.period));

  const api = { MAX_TEXT, MAX_FOCUS, normalize, keyOf, mondayOf, weekDays, addDays, tradesFor, numbers, streaks, due, focusFor, newest };
  if (node) module.exports = api;
  else root.Reviews = api;
})(typeof window !== "undefined" ? window : globalThis);
