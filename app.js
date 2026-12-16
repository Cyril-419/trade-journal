// UI layer: auth flow, rendering, charts and events.
// Trading math is in stats.js, data access in store.js, effects in fx.js, the P&L card in share.js.
"use strict";

const S = window.Stats;
const Store = window.Store;
const SETTINGS_KEY = "tradeJournal.settings";

// ---------------------------------------------------------------- state
const state = {
  me: null,            // { id, email }
  profile: null,       // { id, display_name }
  names: new Map(),    // user id -> display name
  trades: [],          // everyone's trades the database lets us see
  viewing: null,       // a user id, or "all"
  period: "day",
  crewPeriod: "week",
  sort: { key: "date", dir: -1 },
  calendarMonth: new Date(),
  editing: null,       // trade being edited, or null for a new one
  shot: null,          // { blob, url } new screenshot picked in the form, or { removed: true }
  feesTouched: false,
  loadedAt: 0,
  settings: { theme: "dark", startingBalance: 50000, hideAmounts: false, introSeen: false, lastSymbol: "NQ", feePerContract: {} },
};
const charts = {};
const ui = {};

// ---------------------------------------------------------------- helpers
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactMoney = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { notation: Math.abs(n) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 });
const signedMoney = (n) => (n > 0 ? "+" : "") + money(n);
const pnlClass = (n) => (n > 0 ? "pos" : n < 0 ? "neg" : "");
const fmtR = (r) => (r === null || r === undefined ? "–" : (r > 0 ? "+" : "") + r.toFixed(2) + "R");
const fmtPrice = (p) => (p === null || p === undefined ? "–" : Number(p).toLocaleString("en-US", { maximumFractionDigits: 2 }));
const today = () => new Date().toLocaleDateString("en-CA");
const nameOf = (id) => state.names.get(id) || "Trader";
const isMine = (t) => t.user_id === state.me.id;
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// Build elements with textContent, never innerHTML, so anything a user typed
// (notes, setups, names) is shown as text instead of run as code.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "dataset") Object.assign(node.dataset, v);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return node;
}

let toastTimer;
function toast(msg, kind) {
  const t = $("#toast");
  t.textContent = msg;
  t.dataset.kind = kind || "";
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

const cssVar = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();

function loadSettings() {
  try {
    const all = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    Object.assign(state.settings, all.common || {}, (state.me && all[state.me.id]) || {});
  } catch { /* fall back to defaults */ }
}
function saveSettings() {
  try {
    const all = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    const { theme, introSeen, ...mine } = state.settings;
    all.common = { theme, introSeen };
    if (state.me) all[state.me.id] = mine;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(all));
  } catch { /* storage disabled: settings just won't persist */ }
}

// Trades for whoever is selected in the "viewing" chip.
const viewTrades = () => (state.viewing === "all" ? state.trades : state.trades.filter((t) => t.user_id === state.viewing));
const viewName = () => (state.viewing === "all" ? "The crew" : nameOf(state.viewing));
const viewingMe = () => state.viewing === state.me.id;

// ---------------------------------------------------------------- charts
function drawChart(id, config) {
  if (!window.Chart) return; // the rest of the app still works without charts
  charts[id]?.destroy();
  const text = cssVar("--muted");
  const grid = cssVar("--hairline");
  config.options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: FX.reduced() ? false : { duration: 500 },
    plugins: {
      legend: { display: config.type === "doughnut", labels: { color: text } },
      tooltip: { callbacks: { label: (c) => money(c.parsed.y ?? c.parsed) } },
    },
    ...(config.type !== "doughnut" && {
      scales: {
        x: { ticks: { color: text, maxRotation: 0, autoSkipPadding: 16 }, grid: { display: false } },
        y: { ticks: { color: text, callback: (v) => compactMoney(v) }, grid: { color: grid } },
      },
    }),
    ...config.options,
  };
  charts[id] = new Chart(document.getElementById(id), config);
}

function barChart(id, pairs) {
  const pos = cssVar("--pos"), neg = cssVar("--neg");
  drawChart(id, {
    type: "bar",
    data: {
      labels: pairs.map((p) => p[0]),
      datasets: [{ data: pairs.map((p) => p[1]), backgroundColor: pairs.map((p) => (p[1] >= 0 ? pos : neg)), borderRadius: 8, maxBarThickness: 48 }],
    },
  });
}

// ---------------------------------------------------------------- skeleton handoff
// While data loads, placeholders shimmer in the exact shape of what's coming.
// When it lands, real content crossfades in over them.
function showSkeletons() {
  document.body.classList.add("loading");
  $("#metrics").replaceChildren(...Array.from({ length: 8 }, () => el("div", { class: "card glass skel" }, el("i"), el("b"))));
  $("#shareCard").replaceChildren(el("div", { class: "skel-block" }));
  $("#recentTrades").replaceChildren(...Array.from({ length: 4 }, () => el("div", { class: "trade-item skel" }, el("i"), el("b"))));
}
function handoff() {
  document.body.classList.remove("loading");
  $$(".page.active .handoff-target, .page.active .metrics, .page.active .share-card, .page.active .trade-list").forEach((n) => {
    n.classList.remove("handoff"); void n.offsetWidth; n.classList.add("handoff");
  });
}

// ---------------------------------------------------------------- render: home
function renderShareCard() {
  const m = ShareCard.model({ trades: viewTrades(), period: state.period, name: viewName(), hideAmounts: state.settings.hideAmounts });
  ShareCard.renderCard($("#shareCard"), m);
  return m;
}

