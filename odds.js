// Pass odds: plays a prop account forward thousands of times and counts how often it reaches the target
// before the drawdown. Pure functions, no DOM, no network. It runs in the browser, so it costs nothing.
"use strict";

(function (root) {
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;

  // Fewer trades than this and your own history says more about luck than about you.
  const MIN_TRADES = 20, MIN_DAYS = 10;
  const RUNS = 4000;

  // Seeded, so the same numbers always give the same odds instead of flickering on every redraw.
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A trader's past trading days as lists of trade results, each day in the order it was traded.
  // The same trade copied to several accounts counts once, at the average of its copies: the odds are for one account.
  function historyDays(trades, tz) {
    const days = new Map();
    const rows = S.collapseCopies(trades).map((t) => ({ pnl: S.tradePnl(t) / (t.copies || 1), day: S.tradingDay(t, tz), time: t.entry_time || "", t }));
    const order = new Map(S.sortByDate(rows.map((r) => r.t)).map((t, i) => [t, i]));
    // Evening trades belong to the next trading day, so calendar date comes before clock time.
    rows.sort((a, b) => a.day.localeCompare(b.day) || a.t.date.localeCompare(b.t.date) || (a.time && b.time ? a.time.localeCompare(b.time) : 0) || order.get(a.t) - order.get(b.t));
    for (const r of rows) { if (!days.has(r.day)) days.set(r.day, []); days.get(r.day).push(r.pnl); }
    return [...days.values()];
  }

  // Averages in the same terms the form asks for.
  function describe(days) {
    const all = days.flat(), wins = all.filter((x) => x > 0), losses = all.filter((x) => x < 0);
    const avg = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
    return {
      trades: all.length, days: days.length, enough: all.length >= MIN_TRADES && days.length >= MIN_DAYS,
      winRate: wins.length + losses.length ? (wins.length / (wins.length + losses.length)) * 100 : 0,
      avgWin: avg(wins), avgLoss: -avg(losses), perDay: days.length ? all.length / days.length : 0, edge: avg(all),
    };
  }

  // Two ways to make up a trading day. Each returns a function that fills `out` and returns how many trades it holds.
  // Whole past days are replayed, so good and bad days keep their shape (stopping early, trading more after a loss).
  const fromHistory = (days, scale = 1) => (rand, out) => {
    const d = days[(rand() * days.length) | 0];
    for (let i = 0; i < d.length; i++) out[i] = d[i] * scale;
    return d.length;
  };
  // Typed numbers: every win and loss lands between half and one and a half times its average.
  const fromNumbers = ({ winRate, avgWin, avgLoss, perDay }, scale = 1) => (rand, out) => {
    const n = Math.floor(perDay) + (rand() < perDay % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) out[i] = (rand() * 100 < winRate ? avgWin : -avgLoss) * (0.5 + rand()) * scale;
    return n;
  };

  // rules: the account's own fields { size, max_dd, dd_type, dd_locks, lock_buffer, daily_loss, profit_target }, plus
  //   daily_fails (hitting the daily limit ends the account, not just the day) and
  //   consistency (best day can't be more than this % of total profit; profit keeps counting until it fits).
  // start: { net, balance, floor, bestDay } to carry on from where an account stands, or nothing for a fresh one.
  function simulate({ rules, day, start, horizon = 40, runs = RUNS, seed = 7, bands = false }) {
    const size = Number(rules.size), dd = Number(rules.max_dd), target = Number(rules.profit_target);
    const daily = Number(rules.daily_loss) > 0 ? Number(rules.daily_loss) : Infinity;
    const share = Number(rules.consistency) > 0 ? Number(rules.consistency) / 100 : Infinity;
    const type = rules.dd_type || "eod";
    const cap = type !== "static" && rules.dd_locks !== false ? size + (Number(rules.lock_buffer) || 0) : Infinity;
    const net0 = start?.net ?? 0, bal0 = start?.balance ?? size, best0 = start?.bestDay ?? 0;
    // The next trading day starts here, so an end-of-day drawdown has already caught up with today's close.
    const peak0 = Math.max(start?.floor != null ? start.floor + dd : size, bal0);
    const rand = rng(seed), out = [], passDays = [];
    const paths = bands ? Array.from({ length: horizon + 1 }, () => new Float64Array(runs)) : null;
    let passed = 0, blown = 0;

    for (let r = 0; r < runs; r++) {
      let net = net0, peak = peak0, best = best0, done = 0;
      const floorAt = () => Math.min((type === "static" ? size : peak) - dd, cap);
      let floor = floorAt();
      if (paths) paths[0][r] = bal0;
      for (let d = 1; d <= horizon; d++) {
        if (!done) {
          const n = day(rand, out);
          let today = 0;
          for (let i = 0; i < n && !done; i++) {
            let x = out[i], stop = false;
            // The platform closes you out at the limit, so the day can't lose more than that.
            if (today + x <= -daily) { x = -daily - today; stop = true; }
            today += x; net += x;
            const balance = bal0 + net - net0;
            if (type === "intraday" && balance > peak) { peak = balance; floor = floorAt(); }
            if (balance <= floor || (stop && rules.daily_fails)) done = -1;
            else if (net >= target && Math.max(best, today) <= net * share + 1e-9) done = 1;
            if (stop) break;
          }
          best = Math.max(best, today);
          if (!done && type === "eod" && bal0 + net - net0 > peak) { peak = bal0 + net - net0; floor = floorAt(); }
          if (done === 1) { passed++; passDays.push(d); } else if (done === -1) blown++;
        }
        if (paths) paths[d][r] = bal0 + net - net0; // a finished run stays where it ended
      }
    }

    passDays.sort((a, b) => a - b);
    const res = { runs, passed: passed / runs, blown: blown / runs, open: (runs - passed - blown) / runs, passCount: passed,
      daysToPass: passDays.length ? passDays[passDays.length >> 1] : null };
    if (paths) res.bands = paths.map((p) => { p.sort(); return { low: p[Math.floor(runs * 0.1)], mid: p[runs >> 1], high: p[Math.ceil(runs * 0.9) - 1] }; });
    return res;
  }

  // How far the odds could be off because the history is short: pretend the past had gone differently by
  // redrawing it many times, and see where the middle 80% of the answers land.
  function range(days, opts) {
    const rand = rng(11), got = [];
    for (let k = 0; k < 60; k++) {
      const again = days.map(() => days[(rand() * days.length) | 0]);
      got.push(simulate({ ...opts, day: fromHistory(again), runs: 250, seed: 100 + k, bands: false }).passed);
    }
    got.sort((a, b) => a - b);
    return { low: got[6], high: got[53] };
  }

  // What's wrong with the inputs, in words, or null.
  function problem({ rules, numbers, horizon }) {
    if (!(rules.size > 0)) return "Add the starting balance.";
    if (!(rules.profit_target > 0)) return "Add a profit target to see your odds.";
    if (!(rules.max_dd > 0)) return "Add the max drawdown to see your odds.";
    if (rules.daily_loss < 0) return "The daily loss limit can't be negative.";
    if (rules.consistency < 0 || rules.consistency > 100) return "The consistency rule is a percentage, from 1 to 100.";
    if (!(horizon >= 1 && horizon <= 250)) return "Trading days should be between 1 and 250.";
    if (numbers) {
      if (!(numbers.winRate >= 0 && numbers.winRate <= 100)) return "Win rate should be between 0 and 100.";
      if (!(numbers.avgWin > 0)) return "Add your average win.";
      if (!(numbers.avgLoss > 0)) return "Add your average loss.";
      if (!(numbers.perDay > 0 && numbers.perDay <= 50)) return "Trades a day should be above 0, up to 50.";
    }
    return null;
  }

  // Never 0% or 100%: these are tries on a computer, not a promise.
  const percent = (p) => (p < 0.01 ? "<1%" : p > 0.99 ? ">99%" : Math.round(p * 100) + "%");

  const Odds = { MIN_TRADES, MIN_DAYS, RUNS, historyDays, describe, fromHistory, fromNumbers, simulate, range, problem, percent };
  if (typeof module !== "undefined" && module.exports) module.exports = Odds;
  else root.Odds = Odds;
})(typeof window !== "undefined" ? window : globalThis);
