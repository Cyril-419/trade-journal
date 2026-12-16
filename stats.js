// Pure calculation functions for futures trades: no DOM, no storage, no network.
// Kept separate from app.js so they can be unit tested with Node.

(function (root) {
  "use strict";

  const round2 = (n) => Math.round(n * 100) / 100;

  // ---- Instruments --------------------------------------------------------
  // pointValue = dollars per 1.00 point move per contract. tick = minimum price move.
  const INSTRUMENTS = {
    NQ:  { name: "E-mini Nasdaq-100",  short: "NQ",  pointValue: 20,  tick: 0.25, micro: false },
    MNQ: { name: "Micro Nasdaq-100",   short: "MNQ", pointValue: 2,   tick: 0.25, micro: true },
    ES:  { name: "E-mini S&P 500",     short: "ES",  pointValue: 50,  tick: 0.25, micro: false },
    MES: { name: "Micro S&P 500",      short: "MES", pointValue: 5,   tick: 0.25, micro: true },
    GC:  { name: "Gold",               short: "GC",  pointValue: 100, tick: 0.1,  micro: false },
    MGC: { name: "Micro Gold",         short: "MGC", pointValue: 10,  tick: 0.1,  micro: true },
  };
  const ALIASES = { GOLD: "GC", "MICRO GOLD": "MGC", MICROGOLD: "MGC", MGOLD: "MGC" };

  // Accepts platform spellings: "NQZ6", "MNQH26", "/ESH6", "ES 03-26", "NQ MAR26", "CON.F.US.MNQ.H26".
  function canonicalSymbol(s) {
    let up = String(s || "").trim().toUpperCase();
    if (ALIASES[up]) return ALIASES[up];
    up = up.replace(/^\//, "");
    const roots = "MNQ|NQ|MES|ES|MGC|GC";
    const m =
      up.match(new RegExp(`^(${roots})(?:[FGHJKMNQUVXZ]\\d{1,4})?$`)) ||
      up.match(new RegExp(`^(${roots})\\s+(?:\\d{2}-\\d{2}|[A-Z]{3}\\d{2,4})$`)) ||
      up.match(new RegExp(`(?:^|\\.)(${roots})\\.[FGHJKMNQUVXZ]\\d{1,4}$`));
    return m ? m[1] : up;
  }

  // Unknown symbols fall back to 1, so a plain price-difference journal still works.
  const pointValue = (symbol) => (INSTRUMENTS[canonicalSymbol(symbol)] || {}).pointValue || 1;
  const tickSize = (symbol) => (INSTRUMENTS[canonicalSymbol(symbol)] || {}).tick || 0.01;

  // ---- One trade ------------------------------------------------------------
  const dir = (t) => (t.side === "short" ? -1 : 1);

  // Points captured per contract (positive = in your favour).
  function tradePoints(t) {
    return round2((Number(t.exit) - Number(t.entry)) * dir(t));
  }

  function tradeTicks(t) {
    return Math.round(tradePoints(t) / tickSize(t.symbol));
  }

  // Dollar P&L after fees.
  function tradePnl(t) {
    return round2(tradePoints(t) * Number(t.qty) * pointValue(t.symbol) - Number(t.fees || 0));
  }

  // Dollars at risk between entry and stop, or null without a usable stop.
  function plannedRisk(t) {
    const stop = Number(t.stop);
    if (!(stop > 0)) return null;
    const pts = (Number(t.entry) - stop) * dir(t);
    return pts > 0 ? round2(pts * Number(t.qty) * pointValue(t.symbol)) : null;
  }

  function plannedReward(t) {
    const target = Number(t.target);
    if (!(target > 0)) return null;
    const pts = (target - Number(t.entry)) * dir(t);
    return pts > 0 ? round2(pts * Number(t.qty) * pointValue(t.symbol)) : null;
  }

  // Result in R (multiples of the risk you planned). null when there's no valid stop.
  function rMultiple(t) {
    const risk = plannedRisk(t);
    return risk ? round2(tradePnl(t) / risk) : null;
  }

  // Warnings (not errors) about where the stop and target sit.
  function levelWarnings(t) {
    const out = [];
    const e = Number(t.entry), s = Number(t.stop), tp = Number(t.target);
    const long = t.side !== "short";
    if (s > 0 && (long ? s >= e : s <= e)) out.push(`Stop should be ${long ? "below" : "above"} entry for a ${long ? "long" : "short"}`);
    if (tp > 0 && (long ? tp <= e : tp >= e)) out.push(`Target should be ${long ? "above" : "below"} entry for a ${long ? "long" : "short"}`);
    return out;
  }

  function outcome(t) {
    const p = tradePnl(t);
    return p > 0 ? "win" : p < 0 ? "loss" : "be";
  }

  function sortByDate(trades) {
    // Stable on created time so same-day trades keep their entry order.
    return [...trades].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.created_at || "").localeCompare(String(b.created_at || "")));
  }

  // ---- Many trades ----------------------------------------------------------
  function summary(trades) {
    const pnls = trades.map(tradePnl);
    const wins = pnls.filter((p) => p > 0);
    const losses = pnls.filter((p) => p < 0);
    const sum = (arr) => arr.reduce((a, b) => a + b, 0);
    const grossWin = sum(wins);
    const grossLoss = Math.abs(sum(losses));
    const decided = wins.length + losses.length; // breakeven trades don't count toward win rate
    const rs = trades.map(rMultiple).filter((r) => r !== null);

    return {
      totalTrades: trades.length,
      wins: wins.length,
      losses: losses.length,
      winRate: decided ? round2((wins.length / decided) * 100) : 0,
      netPnl: round2(sum(pnls)),
      avgPnl: trades.length ? round2(sum(pnls) / trades.length) : 0,
      avgWin: wins.length ? round2(grossWin / wins.length) : 0,
      avgLoss: losses.length ? round2(-grossLoss / losses.length) : 0,
      // Profit factor = gross profit / gross loss. Above 1 means the strategy makes money.
      profitFactor: grossLoss ? round2(grossWin / grossLoss) : (grossWin ? Infinity : 0),
      best: pnls.length ? Math.max(...pnls) : 0,
      worst: pnls.length ? Math.min(...pnls) : 0,
      maxDrawdown: maxDrawdown(trades),
      contracts: sum(trades.map((t) => Number(t.qty) || 0)),
      fees: round2(sum(trades.map((t) => Number(t.fees) || 0))),
      avgR: rs.length ? round2(sum(rs) / rs.length) : null,
    };
  }

  // Running account balance after each trade, in date order.
  function equityCurve(trades, startingBalance = 0) {
    let balance = Number(startingBalance) || 0;
    return sortByDate(trades).map((t) => {
      balance = round2(balance + tradePnl(t));
      return { date: t.date, balance };
    });
  }

  // Largest drop from a peak balance, as a positive dollar amount.
  function maxDrawdown(trades) {
    let peak = 0, balance = 0, worst = 0;
    for (const t of sortByDate(trades)) {
      balance += tradePnl(t);
      peak = Math.max(peak, balance);
      worst = Math.max(worst, peak - balance);
    }
    return round2(worst);
  }

  // Sum P&L by any key, e.g. symbol or setup. Returns [[key, pnl], ...] sorted high to low.
  function groupPnl(trades, keyFn) {
    const totals = new Map();
    for (const t of trades) {
      const key = keyFn(t) || "(none)";
      totals.set(key, round2((totals.get(key) || 0) + tradePnl(t)));
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }

  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function pnlByWeekday(trades) {
    const totals = WEEKDAYS.map(() => 0);
    for (const t of trades) {
      const day = new Date(t.date + "T12:00:00").getDay(); // noon avoids timezone edge cases
      totals[day] = round2(totals[day] + tradePnl(t));
    }
    return WEEKDAYS.map((d, i) => [d, totals[i]]);
  }

  // { "2026-11-16": { pnl: 120.5, count: 3 }, ... }
  function dailyPnl(trades) {
    const days = {};
    for (const t of trades) {
      const d = (days[t.date] ||= { pnl: 0, count: 0 });
      d.pnl = round2(d.pnl + tradePnl(t));
      d.count += 1;
    }
    return days;
  }

  // ---- Periods (for the P&L card) ------------------------------------------
  const ymd = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // Inclusive YYYY-MM-DD range for "day" | "week" (Mon–Sun) | "month" | "year", in local time.
  function periodRange(period, now = new Date()) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let start, end;
    if (period === "day") { start = end = d; }
    else if (period === "week") {
      start = new Date(d); start.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      end = new Date(start); end.setDate(start.getDate() + 6);
    } else if (period === "month") {
      start = new Date(d.getFullYear(), d.getMonth(), 1);
      end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    } else if (period === "year") {
      start = new Date(d.getFullYear(), 0, 1);
      end = new Date(d.getFullYear(), 11, 31);
    } else throw new Error("Unknown period: " + period);
    return { start: ymd(start), end: ymd(end) };
  }

  function tradesInRange(trades, range) {
    return trades.filter((t) => t.date >= range.start && t.date <= range.end);
  }

  // Everything the share card needs for one person and one period.
  function periodStats(trades, period, now = new Date()) {
    const range = periodRange(period, now);
    const inRange = sortByDate(tradesInRange(trades, range));
    const s = summary(inRange);
    let run = 0;
    const curve = [0, ...inRange.map((t) => (run = round2(run + tradePnl(t))))];
    const days = Object.values(dailyPnl(inRange));
    return {
      period, range, ...s, curve,
      greenDays: days.filter((x) => x.pnl > 0).length,
      tradingDays: days.length,
    };
  }

  // ---- Copy trading ---------------------------------------------------------
  // The same trade taken on several accounts (by hand or a trade copier) shares a copy_group.
  // For win rate and trade counts it should count once; dollars still add up across accounts.
  // Copies merge only while they match (same instrument, side, date, prices).
  function collapseCopies(trades) {
    const out = [], groups = new Map();
    for (const t of trades) {
      if (!t.copy_group) { out.push(t); continue; }
      const key = [t.copy_group, t.user_id, t.symbol, t.side, t.date, t.entry, t.exit].join("|");
      const g = groups.get(key);
      if (!g) { const m = { ...t, copies: 1, accounts: [t.account_id] }; groups.set(key, m); out.push(m); continue; }
      g.qty += Number(t.qty); g.fees = round2(Number(g.fees) + Number(t.fees || 0));
      g.copies += 1; g.accounts.push(t.account_id);
      if (g.stop !== t.stop) g.stop = null; // risk per copy may differ; R needs one stop
    }
    return out;
  }

  // ---- Prop accounts --------------------------------------------------------
  // account: { size, daily_loss, max_dd, dd_type: "eod" | "intraday" | "static", dd_locks, profit_target }
  // Returns where the account stands against its rules, from closed trades only.
  function accountStatus(account, trades, today) {
    const size = Number(account.size) || 0;
    const mine = sortByDate(trades.filter((t) => t.account_id === account.id));
    let balance = size, intradayPeak = size;
    const eod = new Map(); // date -> balance at end of that day
    for (const t of mine) {
      balance = round2(balance + tradePnl(t));
      intradayPeak = Math.max(intradayPeak, balance);
      eod.set(t.date, balance);
    }
    // Trailing end-of-day only moves up when a day closes, so today's open gains don't count yet.
    let eodPeak = size;
    for (const [d, b] of eod) if (d < today) eodPeak = Math.max(eodPeak, b);

    const dd = Number(account.max_dd) > 0 ? Number(account.max_dd) : null;
    let floor = null;
    if (dd !== null) {
      const type = account.dd_type || "eod";
      const peak = type === "static" ? size : type === "intraday" ? intradayPeak : eodPeak;
      floor = round2(peak - dd);
      // Most firms stop trailing once the floor reaches the starting balance (+ a small buffer, often $100).
      if (type !== "static" && account.dd_locks !== false) floor = Math.min(floor, size + (Number(account.lock_buffer) || 0));
    }
    const todayPnl = round2(mine.filter((t) => t.date === today).reduce((a, t) => a + tradePnl(t), 0));
    const daily = Number(account.daily_loss) > 0 ? Number(account.daily_loss) : null;
    const net = round2(balance - size);
    const target = Number(account.profit_target) > 0 ? Number(account.profit_target) : null;

    const ddRoom = floor === null ? null : round2(balance - floor);
    const dailyRoom = daily === null ? null : round2(daily + todayPnl);
    const breached = (ddRoom !== null && ddRoom <= 0) || (dailyRoom !== null && dailyRoom <= 0);
    const tight = (ddRoom !== null && ddRoom < dd * 0.25) || (dailyRoom !== null && dailyRoom < daily * 0.25);
    return {
      balance, net, todayPnl, trades: mine.length,
      floor, ddRoom, ddUsedPct: dd ? Math.max(0, Math.min(100, round2(((dd - ddRoom) / dd) * 100))) : null,
      dailyRoom, dailyUsedPct: daily ? Math.max(0, Math.min(100, round2((-Math.min(0, todayPnl) / daily) * 100))) : null,
      target, targetPct: target ? Math.max(0, Math.min(100, round2((net / target) * 100))) : null,
      level: breached ? "breached" : tight ? "tight" : "ok",
    };
  }

  // ---- CSV -----------------------------------------------------------------
  const CSV_FIELDS = ["date", "entry_time", "exit_time", "symbol", "side", "qty", "entry", "exit", "stop", "target", "fees", "setup", "notes"];

  function csvEscape(value) {
    let s = String(value ?? "");
    // Guard against CSV formula injection when the file is opened in Excel.
    if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCsv(trades) {
    const header = [...CSV_FIELDS, "pnl"].join(",");
    const rows = sortByDate(trades).map((t) =>
      [...CSV_FIELDS.map((f) => csvEscape(t[f] ?? "")), tradePnl(t)].join(","));
    return [header, ...rows].join("\n");
  }

  // Minimal CSV parser that handles quoted fields with commas, quotes and newlines.
  function parseCsvRows(text) {
    const rows = [];
    let row = [], field = "", inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') inQuotes = false;
        else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
  }

  // Returns { trades, errors } so bad rows are reported instead of silently dropped.
  function fromCsv(text) {
    const rows = parseCsvRows(text.replace(/^﻿/, ""));
    if (!rows.length) return { trades: [], errors: ["File is empty"] };
    const header = rows[0].map((h) => h.trim().toLowerCase());
    if (header.includes("contracts") && !header.includes("qty")) header[header.indexOf("contracts")] = "qty";
    const missing = ["date", "symbol", "qty", "entry", "exit"].filter((f) => !header.includes(f));
    if (missing.length) return { trades: [], errors: [`Missing column(s): ${missing.join(", ")}`] };

    const trades = [], errors = [];
    rows.slice(1).forEach((cells, i) => {
      const rec = {};
      header.forEach((h, j) => (rec[h] = (cells[j] ?? "").trim().replace(/^'(?=[=+\-@])/, "")));
      delete rec.id; // imported rows always get fresh ids
      const t = normalizeTrade(rec);
      const problem = validateTrade(t);
      if (problem) errors.push(`Row ${i + 2}: ${problem}`);
      else trades.push(t);
    });
    return { trades, errors };
  }

  const optNum = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

  function normalizeTrade(rec) {
    return {
      id: rec.id || newId(),
      user_id: rec.user_id || null,
      date: String(rec.date || "").slice(0, 10),
      symbol: canonicalSymbol(rec.symbol),
      side: String(rec.side || "long").toLowerCase() === "short" ? "short" : "long",
      qty: Number(rec.qty),
      entry: Number(rec.entry),
      exit: Number(rec.exit),
      stop: optNum(rec.stop),
      target: optNum(rec.target),
      fees: Number(rec.fees || 0),
      setup: String(rec.setup || "").trim().slice(0, 40),
      notes: String(rec.notes || "").trim().slice(0, 2000),
      screenshot: rec.screenshot || null,
      account_id: rec.account_id || null,
      entry_time: /^\d{2}:\d{2}/.test(rec.entry_time || "") ? String(rec.entry_time).slice(0, 5) : null,
      exit_time: /^\d{2}:\d{2}/.test(rec.exit_time || "") ? String(rec.exit_time).slice(0, 5) : null,
      import_key: rec.import_key || null,
      copy_group: rec.copy_group || null,
      created_at: rec.created_at || null,
    };
  }

  function validateTrade(t) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || isNaN(new Date(t.date).getTime())) return "date must be YYYY-MM-DD";
    if (!t.symbol) return "instrument is required";
    if (!(t.qty > 0) || !Number.isInteger(t.qty)) return "contracts must be a whole number above 0";
    if (!(t.entry > 0)) return "entry price must be greater than 0";
    if (!(t.exit > 0)) return "exit price must be greater than 0";
    if (t.stop !== null && !(t.stop > 0)) return "stop loss must be greater than 0";
    if (t.target !== null && !(t.target > 0)) return "take profit must be greater than 0";
    if (!(t.fees >= 0)) return "fees can't be negative";
    return null;
  }

  function newId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  const api = {
    INSTRUMENTS, canonicalSymbol, pointValue, tickSize,
    tradePnl, tradePoints, tradeTicks, plannedRisk, plannedReward, rMultiple, levelWarnings, outcome,
    summary, equityCurve, maxDrawdown, groupPnl, pnlByWeekday, dailyPnl,
    periodRange, tradesInRange, periodStats, accountStatus, collapseCopies,
    toCsv, fromCsv, parseCsvRows, normalizeTrade, validateTrade, sortByDate, newId, round2,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api; // Node (tests)
  else root.Stats = api;                                                     // browser
})(typeof window !== "undefined" ? window : globalThis);