function renderHome() {
  renderShareCard();
  const trades = viewTrades();
  const s = S.summary(trades);
  const cards = [
    ["Net P&L", signedMoney(s.netPnl), pnlClass(s.netPnl)],
    ["Win rate", s.wins + s.losses ? s.winRate.toFixed(1) + "%" : "–"],
    ["Profit factor", s.profitFactor === Infinity ? "∞" : s.totalTrades ? s.profitFactor.toFixed(2) : "–"],
    ["Avg R", fmtR(s.avgR), s.avgR === null ? "" : pnlClass(s.avgR)],
    ["Avg win", money(s.avgWin), "pos"],
    ["Avg loss", money(s.avgLoss), "neg"],
    ["Max drawdown", s.maxDrawdown ? money(-s.maxDrawdown) : "$0.00", s.maxDrawdown ? "neg" : ""],
    viewingMe() ? ["Balance", money(state.settings.startingBalance + s.netPnl)] : ["Trades", String(s.totalTrades)],
  ];
  $("#metrics").replaceChildren(...cards.map(([label, value, cls]) =>
    el("div", { class: "card glass" }, el("span", { class: "label" }, label), el("span", { class: `value ${cls || ""}` }, value))));

  const start = viewingMe() ? state.settings.startingBalance : 0;
  const curve = S.equityCurve(trades, start);
  const accent = cssVar(s.netPnl >= 0 ? "--pos" : "--neg");
  drawChart("equityChart", {
    type: "line",
    data: {
      labels: ["Start", ...curve.map((p) => p.date)],
      datasets: [{
        data: [start, ...curve.map((p) => p.balance)],
        borderColor: accent, borderWidth: 2.5,
        backgroundColor: (ctx) => {
          const { chartArea, ctx: c } = ctx.chart;
          if (!chartArea) return "transparent";
          const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          g.addColorStop(0, accent + "55"); g.addColorStop(1, accent + "00");
          return g;
        },
        fill: true, tension: 0.3, pointRadius: 0, pointHitRadius: 10,
      }],
    },
    options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => money(c.parsed.y) } } } },
  });

  const recent = S.sortByDate(trades).slice(-6).reverse();
  $("#recentTrades").replaceChildren(...(recent.length ? recent.map(tradeItem) : [el("p", { class: "muted" }, viewingMe() ? "No trades yet. Tap + Log trade to add your first." : "No trades yet.")]));
}

function tradeItem(t) {
  const p = S.tradePnl(t);
  return el("button", { class: "trade-item", onclick: (e) => openDetail(t, e.currentTarget) },
    el("span", { class: `side-dot ${t.side}` }),
    el("span", { class: "ti-main" },
      el("b", {}, `${t.symbol} · ${capital(t.side)} · ${t.qty}`),
      el("small", {}, [t.date, state.viewing === "all" ? nameOf(t.user_id) : null, t.setup || null].filter(Boolean).join(" · "))),
    t.screenshot ? el("span", { class: "ti-shot", title: "Has screenshot" }, "▣") : null,
    el("span", { class: `ti-pnl ${pnlClass(p)}` }, signedMoney(p), el("small", {}, fmtR(S.rMultiple(t)))));
}

// ---------------------------------------------------------------- render: journal
function filteredTrades() {
  const q = $("#searchInput").value.trim().toLowerCase();
  const sym = $("#symbolFilter").value, side = $("#sideFilter").value, result = $("#resultFilter").value;
  const from = $("#fromFilter").value, to = $("#toFilter").value;
  return viewTrades().filter((t) => {
    const p = S.tradePnl(t);
    if (sym && t.symbol !== sym) return false;
    if (side && t.side !== side) return false;
    if (result === "win" && p <= 0) return false;
    if (result === "loss" && p >= 0) return false;
    if (from && t.date < from) return false;
    if (to && t.date > to) return false;
    return !q || `${t.symbol} ${t.setup} ${t.notes} ${nameOf(t.user_id)}`.toLowerCase().includes(q);
  });
}

function renderJournal() {
  const syms = [...new Set([...Object.keys(S.INSTRUMENTS), ...state.trades.map((t) => t.symbol)])];
  const sel = $("#symbolFilter"), keep = sel.value;
  sel.replaceChildren(el("option", { value: "" }, "All instruments"), ...syms.map((s) => el("option", { value: s }, s)));
  sel.value = keep;

  const { key, dir } = state.sort;
  const value = (t) => ({ pnl: S.tradePnl(t), r: S.rMultiple(t) ?? -1e9, points: S.tradePoints(t), trader: nameOf(t.user_id) })[key] ?? t[key];
  const rows = filteredTrades().sort((a, b) => {
    const va = value(a), vb = value(b);
    return va > vb ? dir : va < vb ? -dir : String(a.created_at).localeCompare(String(b.created_at)) * dir;
  });
  const all = state.viewing === "all";
  document.body.classList.toggle("viewing-all", all);

  $("#tradesBody").replaceChildren(...rows.map((t) => {
    const p = S.tradePnl(t), r = S.rMultiple(t), pts = S.tradePoints(t);
    return el("tr", { tabindex: "0", onclick: (e) => openDetail(t, e.currentTarget), onkeydown: (e) => { if (e.key === "Enter") openDetail(t, e.currentTarget); } },
      el("td", {}, t.date),
      el("td", { class: "col-trader" }, nameOf(t.user_id)),
      el("td", { class: "symbol" }, t.symbol),
      el("td", {}, el("span", { class: `tag ${t.side}` }, t.side)),
      el("td", { class: "num" }, t.qty),
      el("td", { class: "num" }, fmtPrice(t.entry)),
      el("td", { class: "num" }, fmtPrice(t.exit)),
      el("td", { class: `num ${pnlClass(pts)}` }, (pts > 0 ? "+" : "") + pts),
      el("td", { class: `num strong ${pnlClass(p)}` }, signedMoney(p)),
      el("td", { class: `num ${r === null ? "muted" : pnlClass(r)}` }, fmtR(r)),
      el("td", { class: "setup" }, t.setup),
      el("td", { class: "muted" }, t.screenshot ? "▣" : ""));
  }));

  const s = S.summary(rows);
  $("#journalSummary").textContent = rows.length
    ? `${rows.length} trade${rows.length > 1 ? "s" : ""} · Net ${signedMoney(s.netPnl)} · Win rate ${s.winRate.toFixed(1)}% · Fees ${money(s.fees)}`
    : "";
  $$("th[data-sort]").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.sort === key);
    th.dataset.dir = th.dataset.sort === key ? (dir > 0 ? "▲" : "▼") : "";
  });
  $("#emptyJournal").classList.toggle("hidden", rows.length > 0);
}

