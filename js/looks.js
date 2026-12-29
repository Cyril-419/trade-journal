// Pictures made from the numbers: the P&L line behind the car, the session clock, the small pictures on the
// stat cards, the last 20 trades, Journal's Days and Highlights, and the car at the top of each page.
// Loads before app.js but only runs once app.js is there, and uses its helpers. The maths is in records.js.
"use strict";

const svgEl = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids.filter(Boolean));
  return n;
};
const tone = (n) => (n < 0 ? "var(--neg)" : "var(--pos)");
let fadeCount = 0; // gradients need an id each

// The path through `values`, drawn left to right in a w by h box. It never bulges past a value.
function linePath(values, w, h, pad = 2) {
  const lo = Math.min(...values), span = Math.max(...values) - lo || 1;
  const pts = values.map((v, i) => [i / Math.max(1, values.length - 1) * w, pad + (1 - (v - lo) / span) * (h - pad * 2)].map((n) => +n.toFixed(1)));
  return pts.slice(1).reduce((d, [x, y], i) => { const [px, py] = pts[i], mid = (px + x) / 2; return `${d}C${mid} ${py} ${mid} ${y} ${x} ${y}`; }, `M${pts[0]}`);
}
const running = (trades) => { let sum = 0; return [0, ...trades.map((t) => (sum = S.round2(sum + S.tradePnl(t))))]; };

