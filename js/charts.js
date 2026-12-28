// The hand-drawn charts on Analytics: bars that swell when you point at them, the trading day dial, and a
// line for each instrument. Also the losing streak warning on Home. Helpers like el() and state come from app.js.
"use strict";

const svgNode = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

// ---------------------------------------------------------------- swelling bars
// A Chart.js plugin for every bar chart. Bars are thin until you point at one or tap it; then it widens
// and shows its number. `chart.$say(index)` is the text above the bar.
const swellBars = {
  id: "swellBars",
  beforeInit(chart) { chart.$swell = { at: -1, sizes: [], raf: 0 }; },
  afterDestroy(chart) { cancelAnimationFrame(chart.$swell?.raf); },
  afterEvent(chart, { event, inChartArea }) {
    const hit = event.type !== "mouseout" && inChartArea ? chart.getElementsAtEventForMode(event, "index", { intersect: false }, false)[0] : null;
    swellTo(chart, hit ? hit.index : -1);
  },
  beforeDatasetsDraw(chart) {
    const bars = chart.getDatasetMeta(0).data, step = chart.chartArea.width / Math.max(1, bars.length);
    const wide = Math.min(56, step * 0.78), thin = Math.min(9, wide * 0.4);
    bars.forEach((b, i) => { b.width = thin + (wide - thin) * (chart.$swell.sizes[i] || 0); });
  },
  afterDatasetsDraw(chart) {
    const { sizes } = chart.$swell, { ctx, chartArea: area } = chart, bars = chart.getDatasetMeta(0).data;
    bars.forEach((b, i) => {
      if (!(sizes[i] > 0.02)) return;
      const down = chart.data.datasets[0].data[i] < 0, text = chart.$say(i);
      ctx.save();
      ctx.globalAlpha = Math.min(1, sizes[i]);
      ctx.font = "600 13px Inter, system-ui, sans-serif";
      ctx.fillStyle = cssVar("--text");
      ctx.textAlign = "center";
      ctx.textBaseline = down ? "top" : "bottom";
      const half = ctx.measureText(text).width / 2;
      ctx.fillText(text, Math.max(area.left + half, Math.min(area.right - half, b.x)), b.y + (down ? 7 : -7));
      ctx.restore();
    });
  },
};
function swellTo(chart, at) {
  const s = chart.$swell;
  if (s.at === at) return;
  s.at = at;
  cancelAnimationFrame(s.raf);
  const step = () => {
    let moving = false;
    for (let i = 0; i < chart.getDatasetMeta(0).data.length; i++) {
      const to = i === s.at ? 1 : 0, now = s.sizes[i] || 0, next = FX.reduced() || Math.abs(to - now) < 0.01 ? to : now + (to - now) * 0.24;
      s.sizes[i] = next;
      moving ||= next !== to;
    }
    chart.draw();
    if (moving) s.raf = requestAnimationFrame(step);
  };
  s.raf = requestAnimationFrame(step);
}