// ---------------------------------------------------------------- render: crew
function renderCrew() {
  const people = [...state.names.keys()];
  const rows = people.map((id) => ({ id, st: S.periodStats(state.trades.filter((t) => t.user_id === id), state.crewPeriod) }))
    .sort((a, b) => b.st.netPnl - a.st.netPnl);
  $("#crewGrid").replaceChildren(...rows.map(({ id, st }, i) => {
    const card = el("button", { class: `crew-card glass ${pnlClass(st.netPnl)}`, onclick: () => { setViewing(id); showPage("home"); } },
      el("span", { class: "rank" }, i + 1),
      el("span", { class: "avatar" }, nameOf(id).slice(0, 1).toUpperCase()),
      el("span", { class: "crew-name" }, nameOf(id), id === state.me.id ? el("small", {}, " (you)") : null),
      el("span", { class: `crew-pnl ${pnlClass(st.netPnl)}` }, state.settings.hideAmounts ? fmtR(S.round2(S.tradesInRange(state.trades.filter((t) => t.user_id === id), st.range).map(S.rMultiple).filter((r) => r !== null).reduce((a, b) => a + b, 0))) : signedMoney(st.netPnl)),
      el("span", { class: "crew-meta" }, `${st.totalTrades} trades · ${st.wins + st.losses ? Math.round(st.winRate) + "% wins" : "no results"}`));
    card.append(spark(st.curve));
    return card;
  }));
}

function spark(curve) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 100 30");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.classList.add("mini-spark");
  const pts = curve.length > 1 ? curve : [0, 0];
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const path = document.createElementNS(NS, "polyline");
  path.setAttribute("points", pts.map((v, i) => `${(i / (pts.length - 1)) * 100},${28 - ((v - min) / span) * 26}`).join(" "));
  svg.append(path);
  return svg;
}

// ---------------------------------------------------------------- render: analytics
function renderAnalytics() {
  const trades = viewTrades();
  barChart("symbolChart", S.groupPnl(trades, (t) => t.symbol));
  barChart("setupChart", S.groupPnl(trades, (t) => t.setup).slice(0, 12));
  barChart("weekdayChart", S.pnlByWeekday(trades).slice(1, 6));
  barChart("sideChart", S.groupPnl(trades, (t) => capital(t.side)));

  const groups = new Map();
  trades.forEach((t) => { if (!groups.has(t.symbol)) groups.set(t.symbol, []); groups.get(t.symbol).push(t); });
  const head = el("thead", {}, el("tr", {}, ...["Instrument", "Trades", "Contracts", "Win rate", "Avg pts", "Avg R", "Fees", "Net P&L"].map((h, i) => el("th", { class: i ? "num" : "" }, h))));
  const body = el("tbody", {}, ...[...groups.entries()].sort((a, b) => S.summary(b[1]).netPnl - S.summary(a[1]).netPnl).map(([sym, list]) => {
    const s = S.summary(list);
    const avgPts = S.round2(list.reduce((a, t) => a + S.tradePoints(t), 0) / list.length);
    return el("tr", {},
      el("td", { class: "symbol" }, sym, el("small", { class: "muted" }, " " + (S.INSTRUMENTS[sym]?.name || ""))),
      el("td", { class: "num" }, s.totalTrades), el("td", { class: "num" }, s.contracts),
      el("td", { class: "num" }, s.winRate.toFixed(1) + "%"), el("td", { class: `num ${pnlClass(avgPts)}` }, avgPts),
      el("td", { class: "num" }, fmtR(s.avgR)), el("td", { class: "num" }, money(s.fees)),
      el("td", { class: `num strong ${pnlClass(s.netPnl)}` }, signedMoney(s.netPnl)));
  }));
  $("#instrumentTable").replaceChildren(head, body);
}

