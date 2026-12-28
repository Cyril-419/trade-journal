// Turns platform exports (Tradovate, NinjaTrader, Rithmic, TopstepX, or this journal's own CSV)
// into journal trades. Pure functions: no DOM, no network. Unit tested in tests/import.test.js.
//
// Platforms change their column names between versions, so columns are matched by a list of
// known spellings instead of exact positions. Two shapes are understood:
//   round trips - one row per finished trade (entry + exit price): NinjaTrader, Tradovate Performance, TopstepX
//   fills       - one row per buy or sell execution: Rithmic order history, Tradovate Orders / Fills.
//                 Fills are paired first in, first out into trades that go flat to flat.

(function (root) {
  "use strict";
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;

  const norm = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, "");
  const ALIASES = {
    account:   ["account", "accountname", "accountid", "acct"],
    symbol:    ["symbol", "instrument", "contract", "contractname", "product"],
    // round trip
    entry:     ["entryprice", "avgentryprice", "openprice"],
    exit:      ["exitprice", "avgexitprice", "closeprice"],
    buyPrice:  ["buyprice"],
    sellPrice: ["sellprice"],
    position:  ["marketpos", "marketposition", "type", "direction", "side", "position"],
    entryTime: ["entrytime", "enteredat", "opentime", "entrydate", "boughttimestamp"],
    exitTime:  ["exittime", "exitedat", "closetime", "exitdate", "soldtimestamp"],
    boughtTime:["boughttimestamp"],
    soldTime:  ["soldtimestamp"],
    // fills
    action:    ["buysell", "bs", "side", "action", "buyorsell"],
    fillPrice: ["avgfillprice", "fillprice", "avgprice", "averageprice", "price", "executionprice"],
    fillQty:   ["qtyfilled", "filledqty", "filled", "quantity", "qty", "size", "fillqty"],
    fillTime:  ["filltime", "updatetime", "executiontime", "timestamp", "time", "datetime", "date"],
    status:    ["status", "orderstatus"],
    // both
    qty:       ["qty", "quantity", "size", "contracts", "filledqty"],
    fees:      ["commission", "commissions", "fees", "fee", "totalfees"],
    feeRate:   ["commissionfillrate", "commissionrate", "feerate"], // per contract
  };

  function columns(header) {
    const n = header.map(norm);
    const col = {};
    for (const [key, names] of Object.entries(ALIASES)) {
      for (const name of names) { const i = n.indexOf(name); if (i >= 0) { col[key] = i; break; } }
    }
    return col;
  }

  const num = (v) => {
    if (v === undefined || v === null) return NaN;
    let s = String(v).trim().replace(/[$,\s]/g, "");
    if (/^\(.*\)$/.test(s)) s = "-" + s.slice(1, -1); // (123.45) = negative
    return s === "" ? NaN : Number(s);
  };

  // Returns { date: "YYYY-MM-DD", time: "HH:MM", ms } from the many formats platforms use.
  // Times are kept as written in the file (no time zone conversion).
  function parseWhen(v) {
    const s = String(v || "").trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?/);
    let y, mo, d, h = 0, mi = 0, se = 0;
    if (m) [, y, mo, d, h = 0, mi = 0, se = 0] = m;
    else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([AP]M)?)?/i))) {
      [, mo, d, y, h = 0, mi = 0, se = 0] = m;
      if (y.length === 2) y = "20" + y;
      h = Number(h);
      if (m[7]) { const pm = m[7].toUpperCase() === "PM"; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    } else return null;
    const pad = (x) => String(x).padStart(2, "0");
    const date = `${y}-${pad(mo)}-${pad(d)}`;
    const time = `${pad(h)}:${pad(mi)}`;
    const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
    return isNaN(ms) ? null : { date, time, ms, stamp: `${date} ${time}:${pad(se)}` };
  }

  // Short stable fingerprint so importing the same file twice doesn't duplicate trades.
  function hashKey(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
  }

  function makeTrade(o, platform) {
    const t = S.normalizeTrade({
      date: o.open.date, entry_time: o.open.time, exit_time: o.close?.time,
      kind: "futures", symbol: o.symbol, side: o.side, qty: o.qty,
      entry: Math.round(o.entry * 1e4) / 1e4,
      exit: Math.round(o.exit * 1e4) / 1e4,
      fees: S.round2(o.fees || 0),
      notes: "", setup: "",
    });
    t.platform_account = o.account || "";
    t.import_key = platform + ":" + hashKey([o.account, t.symbol, t.side, t.qty, t.entry, t.exit, o.open.stamp, o.close?.stamp].join("|"));
    return t;
  }

  // ---------------------------------------------------------------- round trips
  function fromRoundTrips(rows, col, platform) {
    const trades = [], errors = [];
    rows.forEach((r, i) => {
      const line = i + 2;
      const symbol = r[col.symbol];
      let entry = num(r[col.entry]), exit = num(r[col.exit]);
      let side = String(r[col.position] ?? "").toLowerCase();
      let open = parseWhen(r[col.entryTime]), close = parseWhen(r[col.exitTime]);
      if (col.buyPrice !== undefined && col.sellPrice !== undefined) {
        // Tradovate Performance: one buy and one sell per row; whichever came first is the entry.
        const bought = parseWhen(r[col.boughtTime]), sold = parseWhen(r[col.soldTime]);
        const longTrade = !bought || !sold || bought.ms <= sold.ms;
        side = longTrade ? "long" : "short";
        entry = num(longTrade ? r[col.buyPrice] : r[col.sellPrice]);
        exit = num(longTrade ? r[col.sellPrice] : r[col.buyPrice]);
        open = longTrade ? bought : sold;
        close = longTrade ? sold : bought;
      } else side = /short|sell|^s$/.test(side) ? "short" : /long|buy|^b$/.test(side) ? "long" : "";
      const qty = Math.abs(num(r[col.qty]));
      if (!symbol || !side || !(qty > 0) || !(entry > 0) || !(exit > 0) || !open) {
        if (r.some((c) => String(c).trim())) errors.push(`Row ${line}: missing symbol, side, quantity, prices or time`);
        return;
      }
      trades.push(makeTrade({ account: r[col.account], symbol, side, qty, entry, exit, open, close, fees: Math.abs(num(r[col.fees])) || 0 }, platform));
    });
    return { trades, errors, open: [] };
  }

  // ---------------------------------------------------------------- fills -> trades
  function fromFills(rows, col, platform) {
    const errors = [], fills = [];
    rows.forEach((r, i) => {
      if (col.status !== undefined && !/fill|complete|executed/i.test(r[col.status] || "")) return; // skip cancelled / working orders
      const a = String(r[col.action] ?? "").trim().toLowerCase();
      const dir = /^(b|buy|bot|bought|long)/.test(a) ? 1 : /^(s|sell|sld|sold|short)/.test(a) ? -1 : 0;
      const qty = Math.abs(num(r[col.fillQty]));
      const price = num(r[col.fillPrice]);
      const when = parseWhen(r[col.fillTime]);
      if (!dir || !(qty > 0) || !(price > 0) || !when) {
        if (r.some((c) => String(c).trim()) && !(qty === 0)) errors.push(`Row ${i + 2}: couldn't read side, quantity, price or time`);
        return;
      }
      const fees = col.fees !== undefined ? Math.abs(num(r[col.fees])) || 0 : (Math.abs(num(r[col.feeRate])) || 0) * qty;
      fills.push({ i, dir, qty, price, when, symbol: S.canonicalSymbol(r[col.symbol]), account: r[col.account] || "", fees });
    });
    fills.sort((a, b) => a.when.ms - b.when.ms || a.i - b.i);

    const trades = [], books = new Map();
    for (const f of fills) {
      const key = f.account + "|" + f.symbol;
      let b = books.get(key);
      let qtyLeft = f.qty;
      const feePer = f.fees / f.qty;
      while (qtyLeft > 0) {
        if (!b || b.pos === 0) {
          b = { pos: 0, side: f.dir, inQty: 0, inVal: 0, outQty: 0, outVal: 0, fees: 0, open: f.when, account: f.account, symbol: f.symbol };
          books.set(key, b);
        }
        if (f.dir === b.side) { // adding to the position
          b.pos += qtyLeft * f.dir; b.inQty += qtyLeft; b.inVal += qtyLeft * f.price; b.fees += qtyLeft * feePer;
          qtyLeft = 0;
        } else { // reducing; anything beyond flat starts a new trade the other way
          const q = Math.min(qtyLeft, Math.abs(b.pos));
          b.pos += q * f.dir; b.outQty += q; b.outVal += q * f.price; b.fees += q * feePer;
          qtyLeft -= q;
          if (b.pos === 0) {
            trades.push(makeTrade({ account: b.account, symbol: b.symbol, side: b.side > 0 ? "long" : "short", qty: b.inQty,
              entry: b.inVal / b.inQty, exit: b.outVal / b.outQty, open: b.open, close: f.when, fees: b.fees }, platform));
          }
        }
      }
    }
    const open = [...books.values()].filter((b) => b.pos !== 0).map((b) => `${b.symbol} ${b.side > 0 ? "long" : "short"} ${Math.abs(b.pos)} still open`);
    return { trades, errors, open };
  }

  // A trade copier makes the same trade on several accounts. Link those so stats count it once.
  function linkCopies(trades) {
    const by = new Map();
    for (const t of trades) {
      const k = [t.symbol, t.side, t.date, t.entry_time, t.exit_time, t.entry, t.exit].join("|");
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(t);
    }
    for (const list of by.values()) {
      if (new Set(list.map((t) => t.platform_account)).size < 2) continue;
      const group = S.newId();
      list.forEach((t) => (t.copy_group = group));
    }
    return trades;
  }

  // ---------------------------------------------------------------- entry point
  // Returns { platform, trades, errors, open } where open lists positions that never went flat.
  function parse(text) {
    const rows = S.parseCsvRows(String(text).replace(/^﻿/, ""));
    if (rows.length < 2) return { platform: null, trades: [], errors: ["The file has no trades in it."], open: [] };
    const header = rows[0];
    const n = header.map(norm);
    const col = columns(header);
    const body = rows.slice(1);

    // This journal's own export.
    if (n.includes("entry") && n.includes("exit") && n.includes("side") && n.includes("date")) {
      const { trades, errors } = S.fromCsv(text);
      return { platform: "WDT Trade Journal CSV", own: true, trades, errors, open: [] };
    }
    const hasRoundTrip = (col.entry !== undefined && col.exit !== undefined) || (col.buyPrice !== undefined && col.sellPrice !== undefined);
    if (hasRoundTrip && col.symbol !== undefined) {
      const platform = col.buyPrice !== undefined ? "Tradovate (Performance)"
        : n.includes("marketpos") ? "NinjaTrader" : n.includes("contractname") ? "TopstepX" : "Round-trip CSV";
      if (col.entryTime === undefined && col.buyPrice === undefined) return { platform, trades: [], errors: ["No entry time or date column found."], open: [] };
      if (col.position === undefined && col.buyPrice === undefined) return { platform, trades: [], errors: ["No long/short column found."], open: [] };
      const r = fromRoundTrips(body, col, platform);
      return { platform, ...r, trades: linkCopies(r.trades) };
    }
    if (col.action !== undefined && col.fillPrice !== undefined && col.symbol !== undefined && col.fillTime !== undefined && col.fillQty !== undefined) {
      const platform = n.includes("avgfillprice") || n.includes("qtyfilled") ? "Rithmic" : n.includes("bs") ? "Tradovate (Orders/Fills)" : "Fills CSV";
      const r = fromFills(body, col, platform);
      return { platform, ...r, trades: linkCopies(r.trades) };
    }
    return { platform: null, trades: [], errors: ["Didn't recognise this file. Export trades or fills as CSV from Tradovate, NinjaTrader, Rithmic or TopstepX."], open: [] };
  }

  const api = { parse, parseWhen, hashKey, columns, linkCopies };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Importer = api;
})(typeof window !== "undefined" ? window : globalThis);