// A line with a fade under it. Stretches to fit whatever holds it.
function sparkLine(values, color, { w = 200, h = 40, cls = "spark", bottom = h } = {}) {
  const id = `fade${++fadeCount}`, d = linePath(values, w, h);
  return svgEl("svg", { class: cls, viewBox: `0 0 ${w} ${bottom}`, preserveAspectRatio: "none", "aria-hidden": "true" },
    svgEl("defs", {}, svgEl("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      svgEl("stop", { offset: 0, style: `stop-color:${color};stop-opacity:.3` }), svgEl("stop", { offset: 1, style: `stop-color:${color};stop-opacity:0` }))),
    svgEl("path", { class: "spark-fill", d: `${d}L${w} ${bottom}L0 ${bottom}Z`, fill: `url(#${id})` }),
    svgEl("path", { class: "spark-line", d, pathLength: 1, style: `stroke:${color}` }));
}

// ---------------------------------------------------------------- Home: the P&L line
// On a phone the arch fills the screen and would hide the line, so there it runs across the floor in front of the car.
// On wide screens it runs behind the car. The picture is drawn on top
// with only its bright parts showing, and the opening of the arch is cut out so the P&L stays easy to read.
let curveKey = "";
function renderHeroCurve(trades) {
  const scene = $("#stageScene"), W = scene.clientWidth, H = scene.clientHeight, pic = $("#heroCar").clientWidth;
  const list = S.sortByDate(trades), old = $(".stage .hero-curve"), phone = innerWidth <= 860;
  if (list.length < 2 || !W || (!phone && W < 760)) { old?.remove(); curveKey = ""; return; }
  const values = running(list), light = document.body.dataset.theme === "light", key = [`${W}${phone}${light}`, state.viewing, values.length, ...values.slice(-3), values[1]].join();
  if (old && key === curveKey) return;
  const sameLine = old && curveKey.slice(curveKey.indexOf(",")) === key.slice(key.indexOf(",")); // only the window changed size
  curveKey = key;
  if (phone) {
    const line = sparkLine(values, tone(values.at(-1)), { w: W, h: 56, cls: "hero-curve on-floor", bottom: 84 });
    line.classList.toggle("still", Boolean(sameLine) || FX.reduced());
    old?.remove();
    $("#heroStats").before(line);
    return;
  }
  const curve = sparkLine(values, tone(values.at(-1)), { w: W, h: Math.round(H * 0.5), cls: "hero-curve", bottom: Math.round(H * 0.82) });
  curve.classList.toggle("still", Boolean(sameLine) || FX.reduced());
  // The arch in the pictures, measured from their middle: the hole's edge runs along the middle of the white ring.
  const c = W / 2, side = pic * 0.248, neck = pic * 0.13, y = (n) => (n * H - H * 0.12).toFixed(1);
  const ring = `M${c - side} ${y(1)}V${y(0.6)}C${c - side} ${y(0.24)} ${c - neck} ${y(0.09)} ${c} ${y(0.09)}C${c + neck} ${y(0.09)} ${c + side} ${y(0.24)} ${c + side} ${y(0.6)}V${y(1)}Z`;
  // Light mode's arch is slimmer and set into the wall. The line ends at its edge, and above the floor.
  const niche = Array.from({ length: 65 }, (_, i) => {
    const a = Math.PI * i / 64, e = 2 / 2.25;
    return `${(c + pic * 0.2305 * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e).toFixed(1)} ${(H * 0.38 + pic * (0.1112 - 0.2815 * Math.sin(a) ** e)).toFixed(1)}`;
  });
  const hole = light ? `M${niche.join("L")}Z` : ring;
  const id = `hole${fadeCount}`;
  curve.querySelector("defs").append(svgEl("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: -H, width: W, height: H * 3 },
    svgEl("rect", { x: 0, y: -H, width: W, height: light ? H * 1.38 + pic * 0.1112 : H * 3, fill: "#fff" }), svgEl("path", { d: hole, fill: "#000" })));
  curve.append(svgEl("g", { mask: `url(#${id})` }, ...curve.querySelectorAll(".spark-fill, .spark-line")));
  old?.remove();
  scene.prepend(curve);
}

// ---------------------------------------------------------------- Home: session clock
const untilText = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
};
const localTime = (ms, extra = {}) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: myTz(), ...extra });
function renderSessionClock() {
  const c = Records.sessionClock(), hide = state.settings.hideAmounts;
  const trades = S.tradesInRange(statsTrades(), S.periodRange(state.period, new Date()));
  const by = new Map(c.sessions.map((s) => [s.id, []]));
  let none = 0;
  for (const t of trades) { const list = by.get(S.sessionOf(t, accountTz(t))); if (list) list.push(t); else none++; }
  const live = c.sessions.find((s) => s.id === c.id);
  const headline = live ? `${live.name} is open` : c.state === "break" ? "Daily break" : "Futures are closed";
  const when = live ? `closes in ${untilText(c.until - Date.now())}` : `${c.state === "break" ? "back" : "open"} in ${untilText(c.until - Date.now())}`;
  const seg = (s) => `flex:${Math.round((s.to - s.from) / 60000)} 1 0`;
  $("#sessionClock").replaceChildren(
    el("div", { class: "sess-top" }, el("h3", {}, headline), el("span", { class: "muted" }, when)),
    el("div", { class: "sess-bar", "aria-hidden": "true" }, ...c.sessions.map((s) => el("span", { class: s.id === c.id ? "now" : "", style: seg(s) }, el("i", { style: `width:${s.done * 100}%` })))),
    el("div", { class: "sess-labels" }, ...c.sessions.map((s) => {
      const list = by.get(s.id), net = S.round2(list.reduce((a, t) => a + S.tradePnl(t), 0)), r = S.round2(list.reduce((a, t) => a + (S.rMultiple(t) ?? 0), 0));
      const range = `${localTime(s.from)} to ${localTime(s.to)}`;
      return el("button", { type: "button", style: seg(s), disabled: list.length ? null : "", onclick: (e) => openTradeList(s.name, list, [], e.currentTarget, HERO_LABEL[state.period]) },
        el("b", {}, s.name),
        el("span", { class: `sess-net ${list.length ? pnlClass(net) : "muted"}` }, list.length ? (hide ? fmtR(r) : signedMoney(net)) : "No trades"),
        el("small", {}, range));
    })),
    el("p", { class: "muted small" }, `Your results ${HERO_LABEL[state.period].toLowerCase()}, times on your clock. Holiday hours aren't included.${none ? ` ${plural(none, "trade")} with no session left out.` : ""}`));
}
// Keep it right while Home stays open. Nothing runs on other pages or in a hidden tab.
const tickClock = () => { if (!document.hidden && document.body.dataset.page === "home" && state.me && !document.body.classList.contains("at-intro")) renderSessionClock(); };
setInterval(tickClock, 30000);
document.addEventListener("visibilitychange", tickClock);

// ---------------------------------------------------------------- Home: stat cards and the last 20 trades
const barPic = (percent, mark) => el("span", { class: "stat-bar", "aria-hidden": "true" },
  el("i", { style: `width:${Math.max(0, Math.min(100, percent))}%` }), mark === null ? null : el("em", { style: `left:${Math.min(100, mark)}%` }));