// ---------------------------------------------------------------- render: calendar
function renderCalendar() {
  const m = state.calendarMonth;
  const year = m.getFullYear(), month = m.getMonth();
  $("#calendarTitle").textContent = m.toLocaleString("en-US", { month: "long", year: "numeric" });

  const daily = S.dailyPnl(viewTrades());
  const firstDay = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => el("div", { class: "cal-head" }, d));
  for (let i = 0; i < firstDay; i++) cells.push(el("div", { class: "cal-cell blank" }));

  let monthPnl = 0, tradingDays = 0, green = 0;
  const now = today();
  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const d = daily[key];
    if (d) { monthPnl += d.pnl; tradingDays++; if (d.pnl > 0) green++; }
    cells.push(el("div", { class: `cal-cell ${d ? pnlClass(d.pnl) + "-bg" : ""} ${key === now ? "today" : ""}` },
      el("span", { class: "cal-day" }, day),
      d ? el("span", { class: "cal-pnl" }, signedMoney(d.pnl)) : null,
      d ? el("span", { class: "cal-count" }, `${d.count} trade${d.count > 1 ? "s" : ""}`) : null));
  }
  $("#calendarGrid").replaceChildren(...cells);
  $("#monthSummary").textContent = tradingDays
    ? `${tradingDays} trading day${tradingDays > 1 ? "s" : ""} · ${green} green · Net ${signedMoney(S.round2(monthPnl))}`
    : "No trades this month.";
}

function renderSettings() {
  $("#displayName").value = state.profile.display_name;
  $("#startingBalance").value = state.settings.startingBalance;
  $("#setupList").replaceChildren(...[...new Set(state.trades.filter(isMine).map((t) => t.setup).filter(Boolean))].map((s) => el("option", { value: s })));
}

function renderViewing() {
  $("#viewingName").textContent = state.viewing === "all" ? "Everyone" : viewingMe() && state.names.size > 1 ? `${nameOf(state.me.id)} (you)` : nameOf(state.viewing);
  $("#viewingAvatar").textContent = state.viewing === "all" ? "★" : nameOf(state.viewing).slice(0, 1).toUpperCase();
  $("#viewingBtn").classList.toggle("single", state.names.size < 2);
}

function renderAll() {
  document.body.dataset.theme = state.settings.theme;
  $("#hideAmounts").checked = state.settings.hideAmounts;
  renderViewing();
  renderHome();
  renderJournal();
  renderCalendar();
  renderSettings();
  if ($("#crew-page").classList.contains("active")) renderCrew();
  if ($("#analytics-page").classList.contains("active")) renderAnalytics();
}

function setViewing(id) {
  state.viewing = id;
  renderAll();
}

// ---------------------------------------------------------------- navigation
function showPage(name) {
  if (!document.getElementById(`${name}-page`)) name = "home";
  $$(".page").forEach((p) => p.classList.toggle("active", p.id === `${name}-page`));
  ui.nav.set(name, { silent: true });
  if (name === "analytics") renderAnalytics(); // charts need a visible canvas to size correctly
  if (name === "home") renderHome();
  if (name === "crew") { renderCrew(); ui.crewPills.refresh(); }
  if (name === "home") ui.periodPills.refresh();
  history.replaceState(null, "", `#${name}`);
  window.scrollTo({ top: 0, behavior: FX.reduced() ? "auto" : "smooth" });
}

// ---------------------------------------------------------------- trade detail
async function openDetail(t, origin) {
  const p = S.tradePnl(t), r = S.rMultiple(t);
  const inst = S.INSTRUMENTS[t.symbol];
  const cell = (k, v, cls) => el("div", { class: "kv" }, el("small", {}, k), el("b", { class: cls || "" }, v));
  const shot = t.screenshot ? el("a", { class: "shot skel", target: "_blank", rel: "noopener" }) : null;
  const actions = el("div", { class: "sheet-actions" }, el("button", { class: "btn", "data-close": "" }, "Close"));
  if (isMine(t)) {
    const del = el("button", { class: "btn danger hold", "data-hold": "900" }, el("span", { class: "hold-fill" }), el("span", { class: "hold-label" }, "Hold to delete"));
    FX.hold(del, () => deleteTrade(t));
    actions.prepend(del);
    actions.append(el("button", { class: "btn primary", onclick: () => { $("#detailModal").close(); openForm(t, origin); } }, "Edit"));
  }
  $("#detailBody").replaceChildren(...[
    el("header", { class: "sheet-head" },
      el("div", {},
        el("h3", {}, `${t.symbol} · ${capital(t.side)} · ${t.qty} ${inst?.micro ? "micro" : "mini"}${t.qty > 1 ? "s" : ""}`),
        el("p", { class: "muted small" }, `${nameOf(t.user_id)} · ${new Date(t.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}${t.setup ? " · " + t.setup : ""}`)),
      el("button", { class: "icon-btn", "data-close": "", "aria-label": "Close" }, "✕")),
    el("div", { class: `detail-pnl ${pnlClass(p)}` }, signedMoney(p), el("small", {}, `${S.tradePoints(t)} pts · ${S.tradeTicks(t)} ticks${r !== null ? " · " + fmtR(r) : ""}`)),
    el("div", { class: "kv-grid" },
      cell("Entry", fmtPrice(t.entry)), cell("Exit", fmtPrice(t.exit)),
      cell("Stop loss", fmtPrice(t.stop)), cell("Take profit", fmtPrice(t.target)),
      cell("Risk", S.plannedRisk(t) === null ? "–" : money(S.plannedRisk(t))), cell("Fees", money(t.fees))),
    shot,
    t.notes ? el("div", { class: "notes-block" }, t.notes) : null,
    actions].filter(Boolean));
  FX.openSheet($("#detailModal"), origin);
  if (shot) {
    try {
      const url = await Store.screenshotUrl(t.screenshot);
      const img = el("img", { alt: `${t.symbol} trade screenshot`, src: url });
      img.addEventListener("load", () => shot.classList.remove("skel"));
      img.addEventListener("error", () => { shot.classList.remove("skel"); shot.replaceChildren("Screenshot couldn't load."); });
      shot.href = url;
      shot.append(img);
    } catch { shot.classList.remove("skel"); shot.textContent = "Screenshot couldn't load."; }
  }
}

