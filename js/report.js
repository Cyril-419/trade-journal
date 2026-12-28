// The yearly report: one person's year worked out once, then drawn as a PDF in the browser. Nothing is uploaded.
// Payouts (money that reached you) and trading P&L (what the accounts show) are kept apart all the way through,
// because P&L on an evaluation is never paid to anyone.
(function (root) {
  "use strict";
  const S = root.Stats || require("./stats.js");

  const KINDS = [["funded", "Funded accounts"], ["personal", "Personal accounts"], ["eval", "Evaluations"], ["none", "No account"]];
  const KIND_NAME = { funded: "Funded", personal: "Personal", eval: "Evaluation" };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const sum = (list, f) => S.round2(list.reduce((a, x) => a + f(x), 0));

  // Years with something in them, newest first.
  const years = (trades, payouts) => [...new Set([...trades, ...payouts].map((x) => +x.date.slice(0, 4)))].sort((a, b) => b - a);

  // trades, payouts and accounts must already be one person's. Dollars come from S.accountTotals, like Home, but
  // inactive accounts are listed too (an account blown in March is still part of the year). A trade copied to several
  // accounts counts once in trade counts and win rates, and its dollars count on every account.
  function model({ trades, payouts, accounts, year, name, now = new Date() }) {
    const mid = new Date(year, 6, 1), range = S.periodRange("year", mid);
    const ts = S.tradesInRange(trades, range), ps = S.sortByDate(S.tradesInRange(payouts, range));
    const totals = S.accountTotals(ts, ps, accounts.map((a) => ({ ...a, active: true })), "year", mid);
    const empty = { trades: 0, net: 0, paidOut: 0 };
    const line = (id, label, kind, g, firm = "") => ({ id, label, firm, kind, net: g.net, paidOut: g.paidOut, trades: g.trades, fees: sum(ts.filter((t) => (id ? t.account_id === id : !totals.byAccount.has(t.account_id))), (t) => Number(t.fees) || 0) });
    const rows = accounts.map((a) => line(a.id, a.name, KIND_NAME[a.kind] ? a.kind : "personal", totals.byAccount.get(a.id) || empty, a.firm || ""));
    rows.push(line(null, "No account", "none", totals.other.none));
    const used = rows.filter((r) => r.trades || r.paidOut);
    const groups = KINDS.map(([id, label]) => {
      const list = used.filter((r) => r.kind === id);
      return { id, label, accounts: id === "none" ? 0 : list.length, used: list.length > 0, fees: sum(list, (r) => r.fees), net: sum(list, (r) => r.net), paidOut: sum(list, (r) => r.paidOut) };
    }).filter((g) => g.used);

    const once = S.collapseCopies(ts), stats = S.periodStats(once, "year", mid);
    const months = MONTHS.map((label, i) => {
      const key = `${year}-${String(i + 1).padStart(2, "0")}`, mine = (x) => x.date.slice(0, 7) === key;
      const s = S.summary(once.filter(mine));
      return { label, trades: s.totalTrades, winRate: s.wins + s.losses ? s.winRate : null, fees: s.fees, net: s.netPnl, paidOut: S.sumPayouts(ps.filter(mine)) };
    });
    const instruments = [...new Set(once.map(S.groupOf))].map((group) => {
      const mine = once.filter((t) => S.groupOf(t) === group), s = S.summary(mine);
      return { label: mine[0].symbol, name: S.kindOf(mine[0]) === "options" ? "Options" : S.groupName(group), trades: s.totalTrades, winRate: s.wins + s.losses ? s.winRate : null, fees: s.fees, net: s.netPnl };
    }).sort((a, b) => b.net - a.net);
    const days = Object.entries(S.dailyPnl(ts)).sort((a, b) => b[1].pnl - a[1].pnl);
    const accountName = (id) => accounts.find((a) => a.id === id)?.name || "No account";
    const order = KINDS.map(([id]) => id);
    return {
      year, name, made: now, soFar: year === now.getFullYear(),
      net: totals.total.net, paidOut: totals.total.paidOut, fees: sum(ts, (t) => Number(t.fees) || 0), payoutCount: ps.length,
      personalPaid: groups.find((g) => g.id === "personal")?.paidOut || 0,
      hasEval: groups.some((g) => g.id === "eval"), hasCopies: once.length < ts.length,
      groups, stats, months, instruments,
      accounts: used.filter((r) => r.id).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.firm.localeCompare(b.firm) || a.label.localeCompare(b.label, undefined, { numeric: true })),
      payouts: ps.map((p) => ({ date: p.date, account: accountName(p.account_id), note: p.note, amount: Number(p.amount) })),
      bestDay: days.length && days[0][1].pnl > 0 ? { date: days[0][0], pnl: days[0][1].pnl } : null,
      worstDay: days.length && days.at(-1)[1].pnl < 0 ? { date: days.at(-1)[0], pnl: days.at(-1)[1].pnl } : null,
    };
  }

  // ---------------------------------------------------------------- PDF
  // Points on A4. Colour only means money, as in the app: green and red P&L, gold payouts.
  const W = 595.28, H = 841.89, M = 44, BOTTOM = H - 58;
  const INK = "#141414", MUTED = "#6a6a6a", LINE = "#e2e2e2", POS = "#047857", NEG = "#c8143c", GOLD = "#8f5200";
  const NUM = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n) => (n < 0 ? "-$" : "$") + NUM.format(Math.abs(n));
  const signed = (n) => (n > 0 ? "+" : "") + money(n);
  const tone = (n) => (n > 0 ? POS : n < 0 ? NEG : INK);
  const tiny = (n) => { const a = Math.abs(n); return (n < 0 ? "-" : "+") + (a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : Math.round(a)); };
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const pct = (n) => (n === null ? "–" : n.toFixed(1) + "%");
  const day = (d, o = { month: "short", day: "numeric" }) => new Date(d + "T12:00:00").toLocaleDateString("en-US", o);

  // fonts: { regular, bold } as base64 TTF. Our own font, because the ones built into PDF can't write names like Ọlá.
  function draw(m, jsPDF, fonts) {
    const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
    for (const [style, data] of Object.entries({ normal: fonts.regular, bold: fonts.bold })) {
      doc.addFileToVFS(`inter-${style}.ttf`, data);
      doc.addFont(`inter-${style}.ttf`, "Inter", style);
    }
    doc.setFont("Inter", "normal");
    const glyphs = doc.getFont().metadata;
    // Anything the font can't draw (emoji, mostly) is left out instead of printed as a box.
    const clean = (s) => [...String(s ?? "").normalize("NFC")].filter((c) => glyphs.characterToGlyph(c.codePointAt(0))).join("").replace(/\s+/g, " ").trim();
    const who = clean(m.name) || "Trader";
    doc.setProperties({ title: `WDT Trade Journal, ${m.year} report`, author: who });

    const font = (size, bold, color = INK) => { doc.setFont("Inter", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(color); };
    const text = (s, x, y, align = "left") => doc.text(s, x, y, { align });
    const fit = (s, width) => { // current font
      if (doc.getTextWidth(s) <= width) return s;
      const chars = [...s];
      while (chars.length && doc.getTextWidth(chars.join("").trimEnd() + "…") > width) chars.pop();
      return chars.join("").trimEnd() + "…";
    };
    const shrink = (s, size, width) => { doc.setFontSize(size); while (size > 9 && doc.getTextWidth(s) > width) doc.setFontSize(--size); };

    // The WDT monogram from index.html: 100 units wide, with the diagonal cut drawn in the background colour.
    function mark(x, y, size, color, back) {
      const k = size / 100, at = (px, py) => [x + px * k, y + (py - 27) * k];
      const path = (pts) => { const [a, ...rest] = pts.map((p) => at(...p)); let from = a; doc.lines(rest.map((p) => { const d = [p[0] - from[0], p[1] - from[1]]; from = p; return d; }), a[0], a[1], [1, 1], "S"); };
      doc.setDrawColor(color); doc.setLineWidth(8.5 * k); doc.setLineCap("butt"); doc.setLineJoin("miter"); doc.setLineMiterLimit(1.5);
      path([[6, 34], [13, 66], [20, 44], [27, 66], [34, 34]]);
      const c = 0.5523, d = at(42, 34);
      doc.lines([[0, 32 * k], [6 * k, 0], [15 * c * k, 0, 15 * k, -16 * (1 - c) * k, 15 * k, -16 * k], [0, -16 * c * k, -15 * (1 - c) * k, -16 * k, -15 * k, -16 * k]], d[0], d[1], [1, 1], "S", true);
      path([[70, 37], [95, 37]]); path([[82.5, 37], [82.5, 66]]);
      doc.setDrawColor(back); doc.setLineWidth(7 * k);
      path([[4, 22], [96, 78]]);
    }

    let y = 0;
    const room = (need) => { if (y + need > BOTTOM) { doc.addPage(); y = M + 8; } };
    const heading = (title, need = 80) => { room(need); font(13, true); text(title, M, y + 10); y += 24; };

    // columns: { label, w, right, get(row), color(row) }. The last column ends at the right margin.
    function table(columns, rows, total) {
      const scale = (W - M * 2) / columns.reduce((a, c) => a + c.w, 0);
      let x = M;
      const cols = columns.map((c) => { const w = c.w * scale, col = { ...c, w, x: c.right ? x + w : x }; x += w; return col; });
      const head = () => {
        font(7.5, false, MUTED);
        cols.forEach((c) => text(c.label, c.x, y + 6, c.right ? "right" : "left"));
        y += 12; rule();
      };
      const rule = (color = LINE) => { doc.setDrawColor(color); doc.setLineWidth(0.6); doc.line(M, y, W - M, y); };
      const row = (r, bold) => {
        if (y + 18 > BOTTOM) { doc.addPage(); y = M + 8; head(); }
        cols.forEach((c, i) => {
          font(9, bold || i === 0, c.color ? c.color(r) : INK);
          const s = c.get(r);
          if (s) text(fit(s, c.w - 8), c.x, y + 12.5, c.right ? "right" : "left");
        });
        y += 18; rule();
      };
      head();
      rows.forEach((r) => row(r));
      if (total) { y -= 0.4; rule(INK); row(total, true); }
      y += 20;
    }
    const netCol = { label: "P&L after fees", w: 17, right: true, get: (r) => signed(r.net), color: (r) => tone(r.net) };
    const paidCol = { label: "Paid out", w: 15, right: true, get: (r) => (r.paidOut ? money(r.paidOut) : "–"), color: (r) => (r.paidOut ? GOLD : MUTED) };
    const feesCol = { label: "Fees", w: 13, right: true, get: (r) => (r.fees ? money(r.fees) : "–") };
    const all = { label: "Total", net: m.net, fees: m.fees, paidOut: m.paidOut, accounts: m.accounts.length, trades: m.stats.totalTrades, winRate: m.stats.wins + m.stats.losses ? m.stats.winRate : null };

    // ---- top of page one
    mark(M - 2, 40, 46, INK, "#ffffff");
    font(9, false, MUTED);
    text("Trade Journal", M + 52, 54);
    text(`Made ${m.made.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`, W - M, 54, "right");
    font(30, true); text(`${m.year} report`, M, 108);
    font(10.5, false, MUTED);
    text(fit(`${who} · ${m.soFar ? `the year so far, up to ${m.made.toLocaleDateString("en-US", { month: "long", day: "numeric" })}` : "January 1 to December 31"}`, W - M * 2), M, 125);

    y = 142;
    doc.setFillColor("#0a0a0a"); doc.roundedRect(M, y, W - M * 2, 104, 14, 14, "F");
    const half = (W - M * 2) / 2;
    doc.setDrawColor("#333333"); doc.setLineWidth(0.8); doc.line(M + half, y + 20, M + half, y + 84);
    [["Paid out to you", money(m.paidOut), m.paidOut ? "#ffd66b" : "#f6f6f6", m.payoutCount ? count(m.payoutCount, "payout") : "No payouts logged"],
      ["Trading P&L, after fees", signed(m.net), m.net > 0 ? "#22e39a" : m.net < 0 ? "#ff5a76" : "#f6f6f6", `${count(m.stats.totalTrades, "trade")} · ${money(m.fees)} in fees`]].forEach(([label, value, color, note], i) => {
      const x = M + 22 + half * i;
      font(9.5, false, "#a3a3a3"); text(label, x, y + 30);
      font(27, true, color); shrink(value, 27, half - 40); text(value, x, y + 61);
      font(9, false, "#a3a3a3"); text(note, x, y + 82);
    });
    y += 122;
    font(9, false, MUTED);
    const lead = ["Payouts are money that left an account for you. Trading P&L is what the accounts show, so don't add the two together.",
      m.hasEval ? "P&L on an evaluation is never paid out. It only counts toward passing." : "",
      m.personalPaid ? `${money(m.personalPaid)} of the payouts came from personal accounts, which is money that was already yours.` : ""].filter(Boolean).join(" ");
    const lines = doc.splitTextToSize(lead, W - M * 2);
    doc.text(lines, M, y, { lineHeightFactor: 1.45 });
    y += lines.length * 13 + 14;

    heading("Where it came from");
    table([{ label: "Account type", w: 26, get: (r) => r.label }, { label: "Accounts", w: 12, right: true, get: (r) => (r.accounts ? String(r.accounts) : "–") }, feesCol, netCol, paidCol], m.groups, all);

    // ---- how the year went
    const st = m.stats;
    const tiles = [["Win rate", st.wins + st.losses ? pct(st.winRate) : "–", `${st.wins}W · ${st.losses}L`],
      ["Profit factor", st.profitFactor === Infinity ? "∞" : st.totalTrades ? st.profitFactor.toFixed(2) : "–", "won ÷ lost"],
      ["Green days", st.tradingDays ? `${st.greenDays}/${st.tradingDays}` : "–", "days traded"],
      ["Best day", m.bestDay ? signed(m.bestDay.pnl) : "–", m.bestDay ? day(m.bestDay.date) : "", m.bestDay ? POS : INK],
      ["Worst day", m.worstDay ? signed(m.worstDay.pnl) : "–", m.worstDay ? day(m.worstDay.date) : "", m.worstDay ? NEG : INK]];
    heading("How you traded", 90);
    const tw = (W - M * 2 - 32) / 5;
    tiles.forEach(([label, value, note, color = INK], i) => {
      const x = M + i * (tw + 8);
      doc.setFillColor("#f5f5f5"); doc.roundedRect(x, y - 6, tw, 56, 8, 8, "F");
      font(7.5, false, MUTED); text(label, x + 10, y + 9);
      font(13, true, color); shrink(value, 13, tw - 18); text(value, x + 10, y + 26);
      font(7.5, false, MUTED); text(note, x + 10, y + 40);
    });
    y += 74;

    // ---- month by month
    heading("Month by month", 170);
    const nets = m.months.map((x) => x.net), top = Math.max(0, ...nets), low = Math.min(0, ...nets), span = top - low || 1;
    const box = 96, zero = y + 10 + (top / span) * box, step = (W - M * 2) / 12;
    m.months.forEach((mo, i) => {
      const cx = M + step * (i + 0.5), h = (Math.abs(mo.net) / span) * box;
      if (mo.trades) {
        doc.setFillColor(mo.net < 0 ? "#e11d48" : "#059669");
        if (h) doc.rect(cx - 11, mo.net < 0 ? zero : zero - h, 22, Math.max(h, 0.8), "F");
        font(7.5, true, tone(mo.net)); text(tiny(mo.net), cx, mo.net < 0 ? zero + h + 9 : zero - h - 4, "center");
      }
      font(7.5, false, MUTED); text(mo.label.slice(0, 3), cx, y + box + 32, "center");
    });
    doc.setDrawColor("#9a9a9a"); doc.setLineWidth(0.7); doc.line(M, zero, W - M, zero);
    y += box + 52;
    const tradesCol = { label: "Trades", w: 10, right: true, get: (r) => (r.trades ? String(r.trades) : "–") };
    const winCol = { label: "Win rate", w: 12, right: true, get: (r) => pct(r.winRate) };
    const blank = (c) => ({ ...c, get: (r) => (r.trades ? c.get(r) : "–"), color: (r) => (r.trades ? c.color?.(r) || INK : MUTED) });
    room(12 * 18 + 60); // keep the twelve months together
    table([{ label: "Month", w: 20, get: (r) => r.label }, tradesCol, winCol, feesCol, blank(netCol), paidCol], m.months, all);

    if (m.accounts.length) {
      heading("Accounts");
      table([{ label: "Account", w: 28, get: (r) => clean(r.label) || "Account" }, { label: "Firm", w: 23, get: (r) => clean(r.firm), color: () => MUTED },
        { label: "Type", w: 12, get: (r) => KIND_NAME[r.kind], color: () => MUTED }, { ...tradesCol, w: 8 }, feesCol, blank(netCol), paidCol], m.accounts);
    }
    if (m.payouts.length) {
      heading("Payouts");
      table([{ label: "Date", w: 14, get: (r) => (r.total ? "Total" : day(r.date)) }, { label: "Account", w: 26, get: (r) => clean(r.account) }, { label: "Note", w: 36, get: (r) => clean(r.note), color: () => MUTED },
        { label: "Amount", w: 15, right: true, get: (r) => money(r.amount), color: () => GOLD }], m.payouts, { account: "", note: "", amount: m.paidOut, total: true });
    }
    if (m.instruments.length) {
      heading("Instruments");
      table([{ label: "Instrument", w: 12, get: (r) => clean(r.label) }, { label: "", w: 22, get: (r) => r.name, color: () => MUTED }, tradesCol, winCol, feesCol, netCol], m.instruments);
    }

    const notes = ["Everything here comes from what was logged in the journal. Trades and payouts belong to the year of the date on them.",
      "Payouts are the amounts as they were logged. If a firm kept a split, the report only shows it if the logged amount did.",
      m.hasCopies ? "A trade copied to several accounts counts once in trade counts and win rates, except in the Accounts table. Its dollars count on every account." : "",
      "Account types are what each account is set to today, so an account that went from evaluation to funded shows as funded for the whole year.",
      "Not included: evaluation and reset fees, data and platform costs, and tax. This is a summary of a journal, not a tax document. Use your firm's and broker's statements for filing."].filter(Boolean);
    font(8.5, false, MUTED);
    const wrapped = notes.map((n) => doc.splitTextToSize(n, W - M * 2 - 12));
    heading("Good to know", 30 + wrapped.reduce((a, l) => a + l.length * 12.5 + 4, 0));
    for (const l of wrapped) {
      font(8.5, false, MUTED);
      text("•", M, y + 6); doc.text(l, M + 12, y + 6, { lineHeightFactor: 1.45 });
      y += l.length * 12.5 + 4;
    }

    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i); font(8, false, MUTED);
      text(fit(`WDT Trade Journal · ${m.year} report · ${who}`, W - M * 2 - 80), M, H - 30);
      text(`${i} of ${pages}`, W - M, H - 30, "right");
    }
    return doc;
  }

  // The PDF library and font are only downloaded the first time someone opens the report.
  let loading = null;
  function load() {
    const script = () => new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "vendor/jspdf-4.2.1.umd.min.js";
      s.onload = () => res(root.jspdf.jsPDF); s.onerror = () => { s.remove(); rej(new Error("the PDF tools didn't download. Check your connection.")); };
      document.head.append(s);
    });
    const base64 = async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error("the report's font didn't download.");
      const bytes = new Uint8Array(await r.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(bin);
    };
    loading ||= Promise.all([script(), base64("vendor/inter-regular.ttf"), base64("vendor/inter-bold.ttf")])
      .then(([jsPDF, regular, bold]) => ({ jsPDF, fonts: { regular, bold } }));
    loading.catch(() => { loading = null; }); // so the next try starts over
    return loading;
  }
  async function pdfFile(m) {
    const { jsPDF, fonts } = await load();
    return new File([draw(m, jsPDF, fonts).output("blob")], `wdt-${m.year}-report.pdf`, { type: "application/pdf" });
  }

  const api = { years, model, draw, pdfFile };
  if (typeof module !== "undefined" && module.exports) module.exports = api; // Node (tests)
  else root.Report = api;                                                    // browser
})(typeof window !== "undefined" ? window : globalThis);
