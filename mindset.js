// Mindset maths: what breaking the plan costs, how the next trade goes after a loss or a win,
// and revenge trades. No DOM, no storage, so it can be tested with Node.
// Pass trades through Stats.collapseCopies first: a trade copied to several accounts counts once.

(function (root) {
  "use strict";
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;

  // What went wrong on a trade that didn't follow the plan.
  const BREAKS = [
    { id: "chased", name: "Chased it" },
    { id: "nosetup", name: "No setup" },
    { id: "size", name: "Too much size" },
    { id: "stop", name: "Moved my stop" },
    { id: "early", name: "Got out early" },
    { id: "revenge", name: "Revenge" },
  ];
  const BREAK_IDS = BREAKS.map((b) => b.id);
  const breakName = (id) => BREAKS.find((b) => b.id === id)?.name || "";
  const REVENGE_MINUTES = 15;

  const rating = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };

  // { plan: "yes" | "no" | null, broke: [ids], focus: 1-5 | null, confidence: 1-5 | null }
  function normalize(rec = {}) {
    const plan = rec.plan === "yes" || rec.plan === "no" ? rec.plan : null;
    const broke = Array.isArray(rec.broke) ? rec.broke : String(rec.broke || "").split(/[ ,]+/);
    return { plan, broke: plan === "no" ? BREAK_IDS.filter((id) => broke.includes(id)) : [], focus: rating(rec.focus), confidence: rating(rec.confidence) };
  }
  const isEmpty = (m) => !m || (!m.plan && !m.focus && !m.confidence);

  // Looks up a trade's answers. A copied trade uses the answers from any of its copies.
  function lookup(byId, trades) {
    const byGroup = new Map();
    for (const t of trades) if (t.copy_group && byId.has(t.id) && !byGroup.has(t.copy_group)) byGroup.set(t.copy_group, byId.get(t.id));
    return (t) => byId.get(t.id) || (t.copy_group && byGroup.get(t.copy_group)) || null;
  }

  function group(trades) {
    const s = S.summary(trades);
    return { trades: s.totalTrades, decided: s.wins + s.losses, winRate: s.winRate, net: s.netPnl, avg: s.avgPnl };
  }

  // Each trade paired with the one before it on the same trading day (null for the first of the day).
  function withPrevious(trades, tz) {
    const rows = S.byTradingDay(trades, tz);
    return rows.map((r, i) => ({ ...r, prev: i && rows[i - 1].day === r.day ? rows[i - 1] : null }));
  }

  // When a trade closed. Without an exit time, its entry time: that only ever makes a gap look
  // longer than it was, so nothing gets called revenge that wasn't quick.
  function closedAt(row, tz) {
    if (row.ms === null) return null;
    const out = S.nyClock(row.t.date, row.t.exit_time, tz)?.ms;
    if (out === undefined) return row.ms;
    return out < row.ms ? out + 86400000 : out; // held past midnight
  }

  function report(trades, mindOf, tz) {
    const answered = trades.map((t) => ({ t, m: mindOf(t) })).filter((x) => !isEmpty(x.m));
    const pick = (fn) => group(answered.filter((x) => fn(x.m)).map((x) => x.t));
    const band = (key) => [
      { name: "Low (1-2)", ...pick((m) => m[key] !== null && m[key] <= 2) },
      { name: "Okay (3)", ...pick((m) => m[key] === 3) },
      { name: "High (4-5)", ...pick((m) => m[key] >= 4) },
    ];

    const rows = withPrevious(trades, tz);
    const after = (result) => group(rows.filter((r) => r.prev && S.outcome(r.prev.t) === result).map((r) => r.t));
    const revenge = rows.filter(({ t, ms, prev }) => {
      if (mindOf(t)?.broke.includes("revenge")) return true;
      if (!prev || ms === null || S.outcome(prev.t) !== "loss") return false;
      const closed = closedAt(prev, tz);
      return closed !== null && ms >= closed && ms - closed <= REVENGE_MINUTES * 60000;
    }).map((r) => r.t);

    return {
      answered: answered.length,
      followed: pick((m) => m.plan === "yes"),
      broke: pick((m) => m.plan === "no"),
      breaks: BREAKS.map((b) => ({ id: b.id, name: b.name, ...pick((m) => m.broke.includes(b.id)) }))
        .filter((b) => b.trades).sort((a, b) => a.net - b.net),
      focus: band("focus"),
      confidence: band("confidence"),
      first: group(rows.filter((r) => !r.prev).map((r) => r.t)),
      afterWin: after("win"),
      afterLoss: after("loss"),
      revenge: group(revenge),
      untimed: rows.filter((r) => r.ms === null).length,
    };
  }

  const api = { BREAKS, breakName, REVENGE_MINUTES, normalize, isEmpty, lookup, report };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Mindset = api;
})(typeof window !== "undefined" ? window : globalThis);