async function deleteTrade(t) {
  try {
    await Store.deleteTrade(t);
    state.trades = state.trades.filter((x) => x.id !== t.id);
    setTimeout(() => $("#detailModal").close(), 350);
    renderAll();
    toast("Trade deleted.");
  } catch (e) { toast("Couldn't delete: " + e.message, "bad"); }
}

// ---------------------------------------------------------------- trade form
function setForm(name, value) { $("#tradeForm").elements[name].value = value ?? ""; }

function openForm(trade, origin) {
  const form = $("#tradeForm");
  form.reset();
  $("#formError").textContent = "";
  state.editing = trade || null;
  state.shot = null;
  state.feesTouched = Boolean(trade);
  $("#modalTitle").textContent = trade ? "Edit trade" : "Log trade";
  const v = trade || { date: today(), side: "long", qty: 1, symbol: state.settings.lastSymbol };
  ["date", "qty", "entry", "exit", "stop", "target", "fees", "setup", "notes"].forEach((k) => setForm(k, v[k]));
  ui.symbolPills.set(v.symbol, { silent: true, animate: false });
  setForm("symbol", v.symbol);
  ui.sidePills.set(v.side, { silent: true, animate: false });
  setForm("side", v.side);
  if (!trade) suggestFees();
  showShot(trade?.screenshot ? "loading" : null);
  if (trade?.screenshot) Store.screenshotUrl(trade.screenshot).then(showShot).catch(() => showShot(null));
  updatePreview();
  FX.openSheet($("#tradeModal"), origin);
}

function formTrade() {
  const data = Object.fromEntries(new FormData($("#tradeForm")));
  return S.normalizeTrade({
    ...state.editing, ...data,
    id: state.editing?.id, user_id: state.me.id, created_at: state.editing?.created_at,
    screenshot: state.editing?.screenshot,
  });
}

function suggestFees() {
  if (state.feesTouched) return;
  const f = $("#tradeForm").elements;
  const per = state.settings.feePerContract[f.symbol.value];
  if (per !== undefined) setForm("fees", S.round2(per * (Number(f.qty.value) || 0)));
}

function updatePreview() {
  const t = formTrade();
  const box = $("#preview");
  const inst = S.INSTRUMENTS[t.symbol];
  $("#qtyLabel").textContent = inst ? (inst.micro ? "Micros" : "Minis") : "Contracts";
  const ready = t.entry > 0 && t.exit > 0 && t.qty > 0;
  const warnings = t.entry > 0 ? S.levelWarnings(t) : [];
  if (ready) ui.resultPills.set(S.outcome(t), { silent: true });
  else ui.resultPills.set(null, { silent: true });
  if (!ready) {
    const risk = t.entry > 0 && t.qty > 0 ? S.plannedRisk(t) : null;
    const reward = t.entry > 0 && t.qty > 0 ? S.plannedReward(t) : null;
    box.replaceChildren(el("span", { class: "muted small" },
      risk || reward ? `Risk ${risk ? money(risk) : "–"} · Reward ${reward ? money(reward) : "–"}${risk && reward ? ` · ${(reward / risk).toFixed(2)} R:R` : ""}`
        : `${inst ? `${inst.name}: $${inst.pointValue} per point per contract.` : ""} Fill in entry and exit to see your P&L.`),
      ...warnings.map((w) => el("p", { class: "warn" }, w)));
    box.dataset.tone = "";
    return;
  }
  const p = S.tradePnl(t), r = S.rMultiple(t);
  box.dataset.tone = pnlClass(p);
  box.replaceChildren(
    el("span", { class: "pv-big" }, signedMoney(p)),
    el("span", { class: "pv-meta" }, `${S.tradePoints(t)} pts · ${S.tradeTicks(t)} ticks${r !== null ? " · " + fmtR(r) : ""}${t.fees ? ` · after ${money(t.fees)} fees` : ""}`),
    ...warnings.map((w) => el("p", { class: "warn" }, w)));
}

// Picking Win / Loss / B/E fills the exit from your take profit, stop, or entry.
function onResultPick(result) {
  const f = $("#tradeForm").elements;
  const pick = { win: f.target.value, loss: f.stop.value, be: f.entry.value }[result];
  if (pick) setForm("exit", pick);
  else toast(result === "win" ? "Add your take profit (or type the exit) first." : result === "loss" ? "Add your stop loss (or type the exit) first." : "Add your entry first.");
  updatePreview();
}

// ----- screenshots
function showShot(url) {
  const img = $("#shotPreview");
  $("#dropZone").classList.toggle("skel", url === "loading");
  if (url && url !== "loading") { img.src = url; img.classList.remove("hidden"); } else { img.removeAttribute("src"); img.classList.add("hidden"); }
  $("#shotHint").classList.toggle("hidden", Boolean(url));
  $("#shotRemove").classList.toggle("hidden", !url || url === "loading");
}