function statCards(trades, s) {
  const list = S.sortByDate(trades), need = Records.breakEvenRate(s), below = Records.belowHigh(list), decided = s.wins + s.losses;
  const rs = list.map(S.rMultiple).filter((r) => r !== null).slice(-24);
  const biggest = Math.max(1, ...rs.map(Math.abs));
  const rBars = el("span", { class: "stat-r", "aria-hidden": "true" }, ...rs.map((r) => el("i", { class: r < 0 ? "neg" : "pos", style: `height:${Math.max(4, Math.abs(r) / biggest * 50)}%` })));
  const loss = Math.abs(s.avgLoss), pf = s.profitFactor;
  const card = (label, value, cls, pic, note) => el("div", { class: "card glass" }, el("span", { class: "label" }, label), el("span", { class: `value ${cls}` }, value), list.length ? pic : null, list.length && note ? el("small", { class: "stat-note" }, note) : null);
  return [
    card("Net P&L", signedMoney(s.netPnl), pnlClass(s.netPnl), sparkLine(running(list), tone(s.netPnl), { h: 34, cls: "spark stat-pic" }), "since the first trade"),
    card("Win rate", decided ? s.winRate.toFixed(1) + "%" : "–", "", barPic(s.winRate, need), need === null ? "wins and losses" : `${need.toFixed(0)}% needed to break even`),
    // 3 fills the bar, so break even sits a third of the way along.
    card("Profit factor", pf === Infinity ? "∞" : s.totalTrades ? pf.toFixed(2) : "–", "", barPic(Math.min(pf, 3) / 3 * 100, 100 / 3), "1.00 is break even"),
    card("Avg R", fmtR(s.avgR), s.avgR === null ? "" : pnlClass(s.avgR), rs.length ? rBars : null, rs.length ? `last ${plural(rs.length, "trade")} with a stop` : "Add a stop to see R"),
    card("Avg win", money(s.avgWin), "pos", loss || s.avgWin ? el("span", { class: "stat-split", "aria-hidden": "true" }, el("i", { class: "pos", style: `flex:${s.avgWin}` }), el("i", { class: "neg", style: `flex:${loss}` })) : null, `${money(s.avgLoss)} avg loss${loss && s.avgWin ? ` · ${(s.avgWin / loss).toFixed(2)}x` : ""}`),
    card("Max drawdown", s.maxDrawdown ? money(-s.maxDrawdown) : "$0.00", s.maxDrawdown ? "neg" : "", sparkLine([0, ...below], "var(--neg)", { h: 34, cls: "spark stat-pic" }), below.at(-1) < 0 ? `${money(below.at(-1))} under the high now` : "at the high now"),
  ];
}

// The last 20 results, oldest on the left. Each one opens its trade.
function renderForm(trades) {
  const last = S.sortByDate(trades).slice(-20), box = $("#lastTrades");
  box.classList.toggle("hidden", !last.length);
  const word = { win: "Won", loss: "Lost" };
  box.replaceChildren(...last.map((t) => {
    const o = S.outcome(t), label = `${word[o] || "Break even"} ${signedMoney(S.tradePnl(t))}, ${S.titleOf(t)}, ${dayText(t.date)}`;
    return el("button", { type: "button", class: o, title: label, "aria-label": label, onclick: (e) => openDetail(t, e.currentTarget) });
  }));
}

// ---------------------------------------------------------------- Journal: Days and Highlights
const fullDay = (date, opts = { weekday: "long", month: "short", day: "numeric" }) => new Date(date + "T12:00").toLocaleDateString("en-US", opts);
const monthDay = (date) => fullDay(date, { month: "short", day: "numeric" });
const DAYS_AT_ONCE = 40; // each row holds a drawing, so a long history comes in steps
let daysShown = DAYS_AT_ONCE;

function renderDays(trades) {
  const all = Records.days(trades).reverse();
  $("#dayList").classList.toggle("hidden", !all.length);
  $("#dayList").replaceChildren(...all.slice(0, daysShown).map((d) => {
    const s = S.summary(d.trades), year = d.start.slice(0, 4) === today().slice(0, 4) ? {} : { year: "numeric" };
    return el("button", { class: "day-row", type: "button", onclick: (e) => openTradeList(fullDay(d.start), d.trades, [], e.currentTarget) },
      el("span", {}, el("b", {}, fullDay(d.start, { weekday: "long" })), el("small", {}, fullDay(d.start, { month: "short", day: "numeric", ...year }))),
      sparkLine(running(d.trades), tone(d.net)),
      el("span", { class: "day-tags" }, ...[...new Set(d.trades.map((t) => t.symbol))].slice(0, 4).map((x) => el("span", { class: "tag" }, x))),
      el("span", { class: "day-net" }, el("b", { class: pnlClass(d.net) }, signedMoney(d.net)), el("small", {}, `${plural(d.trades.length, "trade")} · ${s.wins}W ${s.losses}L`)));
  }));
  const more = all.length - daysShown;
  $("#moreDays").classList.toggle("hidden", more <= 0);
  $("#moreDays").textContent = `Show older days (${more})`;
}

