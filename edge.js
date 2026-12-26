// The edge score: one number out of 100 from win rate, profit factor, average R and how often the
// plan was followed, and which of them costs the most points. No DOM, so it can be tested with Node.
// Pass trades through Stats.collapseCopies first: a trade copied to several accounts counts once.

(function (root) {
  "use strict";
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;

  // Points run in a straight line from `zero` (none) to `full` (all of them).
  // Break even is worth nothing on profit factor and average R, because break even isn't an edge.
  // The weights add up to 100, and still land on whole numbers when average R or the plan sits out.
  const PARTS = [
    { id: "win", name: "Win rate", weight: 20, zero: 30, full: 60 },
    { id: "pf", name: "Profit factor", weight: 30, zero: 1, full: 2 },
    { id: "r", name: "Average R", weight: 25, zero: 0, full: 0.5 },
    { id: "plan", name: "Plan followed", weight: 25, zero: 50, full: 100 },
  ];
  const MIN_TRADES = 20;      // wins and losses needed before there's a score at all
  const SETTLED_TRADES = 50;  // before this the score is called an early read
  const MIN_PART = 10;        // trades with a stop (average R) or a plan answer (plan) before that part counts
  const DRAG_POINTS = 5;      // losing less than this isn't worth pointing at

  // Pass mindOf only for the person's own trades: plan answers are private, so anyone else's
  // score has to be worked out without them. Leaving it out drops the plan part completely.
  function report(trades, mindOf = null) {
    const s = S.summary(trades);
    const decided = s.wins + s.losses;
    const answers = mindOf ? trades.map((t) => mindOf(t)?.plan).filter(Boolean) : [];
    const followed = answers.filter((p) => p === "yes").length;
    const measured = {
      win: { value: decided ? s.winRate : null, count: decided, needs: 0 },
      pf: { value: decided ? s.profitFactor : null, count: decided, needs: 0 },
      r: { value: s.avgR, count: trades.filter((t) => S.rMultiple(t) !== null).length, needs: MIN_PART },
      plan: { value: answers.length ? S.round2(followed / answers.length * 100) : null, count: answers.length, needs: MIN_PART },
    };
    const early = decided < MIN_TRADES;
    const parts = PARTS.filter((p) => p.id !== "plan" || mindOf).map((p) => ({ ...p, ...measured[p.id], counted: measured[p.id].count >= measured[p.id].needs }));
    const counted = parts.filter((p) => p.counted);
    const total = counted.reduce((a, p) => a + p.weight, 0);
    for (const p of parts) {
      p.max = p.counted ? Math.round(p.weight / total * 100) : 0;
      const reach = p.value === null ? 0 : Math.min(1, Math.max(0, (p.value - p.zero) / (p.full - p.zero)));
      p.points = early || !p.counted ? null : Math.round(p.max * reach);
    }
    // The score is the sum of the points on show, so the parts always add up to it.
    const score = early ? null : counted.reduce((a, p) => a + p.points, 0);
    const worst = early ? null : [...counted].sort((a, b) => (b.max - b.points) - (a.max - a.points))[0];
    return {
      score, early, decided, toGo: Math.max(0, MIN_TRADES - decided), settled: decided >= SETTLED_TRADES, parts,
      drag: worst && worst.max - worst.points >= DRAG_POINTS ? worst : null,
      label: early ? "Too early to score" : s.netPnl <= 0 || score < 40 ? "No clear edge yet" : score < 60 ? "An edge is forming" : score < 80 ? "Solid edge" : "Strong edge",
      avgWin: s.avgWin, avgLoss: s.avgLoss, followed,
    };
  }

  const api = { PARTS, MIN_TRADES, SETTLED_TRADES, MIN_PART, report };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Edge = api;
})(typeof window !== "undefined" ? window : globalThis);