// Shrink big screenshots before upload: faster, and fits the free storage tier.
async function compressImage(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Use a PNG, JPG or WebP image.");
  if (file.size > 20_000_000) throw new Error("That image is over 20 MB.");
  const bmp = await createImageBitmap(file);
  const maxW = Store.mode === "solo" ? 1280 : 1920;
  const scale = Math.min(1, maxW / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const quality = Store.mode === "solo" ? 0.72 : 0.85;
  return await new Promise((res) => c.toBlob(res, "image/jpeg", quality));
}

async function pickShot(file) {
  if (!file) return;
  try {
    const blob = await compressImage(file);
    if (state.shot?.url) URL.revokeObjectURL(state.shot.url);
    state.shot = { blob, url: URL.createObjectURL(blob) };
    showShot(state.shot.url);
  } catch (e) { toast(e.message, "bad"); }
}

async function submitTrade(e) {
  e.preventDefault();
  const btn = $("#saveTrade");
  const t = formTrade();
  const problem = S.validateTrade(t);
  if (problem) {
    $("#formError").textContent = capital(problem) + ".";
    FX.pulse(btn, "bad");
    return;
  }
  btn.disabled = true;
  const oldShot = state.editing?.screenshot || null;
  try {
    if (state.shot?.blob) t.screenshot = await Store.uploadScreenshot(state.shot.blob);
    else if (state.shot?.removed) t.screenshot = null;
    const saved = await Store.saveTrade(t);
    if (oldShot && oldShot !== saved.screenshot) Store.removeScreenshot(oldShot).catch(() => {});
    const i = state.trades.findIndex((x) => x.id === saved.id);
    if (i >= 0) state.trades[i] = saved; else state.trades.push(saved);

    state.settings.lastSymbol = saved.symbol;
    state.settings.feePerContract[saved.symbol] = S.round2(saved.fees / saved.qty);
    saveSettings();

    FX.pulse(btn, "ok"); // pulse to confirm, then the sheet tucks away
    setTimeout(() => { $("#tradeModal").close(); btn.disabled = false; }, 420);
    renderAll();
    toast(`${i >= 0 ? "Updated" : "Logged"} ${saved.symbol} ${saved.side}: ${signedMoney(S.tradePnl(saved))}`, S.tradePnl(saved) >= 0 ? "ok" : "");
  } catch (err) {
    btn.disabled = false;
    FX.pulse(btn, "bad");
    $("#formError").textContent = /quota/i.test(err.name + err.message)
      ? "This browser's storage is full. Remove the screenshot, or connect the shared journal (see SETUP.md)."
      : "Couldn't save: " + err.message;
  }
}

// ---------------------------------------------------------------- import / export / demo
function exportCsv() {
  const mine = state.trades.filter(isMine);
  if (!mine.length) return toast("You have no trades to export yet.");
  const blob = new Blob([S.toCsv(mine)], { type: "text/csv" });
  const a = el("a", { href: URL.createObjectURL(blob), download: `my-trades-${today()}.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function importCsv(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if (file.size > 5_000_000) return toast("File is too large (5 MB max).", "bad");
  const { trades, errors } = S.fromCsv(await file.text());
  try {
    if (trades.length) { await Store.saveMany(trades); await reload(); }
    toast(`Imported ${trades.length} trade(s).` + (errors.length ? ` Skipped ${errors.length}: ${errors.slice(0, 2).join("; ")}` : ""));
    if (errors.length) console.warn("Import problems:", errors);
  } catch (err) { toast("Import failed: " + err.message, "bad"); }
}

async function loadDemo() {
  const syms = ["NQ", "MNQ", "ES", "MES", "GC", "MGC"];
  const base = { NQ: 21400, MNQ: 21400, ES: 6050, MES: 6050, GC: 2650, MGC: 2650 };
  const setups = ["ORB", "VWAP reclaim", "Liquidity sweep", "Trend pullback", "London high"];
  const out = [];
  const d = new Date();
  for (let i = 0; i < 60; i++) {
    if (i && i % 2 === 0) do d.setDate(d.getDate() - 1); while (d.getDay() === 0 || d.getDay() === 6);
    const sym = syms[(i * 5) % syms.length], inst = S.INSTRUMENTS[sym];
    const side = Math.random() < 0.6 ? "long" : "short", dirn = side === "long" ? 1 : -1;
    const tick = inst.tick, riskTicks = sym.includes("GC") ? 40 : 40 + Math.floor(Math.random() * 20);
    const entry = S.round2(base[sym] + Math.round((Math.random() - 0.5) * 200 / tick) * tick);
    const stop = S.round2(entry - dirn * riskTicks * tick);
    const target = S.round2(entry + dirn * riskTicks * 2 * tick);
    const roll = Math.random();
    const exit = roll < 0.45 ? target : roll < 0.8 ? stop : S.round2(entry + dirn * Math.round((Math.random() - 0.3) * riskTicks) * tick);
    const qty = inst.micro ? [2, 3, 5][i % 3] : [1, 1, 2][i % 3];
    out.push(S.normalizeTrade({ date: d.toLocaleDateString("en-CA"), symbol: sym, side, qty, entry, exit, stop, target,
      fees: S.round2(qty * (inst.micro ? 0.74 : 2.25)), setup: setups[(i * 3) % setups.length], notes: "Demo trade" }));
  }
  await Store.saveMany(out);
  await reload();
  toast("Loaded 60 demo trades.");
}

// ---------------------------------------------------------------- data loading
async function reload() {
  const [profiles, trades] = await Promise.all([Store.listProfiles(), Store.listTrades()]);
  state.names = new Map(profiles.map((p) => [p.id, p.display_name]));
  state.names.set(state.me.id, state.profile.display_name);
  state.trades = trades;
  if (state.viewing !== "all" && !state.names.has(state.viewing)) state.viewing = state.me.id;
  state.loadedAt = Date.now();
  renderAll();
}

// ---------------------------------------------------------------- landing / auth
function showIntro(which) {
  $("#app").classList.add("hidden");
  $("#intro").classList.remove("hidden");
  ["#loginForm", "#soloStart", "#notMember", "#configError"].forEach((s) => $(s).classList.add("hidden"));
  if (which) $(which).classList.remove("hidden");
  const ex = $("#explode");
  ex.classList.remove("exploded");
  $("#explodeToggle").textContent = "Collapse view";
  setTimeout(() => ex.classList.add("exploded"), FX.reduced() ? 0 : 450);
  document.body.classList.remove("booting");
}

async function enterApp() {
  $("#intro").classList.add("hidden");
  $("#app").classList.remove("hidden");
  document.body.classList.remove("booting");
  showSkeletons();
  try {
    state.profile = await Store.ensureProfile();
    if (!state.profile) return showIntro("#notMember");
    loadSettings();
    state.viewing = state.me.id;
    document.body.dataset.theme = state.settings.theme;
    await reload();
    handoff();
    const page = location.hash.slice(1);
    showPage(document.getElementById(`${page}-page`) ? page : "home");
  } catch (e) {
    document.body.classList.remove("loading");
    toast("Couldn't load the journal: " + e.message, "bad");
    console.error(e);
  }
}

// ---------------------------------------------------------------- wire up
function wire() {
  ui.nav = FX.pills($("#nav"), (page) => showPage(page));
  ui.periodPills = FX.pills($("#periodPills"), (p) => { state.period = p; renderShareCard(); });
  ui.crewPills = FX.pills($("#crewPeriodPills"), (p) => { state.crewPeriod = p; renderCrew(); });
  ui.symbolPills = FX.pills($("#symbolPills"), (v) => { setForm("symbol", v); suggestFees(); updatePreview(); });
  ui.sidePills = FX.pills($("#sidePills"), (v) => { setForm("side", v); updatePreview(); });
  ui.resultPills = FX.pills($("#resultPills"), onResultPick);
  FX.tilt($("#shareCard"));
  FX.tilt($("#explode"), 14);

  // Landing
  $("#explodeToggle").addEventListener("click", () => {
    const on = $("#explode").classList.toggle("exploded");
    $("#explodeToggle").textContent = on ? "Collapse view" : "Explode view";
  });
  $("#startBtn").addEventListener("click", () => { state.settings.introSeen = true; saveSettings(); enterApp(); });
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.elements, btn = e.target.querySelector("button[type=submit]");
    $("#loginError").textContent = "";
    btn.disabled = true;
    try {
      state.me = await Store.signIn(f.email.value, f.password.value);
      FX.pulse(btn, "ok");
      f.password.value = "";
      await enterApp();
    } catch (err) {
      FX.pulse(btn, "bad");
      $("#loginError").textContent = /invalid/i.test(err.message) ? "Wrong email or password." : err.message;
    } finally { btn.disabled = false; }
  });
  $("#notMemberOut").addEventListener("click", async () => { await Store.signOut(); showIntro("#loginForm"); });

  // Top bar
  $("#addTradeBtn").addEventListener("click", (e) => openForm(null, e.currentTarget));
  $("#viewingBtn").addEventListener("click", (e) => {
    if (state.names.size < 2) return;
    const ids = [state.me.id, ...[...state.names.keys()].filter((id) => id !== state.me.id).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))];
    $("#viewingMenu").replaceChildren(
      ...ids.map((id) => el("button", { role: "menuitem", class: id === state.viewing ? "current" : "", onclick: () => { FX.closeMenu(); setViewing(id); } },
        el("span", { class: "avatar" }, nameOf(id).slice(0, 1).toUpperCase()), id === state.me.id ? `${nameOf(id)} (you)` : nameOf(id))),
      el("button", { role: "menuitem", class: state.viewing === "all" ? "current" : "", onclick: () => { FX.closeMenu(); setViewing("all"); } },
        el("span", { class: "avatar" }, "★"), "Everyone"));
    FX.menu($("#viewingMenu"), e.currentTarget);
  });
  $("#moreBtn").addEventListener("click", (e) => FX.menu($("#moreMenu"), e.currentTarget));
  $("#moreMenu").addEventListener("click", async (e) => {
    const action = e.target.closest("button")?.dataset.action;
    if (!action) return;
    FX.closeMenu();
    if (action === "export") exportCsv();
    if (action === "theme") toggleTheme();
    if (action === "settings") showPage("settings");
    if (action === "signout") { await Store.signOut(); state.trades = []; showIntro("#loginForm"); }
  });

  // Share card
  $("#hideAmounts").addEventListener("change", (e) => { state.settings.hideAmounts = e.target.checked; saveSettings(); renderShareCard(); });
  const doExport = async (share, btn) => {
    try {
      const m = ShareCard.model({ trades: viewTrades(), period: state.period, name: viewName(), hideAmounts: state.settings.hideAmounts });
      const res = await ShareCard.exportCard(m, { share });
      if (res !== "cancelled") { FX.pulse(btn, "ok"); toast(res === "shared" ? "Shared." : "Image saved."); }
    } catch (err) { FX.pulse(btn, "bad"); toast("Couldn't make the image: " + err.message, "bad"); }
  };
  $("#saveCardBtn").addEventListener("click", (e) => doExport(false, e.currentTarget));
  if (ShareCard.canShareFiles()) {
    $("#shareCardBtn").classList.remove("hidden");
    $("#shareCardBtn").addEventListener("click", (e) => doExport(true, e.currentTarget));
  }

  // Trade form
  const form = $("#tradeForm");
  form.addEventListener("submit", submitTrade);
  form.addEventListener("input", (e) => {
    if (e.target.name === "fees") state.feesTouched = true;
    if (e.target.name === "qty") suggestFees();
    updatePreview();
  });
  form.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => {
    const q = form.elements.qty;
    q.value = Math.max(1, (Number(q.value) || 0) + Number(b.dataset.step));
    suggestFees();
    updatePreview();
  }));
  $("#shotInput").addEventListener("change", (e) => { pickShot(e.target.files[0]); e.target.value = ""; });
  $("#shotRemove").addEventListener("click", () => { state.shot = { removed: true }; showShot(null); });
  const dz = $("#dropZone");
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("over"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("over"));
  dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("over"); pickShot(e.dataTransfer.files[0]); });
  document.addEventListener("paste", (e) => {
    if (!$("#tradeModal").open) return;
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
    if (file) { e.preventDefault(); pickShot(file); }
  });

  // Sheets: close buttons and tapping the backdrop
  ["#tradeModal", "#detailModal"].forEach((sel) => {
    const d = $(sel);
    d.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]") || e.target === d) d.close();
    });
  });

  // Journal
  ["#searchInput", "#symbolFilter", "#sideFilter", "#resultFilter", "#fromFilter", "#toFilter"].forEach((s) => $(s).addEventListener("input", renderJournal));
  $$("th[data-sort]").forEach((th) => th.addEventListener("click", () => {
    const key = th.dataset.sort;
    state.sort = { key, dir: state.sort.key === key ? -state.sort.dir : -1 };
    renderJournal();
  }));

  // Calendar
  $("#prevMonth").addEventListener("click", () => { state.calendarMonth.setMonth(state.calendarMonth.getMonth() - 1, 1); renderCalendar(); });
  $("#nextMonth").addEventListener("click", () => { state.calendarMonth.setMonth(state.calendarMonth.getMonth() + 1, 1); renderCalendar(); });

  // Settings
  $("#profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    const name = $("#displayName").value.trim().slice(0, 30);
    const bal = Number($("#startingBalance").value);
    try {
      if (!name) throw new Error("Name can't be empty.");
      if (name !== state.profile.display_name) { await Store.setDisplayName(name); state.profile.display_name = name; state.names.set(state.me.id, name); }
      if (bal >= 0) state.settings.startingBalance = bal;
      saveSettings();
      FX.pulse(btn, "ok");
      renderAll();
    } catch (err) { FX.pulse(btn, "bad"); toast(err.message, "bad"); }
  });
  $("#passwordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter, pw = $("#newPassword").value;
    try {
      if (pw.length < 8) throw new Error("Use at least 8 characters.");
      await Store.updatePassword(pw);
      $("#newPassword").value = "";
      FX.pulse(btn, "ok");
      toast("Password updated.", "ok");
    } catch (err) { FX.pulse(btn, "bad"); toast(err.message, "bad"); }
  });
  $("#exportCSV").addEventListener("click", exportCsv);
  $("#importCSV").addEventListener("change", importCsv);
  $("#loadDemo").addEventListener("click", () => loadDemo().catch((err) => toast(err.message, "bad")));
  FX.hold($("#clearAll"), async () => {
    try { await Store.deleteAllMine(); await reload(); toast("All your trades were deleted."); }
    catch (err) { toast("Couldn't delete: " + err.message, "bad"); }
  });
  $("#themeToggle").addEventListener("click", toggleTheme);
  $("#replayIntro").addEventListener("click", () => {
    showIntro(Store.mode === "solo" ? "#soloStart" : null);
    if (Store.mode === "cloud") {
      const back = el("button", { class: "btn primary", id: "backToApp" }, "Back to my journal");
      back.addEventListener("click", () => { back.remove(); $("#intro").classList.add("hidden"); $("#app").classList.remove("hidden"); });
      $("#backToApp")?.remove();
      $(".intro-copy").append(back);
    }
  });

  // Pick up friends' new trades when you come back to the tab.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.profile && Date.now() - state.loadedAt > 60_000) reload().catch(() => {});
  });
}

function toggleTheme() {
  state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
  saveSettings();
  renderAll();
}

async function init() {
  loadSettings();
  document.body.dataset.theme = state.settings.theme;
  document.body.classList.add(Store?.mode === "cloud" ? "mode-cloud" : "mode-solo");
  if (!Store) {
    $("#configError").textContent = window.StoreError || "The journal couldn't start.";
    showIntro("#configError");
    return;
  }
  wire();
  $("#modeBadge").textContent = Store.mode === "cloud" ? "Shared journal" : "Solo mode · saved in this browser";
  try {
    state.me = await Store.init();
  } catch (e) {
    $("#configError").textContent = "Couldn't reach Supabase: " + e.message;
    return showIntro("#configError");
  }
  if (Store.mode === "cloud") {
    Store.onAuth((event) => { if (event === "SIGNED_OUT") showIntro("#loginForm"); });
    if (!state.me) return showIntro("#loginForm");
    return enterApp();
  }
  if (!state.settings.introSeen) return showIntro("#soloStart");
  enterApp();
}

document.addEventListener("DOMContentLoaded", init);