// ---------------------------------------------------------------- the trading day dial
// The New York day as a clock face, midnight at the top. Each half hour is a spoke of dots: green made money,
// red lost it, and more lit dots means more. Point at one or tap it to read it, then tap the middle for its trades.
const DIAL = { slots: 48, dots: 9, inner: 47, outer: 95 };
let dialPick = null; // the half hour you last chose, as minutes from midnight
function dayDial(slots) {
  const byStart = new Map(slots.filter((s) => s.trades.length).map((s) => [s.start, s])), most = Math.max(1, ...[...byStart.values()].map((s) => Math.abs(s.net)));
  const starts = [...byStart.keys()].sort((a, b) => a - b), best = S.standout(slots, 1);
  let at = byStart.has(dialPick) ? dialPick : best ? best.start : starts[0];
  const spokes = Array.from({ length: DIAL.slots }, (_, i) => {
    const start = i * 30, s = byStart.get(start), a = ((i + 0.5) / DIAL.slots) * 2 * Math.PI;
    const lit = s && s.net ? Math.max(1, Math.round((Math.abs(s.net) / most) * DIAL.dots)) : 0;
    return svgNode("g", { class: `spoke ${s ? pnlClass(s.net) || "even" : ""}`, "data-start": start },
      ...Array.from({ length: DIAL.dots }, (_, d) => {
        const r = DIAL.inner + (d / (DIAL.dots - 1)) * (DIAL.outer - DIAL.inner);
        return svgNode("circle", { cx: (Math.sin(a) * r).toFixed(2), cy: (-Math.cos(a) * r).toFixed(2), r: d < lit ? 1.75 : 0.85, class: d < lit ? "lit" : null, style: d < lit ? `--n:${i + d}` : null });
      }));
  });
  const hours = [[0, "12 AM", 0, -103], [6, "6 AM", 104, 3], [12, "Noon", 0, 111], [18, "6 PM", -104, 3]]
    .map(([, name, x, y]) => svgNode("text", { x, y, "text-anchor": x > 0 ? "start" : x < 0 ? "end" : "middle", class: "dial-hour" }, name));
  const net = svgNode("text", { y: -2, "text-anchor": "middle", class: "dial-net" }), when = svgNode("text", { y: 11, "text-anchor": "middle", class: "dial-when" }), many = svgNode("text", { y: 21, "text-anchor": "middle", class: "dial-when" });
  const middle = svgNode("g", { class: "dial-middle" }, svgNode("circle", { r: 40 }), net, when, many);
  const svg = svgNode("svg", { class: "dial", viewBox: "-134 -116 268 232", tabindex: 0, role: "slider", "aria-label": "Half hour, New York time", "aria-valuemin": 0, "aria-valuemax": 1410 }, ...spokes, ...hours, middle);
  const open = () => { const s = byStart.get(at); if (s) openTradeList(halfHourLabel(at), s.trades, [], svg, "New York time"); };
  const show = (start) => {
    at = start;
    const s = byStart.get(start);
    spokes.forEach((n, i) => n.classList.toggle("on", i * 30 === start));
    net.textContent = s ? signedMoney(s.net) : "–";
    net.setAttribute("class", `dial-net ${s ? pnlClass(s.net) : ""} ${net.textContent.length > 9 ? "long" : ""}`);
    when.textContent = clockLabel(start);
    many.textContent = s ? plural(s.trades.length, "trade") : "No trades";
    middle.classList.toggle("open", Boolean(s));
    svg.setAttribute("aria-valuenow", start);
    svg.setAttribute("aria-valuetext", `${halfHourLabel(start)}: ${s ? `${signedMoney(s.net)}, ${plural(s.trades.length, "trade")}` : "no trades"}`);
  };
  // The spoke under the pointer, or null in the middle and outside the ring.
  const spokeAt = (e) => {
    const box = svg.getBoundingClientRect(), scale = Math.min(box.width / 268, box.height / 232);
    const x = (e.clientX - box.left - box.width / 2) / scale, y = (e.clientY - box.top - box.height / 2) / scale, r = Math.hypot(x, y);
    return r < 41 ? "middle" : r > 101 ? null : (Math.floor((((Math.atan2(x, -y) / (2 * Math.PI)) + 1) % 1) * DIAL.slots) % DIAL.slots) * 30;
  };
  svg.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; const p = spokeAt(e); if (typeof p === "number" && p !== at) show(p); });
  svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") show(byStart.has(dialPick) ? dialPick : best ? best.start : starts[0]); });
  svg.addEventListener("click", (e) => {
    const p = spokeAt(e);
    if (p === "middle") return open();
    if (p === null) return;
    // A finger is wider than a spoke, so a near miss counts as the traded half hour beside it.
    const near = [p, (p + 30) % 1440, (p + 1410) % 1440].find((x) => byStart.has(x)) ?? p;
    if (byStart.has(near)) dialPick = near;
    show(near);
  });
  svg.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); return open(); }
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const i = starts.indexOf(at);
    dialPick = starts[(i + by + starts.length) % starts.length];
    show(dialPick);
  });
  show(at);
  return svg;
}

