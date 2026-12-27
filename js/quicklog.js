// Reads a trade typed as one line, like "MNQ long 2, 21050 to 21080 stop 21040 orb".
// Plain rules, no AI. No DOM, so it can be tested with Node.
"use strict";

(function (root) {
  const SYMBOLS = [["MGC", /\b(?:mgc|micro gold)\b/], ["GC", /\b(?:gc|gold)\b/], ["MNQ", /\bmnq\b/], ["NQ", /\bnq\b/], ["MES", /\bmes\b/], ["ES", /\bes\b/]];
  const NUM = "(\\d+(?:\\.\\d+)?)";
  const PRICE_FROM = 500; // every instrument here trades above this, and nobody trades this many contracts

  // Returns { symbol, side, qty, entry, exit, stop, target, fees, entry_time, setup, missing, extra }.
  // `missing` lists what a trade still needs; `extra` is any text that wasn't understood.
  function parse(text, { symbol = "", setups = [] } = {}) {
    let s = ` ${String(text || "").toLowerCase()} `.replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/[–—]/g, "-").replace(/→|->/g, " to ");
    const out = { symbol, side: "", qty: 1, entry: null, exit: null, stop: null, target: null, fees: null, entry_time: "", setup: "" };
    // Finds something, takes it out of the line and hands it over.
    const take = (re, use) => { const m = s.match(re); if (!m) return false; s = s.replace(m[0], " ; "); use(m); return true; };

    // Your own setup names first: one could have a number or a word like "long" in it.
    for (const name of [...setups].filter(Boolean).sort((a, b) => b.length - a.length)) {
      const safe = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (take(new RegExp(`(?<![\\w])${safe}(?![\\w])`), () => { out.setup = name; })) break;
    }
    for (const [id, re] of SYMBOLS) if (take(re, () => { out.symbol = id; })) break;
    take(/\b(?:long|buy|bought)\b/, () => { out.side = "long"; }) || take(/\b(?:short|sell|sold)\b/, () => { out.side = "short"; });
    take(new RegExp(`\\b(?:stop loss|stop|sl)\\s*(?:at|:|=)?\\s*${NUM}`), (m) => { out.stop = +m[1]; });
    take(new RegExp(`\\b(?:take profit|target|tp)\\s*(?:at|:|=)?\\s*${NUM}`), (m) => { out.target = +m[1]; });
    take(new RegExp(`\\bfees?\\s*(?:of|:|=)?\\s*\\$?${NUM}`), (m) => { out.fees = +m[1]; });
    take(/(?:\bat\s*)?\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/, (m) => {
      const h = m[3] ? (+m[1] % 12) + (m[3] === "pm" ? 12 : 0) : +m[1];
      if (h < 24 && +m[2] < 60) out.entry_time = `${String(h).padStart(2, "0")}:${m[2]}`;
    });
    take(new RegExp(`\\b(?:x\\s*(\\d{1,3})|(\\d{1,3})\\s*(?:x|contracts?|cons?|micros?|minis?|lots?))\\b`), (m) => { out.qty = +(m[1] || m[2]); }) ||
      take(/(?<![\d.+-])\b(\d{1,3})\b(?![\d.])(?!\s*(?:pts?|points?)\b)/, (m) => {
        // "21050 to 80" is a price written short, not a number of contracts.
        if (/(?:\bto|-)\s*$/.test(s.slice(0, m.index))) { s = s.slice(0, m.index) + `~${m[1]}` + s.slice(m.index + m[0].length); return; }
        out.qty = +m[1];
      });

    // What's left in numbers is the entry, then the exit. "+30" or "-12 pts" is an exit in points.
    s = s.replace(/ ; ~/g, " ~");
    let points = null;
    take(new RegExp(`([+-])\\s*${NUM}\\s*(?:pts?|points?)\\b|(?<=\\s)([+-])${NUM}(?![\\d.])`), (m) => {
      const n = +(m[2] || m[4]);
      if (n < PRICE_FROM) points = (m[1] || m[3]) === "-" ? -n : n;
    });
    take(new RegExp(`${NUM}\\s*(?:to|-)?\\s*~?${NUM}?`), (m) => {
      if (+m[1] < PRICE_FROM) return;
      out.entry = +m[1];
      if (!m[2]) return;
      const whole = m[1].split(".")[0], short = m[2].split(".")[0];
      out.exit = +m[2] >= PRICE_FROM ? +m[2] : short.length < whole.length ? +(whole.slice(0, whole.length - short.length) + m[2]) : null;
    });
    if (out.exit === null) take(new RegExp(`\\b(?:out|exit|closed)\\s*(?:at)?\\s*${NUM}`), (m) => { if (+m[1] >= PRICE_FROM) out.exit = +m[1]; });
    if (out.entry !== null && out.exit === null && points !== null) out.exit = Math.round((out.entry + points * (out.side === "short" ? -1 : 1)) * 100) / 100;

    out.missing = [["symbol", "the instrument"], ["side", "long or short"], ["entry", "your entry"], ["exit", "your exit"]].filter(([k]) => !out[k]).map(([, say]) => say);
    out.extra = s.replace(/\b(?:at|to|from|on|in|out|and|with|the|entry|exit|closed|filled|setup|i|a)\b/g, " ").replace(/[^a-z0-9.$%'+ ]/g, " ").replace(/(?<!\d)\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();
    return out;
  }

  const api = { parse };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.QuickLog = api;
})(typeof window !== "undefined" ? window : globalThis);
