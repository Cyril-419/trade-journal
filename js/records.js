// Personal bests, one-day results and the session clock. No DOM and no storage, so it can be tested with Node.
// Pass trades through Stats.collapseCopies first: a trade copied to several accounts counts once.
"use strict";

(function (root) {
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;
  const NY = "America/New_York", DAY = 86400000;
  const net = (trades) => S.round2(trades.reduce((a, t) => a + S.tradePnl(t), 0));
  const addDays = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);

  // Trades in the order they were taken, grouped by a key made from the date. Oldest first.
  function groupBy(trades, keyOf) {
    const groups = new Map();
    const ordered = [...trades].sort((a, b) => a.date.localeCompare(b.date)
      || (a.entry_time && b.entry_time ? a.entry_time.localeCompare(b.entry_time) : 0)
      || String(a.created_at || "").localeCompare(String(b.created_at || "")));
    for (const t of ordered) {
      const key = keyOf(t.date);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    return [...groups].map(([start, list]) => ({ start, trades: list, net: net(list) }));
  }
  // Days are the date on the trade, the same as the calendar.
  const days = (trades) => groupBy(trades, (d) => d);
  // Weeks start on Monday, the same as the calendar.
  const mondayOf = (date) => addDays(date, -((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7));
  const weeks = (trades) => groupBy(trades, mondayOf);

  // The longest unbroken run of green. Break even neither adds to a run nor ends it, as with Stats.streak.
  function longestRun(items, signOf) {
    let run = [], best = [];
    for (const x of items) {
      const sign = signOf(x);
      if (sign < 0) run = [];
      else if (sign > 0) { run.push(x); if (run.length > best.length) best = [...run]; }
    }
    return best;
  }

  const top = (list, valueOf) => list.reduce((best, x) => (valueOf(x) > 0 && (!best || valueOf(x) > valueOf(best)) ? x : best), null);

  // Personal bests. Anything that hasn't happened yet is null (or an empty run).
  function bests(trades) {
    const byDay = days(trades), inOrder = byDay.flatMap((d) => d.trades);
    const kind = (t) => ({ win: 1, loss: -1 }[S.outcome(t)] || 0);
    return {
      trade: top(inOrder, S.tradePnl),
      r: top(inOrder, (t) => S.rMultiple(t) ?? 0),
      day: top(byDay, (d) => d.net),
      week: top(weeks(trades), (w) => w.net),
      wins: longestRun(inOrder, kind),
      greenDays: longestRun(byDay, (d) => d.net),
    };
  }

  // The win rate at which these average wins and losses cancel out, in percent. null until there is one of each.
  function breakEvenRate({ avgWin, avgLoss }) {
    const loss = Math.abs(avgLoss);
    return avgWin > 0 && loss > 0 ? loss / (avgWin + loss) * 100 : null;
  }

  // How far below its highest point the running P&L was after each trade: 0, or a negative amount.
  function belowHigh(trades) {
    let high = 0;
    return S.equityCurve(trades).map((p) => { high = Math.max(high, p.balance); return S.round2(p.balance - high); });
  }

  // ---- Session clock ----------------------------------------------------------
  // CME futures: open from Sunday 18:00 to Friday 17:00 New York, with a break from 17:00 to 18:00 each day.
  // Holidays aren't known here.
  const at = (date, time) => S.nyClock(date, time, NY).ms;
  function sessionClock(now = Date.now()) {
    const day = S.tradingToday(now); // from 17:00 on Friday through the weekend this can be Friday or Monday
    const from = (x) => at(x.id === "asia" ? addDays(day, -1) : day, x.from);
    const sessions = S.SESSIONS.map((x) => ({ id: x.id, name: x.name, from: from(x), to: at(day, x.id === "nypm" ? "17:00" : x.to) }));
    for (const x of sessions) x.done = Math.max(0, Math.min(1, (now - x.from) / (x.to - x.from)));
    const live = sessions.find((x) => now >= x.from && now < x.to);
    if (live) return { state: "open", id: live.id, until: live.to, sessions };
    if (now < sessions[0].from) return { state: "closed", id: null, until: sessions[0].from, sessions };
    const friday = new Date(day + "T00:00:00Z").getUTCDay() === 5;
    return { state: friday ? "closed" : "break", id: null, until: at(friday ? addDays(day, 2) : day, "18:00"), sessions };
  }

  const Records = { days, weeks, bests, breakEvenRate, belowHigh, sessionClock };
  if (typeof module !== "undefined" && module.exports) module.exports = Records;
  else root.Records = Records;
})(typeof window !== "undefined" ? window : globalThis);
