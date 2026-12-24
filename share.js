// The P&L share card: the quiet 1080x1920 scenes (penthouse, drive, blackout) and the detailed 1080x1350 "stats" card.
"use strict";

(function () {
  const S = window.Stats;

  const fmtMoney = (n, sign = true) => {
    const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (n < 0 ? "-$" : sign && n > 0 ? "+$" : "$") + s;
  };
  const fmtR = (r) => (r > 0 ? "+" : "") + r.toFixed(1) + "R";

  function labels(period, range) {
    const d = (s) => new Date(s + "T12:00:00");
    const start = d(range.start), end = d(range.end);
    const md = (x) => x.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    switch (period) {
      case "day": return { title: "Today", sub: start.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }) };
      case "week": return { title: "This week", sub: start.getMonth() === end.getMonth() ? `${md(start)} – ${end.getDate()}` : `${md(start)} – ${md(end)}` };
      case "month": return { title: start.toLocaleDateString("en-US", { month: "long" }), sub: String(start.getFullYear()) };
      default: return { title: String(start.getFullYear()), sub: "Year to date" };
    }
  }

  // Everything both renderers need, computed once.
  function model({ trades, period, name, hideAmounts, payouts = [], avatar = null, now = new Date() }) {
    const st = S.periodStats(trades, period, now);
    const inRange = S.tradesInRange(trades, st.range);
    const rs = inRange.map(S.rMultiple).filter((r) => r !== null);
    const totalR = rs.length ? S.round2(rs.reduce((a, b) => a + b, 0)) : null;
    const symbols = [...new Set(inRange.map((t) => t.symbol))].slice(0, 5);
    const tone = st.netPnl > 0 ? "up" : st.netPnl < 0 ? "down" : "flat";
    const big = hideAmounts ? (totalR === null ? "—" : fmtR(totalR)) : fmtMoney(st.netPnl);
    const fourth = period === "day"
      ? { k: "Best trade", v: st.totalTrades ? (hideAmounts ? (rs.length ? fmtR(Math.max(...rs)) : "—") : fmtMoney(st.best)) : "—" }
      : { k: "Green days", v: st.tradingDays ? `${st.greenDays}/${st.tradingDays}` : "—" };
    const stats = [
      { k: "Win rate", v: st.wins + st.losses ? Math.round(st.winRate) + "%" : "—" },
      { k: "Trades", v: String(st.totalTrades) },
      fourth,
      { k: hideAmounts ? "Avg R" : "Profit factor", v: hideAmounts ? (st.avgR === null ? "—" : st.avgR.toFixed(2) + "R") : (st.profitFactor === Infinity ? "∞" : st.totalTrades ? st.profitFactor.toFixed(2) : "—") },
    ];
    const paidList = payouts.filter((p) => p.date >= st.range.start && p.date <= st.range.end);
    const paidSum = S.sumPayouts(paidList);
    const paid = paidList.length ? (hideAmounts ? (paidList.length > 1 ? `${paidList.length} payouts` : "Got paid") : `Paid out ${fmtMoney(paidSum, false)}`) : null;
    return { ...labels(period, st.range), period, start: st.range.start, name, avatar, tone, big, stats, symbols, paid, curve: st.curve, empty: !st.totalTrades && !paid };
  }

  // ---------------------------------------------------------------- DOM card
  const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function sparkPath(curve, w, hgt, pad = 4) {
    const pts = curve.length > 1 ? curve : [0, 0];
    const min = Math.min(...pts), max = Math.max(...pts);
    const span = max - min || 1;
    const xy = pts.map((v, i) => [pad + (i / (pts.length - 1)) * (w - pad * 2), pad + (1 - (v - min) / span) * (hgt - pad * 2)]);
    const line = xy.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    return { line, area: `${line} L${xy.at(-1)[0].toFixed(1)} ${hgt} L${xy[0][0].toFixed(1)} ${hgt} Z`, zeroY: pad + (1 - (0 - min) / span) * (hgt - pad * 2) };
  }

  function renderCard(container, m, { style = "stats", turn = 0 } = {}) {
    container.dataset.tone = m.tone;
    container.classList.toggle("quiet", style !== "stats");
    if (style !== "stats") return renderQuiet(container, m, style, turn);
    const top = h("div", "sc-top");
    const who = h("div", "sc-who");
    const av = h("span", "avatar", m.avatar ? undefined : (m.name || "?").slice(0, 1).toUpperCase());
    if (m.avatar) { const img = h("img"); img.alt = ""; img.decoding = "async"; img.src = m.avatar; av.append(img); }
    who.append(av, h("span", "sc-name", m.name));
    top.append(who, h("span", "sc-mark", "P&L"));

    const period = h("div", "sc-period");
    period.append(h("span", "sc-title", m.title), h("span", "sc-sub", m.sub));

    const big = h("div", "sc-big", m.big);
    big.setAttribute("aria-label", `${m.title} P&L ${m.big}`);

    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 300 80");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.classList.add("sc-spark");
    const p = sparkPath(m.curve, 300, 80);
    const gradId = "scg" + Math.random().toString(36).slice(2, 7);
    const defs = document.createElementNS(NS, "defs");
    const lg = document.createElementNS(NS, "linearGradient");
    lg.id = gradId; lg.setAttribute("x1", "0"); lg.setAttribute("x2", "0"); lg.setAttribute("y1", "0"); lg.setAttribute("y2", "1");
    [["0", "0.45"], ["1", "0"]].forEach(([o, a]) => { const s = document.createElementNS(NS, "stop"); s.setAttribute("offset", o); s.setAttribute("stop-color", "currentColor"); s.setAttribute("stop-opacity", a); lg.append(s); });
    defs.append(lg);
    const area = document.createElementNS(NS, "path"); area.setAttribute("d", p.area); area.setAttribute("fill", `url(#${gradId})`);
    const line = document.createElementNS(NS, "path"); line.setAttribute("d", p.line); line.setAttribute("class", "sc-line");
    svg.append(defs, area, line);

    const stats = h("div", "sc-stats");
    m.stats.forEach((s) => { const c = h("div", "sc-stat"); c.append(h("span", "", s.v), h("small", "", s.k)); stats.append(c); });

    const foot = h("div", "sc-foot");
    const chips = h("div", "sc-chips");
    if (m.paid) chips.append(h("span", "paid", "💸 " + m.paid));
    (m.symbols.length ? m.symbols : ["No trades yet"]).forEach((s) => chips.append(h("span", "", s)));
    const brand = h("span", "sc-brand");
    const NS2 = "http://www.w3.org/2000/svg", mk = document.createElementNS(NS2, "svg"), use = document.createElementNS(NS2, "use");
    mk.setAttribute("class", "mark"); mk.setAttribute("aria-hidden", "true"); use.setAttribute("href", "#i-wdt"); mk.append(use);
    brand.append(mk, document.createTextNode("WDT Trade Journal"));
    foot.append(chips, brand);

    container.replaceChildren(top, period, big, svg, stats, foot);
  }

  // ---------------------------------------------------------------- canvas export
  const TONES = {
    up:   { a: "#19e58f", b: "#00b3ff", glow: "rgba(25,229,143,0.55)", text: "#5dffb8" },
    down: { a: "#ff4d6d", b: "#ff9a3d", glow: "rgba(255,77,109,0.5)", text: "#ff8095" },
    flat: { a: "#7c8cff", b: "#b26bff", glow: "rgba(124,140,255,0.45)", text: "#c3cbff" },
  };

  function roundRect(ctx, x, y, w, hh, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + hh, r);
    ctx.arcTo(x + w, y + hh, x, y + hh, r);
    ctx.arcTo(x, y + hh, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fitFont(ctx, text, weight, maxSize, maxWidth) {
    let size = maxSize;
    const fam = '-apple-system, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif';
    do { ctx.font = `${weight} ${size}px ${fam}`; size -= 4; } while (ctx.measureText(text).width > maxWidth && size > 40);
    return ctx.font;
  }

  // The WDT monogram (same shapes as #i-wdt in index.html), drawn w wide (height ~ w/2).
  function drawMark(ctx, x, y, w, colour) {
    const k = w / 96, c = document.createElement("canvas");
    c.width = Math.ceil(w); c.height = Math.ceil(46 * k);
    const g = c.getContext("2d");
    g.scale(k, k); g.translate(-2, -27);
    const gr = g.createLinearGradient(0, 27, 100, 73);
    gr.addColorStop(0, "#6e8bff"); gr.addColorStop(0.55, "#b26bff"); gr.addColorStop(1, "#ff5fa2");
    g.strokeStyle = colour || gr; g.lineWidth = 8.5; g.lineJoin = "miter"; g.miterLimit = 1.5;
    g.beginPath(); g.moveTo(6, 34); g.lineTo(13, 66); g.lineTo(20, 44); g.lineTo(27, 66); g.lineTo(34, 34); g.stroke();
    g.beginPath(); g.moveTo(42, 34); g.lineTo(42, 66); g.lineTo(48, 66); g.ellipse(48, 50, 15, 16, 0, Math.PI / 2, -Math.PI / 2, true); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(70, 37); g.lineTo(95, 37); g.moveTo(82.5, 37); g.lineTo(82.5, 66); g.stroke();
    g.globalCompositeOperation = "destination-out"; g.lineWidth = 7;
    g.beginPath(); g.moveTo(4, 22); g.lineTo(96, 78); g.stroke();
    ctx.drawImage(c, x, y);
  }

  function drawCard(m) {
    const W = 1080, H = 1350;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const t = TONES[m.tone];
    const FAM = '-apple-system, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif';

    // Background with soft colour blooms.
    ctx.fillStyle = "#07080d";
    ctx.fillRect(0, 0, W, H);
    const bloom = (x, y, r, col) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); };
    bloom(180, 220, 700, t.glow);
    bloom(980, 1180, 760, t.b + "55");
    bloom(900, 160, 420, "rgba(120,90,255,0.25)");

    // Glass card.
    const x = 70, y = 90, w = W - 140, hh = H - 180;
    ctx.save();
    roundRect(ctx, x, y, w, hh, 64);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.fill();
    const edge = ctx.createLinearGradient(x, y, x + w, y + hh);
    edge.addColorStop(0, "rgba(255,255,255,0.45)");
    edge.addColorStop(0.5, "rgba(255,255,255,0.08)");
    edge.addColorStop(1, "rgba(255,255,255,0.25)");
    ctx.strokeStyle = edge; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.restore();

    const L = x + 70, R = x + w - 70;

    // Avatar + name.
    ctx.beginPath(); ctx.arc(L + 34, y + 110, 34, 0, Math.PI * 2);
    const av = ctx.createLinearGradient(L, y + 76, L + 68, y + 144); av.addColorStop(0, t.a); av.addColorStop(1, t.b);
    ctx.fillStyle = av; ctx.fill();
    if (m.avatarBitmap) {
      ctx.save(); ctx.beginPath(); ctx.arc(L + 34, y + 110, 33, 0, Math.PI * 2); ctx.clip();
      const b = m.avatarBitmap, side = Math.min(b.width, b.height);
      ctx.drawImage(b, (b.width - side) / 2, (b.height - side) / 2, side, side, L, y + 76, 68, 68);
      ctx.restore();
    } else {
      ctx.fillStyle = "#06120c"; ctx.font = `700 34px ${FAM}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText((m.name || "?").slice(0, 1).toUpperCase(), L + 34, y + 112);
    }
    ctx.textBaseline = "middle";
    ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = `600 38px ${FAM}`;
    ctx.fillText(m.name, L + 88, y + 112);
    ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `700 28px ${FAM}`;
    ctx.fillText("P&L", R, y + 112);

    // Period.
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.font = `700 52px ${FAM}`;
    ctx.fillText(m.title, L, y + 260);
    ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `500 34px ${FAM}`;
    ctx.fillText(m.sub, L, y + 310);

    // The big number, with gradient + glow.
    ctx.font = fitFont(ctx, m.big, 800, 190, R - L);
    const g = ctx.createLinearGradient(L, 0, R, 0); g.addColorStop(0, t.a); g.addColorStop(1, t.b);
    ctx.save(); ctx.shadowColor = t.glow; ctx.shadowBlur = 60; ctx.fillStyle = g;
    ctx.fillText(m.big, L - 6, y + 510); ctx.restore();

    // Sparkline.
    const sx = L, sy = y + 570, sw = R - L, sh = 230;
    const pts = m.curve.length > 1 ? m.curve : [0, 0];
    const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
    const P = pts.map((v, i) => [sx + (i / (pts.length - 1)) * sw, sy + 10 + (1 - (v - min) / span) * (sh - 20)]);
    ctx.beginPath(); P.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.lineTo(P.at(-1)[0], sy + sh); ctx.lineTo(P[0][0], sy + sh); ctx.closePath();
    const fill = ctx.createLinearGradient(0, sy, 0, sy + sh); fill.addColorStop(0, t.a + "66"); fill.addColorStop(1, t.a + "00");
    ctx.fillStyle = fill; ctx.fill();
    ctx.beginPath(); P.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.strokeStyle = g; ctx.lineWidth = 6; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.save(); ctx.shadowColor = t.glow; ctx.shadowBlur = 24; ctx.stroke(); ctx.restore();
    const last = P.at(-1);
    ctx.beginPath(); ctx.arc(last[0], last[1], 11, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();

    // Stats row.
    const top = y + 880, colW = (R - L) / 4;
    m.stats.forEach((s, i) => {
      const cx = L + colW * i;
      let size = 54; ctx.font = `700 ${size}px ${FAM}`;
      while (size > 30 && ctx.measureText(s.v).width > colW - 20) ctx.font = `700 ${(size -= 2)}px ${FAM}`; // long values shrink instead of overlapping
      ctx.fillStyle = "#fff"; ctx.fillText(s.v, cx, top);
      ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `500 28px ${FAM}`; ctx.fillText(s.k, cx, top + 46);
    });

    // Divider + chips + brand.
    ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(L, top + 100, R - L, 2);
    let cx = L; const cy = top + 150;
    ctx.font = `600 26px ${FAM}`;
    const brandW = ctx.measureText("WDT Trade Journal").width + 90;
    ctx.font = `600 28px ${FAM}`;
    const chipList = [...(m.paid ? [m.paid] : []), ...(m.symbols.length ? m.symbols : m.paid ? [] : ["No trades yet"])];
    chipList.forEach((s, i) => {
      const isPaid = m.paid && i === 0;
      const tw = ctx.measureText(s).width + 44;
      if (cx + tw > R - brandW) return; // keep chips clear of the brand mark
      roundRect(ctx, cx, cy, tw, 54, 27);
      if (isPaid) { const gg = ctx.createLinearGradient(cx, cy, cx + tw, cy + 54); gg.addColorStop(0, "#ffd66b"); gg.addColorStop(1, "#ffb020"); ctx.fillStyle = gg; }
      else ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fill();
      ctx.strokeStyle = isPaid ? "rgba(255,214,107,0.9)" : "rgba(255,255,255,0.18)"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = isPaid ? "#2a1a00" : "#fff"; ctx.fillText(s, cx + 22, cy + 37);
      cx += tw + 14;
    });
    ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.font = `600 26px ${FAM}`;
    const bw = ctx.measureText("WDT Trade Journal").width;
    ctx.fillText("WDT Trade Journal", R, cy + 37);
    drawMark(ctx, R - bw - 64, cy + 15, 52);
    return c;
  }

  // ---------------------------------------------------------------- the quiet scenes
  // Just the number, a few words and a view. One drawing for both the page and the saved image.
  const SCENES = { penthouse: "scenes/penthouse.webp?v=1", drive: "scenes/drive.webp?v=1" };
  const scenes = new Map();
  function loadScene(style) {
    if (!SCENES[style]) return Promise.resolve(null);
    if (!scenes.has(style)) {
      const img = new Image();
      img.src = SCENES[style];
      scenes.set(style, img.decode().then(() => img, () => { scenes.delete(style); return null; }));
    }
    return scenes.get(style);
  }

  // `text`: a line on its own (slideshow). Otherwise the number with a caption under it.
  function drawQuiet(img, m, { turn = 0, text = null, mark = true } = {}) {
    const W = 1080, H = 1920, mid = W / 2;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const FAM = '-apple-system, "SF Pro Display", "Inter", "Segoe UI", Roboto, system-ui, sans-serif';
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if (img) ctx.drawImage(img, 0, 0, W, H);
    else {
      const g = ctx.createRadialGradient(mid, 760, 0, mid, 760, 900);
      g.addColorStop(0, "#17181c"); g.addColorStop(1, "#000");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 28;
    const write = (s, y, weight, size, colour, spacing = "0px") => {
      ctx.fillStyle = colour;
      if ("letterSpacing" in ctx) ctx.letterSpacing = spacing;
      do { ctx.font = `${weight} ${size}px ${FAM}`; size -= 2; } while (ctx.measureText(s).width > W - 200 && size > 24);
      ctx.fillText(s, mid, y);
    };
    if (text !== null) write(text, 770, 500, 58, "#fff");
    else {
      write((m.period === "day" ? m.sub : m.period === "week" ? `${m.title}, ${m.sub}` : m.title).toLowerCase(), 600, 500, 32, "rgba(255,255,255,0.62)", "1px");
      write(m.big.replace(/^\+(?=\$)/, ""), 765, 700, 172, "#fff", "-5px");
      write(Voice.caption(m.tone, turn, new Date((m.period === "day" ? m.start : new Date().toLocaleDateString("en-CA")) + "T12:00")), 860, 500, 42, "rgba(255,255,255,0.86)");
      if (m.paid) write(m.paid.toLowerCase(), 930, 500, 32, "rgba(255,255,255,0.55)");
    }
    if (mark) { ctx.shadowBlur = 0; ctx.globalAlpha = 0.5; drawMark(ctx, mid - 34, 1500, 68, "#fff"); ctx.globalAlpha = 1; }
    return c;
  }

  let quietJob = 0;
  async function renderQuiet(container, m, style, turn) {
    const job = ++quietJob;
    container.setAttribute("aria-label", `${m.title} P&L ${m.big}`);
    const img = await loadScene(style);
    if (job !== quietJob || !container.classList.contains("quiet")) return; // a newer card replaced this one
    const c = drawQuiet(img, m, { turn });
    c.setAttribute("aria-hidden", "true");
    container.replaceChildren(c);
  }

  const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, "image/png"));

  // The picture is fetched as data (not drawn from an <img>) so the canvas can still be saved.
  // data: and blob: pictures are local, so an <img> is safe to draw from.
  async function loadBitmap(url) {
    try {
      if (/^(data|blob):/.test(url)) {
        const img = new Image(); img.src = url; await img.decode();
        return await createImageBitmap(img);
      }
      const r = await fetch(url); if (!r.ok) return null; return await createImageBitmap(await r.blob());
    } catch { return null; }
  }

  // The pictures to post: one card, or three slides (a line, the number, a line).
  async function pictures(m, { style, turn, slides }) {
    if (style === "stats") return [drawCard({ ...m, avatarBitmap: m.avatar ? await loadBitmap(m.avatar) : null })];
    const img = await loadScene(style);
    if (!slides) return [drawQuiet(img, m, { turn })];
    const [before, after] = Voice.story(m.tone, turn);
    return [drawQuiet(img, m, { text: before, mark: false }), drawQuiet(img, m, { turn }), drawQuiet(null, m, { text: after })];
  }

  async function exportCard(m, { share = false, style = "stats", turn = 0, slides = false } = {}) {
    const blobs = await Promise.all((await pictures(m, { style, turn, slides })).map(toBlob));
    const base = `pnl-${m.title.toLowerCase().replace(/\s+/g, "-")}-${new Date().toLocaleDateString("en-CA")}`;
    const files = blobs.map((b, i) => new File([b], blobs.length > 1 ? `${base}-${i + 1}.png` : `${base}.png`, { type: "image/png" }));
    if (share && navigator.canShare?.({ files })) {
      try { await navigator.share({ files }); return "shared"; }
      catch (e) { if (e.name === "AbortError") return "cancelled"; }
    }
    for (const [i, file] of files.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 350)); // browsers drop downloads that start together
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    return "saved";
  }

  const canShareFiles = () => {
    try { return Boolean(navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] })); }
    catch { return false; }
  };

  window.ShareCard = { model, renderCard, drawCard, exportCard, canShareFiles, fmtMoney };
})();
