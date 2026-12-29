// Pure calculation functions for futures, forex and options trades: no DOM, no storage, no network.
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
  // The seven major pairs. The dollar is on one side of each, so P&L never needs a rate from anywhere else.
  // pip = the usual unit of movement, dp = decimals a price is quoted in.
  const LOT = 100000;
  const FOREX = {
    "EUR/USD": { name: "Euro / Dollar", pip: 0.0001, dp: 5 },
    "USD/JPY": { name: "Dollar / Yen", pip: 0.01, dp: 3 },
    "GBP/USD": { name: "Pound / Dollar", pip: 0.0001, dp: 5 },
    "USD/CAD": { name: "Dollar / Canadian", pip: 0.0001, dp: 5 },
    "AUD/USD": { name: "Aussie / Dollar", pip: 0.0001, dp: 5 },
    "USD/CHF": { name: "Dollar / Swiss", pip: 0.0001, dp: 5 },
    "NZD/USD": { name: "Kiwi / Dollar", pip: 0.0001, dp: 5 },
  };
  const SHARES = 100; // one US option contract covers 100 shares
  const KINDS = [{ id: "futures", name: "Futures" }, { id: "forex", name: "Forex" }, { id: "options", name: "Options" }];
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

  // "eurusd", "EUR-USD" and "EUR/USD" are the same pair. null when it isn't one of ours.
  function pairOf(s) {
    const six = String(s || "").toUpperCase().replace(/[^A-Z]/g, ""), pair = `${six.slice(0, 3)}/${six.slice(3)}`;
    return FOREX[pair] ? pair : null;
  }

  // ---- Futures, forex or options ----------------------------------------------
  const kindOf = (t) => t.kind || "futures"; // trades from before there were three
  // What trades are grouped by. An option keeps apart from a future with the same letters (ES is also a stock).
  const groupOf = (t) => (kindOf(t) === "options" ? `${t.symbol} options` : t.symbol);
  const groupName = (group) => (INSTRUMENTS[group] || FOREX[group] || {}).name || "";
  const titleOf = (t) => (kindOf(t) === "options" ? `${t.symbol} ${t.strike} ${t.opt_type}` : t.symbol);
  const sideWord = (t) => (kindOf(t) === "options" ? (t.side === "short" ? "sold" : "bought") : t.side);
  const sizeText = (t) => (kindOf(t) === "forex" ? `${Number(t.qty).toFixed(2)} lots` : String(t.qty));
  const priceText = (t, p) => (p === null || p === undefined ? "–" : Number(p).toFixed(kindOf(t) === "forex" ? FOREX[t.symbol]?.dp ?? 5 : 2));

  // Dollars for a move of `pts`. When the dollar comes first in a pair (USD/JPY) the profit is in the other
  // currency, and the price the trade closed at turns it back into dollars.
  function dollars(t, pts, closedAt) {
    const kind = kindOf(t), size = pts * Number(t.qty);
    if (kind === "options") return size * SHARES;
    if (kind === "forex") return (size * LOT) / (t.symbol.startsWith("USD/") ? Number(closedAt) : 1);
    return size * pointValue(t.symbol);
  }
  // The smallest move worth noticing: a tick, a tenth of a pip, a cent of premium.
  const tickOf = (t) => (kindOf(t) === "forex" ? (FOREX[t.symbol]?.pip || 0.0001) / 10 : kindOf(t) === "options" ? 0.01 : tickSize(t.symbol));

  // ---- One trade ------------------------------------------------------------
  const dir = (t) => (t.side === "short" ? -1 : 1);

  // Points captured per contract (positive = in your favour).
  function tradePoints(t) {
    const pts = (Number(t.exit) - Number(t.entry)) * dir(t);
    return kindOf(t) === "forex" ? Math.round(pts * 1e5) / 1e5 : round2(pts); // a pip is far smaller than a cent
  }
  const tradePips = (t) => Math.round((tradePoints(t) / (FOREX[t.symbol]?.pip || 0.0001)) * 10) / 10;

  // How far it went, in the words of its market. `short` fits a table cell.
  function moveText(t, short = false) {
    const pts = tradePoints(t), plus = pts > 0 ? "+" : "";
    if (kindOf(t) === "forex") return `${short ? plus : ""}${tradePips(t)} pips`;
    if (kindOf(t) === "options") {
      const pct = Math.round((Number(t.exit) / Number(t.entry) - 1) * 100);
      return short ? plus + pts.toFixed(2) : `Premium ${pct > 0 ? "up" : pct < 0 ? "down" : "flat"}${pct ? ` ${Math.abs(pct)}%` : ""}`;
    }
    return short ? plus + pts : `${pts} pts · ${tradeTicks(t)} ticks`;
  }

  function tradeTicks(t) {
    return Math.round(tradePoints(t) / tickSize(t.symbol));
  }

  // Dollar P&L after fees.
  function tradePnl(t) {
    return round2(dollars(t, tradePoints(t), t.exit) - Number(t.fees || 0));
  }

  // Dollars at risk between entry and stop, or null without a usable stop.
  function plannedRisk(t) {
    const stop = Number(t.stop);
    if (!(stop > 0)) return null;
    const pts = (Number(t.entry) - stop) * dir(t);
    return pts > 0 ? round2(dollars(t, pts, stop)) : null;
  }

  function plannedReward(t) {
    const target = Number(t.target);
    if (!(target > 0)) return null;
    const pts = (target - Number(t.entry)) * dir(t);
    return pts > 0 ? round2(dollars(t, pts, target)) : null;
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
    const long = t.side !== "short", opt = kindOf(t) === "options";
    const from = opt ? "the premium" : "entry", kind = opt ? `an option you ${sideWord(t)}` : `a ${long ? "long" : "short"}`;
    if (s > 0 && (long ? s >= e : s <= e)) out.push(`Stop should be ${long ? "below" : "above"} ${from} for ${kind}`);
    if (tp > 0 && (long ? tp <= e : tp >= e)) out.push(`Target should be ${long ? "above" : "below"} ${from} for ${kind}`);
    return out;
  }

  // Out at your entry price is break even, even though fees leave it slightly negative.
  function outcome(t) {
    if (tradePoints(t) === 0) return "be";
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
    const results = trades.map(outcome);
    const wins = pnls.filter((_, i) => results[i] === "win");
    const losses = pnls.filter((_, i) => results[i] === "loss");
    const sum = (arr) => arr.reduce((a, b) => a + b, 0);
    const grossWin = sum(wins);
    const grossLoss = Math.abs(sum(pnls.filter((p) => p < 0))); // includes fees paid on break-even trades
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
      avgLoss: losses.length ? round2(sum(losses) / losses.length) : 0,
      // Profit factor = gross profit / gross loss. Above 1 means the strategy makes money.
      profitFactor: grossLoss ? round2(grossWin / grossLoss) : (grossWin ? Infinity : 0),
      best: pnls.length ? Math.max(...pnls) : 0,
      worst: pnls.length ? Math.min(...pnls) : 0,
      maxDrawdown: maxDrawdown(trades),
      contracts: round2(sum(trades.map((t) => Number(t.qty) || 0))),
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

  // Monday to Friday, plus Sunday (futures open Sunday evening) or Saturday when there are trades on them.
  function weekdayBars(trades) {
    const days = new Set(trades.map((t) => new Date(t.date + "T12:00:00").getDay()));
    return pnlByWeekday(trades).filter((_, i) => (i >= 1 && i <= 5) || days.has(i));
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

  // Home's accounts list, counted the same way as the big P&L above it (same period, same calendar day),
  // so the two always agree. Trades and payouts outside the active accounts are kept in `other`, not dropped.
  function accountTotals(trades, payouts, accounts, period, now = new Date()) {
    const range = periodRange(period, now), today = periodRange("day", now);
    const group = () => ({ trades: 0, net: 0, today: 0, paidOut: 0 });
    const total = group(), other = { none: group(), inactive: group() };
    const byAccount = new Map(accounts.filter((a) => a.active !== false).map((a) => [a.id, group()]));
    const known = new Set(accounts.map((a) => a.id));
    const groupsFor = (id) => [total, byAccount.get(id) || (known.has(id) ? other.inactive : other.none)];
    for (const t of tradesInRange(trades, range)) for (const g of groupsFor(t.account_id)) {
      g.trades += 1;
      g.net = round2(g.net + tradePnl(t));
      if (t.date === today.start) g.today = round2(g.today + tradePnl(t));
    }
    for (const p of payouts) for (const g of groupsFor(p.account_id)) g.paidOut = round2(g.paidOut + Number(p.amount));
    return { total, byAccount, other };
  }

  // The account a new payout most likely came from: the one paid out last, else the only account, else the only
  // funded one. null when there are no accounts, undefined when it can't be told and the person has to pick.
  function defaultPayoutAccount(accounts, payouts) {
    if (!accounts.length) return null;
    const last = payouts.filter((p) => accounts.some((a) => a.id === p.account_id))
      .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || ""))).at(-1);
    if (last) return last.account_id;
    if (accounts.length === 1) return accounts[0].id;
    const funded = accounts.filter((a) => a.kind === "funded");
    return funded.length === 1 ? funded[0].id : undefined;
  }

  // ---- Copy trading ---------------------------------------------------------
  // The same trade taken on several accounts (by hand or a trade copier) shares a copy_group.
  // For win rate and trade counts it should count once; dollars still add up across accounts.
  // Copies merge only while they match (same instrument, side, date, prices).
  function collapseCopies(trades) {
    const out = [], groups = new Map();
    for (const t of trades) {
      if (!t.copy_group) { out.push(t); continue; }
      const key = [t.copy_group, t.user_id, titleOf(t), t.expiry, t.side, t.date, t.entry, t.exit].join("|");
      const g = groups.get(key);
      if (!g) { const m = { ...t, copies: 1, accounts: [t.account_id] }; groups.set(key, m); out.push(m); continue; }
      g.qty = round2(Number(g.qty) + Number(t.qty)); g.fees = round2(Number(g.fees) + Number(t.fees || 0));
      g.copies += 1; g.accounts.push(t.account_id);
      if (g.stop !== t.stop) g.stop = null; // risk per copy may differ; R needs one stop
    }
    return out;
  }

  // ---- Sessions ---------------------------------------------------------------
  // Futures sessions by New York clock time. The day rolls at 18:00 New York.
  const SESSIONS = [
    { id: "asia", name: "Asia", from: "18:00", to: "03:00" },
    { id: "london", name: "London", from: "03:00", to: "09:30" },
    { id: "nyam", name: "NY AM", from: "09:30", to: "12:00" },
    { id: "nypm", name: "NY PM", from: "12:00", to: "18:00" },
  ];
  const SESSION_IDS = SESSIONS.map((x) => x.id);
  const sessionName = (id) => SESSIONS.find((x) => x.id === id)?.name || "";

  // Milliseconds a time zone is ahead of UTC at a moment.
  // Building an Intl formatter is slow (milliseconds on a phone), so keep one per time zone.
  const tzFormats = new Map();
  function tzOffset(tz, ms) {
    let fmt = tzFormats.get(tz);
    if (!fmt) tzFormats.set(tz, (fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })));
    const parts = fmt.formatToParts(new Date(ms)).reduce((o, p) => ((o[p.type] = p.value), o), {});
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second) - Math.floor(ms / 1000) * 1000;
  }

  // A clock time in the trader's own time zone, as New York sees it: { date, minutes, ms }.
  // Remembered per date + time + zone, because the time zone maths is slow on phones.
  const clockMemo = new Map();
  function nyClock(date, time, tz) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !/^\d{2}:\d{2}/.test(time || "")) return null;
    const key = `${date} ${time.slice(0, 5)} ${tz || ""}`;
    if (clockMemo.has(key)) return clockMemo.get(key);
    if (clockMemo.size > 20000) clockMemo.clear();
    let out = null;
    try {
      const wall = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), +time.slice(0, 2), +time.slice(3, 5));
      const zone = tz || "America/New_York";
      out = nyAt(wall - tzOffset(zone, wall - tzOffset(zone, wall)));
    } catch { /* unknown time zone */ }
    clockMemo.set(key, out);
    return out;
  }
  function nyAt(ms) {
    const ny = new Date(ms + tzOffset("America/New_York", ms));
    return { date: ny.toISOString().slice(0, 10), minutes: ny.getUTCHours() * 60 + ny.getUTCMinutes(), ms };
  }

  // Which session a clock time (in the trader's own time zone) falls in.
  function sessionAt(date, time, tz) {
    const at = nyClock(date, time, tz);
    if (!at) return null;
    const m = (hhmm) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
    for (const x of SESSIONS) {
      const a = m(x.from), b = m(x.to);
      if (a < b ? at.minutes >= a && at.minutes < b : at.minutes >= a || at.minutes < b) return x.id;
    }
    return null;
  }

  // ---- Trading days -----------------------------------------------------------
  // Prop firms start a new day when futures reopen at 18:00 New York, not at midnight,
  // so an evening trade belongs to the next day. Weekend dates belong to Monday.
  const ROLL = 18 * 60;
  const addDays = (date, n) => new Date(Date.parse(date + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  function rollDay(date, minutes) {
    let d = minutes >= ROLL ? addDays(date, 1) : date;
    const wd = new Date(d + "T00:00:00Z").getUTCDay();
    if (wd === 6) d = addDays(d, 2); else if (wd === 0) d = addDays(d, 1);
    return d;
  }
  // Without an entry time, the date on the trade is the best we know.
  function tradingDay(t, tz) {
    const at = nyClock(t.date, t.entry_time, tz);
    return at ? rollDay(at.date, at.minutes) : rollDay(t.date, 0);
  }
  function tradingToday(now = Date.now()) {
    const at = nyAt(now);
    return rollDay(at.date, at.minutes);
  }

  // The session saved on the trade, or worked out from its entry time.
  const sessionOf = (t, tz) => t.session || sessionAt(t.date, t.entry_time, tz);

  // ---- When you trade best ----------------------------------------------------
  // Weekday by session. Days are the date on the trade, like the weekday chart and the calendar.
  // Returns the days to show, and one cell per session and day: { session, day, trades, net }.
  function weekdaySessionGrid(trades, tz) {
    const cells = new Map(), seen = new Set();
    for (const t of trades) {
      const session = sessionOf(t, tz);
      if (!session) continue;
      const day = new Date(t.date + "T12:00:00").getDay(), key = session + day;
      seen.add(day);
      if (!cells.has(key)) cells.set(key, { session, day, trades: [], net: 0 });
      const c = cells.get(key);
      c.trades.push(t); c.net = round2(c.net + tradePnl(t));
    }
    const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => (d >= 1 && d <= 5) || seen.has(d));
    return { days: days.map((d) => ({ day: d, name: WEEKDAYS[d] })), cells };
  }

  // Trades by the half hour they were entered, on the New York clock, in the order the futures day runs
  // (18:00 first). Covers every half hour between the first and last one traded. Trades without an
  // entry time are only counted in `untimed`. tzOf(trade) is the time zone its times are written in.
  function halfHours(trades, tzOf) {
    const slots = new Map();
    let untimed = 0;
    for (const t of trades) {
      const at = nyClock(t.date, t.entry_time, tzOf(t));
      if (!at) { untimed++; continue; }
      const order = Math.floor(((at.minutes - ROLL + 1440) % 1440) / 30);
      if (!slots.has(order)) slots.set(order, { start: (ROLL + order * 30) % 1440, trades: [], net: 0 });
      const s = slots.get(order);
      s.trades.push(t); s.net = round2(s.net + tradePnl(t));
    }
    const keys = [...slots.keys()], out = [];
    for (let i = Math.min(...keys); i <= Math.max(...keys); i++) out.push(slots.get(i) || { start: (ROLL + i * 30) % 1440, trades: [], net: 0 });
    return { slots: out, untimed };
  }

  // The best (sign 1) or worst (sign -1) group by net P&L. One lucky trade shouldn't win, so groups with
  // MIN_SAMPLE trades go first; `early` says none had that many. null when nothing made (or lost) money.
  const MIN_SAMPLE = 3;
  function standout(groups, sign = 1) {
    const pool = groups.filter((g) => g.net * sign > 0);
    const solid = pool.filter((g) => g.trades.length >= MIN_SAMPLE);
    const top = (solid.length ? solid : pool).sort((a, b) => (b.net - a.net) * sign)[0];
    return top ? { ...top, early: !solid.length } : null;
  }

  // How results spread out in R. Each bar is centred on its label, so a full stop that comes to
  // -1.03R after fees still counts as -1R. Break even is by price, as everywhere else.
  const R_BANDS = [
    { id: "-2", label: "-2R or worse", kind: "loss", max: -1.5 },
    { id: "-1", label: "About -1R", kind: "loss", max: -0.5 },
    { id: "-0", label: "Small loss, under half an R", kind: "loss", max: 0 },
    { id: "0", label: "Break even", kind: "be" },
    { id: "+0", label: "Small win, under half an R", kind: "win", max: 0.5 },
    { id: "+1", label: "About +1R", kind: "win", max: 1.5 },
    { id: "+2", label: "About +2R", kind: "win", max: 2.5 },
    { id: "+3", label: "About +3R", kind: "win", max: 3.5 },
    { id: "+4", label: "+4R or more", kind: "win", max: Infinity },
  ];
  function rSpread(trades) {
    const bands = R_BANDS.map((b) => ({ ...b, trades: [] }));
    const wins = [], losses = [];
    let counted = 0;
    for (const t of trades) {
      const r = rMultiple(t);
      if (r === null) continue;
      counted++;
      const kind = outcome(t);
      if (kind === "win") wins.push(r); else if (kind === "loss") losses.push(r);
      bands.find((b) => b.kind === kind && (kind === "be" || (kind === "loss" ? r <= b.max : r < b.max))).trades.push(t);
    }
    const avg = (a) => (a.length ? round2(a.reduce((x, y) => x + y, 0) / a.length) : null);
    return { bands, counted, noStop: trades.length - counted, avgWin: avg(wins), avgLoss: avg(losses), avgR: summary(trades).avgR };
  }

  // Wins or losses in a row up to the latest trade. Break even trades neither add to a streak nor end it.
  function streak(trades, tz) {
    const results = byTradingDay(trades, tz).map((r) => outcome(r.t)).filter((o) => o !== "be");
    const kind = results.at(-1) || null;
    let count = 0;
    while (kind && results.at(-1 - count) === kind) count++;
    return { kind, count };
  }

  // One running total per instrument, best first. `recent` is its last 10 trades (or the
  // newer half of fewer), once there are 8 to go on.
  function instrumentLines(trades, groupBy = groupOf) {
    const by = new Map();
    for (const t of sortByDate(trades)) { const k = groupBy(t); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    return [...by].map(([symbol, list]) => {
      let run = 0;
      const curve = [0, ...list.map((t) => (run = round2(run + tradePnl(t))))];
      const count = Math.min(10, Math.floor(list.length / 2));
      const recent = list.length >= 8 ? { count, net: round2(run - curve.at(-1 - count)) } : null;
      return { symbol, trades: list, net: run, curve, recent };
    }).sort((a, b) => b.net - a.net);
  }

  // On a losing streak of two or more: how the next trade went the other times it got this far, and every
  // other trade to compare with. `after` is how many losses that looks back on: as many as there are now,
  // or fewer when that hasn't happened often enough to say anything. null when there's no such streak.
  function afterLosses(trades, tz) {
    const now = streak(trades, tz);
    if (now.kind !== "loss" || now.count < 2) return null;
    const rows = byTradingDay(trades, tz).map((r) => r.t), before = [];
    let run = 0;
    for (const t of rows) {
      before.push(run);
      const o = outcome(t);
      run = o === "loss" ? run + 1 : o === "win" ? 0 : run;
    }
    const pick = (n) => rows.filter((_, i) => before[i] >= n), decided = (list) => list.filter((t) => outcome(t) !== "be").length;
    let after = now.count;
    while (after > 2 && decided(pick(after)) < MIN_SAMPLE + 2) after--;
    return { count: now.count, after, next: pick(after), rest: rows.filter((_, i) => before[i] < after), lastDate: rows.at(-1).date };
  }

  // One month's results by week (Monday to Sunday), cut at the month's edges so the weeks add up to the month.
  // month is 0 to 11. Weeks with no trades and no payouts are left out.
  function monthWeeks(trades, payouts, year, month) {
    const weeks = [], last = new Date(year, month + 1, 0).getDate();
    for (let from = 1; from <= last;) {
      const to = Math.min(last, from + ((7 - new Date(year, month, from).getDay()) % 7));
      const range = { start: ymd(new Date(year, month, from)), end: ymd(new Date(year, month, to)) };
      const list = tradesInRange(trades, range), paid = tradesInRange(payouts, range);
      if (list.length || paid.length) weeks.push({ ...range, trades: list, payouts: paid, net: round2(list.reduce((a, t) => a + tradePnl(t), 0)), paidOut: sumPayouts(paid) });
      from = to + 1;
    }
    return weeks;
  }

  // ---- Payouts ----------------------------------------------------------------
  function normalizePayout(rec) {
    return {
      id: rec.id || newId(),
      user_id: rec.user_id || null,
      account_id: rec.account_id || null,
      date: String(rec.date || "").slice(0, 10),
      amount: round2(Number(rec.amount)),
      note: String(rec.note || "").trim().slice(0, 200),
      created_at: rec.created_at || null,
    };
  }
  function validatePayout(p) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date) || isNaN(new Date(p.date).getTime())) return "date must be YYYY-MM-DD";
    if (!(p.amount > 0)) return "amount must be more than 0";
    if (p.amount > 10000000) return "amount looks too big";
    return null;
  }
  const sumPayouts = (list) => round2(list.reduce((a, p) => a + Number(p.amount || 0), 0));
  // { "2026-11-16": { amount: 2000, count: 1 }, ... }
  function dailyPayouts(list) {
    const days = {};
    for (const p of list) {
      const d = (days[p.date] ||= { amount: 0, count: 0 });
      d.amount = round2(d.amount + Number(p.amount)); d.count += 1;
    }
    return days;
  }

  // ---- Prop accounts --------------------------------------------------------
  // Trades with their trading day, oldest first. Within a day they go by entry time when every
  // trade that day has one, otherwise in the order they were logged.
  function byTradingDay(trades, tz) {
    const rows = sortByDate(trades).map((t, i) => ({ t, i, day: tradingDay(t, tz), ms: nyClock(t.date, t.entry_time, tz)?.ms ?? null }));
    const untimed = new Set(rows.filter((r) => r.ms === null).map((r) => r.day));
    return rows.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : untimed.has(a.day) ? a.i - b.i : a.ms - b.ms || a.i - b.i));
  }

  // account: { size, daily_loss, max_dd, dd_type: "eod" | "intraday" | "static", dd_locks, profit_target }
  // Returns where the account stands against its rules, from closed trades only.
  // `today` is a trading day (see tradingToday). `tz` is the time zone trade times are written in.
  // Payouts come off the balance at the end of their day; the drawdown floor doesn't move down with them.
  // Touching the drawdown floor ends an account for good, so later wins don't bring it back.
  // The daily limit only lasts until the next trading day.
  function accountStatus(account, trades, today, payouts = [], tz) {
    const size = Number(account.size) || 0;
    const mine = byTradingDay(trades.filter((t) => t.account_id === account.id), tz);
    const paid = payouts.filter((p) => p.account_id === account.id).sort((a, b) => a.date.localeCompare(b.date));
    const dd = Number(account.max_dd) > 0 ? Number(account.max_dd) : null;
    const daily = Number(account.daily_loss) > 0 ? Number(account.daily_loss) : null;
    const type = account.dd_type || "eod";
    const floorFrom = (peak) => {
      const f = round2((type === "static" ? size : peak) - dd);
      // Most firms stop trailing once the floor reaches the starting balance (+ a small buffer, often $100).
      return type !== "static" && account.dd_locks !== false ? Math.min(f, size + (Number(account.lock_buffer) || 0)) : f;
    };

    let balance = size, peak = size, pi = 0, tradingNet = 0, day = null, dayPnl = 0, blownOn = null, dailyHit = false;
    const payUntil = (date) => {
      while (pi < paid.length && paid[pi].date < date) { balance = round2(balance - Number(paid[pi].amount)); pi++; }
    };
    for (const { t, day: d } of mine) {
      if (d !== day) {
        // End-of-day trailing only moves up when a day closes, so today's gains don't count yet.
        if (type !== "intraday") peak = Math.max(peak, balance);
        day = d; dayPnl = 0;
        payUntil(d);
      }
      const pnl = tradePnl(t);
      balance = round2(balance + pnl);
      tradingNet = round2(tradingNet + pnl);
      dayPnl = round2(dayPnl + pnl);
      if (type === "intraday") peak = Math.max(peak, balance);
      if (dd !== null && !blownOn && balance <= floorFrom(peak)) blownOn = d;
      if (daily !== null && d === today && dayPnl <= -daily) dailyHit = true;
    }
    if (type !== "intraday" && day !== null && day < today) peak = Math.max(peak, balance);
    payUntil("9999-12-31");
    const paidOut = sumPayouts(paid);
    const floor = dd === null ? null : floorFrom(peak);
    const todayPnl = day === today ? dayPnl : 0;
    const net = tradingNet;
    const target = Number(account.profit_target) > 0 ? Number(account.profit_target) : null;

    let ddRoom = floor === null ? null : round2(balance - floor);
    if (blownOn) ddRoom = Math.min(0, ddRoom);
    let dailyRoom = daily === null ? null : round2(daily + todayPnl);
    if (dailyRoom !== null && (dailyHit || blownOn)) dailyRoom = Math.min(0, dailyRoom); // a blown account has nothing left to trade
    const breached = dailyHit || blownOn !== null || (ddRoom !== null && ddRoom <= 0);
    const tight = (ddRoom !== null && ddRoom < dd * 0.25) || (dailyRoom !== null && dailyRoom < daily * 0.25);
    return {
      balance, net, todayPnl, trades: mine.length, paidOut, payouts: paid.length,
      floor, ddRoom, ddUsedPct: dd ? Math.max(0, Math.min(100, round2(((dd - ddRoom) / dd) * 100))) : null,
      dailyRoom, dailyUsedPct: daily ? Math.max(0, Math.min(100, round2(((daily - Math.min(daily, dailyRoom)) / daily) * 100))) : null,
      target, targetPct: target ? Math.max(0, Math.min(100, round2((net / target) * 100))) : null,
      blownOn, dailyHit,
      level: breached ? "breached" : tight ? "tight" : "ok",
    };
  }

  // ---- CSV -----------------------------------------------------------------
  // id, account and copy_group let a file come back in without duplicating or unlinking trades.
  const CSV_FIELDS = ["date", "entry_time", "exit_time", "session", "symbol", "side", "qty", "entry", "exit", "stop", "target", "fees", "setup", "notes", "kind", "opt_type", "strike", "expiry"];

  function csvEscape(value) {
    let s = String(value ?? "");
    // Guard against CSV formula injection when the file is opened in Excel.
    if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  // Links to pictures go in the file. Uploaded screenshots don't: their paths mean nothing outside the journal.
  const Links = typeof module !== "undefined" && module.exports ? require("./shotlink.js") : window.ShotLink;
  const linkOnly = (v) => (Links.isLink(v) ? Links.clean(v) : null);

  // mindOf(trade) gives your own mindset answers, or null.
  const CSV_MIND = ["followed_plan", "broke", "focus", "confidence"];
  function toCsv(trades, accountName = () => "", mindOf = () => null) {
    const header = [...CSV_FIELDS, "screenshot", "pnl", "account", ...CSV_MIND, "copy_group", "id"].join(",");
    const mind = (t) => { const m = mindOf(t); return m ? [m.plan || "", m.broke.join(" "), m.focus ?? "", m.confidence ?? ""] : ["", "", "", ""]; };
    const rows = sortByDate(trades).map((t) =>
      [...CSV_FIELDS.map((f) => csvEscape(t[f] ?? "")), csvEscape(linkOnly(t.screenshot) || ""), tradePnl(t), csvEscape(accountName(t.account_id)), ...mind(t), t.copy_group || "", t.id].join(","));
    return [header, ...rows].join("\n");
  }

  // Everything typed into a trade, as one string: two trades that match are the same trade.
  const tradeSignature = (t) => JSON.stringify([t.date, t.entry_time || "", t.symbol, t.side, Number(t.qty), Number(t.entry), Number(t.exit),
    t.stop ?? null, t.target ?? null, Number(t.fees || 0), t.setup || "", String(t.notes || "").replace(/\s+/g, " ").trim(),
    ...(kindOf(t) === "options" ? [t.opt_type, Number(t.strike), t.expiry] : [])]);

  // Rows from this journal's own CSV that aren't in the journal yet. Matches on the trade's id first
  // (so an edited trade isn't added again), then on its contents for older exports without ids.
  function newFromOwnCsv(rows, existing) {
    const ids = new Set(existing.map((t) => t.id));
    const used = new Set(rows.map((r) => r.source_id).filter((id) => ids.has(id)));
    const left = new Map();
    for (const t of existing) if (!used.has(t.id)) { const k = tradeSignature(t); left.set(k, (left.get(k) || 0) + 1); }
    return rows.filter((r) => {
      if (used.has(r.source_id)) return false;
      const k = tradeSignature(r), n = left.get(k) || 0;
      if (n) left.set(k, n - 1);
      return !n;
    });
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
      const uuid = (v) => (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v || "") ? v.toLowerCase() : null);
      const source_id = uuid(rec.id), account = rec.account || "";
      delete rec.id; // imported rows always get fresh ids
      rec.copy_group = uuid(rec.copy_group);
      rec.screenshot = linkOnly(rec.screenshot);
      const t = normalizeTrade(rec);
      t.source_id = source_id; t.platform_account = account;
      if (CSV_MIND.some((f) => rec[f])) t.mindset = { plan: rec.followed_plan, broke: rec.broke, focus: rec.focus, confidence: rec.confidence };
      const problem = validateTrade(t);
      if (problem) errors.push(`Row ${i + 2}: ${problem}`);
      else trades.push(t);
    });
    return { trades, errors };
  }

  const optNum = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

  function normalizeTrade(rec) {
    // A pair is forex even when nothing says so, as in a CSV made by hand.
    const kind = KINDS.some((k) => k.id === rec.kind) ? rec.kind : pairOf(rec.symbol) ? "forex" : "futures", opt = kind === "options";
    const symbol = opt ? String(rec.symbol || "").trim().toUpperCase().slice(0, 12) : (kind === "forex" && pairOf(rec.symbol)) || canonicalSymbol(rec.symbol);
    return {
      id: rec.id || newId(),
      user_id: rec.user_id || null,
      date: String(rec.date || "").slice(0, 10),
      kind, symbol,
      opt_type: opt && ["call", "put"].includes(String(rec.opt_type).toLowerCase()) ? String(rec.opt_type).toLowerCase() : null,
      strike: opt ? optNum(rec.strike) : null,
      expiry: opt && /^\d{4}-\d{2}-\d{2}/.test(rec.expiry || "") ? String(rec.expiry).slice(0, 10) : null,
      side: String(rec.side || "long").toLowerCase() === "short" ? "short" : "long",
      qty: Number(rec.qty),
      entry: Number(rec.entry),
      exit: optNum(rec.exit) ?? NaN, // blank is not 0: an option can close at 0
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
      session: SESSION_IDS.includes(rec.session) ? rec.session : null,
      created_at: rec.created_at || null,
    };
  }

  function validateTrade(t) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || isNaN(new Date(t.date).getTime())) return "date must be YYYY-MM-DD";
    const kind = kindOf(t), opt = kind === "options";
    if (!t.symbol) return opt ? "ticker is required" : "instrument is required";
    if (kind === "forex" && !FOREX[t.symbol]) return "pair must be one of the seven majors";
    if (opt && !t.opt_type) return "pick call or put";
    if (opt && !(t.strike > 0)) return "strike must be greater than 0";
    if (opt && !t.expiry) return "expiry is required";
    if (opt && t.expiry < t.date) return "expiry can't be before the trade date";
    if (kind === "forex" ? !(t.qty >= 0.01) : !(t.qty > 0) || !Number.isInteger(t.qty)) return kind === "forex" ? "lots must be 0.01 or more" : "contracts must be a whole number above 0";
    if (!(t.entry > 0)) return `entry ${opt ? "premium" : "price"} must be greater than 0`;
    if (opt && !(t.exit >= 0)) return "exit premium is missing. If it went to 0, turn on Expired worthless";
    if (!opt && !(t.exit > 0)) return "exit price must be greater than 0";
    if (t.stop !== null && !(t.stop > 0)) return "stop loss must be greater than 0";
    if (t.target !== null && !(t.target > 0)) return "take profit must be greater than 0";
    if (!(t.fees >= 0)) return "fees can't be negative";
    return null;
  }

  // Things that are allowed but are nearly always a typo. The form asks before saving these.
  function typoWarnings(t, recent = [], todayStr = "") {
    const out = [], e = Number(t.entry), x = Number(t.exit);
    const off = (a, b) => Math.abs(a - b) / b;
    const pct = (n) => Math.round(n * 100) + "%";
    if (todayStr && t.date > todayStr) out.push("The date is in the future");
    if (kindOf(t) === "options") return out; // premiums double and halve all the time
    if (e > 0 && x > 0 && off(x, e) > 0.05) out.push(`Exit ${x} is ${pct(off(x, e))} away from your entry ${e}`);
    for (const [k, v] of [["Stop", t.stop], ["Target", t.target]]) if (e > 0 && v > 0 && off(v, e) > 0.1) out.push(`${k} ${v} is ${pct(off(v, e))} away from your entry ${e}`);
    // Compare with this instrument's last trade, if it was within a month.
    const last = sortByDate(recent.filter((r) => r.id !== t.id && groupOf(r) === groupOf(t) && r.date <= t.date)).at(-1);
    if (e > 0 && last && Date.parse(t.date) - Date.parse(last.date) < 31 * 86400000 && off(e, last.entry) > 0.2)
      out.push(`Entry ${e} is far from your last ${t.symbol} trade at ${last.entry}`);
    return out;
  }

  function newId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  const api = {
    INSTRUMENTS, FOREX, KINDS, canonicalSymbol, pairOf, pointValue, tickSize, tickOf,
    kindOf, groupOf, groupName, titleOf, sideWord, sizeText, priceText, moveText, tradePips,
    tradePnl, tradePoints, tradeTicks, plannedRisk, plannedReward, rMultiple, levelWarnings, outcome,
    summary, equityCurve, maxDrawdown, groupPnl, pnlByWeekday, weekdayBars, dailyPnl,
    SESSIONS, tradingDay, tradingToday, sessionAt, sessionOf, nyClock, byTradingDay, weekdaySessionGrid, halfHours, standout, rSpread, streak, instrumentLines, afterLosses, MIN_SAMPLE, monthWeeks, sessionName, normalizePayout, validatePayout, sumPayouts, dailyPayouts,
    periodRange, tradesInRange, periodStats, accountTotals, defaultPayoutAccount, accountStatus, collapseCopies,
    typoWarnings, newFromOwnCsv, toCsv, fromCsv, parseCsvRows, normalizeTrade, validateTrade, sortByDate, newId, round2,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api; // Node (tests)
  else root.Stats = api;                                                     // browser
})(typeof window !== "undefined" ? window : globalThis);