// Entry to exit against the stop, to scale.
function tradePic(t) {
  const w = 200, h = 64, dir = t.side === "short" ? -1 : 1, stop = Number(t.stop) || null;
  const run = (Number(t.exit) - Number(t.entry)) * dir, risk = stop ? Math.max(0, (Number(t.entry) - stop) * dir) : 0;
  const zero = 6 + run / (run + risk || 1) * (h - 12);
  return svgEl("svg", { class: "spark", viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: "none", "aria-hidden": "true" },
    svgEl("rect", { width: w, y: 6, height: zero - 6, style: "fill:var(--pos-soft)" }),
    svgEl("rect", { width: w, y: zero, height: h - 6 - zero, style: "fill:var(--neg-soft)" }),
    svgEl("path", { class: "spark-line", d: `M0 ${zero}L${w} 6`, pathLength: 1, style: "stroke:var(--pos)" }));
}
const winSteps = (n, shown = Math.min(n, 24)) => el("span", { class: "stat-steps", "aria-hidden": "true" }, ...Array.from({ length: shown }, (_, i) => el("i", { style: `height:${30 + 70 * (i + 1) / shown}%;opacity:${0.4 + 0.6 * (i + 1) / shown}` })));

function renderHighlights() {
  const b = Records.bests(pageTrades());
  const about = (t) => [`${S.titleOf(t)} ${S.sideWord(t)}`, t.setup, monthDay(t.date)].filter(Boolean).join(" · ");
  const span = (from, to) => (from === to ? monthDay(from) : `${monthDay(from)} to ${monthDay(to)}`);
  const card = (label, value, cls, note, pic, open) => el("button", { class: "best glass", type: "button", onclick: (e) => open(e.currentTarget) }, el("small", {}, label), el("b", { class: cls }, value), el("small", {}, note), pic);
  const cards = [
    b.trade && card("Best trade", signedMoney(S.tradePnl(b.trade)), "pos", about(b.trade), tradePic(b.trade), (from) => openDetail(b.trade, from)),
    b.day && card("Best day", signedMoney(b.day.net), "pos", `${fullDay(b.day.start)} · ${plural(b.day.trades.length, "trade")}`, sparkLine(running(b.day.trades), "var(--pos)", { h: 64 }), (from) => openTradeList("Best day", b.day.trades, [], from, fullDay(b.day.start))),
    b.week && card("Best week", signedMoney(b.week.net), "pos", `Week of ${monthDay(b.week.start)} · ${plural(b.week.trades.length, "trade")}`, sparkLine(running(b.week.trades), "var(--pos)", { h: 64 }), (from) => openTradeList("Best week", b.week.trades, [], from, `Week of ${monthDay(b.week.start)}`)),
    b.r && card("Best R", fmtR(S.rMultiple(b.r)), "pos", about(b.r), tradePic(b.r), (from) => openDetail(b.r, from)),
    // One person's run. A mixed crew run means nothing.
    state.viewing !== "all" && b.wins.length > 1 && card("Most wins in a row", String(b.wins.length), "", span(b.wins[0].date, b.wins.at(-1).date), winSteps(b.wins.length), (from) => openTradeList(`${b.wins.length} wins in a row`, b.wins, [], from)),
    state.viewing !== "all" && b.greenDays.length > 1 && card("Most green days in a row", String(b.greenDays.length), "", span(b.greenDays[0].start, b.greenDays.at(-1).start), winSteps(b.greenDays.length), (from) => openTradeList(`${b.greenDays.length} green days in a row`, b.greenDays.flatMap((d) => d.trades), [], from)),
  ].filter(Boolean);
  $("#bestCards").replaceChildren(...(cards.length ? cards : [el("p", { class: "empty" }, "Your best trade, day and week show here after your first win.")]));
}

// Journal's three views share one page, so the filters carry over from the list to the days.
function showJournalView(view) {
  $("#journal-page").dataset.view = view;
  $("#viewSelect").value = view;
  if (view !== "days") daysShown = DAYS_AT_ONCE;
  renderJournal();
}
const journalView = () => $("#journal-page").dataset.view;

// ---------------------------------------------------------------- a car at the top of each page
const PAGE_CARS = { accounts: "chiron", journal: "utopia", notebook: "utopia", playbook: "utopia", crew: "corvette", analytics: "jesko", odds: "aventador", calendar: "laferrari", settings: "cybertruck" };
function renderPageCar(page) {
  const top = $("#pageTop"), img = $("#pageCar"), car = PAGE_CARS[page];
  top.classList.toggle("has-car", Boolean(car));
  if (!car) return;
  const src = CarPics.url(CarPics.pagePic(car, state.settings.theme));
  if (img.getAttribute("src") === src) return;
  img.classList.remove("in");
  img.onload = () => img.classList.add("in");
  img.src = src;
}