// ---------------------------------------------------------------- a line for each instrument
const instrumentTitle = (group) => S.groupName(group) || group;
function renderInstrumentLines(trades) {
  $("#instrumentLines").replaceChildren(...lineRows(S.instrumentLines(trades), instrumentTitle));
  // Which of futures, forex and options makes the money. Only for someone who trades more than one.
  const kinds = S.instrumentLines(trades, S.kindOf);
  $("#kindPanel").classList.toggle("hidden", kinds.length < 2);
  $("#kindLines").replaceChildren(...lineRows(kinds, capital, capital));
}
function lineRows(list, title, label = (x) => x) {
  const most = Math.max(1, ...list.map((x) => x.trades.length));
  return list.length ? list.map((x) => {
    const s = S.summary(x.trades), low = Math.min(...x.curve), high = Math.max(...x.curve), span = high - low || 1;
    const y = (v) => 34 - ((v - low) / span) * 28, points = x.curve.map((v, i) => `${((i / (x.curve.length - 1)) * 200).toFixed(1)},${y(v).toFixed(1)}`);
    const slipping = x.net > 0 && x.recent && x.recent.net < 0, back = x.net < 0 && x.recent && x.recent.net > 0;
    return el("button", { class: `ins-row ${pnlClass(x.net)}`, type: "button", onclick: (e) => openTradeList(title(x.symbol), x.trades, [], e.currentTarget) },
      el("span", { class: "ins-name" }, el("b", {}, label(x.symbol)), el("small", {}, `${plural(x.trades.length, "trade")}${s.wins + s.losses ? ` · ${Math.round(s.winRate)}% won` : ""}`),
        el("i", { class: "ins-share", style: `width:${Math.max(6, (x.trades.length / most) * 100)}%`, "aria-hidden": "true" })),
      svgNode("svg", { class: "ins-line", viewBox: "0 0 200 40", preserveAspectRatio: "none", "aria-hidden": "true" },
        svgNode("line", { x1: 0, x2: 200, y1: y(0), y2: y(0) }), svgNode("polyline", { points: points.join(" ") })),
      el("span", { class: "ins-net" }, el("b", { class: pnlClass(x.net) }, signedMoney(x.net)),
        x.recent ? el("small", { class: slipping ? "warn-text" : "" }, `${slipping ? "Slipping, " : back ? "Coming back, " : ""}${signedMoney(x.recent.net)} over the last ${x.recent.count}`) : el("small", {}, "Early days")));
  }) : [el("p", { class: "muted small" }, "Log a trade and its instrument gets a line here.")];
}

// ---------------------------------------------------------------- Home: after losses in a row
// Shown while you're on a losing streak you added to in the last few days, with how your next trade has gone before.
function renderStreakRow() {
  const box = $("#streakRow"), trades = viewingMe() ? S.collapseCopies(myTrades()) : [], x = S.afterLosses(trades, myTz());
  const last = x && Math.round((Date.parse(today()) - Date.parse(x.lastDate)) / 86400000);
  if (!x || last > 4) return box.replaceChildren();
  const g = x.next, s = S.summary(g), rest = S.summary(x.rest), enough = s.wins + s.losses >= S.MIN_SAMPLE + 2;
  const worse = enough && s.avgPnl < rest.avgPnl;
  const text = !enough ? "Not enough history yet to say how your next one goes. Slow down and wait for your setup."
    : `After ${x.after} or more, your next trade wins ${Math.round(s.winRate)}% of the time and averages ${signedMoney(s.avgPnl)}. Your other trades average ${signedMoney(rest.avgPnl)}.`;
  box.replaceChildren(el(g.length ? "button" : "div", { class: `streak-row glass ${worse || !enough ? "caution" : ""}`, type: g.length ? "button" : null,
    onclick: g.length ? (e) => openTradeList(`Your next trade after ${x.after}+ losses`, g, [], e.currentTarget) : null },
    el("span", { class: "streak-pips", "aria-hidden": "true" }, ...Array.from({ length: Math.min(6, x.count) }, () => el("i"))),
    el("span", {}, el("b", {}, `${x.count} losses in a row`), el("small", {}, el("span", { class: "full" }, text), el("span", { class: "short" }, enough ? `Your next one wins ${Math.round(s.winRate)}% of the time` : "Slow down, wait for your setup")))));
}
