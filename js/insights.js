// The three things at the top of Analytics: this week, what's working best and what's costing the most.
// No DOM, so it can be tested with Node.
// Pass trades through Stats.collapseCopies first: a trade copied to several accounts counts once.

(function (root) {
  "use strict";
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;

  const MIN_GROUP = 5;     // fewer trades than this and it could easily be luck
  const MAX_SHARE = 0.6;   // a group holding most of the trades says nothing about what to do more or less of
  const RECENT_DAYS = 30;
  const MIN_RECENT = 20;   // with fewer trades than this in the last 30 days, look at all of them
  const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const daysBack = (now, n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n); return d; };

  // Pass mindOf only for the person's own trades: plan answers are private.
  function groups(trades, { tz, mindOf = null } = {}) {
    const found = new Map();
    const add = (id, name, t, habit = false) => {
      if (!found.has(id)) found.set(id, { id, name, habit, trades: [] });
      found.get(id).trades.push(t);
    };
    for (const t of trades) {
      const setup = String(t.setup || "").trim();
      if (setup) add("setup:" + setup.toLowerCase(), setup, t);
      const session = S.sessionOf(t, tz);
      if (session) add("session:" + session, `${S.sessionName(session)} session`, t);
      const day = new Date(t.date + "T12:00:00").getDay();
      add("day:" + day, DAY_NAMES[day], t);
      add("symbol:" + S.groupOf(t), S.groupOf(t), t);
      if (mindOf?.(t)?.plan === "no") add("broke", "Breaking your plan", t, true);
    }
    const rows = S.byTradingDay(trades, tz);
    rows.forEach((r, i) => {
      const prev = rows[i - 1];
      if (prev && prev.day === r.day && S.outcome(prev.t) === "loss") add("afterloss", "Trading right after a loss", r.t, true);
    });
    return [...found.values()].map((g) => ({ ...g, net: S.summary(g.trades).netPnl }));
  }

  function report(trades, { tz, mindOf = null, now = new Date() } = {}) {
    const week = S.tradesInRange(trades, S.periodRange("week", now));
    const lastWeek = S.tradesInRange(trades, S.periodRange("week", daysBack(now, 7)));
    const since = S.tradesInRange(trades, { start: iso(daysBack(now, RECENT_DAYS - 1)), end: iso(now) });
    const recent = since.length >= MIN_RECENT;
    const pool = recent ? since : trades;
    const fair = groups(pool, { tz, mindOf }).filter((g) => g.trades.length >= MIN_GROUP && (g.habit || g.trades.length <= pool.length * MAX_SHARE));
    // A habit is only ever something to fix, never something to do more of.
    const best = fair.filter((g) => !g.habit && g.net > 0).sort((a, b) => b.net - a.net)[0] || null;
    const worst = fair.filter((g) => g.net < 0).sort((a, b) => a.net - b.net)[0] || null;
    return { week, lastWeek, best, worst, recent, days: RECENT_DAYS };
  }

  const api = { MIN_GROUP, MIN_RECENT, report };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Insights = api;
})(typeof window !== "undefined" ? window : globalThis);
