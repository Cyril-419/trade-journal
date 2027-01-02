// UI layer: auth flow, rendering, charts and events.
// Trading math is in stats.js, data access in store.js, effects in fx.js, the P&L card in share.js.
"use strict";

const S = window.Stats;
const Store = window.Store;
const Mind = window.Mindset;
const Edge = window.Edge;
const SETTINGS_KEY = "tradeJournal.settings";

// ---------------------------------------------------------------- state
const state = {
  me: null,            // { id, email }
  profile: null,       // { id, display_name }
  names: new Map(),    // user id -> display name
  avatarPaths: new Map(), // user id -> stored picture path
  avatars: new Map(),  // user id -> picture URL ready to show
  faces: new Map(),    // stored picture path -> the picture file
  trades: [],          // everyone's trades the database lets us see
  accounts: [],        // everyone's prop accounts
  payouts: [],         // everyone's payouts
  mind: null,          // my mindset answers, trade id -> answers. null when they couldn't be loaded
  notes: null,         // my notebook. null when it couldn't be loaded
  playbook: null,      // my page for each setup. null when it couldn't be loaded
  checkins: null,      // my check-ins, day -> check-in. null when they couldn't be loaded
  effort: null,        // what the crew's points need: who checked in when, which trades have the plan answered
  editingPayout: null, // payout being edited, or null for a new one
  payoutAcct: null,    // account picked in the payout form
  sessionTouched: false,
  importing: null,     // parsed import waiting for confirmation
  viewing: null,       // a user id, or "all"
  period: "month",
  crewPeriod: "week",
  kind: "all",         // futures, forex, options or all, on Journal, Analytics and Calendar
  sort: { key: "date", dir: -1 },
  calendarMonth: new Date(),
  editing: null,       // trade being edited, or null for a new one
  shot: null,          // new picture in the form: { blob, url }, { link }, { badLink } or { removed: true }
  feesTouched: false,
  loadedAt: 0,
  settings: { theme: "dark", startingBalance: 50000, hideAmounts: false, shareStyle: "art", lastSymbol: "NQ", lastAccounts: [], lastKind: "futures", lastOther: {}, feePerContract: {}, timeZone: "", alsoCallMe: "", carAlways: "", carWeek: null, odds: null, sounds: true },
};
const charts = {};
const ui = {};

// ---------------------------------------------------------------- helpers
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
// Number formatters are slow to create, so make each one once (toLocaleString makes a new one every call).
const NF = {
  money: new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  compact: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }),
  short: new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }),
  price: new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }),
};
const money = (n) => (n < 0 ? "-$" : "$") + NF.money.format(Math.abs(n));
const compactMoney = (n) => (n < 0 ? "-$" : "$") + (Math.abs(n) >= 10000 ? NF.compact : NF.short).format(Math.abs(n));
// "+1.2k", "−480": fits a phone calendar cell.
const tinyMoney = (n) => { const a = Math.abs(n); return (n < 0 ? "−" : n > 0 ? "+" : "") + (a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : Math.round(a)); };
const signedMoney = (n) => (n > 0 ? "+" : "") + money(n);
const pnlClass = (n) => (n > 0 ? "pos" : n < 0 ? "neg" : "");
const fmtR = (r) => (r === null || r === undefined ? "–" : (r > 0 ? "+" : "") + r.toFixed(2) + "R");
const fmtPrice = (p) => (p === null || p === undefined ? "–" : NF.price.format(Number(p)));
// A trade's own price: pips need more decimals than points do.
const tradePrice = (t, p) => (S.kindOf(t) === "futures" ? fmtPrice(p) : S.priceText(t, p));
// "Tue, Dec 22", with the year instead of the weekday once it's another year. Each date is worked out once.
const dayFormats = { near: new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }), far: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }), short: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }) };
const dayTexts = new Map();
function dayText(date, short = false) {
  const key = date + short;
  if (!dayTexts.has(key)) {
    const d = new Date(date + "T12:00:00");
    const thisYear = d.getFullYear() === new Date().getFullYear();
    dayTexts.set(key, isNaN(d) ? String(date || "") : dayFormats[!thisYear ? "far" : short ? "short" : "near"].format(d));
  }
  return dayTexts.get(key);
}
const today = () => new Date().toLocaleDateString("en-CA");
const nameOf = (id) => state.names.get(id) || "Trader";
// A round avatar: the person's picture, or the first letter of their name.
function avatarEl(id, extra = "") {
  const url = state.avatars.get(id);
  return el("span", { class: `avatar ${extra}`.trim() },
    url ? el("img", { src: url, alt: "", decoding: "async", onerror: (e) => e.target.replaceWith(nameOf(id).slice(0, 1).toUpperCase()) }) : nameOf(id).slice(0, 1).toUpperCase());
}
const isMine = (t) => t.user_id === state.me.id;
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const accountById = (id) => state.accounts.find((a) => a.id === id);
const accountLabel = (id) => accountById(id)?.name || "";
let browserTzCache;
const browserTz = () => browserTzCache ||= (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York"; } catch { return "America/New_York"; } })();
const myTz = () => state.settings.timeZone || browserTz();
const sessionLabel = (t) => S.sessionName(S.sessionOf(t, myTz()));
const myAccounts = (activeOnly) => state.accounts.filter((a) => a.user_id === state.me.id && (!activeOnly || a.active !== false));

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

// Icons come from the SVG sprite at the top of index.html.
function icon(name, cls = "ic") {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", cls); svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(NS, "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

let toastTimer;
function toast(msg, kind) {
  const t = $("#toast");
  t.textContent = msg;
  t.dataset.kind = kind || "";
  t.classList.remove("hide", "show");
  // Top layer, so it isn't hidden behind an open sheet.
  if (t.showPopover) { if (t.matches(":popover-open")) t.hidePopover(); t.showPopover(); }
  void t.offsetWidth; // replay the open animation when a new toast replaces an old one
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.add("hide"); t.classList.remove("show"); }, 3200);
}

// Plays on the tap, without waiting for the save (a failed save stops it).
// Only for something newly logged, never for an edit or an import.
function playSound(kind) { if (state.settings.sounds && kind) Sounds.play(state.me.id, kind); }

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
    const { theme, ...mine } = state.settings;
    all.common = { theme };
    if (state.me) all[state.me.id] = mine;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(all));
  } catch { /* storage disabled: settings just won't persist */ }
}

// Trades for whoever is selected in the "viewing" chip.
// Copies of one trade on several accounts count once for win rate and trade counts.
const statsTrades = () => S.collapseCopies(viewTrades());
// Journal, Analytics and Calendar can show one kind of trade. The switch only appears for someone who trades more than one.
const kindsSeen = () => new Set(viewTrades().map(S.kindOf));
const pageKind = () => (state.kind !== "all" && kindsSeen().size > 1 ? state.kind : "all");
const ofKind = (trades) => { const kind = pageKind(); return kind === "all" ? trades : trades.filter((t) => S.kindOf(t) === kind); };
const pageTrades = () => S.collapseCopies(ofKind(viewTrades()));
function renderKindSwitches() {
  const one = kindsSeen().size < 2, kind = pageKind();
  $$("[data-kind-pills], #kindSelect").forEach((n) => n.classList.toggle("hidden", one));
  $("#kindSelect").value = kind;
  ui.kindPills.forEach((g) => syncPills(g, kind));
}
// Leaves the control you just tapped alone, so its highlight can finish sliding.
const syncPills = (g, value) => { if (g.get() !== value) g.set(value, { silent: true, animate: false }); };
function pickKind(kind) {
  state.kind = kind;
  $("#symbolFilter").value = ""; // it may belong to another kind
  renderAll();
}
const viewPayouts = () => (state.viewing === "all" ? state.payouts : state.payouts.filter((p) => p.user_id === state.viewing));
const acctStatus = (a) => S.accountStatus(a, state.trades, S.tradingToday(), state.payouts, accountTz(a));
// Trade times are written in their owner's time zone. We only know our own setting; use this device's for others.
const accountTz = (a) => (a.user_id === state.me.id ? myTz() : browserTz());
const shortDay = (d) => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const statusText = (st) => (st.blownOn ? `Blown ${shortDay(st.blownOn)}` : st.dailyHit ? "Daily limit hit" : { ok: null, tight: "Close to a limit", breached: "Limit hit" }[st.level]);
const viewTrades = () => (state.viewing === "all" ? state.trades : state.trades.filter((t) => t.user_id === state.viewing));
const viewName = () => (state.viewing === "all" ? "The crew" : nameOf(state.viewing));
const viewingMe = () => state.viewing === state.me.id;

// ---------------------------------------------------------------- charts
function drawChart(id, config) {
  if (!window.Chart) return; // the rest of the app still works without charts
  charts[id]?.destroy();
  const text = cssVar("--muted");
  const grid = cssVar("--hairline");
  const bars = config.type === "bar";
  config.options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: FX.reduced() || calm() ? false : { duration: 500 },
    plugins: {
      legend: { display: config.type === "doughnut", labels: { color: text } },
      tooltip: { enabled: !bars, callbacks: { label: (c) => money(c.parsed.y ?? c.parsed) } },
    },
    ...(bars && { layout: { padding: { top: 6 } } }),
    ...(config.type !== "doughnut" && {
      scales: {
        x: { ticks: { color: text, maxRotation: 0, autoSkipPadding: 16 }, grid: { display: false } },
        y: { ticks: { color: text, callback: (v) => compactMoney(v) }, grid: { color: grid }, ...(bars && { grace: "12%" }) },
      },
    }),
    ...config.options,
  };
  if (bars) config.plugins = [swellBars]; // thin until you point at one, then its number shows (charts.js)
  charts[id] = new Chart(document.getElementById(id), config);
  if (bars) charts[id].$say = config.say || ((i) => signedMoney(config.data.datasets[0].data[i]));
}

function barChart(id, pairs) {
  const pos = cssVar("--pos"), neg = cssVar("--neg");
  drawChart(id, {
    type: "bar",
    data: {
      labels: pairs.map((p) => p[0]),
      datasets: [{ data: pairs.map((p) => p[1]), backgroundColor: pairs.map((p) => (p[1] >= 0 ? pos : neg)), borderRadius: 8, maxBarThickness: 56 }],
    },
  });
}

// ---------------------------------------------------------------- skeleton handoff
// While data loads, placeholders shimmer in the exact shape of what's coming.
// When it lands, real content crossfades in over them.
function showSkeletons() {
  document.body.classList.add("loading");
  $("#metrics").replaceChildren(...Array.from({ length: 6 }, () => el("div", { class: "card glass skel" }, el("i"), el("b"))));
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
let freshCard = true; // opening Home brings a new picture behind the card
function renderShareCard() {
  const m = ShareCard.model({ trades: statsTrades(), payouts: viewPayouts(), period: state.period, name: viewName(), hideAmounts: state.settings.hideAmounts, avatar: state.viewing === "all" ? null : state.avatars.get(state.viewing) });
  CardStage.render(m, { fresh: freshCard });
  if (!m.empty) freshCard = false; // trades still loading: keep the picture for when they're in
  return m;
}

// Counts a number up from zero to where it lands, fast at first, then settling.
// Drawing the same number again leaves it alone; `replayCount` makes the next draw count again (opening Home).
let replayCount = true;
function countUp(node, target, format) {
  const final = format(target);
  if (node.dataset.final === final && !replayCount) return;
  replayCount = false;
  node.dataset.final = final;
  cancelAnimationFrame(node.countFrame);
  if (!target || FX.reduced() || calm() || document.hidden) { node.textContent = final; return; }
  const LENGTH = 1600;
  let start;
  const step = (now) => {
    start ??= now;
    const t = Math.min(1, (now - start) / LENGTH);
    node.textContent = t < 1 ? format(S.round2(target * (1 - (1 - t) ** 4))) : final;
    if (t < 1) node.countFrame = requestAnimationFrame(step);
  };
  node.textContent = format(0);
  node.countFrame = requestAnimationFrame(step);
}

// Today's car. carpics.js has usually fetched it already. The car on screen stays until the next one is ready to draw,
// and a download that fails is tried again, so Home is never left without a car.
let carWanted = "", carShown = Promise.resolve();
function renderCar() {
  const car = CarPics.homePics(Cars.forDate(state.settings, new Date()), state.settings.theme);
  CarPics.remember(state.settings);
  if (car.src === carWanted) return;
  carWanted = car.src;
  carShown = showCar(car);
}
async function showCar(car, tries = 0) {
  const img = $("#heroCar");
  try {
    await CarPics.get(car.src, "high").decode(); // unpacked now, behind the start screen, instead of when Home opens
  } catch {
    CarPics.drop(car.src);
    if (car.src === carWanted) setTimeout(() => { if (car.src === carWanted) carShown = showCar(car, tries + 1); }, Math.min(30000, 1000 * 2 ** tries));
    return;
  }
  if (car.src !== carWanted) return; // another one was picked meanwhile
  img.src = CarPics.url(car.src);
  $(".hero-total").style.setProperty("--ink", `url("${new URL(CarPics.url(car.ink), location.href)}")`);
  await img.decode().catch(() => {});
  CarPics.drop(car.src);
}

// Keeps each P&L line's map lined up with the picture, which stays put while the page scrolls.
function placeInk() {
  const top = $("#stageScene").getBoundingClientRect().top;
  const lines = ["#heroLabel", "#heroPnl", "#heroToday"].map($);
  const offsets = lines.map((n) => top - n.getBoundingClientRect().top);
  lines.forEach((n, i) => n.style.setProperty("--ink-y", `${offsets[i]}px`));
}

// The big scene at the top of Home: P&L for the picked period inside the arch, four stats around the car.
const HERO_LABEL = { day: "Today", week: "This week", month: "This month", year: "This year" };
function renderHero() {
  renderCar();
  const trades = statsTrades(), now = new Date(), hide = state.settings.hideAmounts;
  const st = S.periodStats(trades, state.period, now);
  const sumR = (range) => S.round2(S.tradesInRange(trades, range).map(S.rMultiple).reduce((a, r) => a + (r ?? 0), 0));
  const amount = (x) => (hide ? fmtR(sumR(x.range)) : signedMoney(x.netPnl));
  const big = $("#heroPnl"), final = amount(st);
  big.className = pnlClass(st.netPnl);
  big.style.setProperty("--chars", final.length); // long numbers shrink to stay inside the arch
  $("#heroSpoken").textContent = final;
  countUp(big, hide ? sumR(st.range) : st.netPnl, hide ? fmtR : signedMoney);
  $("#heroLabel").textContent = `Total P&L · ${HERO_LABEL[state.period]}`;
  $("#heroToday").textContent = state.period === "day" ? "" : `Today ${amount(S.periodStats(trades, "day", now))}`;
  const accounts = state.accounts.filter((a) => a.active !== false && (state.viewing === "all" || a.user_id === state.viewing));
  const stat = (label, value, note) => el("div", { class: "hero-stat" }, el("span", {}, label), el("b", {}, value), el("small", {}, note));
  $("#heroStats").replaceChildren(
    stat("Trades", String(st.totalTrades), HERO_LABEL[state.period].toLowerCase()),
    stat("Accounts", String(accounts.length), "active"),
    stat("Win rate", st.wins + st.losses ? st.winRate.toFixed(1) + "%" : "–", `${st.wins}W · ${st.losses}L`),
    stat("Green days", st.tradingDays ? `${st.greenDays}/${st.tradingDays}` : "–", "days traded"));
  renderHeroCurve(S.tradesInRange(trades, st.range));
}

// The butler's line above each page. `turn` only moves on when you open a page, so it holds still while you read.
// Home needs no name: the P&L says it.
const PAGE_NAMES = { accounts: "Accounts", journal: "Journal", notebook: "Notebook", playbook: "Playbook", crew: "Crew", analytics: "Analytics", odds: "Pass odds", payouts: "Payouts", calendar: "Calendar", news: "News", settings: "Settings" };
let butlerTurn = Math.floor(Math.random() * 6);
const myNames = () => Voice.names(state.profile?.display_name, state.settings.alsoCallMe);
function renderButler(page) {
  const mine = S.collapseCopies(state.trades.filter((t) => t.user_id === state.me.id));
  const period = page === "home" ? "day" : "month";
  const st = page === "home" || page === "calendar" ? S.periodStats(mine, period, new Date()) : null;
  const key = Voice.mood(page, { hour: new Date().getHours(), pnl: st?.totalTrades ? st.netPnl : null });
  $("#pageName").textContent = PAGE_NAMES[page] || "";
  $("#butlerLine").textContent = Voice.line(key, myNames(), butlerTurn);
}

// Each active prop account: balance, room left before the drawdown, today's room before the daily limit.
function renderAccountStrip() {
  const box = $("#accountStrip");
  const owners = state.viewing === "all" ? null : state.viewing;
  const list = state.accounts.filter((a) => a.active !== false && (!owners || a.user_id === owners));
  if (!list.length) {
    box.replaceChildren(viewingMe()
      ? el("button", { class: "account-empty glass", onclick: (e) => openAccountForm(null, e.currentTarget) },
          el("b", {}, "+ Add your prop accounts"), el("span", { class: "muted small" }, "Track trailing drawdown, daily loss limit and profit target per account."))
      : "");
    return;
  }
  const bar = (pct, cls) => el("span", { class: `meter ${cls}` }, el("i", { style: `width:${Math.max(2, pct)}%` }));
  const stats = new Map(list.map((a) => [a.id, acctStatus(a)]));
  const owned = state.accounts.filter((a) => !owners || a.user_id === owners);
  const totals = S.accountTotals(viewTrades(), viewPayouts(), owned, state.period);
  const { total } = totals, own = (a) => totals.byAccount.get(a.id);
  const balance = S.round2(list.reduce((x, a) => x + stats.get(a.id).balance, 0));
  const when = HERO_LABEL[state.period].toLowerCase();
  // What the big P&L counts that isn't in an active account. Shown, so the list adds up to it.
  const others = [["No account", totals.other.none, "none"], ["Closed accounts", totals.other.inactive]].filter(([, g]) => g.trades || g.paidOut);
  const ready = list.map(accountState).filter(payoutReady).length;
  const count = (lvl) => list.filter((a) => stats.get(a.id).level === lvl).length;
  // The period's P&L and today's are already in the arch above.
  const summary = el("div", { class: "acc-summary glass" },
    el("b", {}, `${list.length} account${list.length > 1 ? "s" : ""}`),
    el("span", {}, "Balance ", el("b", {}, money(balance))),
    total.paidOut ? el("span", { class: "paid-pill" }, "Paid out ", el("b", {}, money(total.paidOut))) : null,
    count("tight") ? el("span", { class: "acc-status tight" }, `${count("tight")} close to a limit`) : null,
    count("breached") ? el("span", { class: "acc-status breached" }, `${count("breached")} limit hit`) : null,
    ready ? el("b", { class: "pos" }, `${plural(ready, "payout")} ready`) : null,
    el("button", { class: "btn small", type: "button", onclick: () => showPage("accounts") }, "All accounts"));
  const firms = [...new Set(list.map((a) => a.firm || "Other"))].sort();
  const head = el("div", { class: "acc-tr acc-th" }, ...["Account", "Balance", "Today", `Net ${when}`, "Drawdown room", "Left today", "Paid out", ""].map((h) => el("span", {}, h)));
  const groups = firms.flatMap((firm) => {
    const accts = list.filter((a) => (a.firm || "Other") === firm).sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
    const net = S.round2(accts.reduce((x, a) => x + own(a).net, 0));
    return [
      el("div", { class: "acc-group" }, firmLogo(firm, true), el("b", {}, firm), el("span", { class: "muted" }, `${accts.length} · `), el("span", { class: pnlClass(net) }, signedMoney(net)), el("span", { class: "muted" }, when)),
      ...accts.map((a) => {
        const st = stats.get(a.id);
        return el("button", { class: `acc-tr lvl-${st.level}`, type: "button", onclick: (e) => mine(a) ? openAccountForm(a, e.currentTarget) : null },
          el("span", { class: "acc-name" }, a.name, el("small", { class: "muted" }, ` ${{ eval: "Eval", funded: "Funded", personal: "Personal" }[a.kind]}${state.viewing === "all" ? " · " + nameOf(a.user_id) : ""}`),
            st.level === "breached" ? el("small", { class: "neg" }, ` ${statusText(st)}`) : null),
          el("span", { class: "acc-money" }, money(st.balance)),
          el("span", { class: `acc-today ${pnlClass(own(a).today)}` }, signedMoney(own(a).today)),
          el("span", { class: pnlClass(own(a).net) }, signedMoney(own(a).net)),
          st.ddRoom === null ? el("span", { class: "muted" }, "–") : el("span", { class: "acc-cell acc-dd" }, el("span", { class: st.ddRoom <= 0 ? "neg" : "" }, money(st.ddRoom)), bar(100 - st.ddUsedPct, st.ddUsedPct > 75 ? "danger" : st.ddUsedPct > 50 ? "warn" : "ok")),
          st.dailyRoom === null ? el("span", { class: "muted" }, "–") : el("span", { class: "acc-cell" }, el("span", { class: st.dailyRoom <= 0 ? "neg" : "" }, st.blownOn ? "Blown" : money(st.dailyRoom)), bar(100 - st.dailyUsedPct, st.dailyUsedPct > 75 ? "danger" : st.dailyUsedPct > 50 ? "warn" : "ok")),
          st.paidOut ? el("span", { class: "paid-text" }, money(st.paidOut)) : el("span", { class: "muted" }, "–"),
          el("span", { class: `dot ${st.level}`, title: statusText(st) || "OK" }));
      }),
    ];
  });
  const dash = () => el("span", { class: "muted" }, "–");
  const rest = others.map(([label, g, filter]) => el(filter ? "button" : "div", { class: "acc-tr acc-other", type: filter ? "button" : null, title: filter ? "See these trades in the Journal" : null, onclick: filter ? () => openAccountTrades(filter) : null },
    el("span", { class: "acc-name" }, label, el("small", { class: "muted" }, ` ${g.trades} trade${g.trades === 1 ? "" : "s"}`)),
    dash(),
    el("span", { class: `acc-today ${pnlClass(g.today)}` }, signedMoney(g.today)),
    el("span", { class: `acc-net ${pnlClass(g.net)}` }, signedMoney(g.net)),
    dash(), dash(),
    g.paidOut ? el("span", { class: "paid-text" }, money(g.paidOut)) : dash(),
    el("span")));
  if (rest.length) rest.unshift(el("div", { class: "acc-group" }, el("b", {}, "Not in an active account")));
  box.replaceChildren(summary, el("div", { class: "acc-table glass" }, head, ...groups, ...rest));
}
const mine = (a) => a.user_id === state.me.id;

// Wins or losses in a row, beside the all time numbers. Only for one person: a mixed crew streak means nothing.
function renderStreak(trades) {
  const s = state.viewing === "all" ? { count: 0 } : S.streak(trades, viewingMe() ? myTz() : browserTz());
  const box = $("#streak");
  box.classList.toggle("hidden", !s.count);
  if (!s.count) return;
  box.className = `streak ${s.kind === "win" ? "pos" : "neg"}`;
  box.textContent = s.count > 1 ? `${s.count} ${s.kind === "win" ? "wins" : "losses"} in a row` : `Last trade ${s.kind === "win" ? "won" : "lost"}`;
}

function renderHome() {
  renderCheckinRow();
  renderStreakRow();
  renderReviewRow();
  NewsPage.home(replayCount);
  renderHero();
  renderAccountStrip();
  renderShareCard();
  const trades = statsTrades();
  const s = S.summary(trades);
  renderStreak(trades);
  const pays = viewPayouts();
  const banner = $("#payoutBanner");
  banner.classList.toggle("hidden", !pays.length);
  if (pays.length) {
    const last = [...pays].sort((a, b) => b.date.localeCompare(a.date))[0];
    const thisYear = S.sumPayouts(pays.filter((p) => p.date.slice(0, 4) === today().slice(0, 4)));
    banner.replaceChildren(
      el("span", { class: "pb-coin", "aria-hidden": "true" }, "$"),
      el("span", { class: "pb-main" }, el("small", {}, "Paid out"), el("b", {}, state.settings.hideAmounts ? `${pays.length} payout${pays.length > 1 ? "s" : ""}` : money(S.sumPayouts(pays)))),
      el("span", { class: "pb-meta" },
        el("span", {}, `${pays.length} payout${pays.length > 1 ? "s" : ""}`),
        state.settings.hideAmounts ? null : el("span", {}, `${money(thisYear)} this year`),
        el("span", {}, `Last ${new Date(last.date + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}`)),
      viewingMe() ? el("button", { class: "btn small", type: "button", onclick: (e) => openPayout(null, e.currentTarget) }, "+ Payout") : null);
  }
  $("#allTime").textContent = s.totalTrades ? `All time · ${plural(s.totalTrades, "trade")}` : "All time";
  $("#metrics").replaceChildren(...statCards(trades, s));
  renderForm(trades);
  renderSessionClock();

  const start = 0; // everyone trades prop accounts, which carry their own balances
  const curve = S.equityCurve(trades, start);
  const accent = cssVar(s.netPnl >= 0 ? "--pos" : "--neg");
  drawChart("equityChart", {
    type: "line",
    data: {
      labels: ["Start", ...curve.map((p) => dayText(p.date, true))],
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
  $("#recentTrades").replaceChildren(...(recent.length ? recent.map((t) => tradeItem(t)) : [el("p", { class: "muted" }, viewingMe() ? "No trades yet. Tap + to add your first." : "No trades yet.")]));
}

// Which way the trade went: an arrow up or down. No colour, because green and red mean money.
const sideMark = (side) => icon("arrow", `ic side-mark ${side === "short" ? "down" : "up"}`);
function tradeItem(t, open = openDetail) {
  const p = S.tradePnl(t);
  return el("button", { class: "trade-item", type: "button", onclick: (e) => open(t, e.currentTarget) },
    sideMark(t.side),
    el("span", { class: "ti-main" },
      el("b", {}, `${S.titleOf(t)} · ${capital(S.sideWord(t))} · ${S.sizeText(t)}`),
      el("small", {}, [dayText(t.date), state.viewing === "all" ? nameOf(t.user_id) : null, t.setup || null].filter(Boolean).join(" · "))),
    t.screenshot ? el("span", { class: "ti-shot", title: "Has a picture" }, icon("image")) : null,
    el("span", { class: `ti-pnl ${pnlClass(p)}` }, signedMoney(p), el("small", {}, fmtR(S.rMultiple(t)))));
}

// ---------------------------------------------------------------- render: journal
function filteredTrades() {
  const q = $("#searchInput").value.trim().toLowerCase();
  const acct = $("#accountFilter").value;
  const sym = $("#symbolFilter").value, side = $("#sideFilter").value, result = $("#resultFilter").value, sess = $("#sessionFilter").value;
  const from = $("#fromFilter").value, to = $("#toFilter").value;
  return ofKind(viewTrades()).filter((t) => {
    if (acct === "none" ? t.account_id : acct.startsWith("firm:") ? accountById(t.account_id)?.firm !== acct.slice(5) : acct && t.account_id !== acct) return false;
    if (sym && S.groupOf(t) !== sym) return false;
    if (side && t.side !== side) return false;
    if (sess && (S.sessionOf(t, myTz()) || "none") !== sess) return false;
    if (result && S.outcome(t) !== result) return false;
    if (from && t.date < from) return false;
    if (to && t.date > to) return false;
    return !q || `${S.titleOf(t)} ${S.kindOf(t)} ${t.setup} ${t.notes} ${nameOf(t.user_id)} ${accountLabel(t.account_id)}`.toLowerCase().includes(q);
  });
}

function renderJournal() {
  const view = journalView();
  if (view === "best") { renderHighlights(); return; }
  const asel = $("#accountFilter"), akeep = asel.value;
  const accts = state.accounts.filter((a) => state.viewing === "all" || a.user_id === state.viewing);
  const firms = [...new Set(accts.map((a) => a.firm).filter(Boolean))].sort();
  asel.replaceChildren(el("option", { value: "" }, "All accounts"),
    ...(firms.length ? [el("optgroup", { label: "By firm" }, ...firms.map((f) => el("option", { value: "firm:" + f }, `All ${f}`)))] : []),
    el("optgroup", { label: "Accounts" }, ...accts.map((a) => el("option", { value: a.id }, a.name))),
    el("option", { value: "none" }, "No account"));
  document.body.classList.toggle("has-accounts", accts.length > 0);
  asel.value = [...asel.options].some((o) => o.value === akeep) ? akeep : "";
  const syms = [...new Set([...(["all", "futures"].includes(pageKind()) ? Object.keys(S.INSTRUMENTS) : []), ...ofKind(state.trades).map(S.groupOf)])];
  const sel = $("#symbolFilter"), keep = sel.value;
  sel.replaceChildren(el("option", { value: "" }, "All instruments"), ...syms.map((s) => el("option", { value: s }, s)));
  sel.value = keep;

  const { key, dir } = state.sort;
  const getters = { pnl: S.tradePnl, r: (t) => S.rMultiple(t) ?? -1e9, points: (t) => (S.kindOf(t) === "forex" ? S.tradePips(t) : S.tradePoints(t)), trader: (t) => nameOf(t.user_id), account: (t) => accountLabel(t.account_id), session: (t) => S.SESSIONS.findIndex((x) => x.id === S.sessionOf(t, myTz())) };
  const keyed = new Map(); // work out each row's sort value once, not on every comparison
  const value = (t) => { if (!keyed.has(t)) keyed.set(t, getters[key] ? getters[key](t) : t[key]); return keyed.get(t); };
  const filtered = filteredTrades();
  const rows = ($("#groupCopies").checked ? S.collapseCopies(filtered) : filtered).sort((a, b) => {
    const va = value(a), vb = value(b);
    return va > vb ? dir : va < vb ? -dir : String(a.created_at).localeCompare(String(b.created_at)) * dir;
  });
  const all = state.viewing === "all";
  document.body.classList.toggle("viewing-all", all);

  if (view === "days") renderDays(S.collapseCopies(filtered));
  else $("#tradesBody").replaceChildren(...rows.map((t) => {
    const p = S.tradePnl(t), r = S.rMultiple(t), pts = S.tradePoints(t);
    return el("tr", { tabindex: "0", onclick: (e) => openDetail(t, e.currentTarget), onkeydown: (e) => { if (e.key === "Enter") openDetail(t, e.currentTarget); } },
      el("td", { class: "c-date" }, dayText(t.date)),
      el("td", { class: "col-trader" }, nameOf(t.user_id)),
      el("td", { class: "col-account" }, t.copies > 1 ? el("span", { class: "tag copies" }, `×${t.copies} accounts`) : accountLabel(t.account_id) || "–"),
      el("td", { class: "symbol" }, S.titleOf(t)),
      el("td", { class: "c-side" }, el("span", { class: `tag ${t.side}` }, S.sideWord(t))),
      el("td", { class: "num c-qty" }, S.sizeText(t)),
      el("td", { class: "num c-entry" }, tradePrice(t, t.entry)),
      el("td", { class: "num c-exit" }, tradePrice(t, t.exit)),
      el("td", { class: `num c-pts ${pnlClass(pts)}` }, S.moveText(t, true)),
      el("td", { class: `num strong c-pnl ${pnlClass(p)}` }, signedMoney(p)),
      el("td", { class: `num c-r ${r === null ? "muted" : pnlClass(r)}` }, fmtR(r)),
      el("td", { class: "col-session" }, sessionLabel(t) ? el("span", { class: `tag sess ${S.sessionOf(t, myTz())}` }, sessionLabel(t)) : el("span", { class: "muted" }, "–")),
      el("td", { class: "setup" }, t.setup),
      el("td", { class: "muted c-shot" }, t.screenshot ? icon("image") : ""));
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
  renderFilterState();
  $("#sortSelect").value = [...$("#sortSelect").options].some((o) => o.value === `${key}:${dir}`) ? `${key}:${dir}` : "";
  renderPayoutList();
}

const JOURNAL_FILTERS = ["#accountFilter", "#symbolFilter", "#sideFilter", "#resultFilter", "#sessionFilter", "#fromFilter", "#toFilter"];

// The filters sit behind one button, so each one that's on also shows as a chip you can tap off.
function renderFilterState() {
  const on = JOURNAL_FILTERS.map((x) => $(x)).filter((f) => f.value);
  const day = (v) => new Date(v + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const label = (f) => f.id === "fromFilter" ? `From ${day(f.value)}` : f.id === "toFilter" ? `To ${day(f.value)}` : f.selectedOptions[0].textContent;
  $("#filterToggle .filter-count").textContent = on.length ? ` · ${on.length}` : "";
  $("#filterToggle").setAttribute("aria-label", on.length ? `Filters, ${on.length} on` : "Filters");
  $("#filterToggle").classList.toggle("on", on.length > 0);
  $("#filterClear").disabled = !on.length;
  $("#filterChips").replaceChildren(...on.map((f) => el("button", { class: "chip-s", type: "button", "aria-label": `Remove filter: ${label(f)}`,
    onclick: () => { f.value = ""; renderJournal(); ($("#filterChips button") || $("#filterToggle")).focus({ preventScroll: true }); } }, label(f), el("span", { "aria-hidden": "true" }, "×"))));
}

function openFilters(open) {
  $("#filterPanel").hidden = !open;
  $("#filterToggle").setAttribute("aria-expanded", String(open));
  // On a phone the panel is taller than what's left of the screen, so bring its top up.
  if (window.matchMedia("(max-width: 860px)").matches) $(".journal-bar").scrollIntoView({ block: "start", behavior: FX.reduced() ? "auto" : "smooth" });
}

// Phones: search is a button until you need it. Closing it clears what you typed, so nothing stays hidden by surprise.
function openSearch(open) {
  const input = $("#searchInput"), had = input.value;
  $(".journal-bar").classList.toggle("searching", open);
  $("#searchToggle").replaceChildren(icon(open ? "x" : "search"));
  $("#searchToggle").setAttribute("aria-label", open ? "Close search" : "Search trades");
  $("#searchToggle").setAttribute("aria-expanded", String(open));
  if (open) return input.focus({ preventScroll: true });
  input.value = "";
  if (had) renderJournal();
}

function renderPayoutList() {
  const list = [...viewPayouts()].sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at)));
  $("#payoutPanel").classList.toggle("hidden", !list.length);
  $("#payoutTotal").textContent = list.length ? `${list.length} payout${list.length > 1 ? "s" : ""} · ${money(S.sumPayouts(list))}` : "";
  $("#payoutList").replaceChildren(...list.map((p) => payoutRow(p)));
}

function payoutRow(p, open = openPayout) {
  const own = p.user_id === state.me.id;
  return el(own ? "button" : "div", { class: "payout-row", type: own ? "button" : undefined, onclick: own ? (e) => open(p, e.currentTarget) : undefined },
    el("span", { class: "pr-coin", "aria-hidden": "true" }, "$"),
    el("span", { class: "pr-main" },
      el("b", {}, accountLabel(p.account_id) || "No account"),
      el("small", { class: "muted" }, [new Date(p.date + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }), state.viewing === "all" ? nameOf(p.user_id) : null, p.note || null].filter(Boolean).join(" · "))),
    el("span", { class: "pr-amt" }, "+" + money(p.amount)));
}

// ---------------------------------------------------------------- render: crew
function renderCrew() {
  renderRanks();
  const people = [...state.names.keys()];
  const rows = people.map((id) => ({ id, st: S.periodStats(S.collapseCopies(state.trades.filter((t) => t.user_id === id)), state.crewPeriod) }))
    .sort((a, b) => b.st.netPnl - a.st.netPnl);
  $("#crewGrid").replaceChildren(...rows.map(({ id, st }, i) => {
    const card = el("button", { class: `crew-card glass ${pnlClass(st.netPnl)}`, onclick: () => { setViewing(id); showPage("home"); } },
      el("span", { class: "rank" }, i + 1),
      avatarEl(id),
      el("span", { class: "crew-name" }, nameOf(id), id === state.me.id ? el("small", {}, " (you)") : null),
      el("span", { class: `crew-pnl ${pnlClass(st.netPnl)}` }, state.settings.hideAmounts ? fmtR(S.round2(S.tradesInRange(S.collapseCopies(state.trades.filter((t) => t.user_id === id)), st.range).map(S.rMultiple).filter((r) => r !== null).reduce((a, b) => a + b, 0))) : signedMoney(st.netPnl)),
      el("span", { class: "crew-meta" }, `${st.totalTrades} trades · ${st.wins + st.losses ? Math.round(st.winRate) + "% wins" : "no results"}`),
      (() => {
        const paid = state.payouts.filter((p) => p.user_id === id && p.date >= st.range.start && p.date <= st.range.end);
        return paid.length ? el("span", { class: "crew-paid" }, "💸 " + (state.settings.hideAmounts ? `${paid.length} payout${paid.length > 1 ? "s" : ""}` : `${money(S.sumPayouts(paid))} paid out`)) : null;
      })());
    card.append(spark(st.curve));
    return card;
  }), ...(people.length < 2 ? [el("div", { class: "crew-empty glass" },
    el("b", {}, Store.mode === "cloud" ? "Just you so far" : "Solo mode"),
    el("span", { class: "muted small" }, Store.mode === "cloud"
      ? "Friends show up here after their first sign-in. Each one needs their email on the invite list and a login made in Supabase (docs/SETUP.md, steps 2 and 4)."
      : "Connect the shared journal to see the crew here (docs/SETUP.md)."))] : []));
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
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// 570 -> "9:30 AM"
const clockLabel = (min) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, "0")} ${min < 720 ? "AM" : "PM"}`;
const halfHourLabel = (start) => `${clockLabel(start)} to ${clockLabel((start + 30) % 1440)}`;
const WEEKDAY_NAMES = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };

// Weekday by session: green made money, red lost it, stronger colour means more. Tap one for its trades.
function renderBestGrid(trades) {
  const { days, cells } = S.weekdaySessionGrid(trades, myTz());
  const groups = [...cells.values()], most = Math.max(1, ...groups.map((c) => Math.abs(c.net)));
  const name = (c) => `${WEEKDAY_NAMES[days.find((d) => d.day === c.day).name]} ${S.sessionName(c.session)}`;
  const best = S.standout(groups, 1), worst = S.standout(groups, -1);
  const line = (label, c) => c && el("p", {}, el("span", { class: "muted" }, label), el("b", {}, name(c)), el("span", { class: pnlClass(c.net) }, signedMoney(c.net)), el("span", { class: "muted small" }, plural(c.trades.length, "trade")));
  $("#bestGridTop").replaceChildren(...[line("Best", best), line("Worst", worst)].filter(Boolean));
  const grid = $("#bestGrid");
  grid.style.setProperty("--days", days.length);
  grid.replaceChildren(el("span"), ...days.map((d) => el("span", { class: "bg-head" }, d.name)),
    ...S.SESSIONS.flatMap((x) => [el("span", { class: "bg-side" }, x.name), ...days.map((d) => {
      const c = cells.get(x.id + d.day);
      if (!c) return el("span", { class: "bg-cell" });
      return el("button", { class: `bg-cell ${pnlClass(c.net)}-cell`, type: "button", style: `--heat:${Math.round(14 + 44 * Math.abs(c.net) / most)}%`,
        "aria-label": `${name(c)}, ${signedMoney(c.net)}, ${plural(c.trades.length, "trade")}`, onclick: (e) => openTradeList(name(c), c.trades, [], e.currentTarget) },
        el("b", {}, tinyMoney(c.net)), el("small", {}, c.trades.length));
    })]));
  const missing = trades.length - groups.reduce((a, c) => a + c.trades.length, 0);
  $("#bestGridNote").textContent = !groups.length ? "Log trades with an entry time or a session and they fill in here."
    : "Net P&L, with the number of trades under it. Tap a square to see them." + (missing ? ` ${plural(missing, "trade")} with no session left out.` : "");
}

// P&L by the half hour you got in.
function renderHalfHours(trades) {
  const { slots, untimed } = S.halfHours(trades, accountTz);
  const best = S.standout(slots, 1), worst = S.standout(slots, -1);
  // New York is so many minutes ahead of this person's clock today (it moves with daylight saving).
  const ahead = (S.nyClock(today(), "12:00", myTz())?.minutes ?? 720) - 720;
  const mineAt = (start) => clockLabel((start - ahead + 1440) % 1440);
  const card = (label, s) => {
    if (!s) return el("div", { class: "hh-card" }, el("small", {}, label), el("b", {}, "–"), el("span", { class: "muted small" }, slots.length ? (label === "Best half hour" ? "None in profit yet" : "None in the red") : "No entry times yet"));
    const sum = S.summary(s.trades);
    return el("button", { class: "hh-card", type: "button", onclick: (e) => openTradeList(halfHourLabel(s.start), s.trades, [], e.currentTarget, "New York time") },
      el("small", {}, label), el("b", {}, clockLabel(s.start)),
      el("span", { class: `strong ${pnlClass(s.net)}` }, signedMoney(s.net)),
      el("span", { class: "muted small" }, `${plural(s.trades.length, "trade")}${sum.wins + sum.losses ? ` · ${Math.round(sum.winRate)}% won` : ""}${s.early ? " · early days" : ""}`));
  };
  $("#halfHourTop").replaceChildren(card("Best half hour", best), card("Worst half hour", worst));
  $("#dayDial").replaceChildren(slots.length ? dayDial(slots) : "");
  $("#halfHourNote").textContent = (slots.length ? `Each spoke is a half hour, by entry time on the New York clock. More dots lit means more made or lost${best && ahead ? `. ${clockLabel(best.start)} there is ${mineAt(best.start)} for you right now` : ""}.` : "Add an entry time when you log a trade and your best half hour shows here.")
    + (untimed && slots.length ? ` ${plural(untimed, "trade")} with no entry time left out.` : "");
}

// How wins and losses spread out against the risk planned on each trade.
const R_TICKS = [["-2R", "or less"], "-1R", ["Small", "loss"], ["Break", "even"], ["Small", "win"], "+1R", "+2R", "+3R", ["+4R", "or more"]];
function renderRSpread(trades) {
  const r = S.rSpread(trades);
  const kv = (label, value, cls) => el("span", {}, el("small", {}, label), el("b", { class: cls || "" }, value));
  $("#rTop").replaceChildren(kv("Average trade", fmtR(r.avgR), pnlClass(r.avgR)), kv("Average win", fmtR(r.avgWin), pnlClass(r.avgWin)), kv("Average loss", fmtR(r.avgLoss), pnlClass(r.avgLoss)));
  $("#rBox").classList.toggle("hidden", !r.counted);
  if (r.counted) {
    const colour = { win: cssVar("--pos"), loss: cssVar("--neg"), be: cssVar("--muted") };
    const muted = cssVar("--muted");
    drawChart("rChart", {
      type: "bar",
      data: { labels: R_TICKS, datasets: [{ data: r.bands.map((b) => b.trades.length), backgroundColor: r.bands.map((b) => colour[b.kind]), borderRadius: 8, maxBarThickness: 56 }] },
      say: (i) => plural(r.bands[i].trades.length, "trade"),
      options: {
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { ticks: { color: muted, maxRotation: 0, autoSkip: false, font: { size: 10 } }, grid: { display: false } },
          y: { ticks: { color: muted, precision: 0 }, grace: "12%", grid: { color: cssVar("--hairline") } },
        },
      },
    });
  }
  const big = r.bands[0].trades.length;
  $("#rNote").textContent = (!r.counted ? "R compares each result with what you risked, so it needs a stop loss on the trade."
    : big ? `${plural(big, "trade")} lost well past the planned stop.` : "No trade lost well past its planned stop.")
    + (r.counted && r.noStop ? ` ${plural(r.noStop, "trade")} with no stop left out.` : "");
}

function renderAnalytics() {
  const trades = pageTrades();
  // Mindset is private, so someone else's Analytics has no such tab. Only the open tab is drawn.
  $('#statTabs [data-value="mindset"]').classList.toggle("hidden", !viewingMe());
  if (!viewingMe() && ui.statTabs.get() === "mindset") ui.statTabs.set("overview", { silent: true, animate: false });
  ui.statTabs.refresh();
  const tab = ui.statTabs.get();
  $$("#analytics-page [data-tab]").forEach((n) => { n.hidden = n.dataset.tab !== tab; });
  ({ overview: renderOverview, timing: renderTiming, setups: renderSetups, mindset: renderMind })[tab](trades);
}
function renderOverview(trades) {
  renderInsights(trades);
  renderEdge(trades);
}
function renderMind(trades) {
  $("#mindEmpty").classList.toggle("hidden", trades.length > 0);
  renderMindset();
  renderCheckinReport();
}

// The three things to know first. The maths is in insights.js.
function renderInsights(trades) {
  const r = Insights.report(trades, { tz: myTz(), mindOf: viewingMe() ? mindOf() : null });
  const card = (label, name, net, note, list) => el(list?.length ? "button" : "div", { class: "insight glass", type: list?.length ? "button" : null, onclick: list?.length ? (e) => openTradeList(name, list, [], e.currentTarget) : null },
    el("small", {}, label), el("b", {}, name),
    net === null ? null : el("span", { class: `strong ${pnlClass(net)}` }, signedMoney(net)),
    el("span", { class: "muted small" }, note));
  const won = (list) => { const s = S.summary(list); return `${plural(list.length, "trade")}${s.wins + s.losses ? `, ${Math.round(s.winRate)}% won` : ""}`; };
  const netOf = (list) => S.summary(list).netPnl;
  const span = r.recent ? `last ${r.days} days` : "all time";
  $("#insights").replaceChildren(
    card("Your week", r.week.length ? "This week" : "No trades yet", r.week.length ? netOf(r.week) : null,
      [r.week.length ? won(r.week) : "This week starts with your first trade", r.lastWeek.length ? `last week ${signedMoney(netOf(r.lastWeek))}` : null].filter(Boolean).join(" · "), r.week),
    r.best ? card(`Working best, ${span}`, r.best.name, r.best.net, won(r.best.trades), r.best.trades)
      : card("Working best", "Too early to say", null, `Needs ${Insights.MIN_GROUP} trades of one kind that make money`),
    r.worst ? card(`Costing you most, ${span}`, r.worst.name, r.worst.net, won(r.worst.trades), r.worst.trades)
      : card("Costing you most", trades.length >= Insights.MIN_RECENT ? "Nothing stands out" : "Too early to say", null, `Shows once ${Insights.MIN_GROUP} trades of one kind lose money`));
}

function renderTiming(trades) {
  renderBestGrid(trades);
  renderHalfHours(trades);
  barChart("weekdayChart", S.weekdayBars(trades));
  const tz = myTz();
  const bySession = S.SESSIONS.map((x) => [x.name, trades.filter((t) => S.sessionOf(t, tz) === x.id)]);
  const noTime = trades.filter((t) => !S.sessionOf(t, tz)).length;
  barChart("sessionChart", bySession.map(([n, list]) => [n, S.summary(list).netPnl]));
  $("#sessionNote").textContent = noTime ? `${noTime} trade${noTime > 1 ? "s have" : " has"} no entry time or session, so ${noTime > 1 ? "they aren't" : "it isn't"} counted here.` : "Sessions use New York time: Asia 6pm to 3am, London 3am to 9:30am, NY AM 9:30am to noon, NY PM noon to 6pm.";
  $("#sessionTable").replaceChildren(...bySession.map(([n, list]) => {
    const s = S.summary(list);
    return el("div", { class: "st-row" },
      el("b", {}, n),
      el("span", { class: "muted small" }, `${s.totalTrades} trade${s.totalTrades === 1 ? "" : "s"}`),
      el("span", { class: "st-bar" }, el("i", { style: `width:${s.wins + s.losses ? s.winRate : 0}%` })),
      el("span", { class: "st-rate" }, s.wins + s.losses ? Math.round(s.winRate) + "%" : "–"),
      el("span", { class: `st-net ${pnlClass(s.netPnl)}` }, s.totalTrades ? signedMoney(s.netPnl) : "–"));
  }));
}

function renderSetups(trades) {
  barChart("setupChart", S.groupPnl(trades, (t) => t.setup).slice(0, 12));
  barChart("sideChart", S.groupPnl(trades, (t) => capital(S.sideWord(t))));
  renderRSpread(trades);
  renderInstrumentLines(trades);
  const groups = new Map();
  trades.forEach((t) => { const g = S.groupOf(t); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(t); });
  const mixed = trades.some((t) => S.kindOf(t) !== "futures");
  const head = el("thead", {}, el("tr", {}, ...["Instrument", "Trades", mixed ? "Size" : "Contracts", "Win rate", mixed ? "Avg move" : "Avg pts", "Avg R", "Fees", "Net P&L"].map((h, i) => el("th", { class: i ? "num" : "" }, h))));
  const body = el("tbody", {}, ...[...groups.entries()].sort((a, b) => S.summary(b[1]).netPnl - S.summary(a[1]).netPnl).map(([sym, list]) => {
    const s = S.summary(list);
    const avgPts = S.round2(list.reduce((a, t) => a + (S.kindOf(t) === "forex" ? S.tradePips(t) : S.tradePoints(t)), 0) / list.length);
    const kind = S.kindOf(list[0]);
    return el("tr", {},
      el("td", { class: "symbol" }, sym, el("small", { class: "muted" }, " " + S.groupName(sym))),
      el("td", { class: "num" }, s.totalTrades), el("td", { class: "num" }, kind === "forex" ? `${s.contracts.toFixed(2)} lots` : s.contracts),
      el("td", { class: "num" }, s.winRate.toFixed(1) + "%"), el("td", { class: `num ${pnlClass(avgPts)}` }, kind === "forex" ? `${avgPts} pips` : avgPts),
      el("td", { class: "num" }, fmtR(s.avgR)), el("td", { class: "num" }, money(s.fees)),
      el("td", { class: `num strong ${pnlClass(s.netPnl)}` }, signedMoney(s.netPnl)));
  }));
  $("#instrumentTable").replaceChildren(head, body);
}

// ---------------------------------------------------------------- render: pass odds
// The maths is in odds.js. An account's own numbers fill the form; edits here never change the account.
const ODDS_RULES = ["size", "profit_target", "max_dd", "dd_type", "daily_loss", "lock_buffer"];
const ODDS_NUMBERS = ["winRate", "perDay", "avgWin", "avgLoss"];
const ODDS_EXAMPLE = { winRate: 45, perDay: 2, avgWin: 300, avgLoss: 200 };
const ODDS_CUSTOM = { size: 50000, profit_target: 3000, max_dd: 2000, dd_type: "eod", daily_loss: null, lock_buffer: 0, dd_locks: true };
const oddsWho = () => (state.viewing === "all" ? state.me.id : state.viewing);
const saveOdds = (o) => { state.settings.odds = { ...state.settings.odds, ...o }; saveSettings(); };
let oddsLoaded = "", oddsTimer, oddsRun = 0;

// Everything the page needs to know about the picked account: its rules and where it stands.
function oddsPicked() {
  const saved = state.settings.odds || {}, who = oddsWho();
  const accts = state.accounts.filter((a) => a.active !== false && a.user_id === who)
    .sort((x, y) => (x.kind === "eval" ? 0 : 1) - (y.kind === "eval" ? 0 : 1) || x.name.localeCompare(y.name, undefined, { numeric: true }));
  const acct = accts.find((a) => a.id === saved.pick);
  const preset = !acct && Presets.byId(saved.pick);
  if (acct || preset || saved.pick === "custom") return { accts, acct, preset, value: saved.pick };
  return { accts, acct: accts[0], preset: null, value: accts[0]?.id || "custom" };
}

function renderOdds() {
  const f = $("#oddsForm").elements, saved = state.settings.odds || {};
  const { accts, acct, preset, value } = oddsPicked();
  const option = (v, text) => el("option", { value: v }, text);
  f.pick.replaceChildren(...[
    accts.length ? el("optgroup", { label: state.viewing === "all" || viewingMe() ? "My accounts" : `${viewName()}'s accounts` }, ...accts.map((a) => option(a.id, a.name))) : null,
    option("custom", "My own rules"),
    ...Presets.firms().map((firm) => el("optgroup", { label: `${firm}, before you buy` }, ...Presets.PRESETS.filter((p) => p.firm === firm && p.kind === "eval").map((p) => option(p.id, p.label)))),
  ].filter(Boolean));
  f.pick.value = value;

  // Refill the rules only when the account (or its saved rules) changed, so edits survive a redraw.
  const from = acct ? { ...acct, consistency: Presets.consistencyFor(acct) } : preset || saved.custom || ODDS_CUSTOM;
  const sig = JSON.stringify([value, acct || preset ? from : 0]);
  if (sig !== oddsLoaded) {
    oddsLoaded = sig;
    for (const k of [...ODDS_RULES, "consistency"]) f[k].value = from[k] ?? "";
    f.dd_type.value = from.dd_type || "eod";
    f.daily_fails.value = from.daily_fails ? "1" : "";
    f.dd_locks.checked = from.dd_locks !== false;
  }
  f.horizon.value = saved.horizon ?? 40;
  updateOdds();
}

function onOddsInput(e) {
  const f = $("#oddsForm").elements, name = e.target.name;
  if (name === "pick") { saveOdds({ pick: f.pick.value }); return renderOdds(); }
  if (ODDS_NUMBERS.includes(name)) saveOdds({ numbers: Object.fromEntries(ODDS_NUMBERS.map((k) => [k, f[k].value === "" ? null : Number(f[k].value)])) });
  else if (name === "horizon") saveOdds({ horizon: Number(f.horizon.value) || null });
  else if (oddsPicked().value === "custom") saveOdds({ pick: "custom", custom: oddsRules() });
  clearTimeout(oddsTimer);
  oddsTimer = setTimeout(updateOdds, 200); // wait for a pause in the typing
}

function oddsRules() {
  const f = $("#oddsForm").elements, num = (k) => (f[k].value === "" ? null : Number(f[k].value));
  return { size: num("size"), profit_target: num("profit_target"), max_dd: num("max_dd"), dd_type: f.dd_type.value, daily_loss: num("daily_loss"),
    daily_fails: f.daily_fails.value === "1", consistency: num("consistency"), lock_buffer: num("lock_buffer") || 0, dd_locks: f.dd_locks.checked };
}

function updateOdds() {
  const run = ++oddsRun, f = $("#oddsForm").elements, saved = state.settings.odds || {};
  const { acct } = oddsPicked(), rules = oddsRules(), who = oddsWho();
  const tz = who === state.me.id ? myTz() : browserTz();

  // ----- where the trades come from
  const all = Odds.historyDays(state.trades.filter((t) => t.user_id === who), tz), allInfo = Odds.describe(all);
  const own = acct ? Odds.historyDays(state.trades.filter((t) => t.account_id === acct.id), tz) : [], ownInfo = Odds.describe(own);
  let source = saved.source || (allInfo.enough ? "trades" : "numbers");
  if ((source === "trades" && !allInfo.enough) || (source === "account" && !ownInfo.enough)) source = allInfo.enough ? "trades" : "numbers";
  const mineNow = who === state.me.id;
  const choice = (id, label, info) => el("button", { type: "button", class: `chip-s ${source === id ? "on" : ""}`, "aria-pressed": String(source === id), disabled: info && !info.enough,
    onclick: () => { saveOdds({ source: id }); updateOdds(); } }, label, info ? el("small", {}, ` ${info.trades}`) : null);
  $("#oddsSource").replaceChildren(...[choice("trades", mineNow ? "All my trades" : "All their trades", allInfo), acct ? choice("account", "This account's", ownInfo) : null, choice("numbers", "Typed numbers")].filter(Boolean));
  const days = source === "account" ? own : all, info = source === "account" ? ownInfo : allInfo;
  $("#oddsNumbers").classList.toggle("hidden", source !== "numbers");
  let numbers = null;
  if (source === "numbers") {
    // Until you type your own: your journal's averages if there's enough of it, otherwise an example.
    const start = allInfo.enough ? { winRate: allInfo.winRate, perDay: allInfo.perDay, avgWin: allInfo.avgWin, avgLoss: allInfo.avgLoss } : ODDS_EXAMPLE;
    numbers = saved.numbers || start;
    for (const k of ODDS_NUMBERS) if (document.activeElement !== f[k]) f[k].value = numbers[k] === null ? "" : Math.round(numbers[k] * 10) / 10;
  }
  const need = `Your own trades unlock at ${Odds.MIN_TRADES} trades over ${Odds.MIN_DAYS} trading days. So far: ${allInfo.trades} over ${allInfo.days}.`;
  $("#oddsSourceNote").textContent = source !== "numbers"
    ? `Replays ${info.days} past trading days in random order. Averages: ${Math.round(info.winRate)}% wins, ${money(info.avgWin)} a win, ${money(info.avgLoss)} a loss, after fees.`
    : (saved.numbers ? "After fees, for one account." : allInfo.enough ? "Filled in from your journal. Change anything." : "These are example numbers. Put in yours, after fees, for one account.") + (allInfo.enough ? "" : " " + need);

  // ----- where the account stands
  let start = null;
  const from = [];
  if (acct && rules.size > 0) {
    const st = S.accountStatus({ ...acct, ...rules }, state.trades, S.tradingToday(), state.payouts, accountTz(acct));
    const byDay = {};
    for (const t of state.trades) if (t.account_id === acct.id) { const d = S.tradingDay(t, accountTz(acct)); byDay[d] = (byDay[d] || 0) + S.tradePnl(t); }
    const bestDay = Math.max(0, ...Object.values(byDay)), left = st.target ? S.round2(st.target - st.net) : 0;
    const tooBig = rules.consistency > 0 && bestDay > (st.net * rules.consistency) / 100;
    if (st.blownOn) from.push(`This account was blown on ${shortDay(st.blownOn)}. These are the odds for a fresh one with the same rules.`);
    else if (st.target && left <= 0 && !tooBig) from.push("This account has already reached its target. These are the odds for a fresh one with the same rules.");
    else if (st.trades) {
      start = { net: st.net, balance: st.balance, floor: st.floor, bestDay };
      from.push(`Starts from where it stands: ${money(st.balance)}${left > 0 ? `, ${money(left)} to go` : st.target ? ", past the target but with one day too big" : ""}.`);
    } else from.push("No trades on this account yet, so it starts fresh.");
  } else from.push("A fresh account, from day one.");
  if (rules.consistency > 0) from.push(`Your best day can't be more than ${rules.consistency}% of the profit.`);
  $("#oddsFrom").textContent = from.join(" ");

  // ----- the odds
  const horizon = Math.round(Number(f.horizon.value));
  const problem = Odds.problem({ rules, numbers, horizon });
  $("#oddsBody").classList.toggle("hidden", Boolean(problem));
  if (problem) { $("#oddsBig").textContent = "–"; $("#oddsLine").textContent = problem; return; }
  const maker = (scale, change) => (numbers ? Odds.fromNumbers({ ...numbers, ...change }, scale) : Odds.fromHistory(days, scale));
  const base = { rules, start, horizon };
  const res = Odds.simulate({ ...base, day: maker(1), bands: true });
  const count = NF.short.format;
  $("#oddsBig").textContent = Odds.percent(res.passed);
  $("#oddsLine").textContent = `${count(res.passCount)} of ${count(res.runs)} tries hit the ${compactMoney(rules.profit_target)} target within ${horizon} trading day${horizon === 1 ? "" : "s"}.`;
  if (numbers && !saved.numbers && !allInfo.enough) $("#oddsLine").append(" This is only an example. ", el("button", { type: "button", class: "link-btn", onclick: () => { f.winRate.scrollIntoView({ block: "center", behavior: FX.reduced() ? "auto" : "smooth" }); f.winRate.focus({ preventScroll: true }); f.winRate.select(); } }, "Put in your numbers"));
  $("#oddsSplit").replaceChildren(...[["pass", res.passed], ["open", res.open], ["blown", res.blown]].filter(([, p]) => p > 0).map(([k, p]) => el("i", { class: k, style: `flex:${p}` })));
  const edge = numbers ? (numbers.winRate * numbers.avgWin - (100 - numbers.winRate) * numbers.avgLoss) / 100 : info.edge;
  const tile = (label, value, note, cls) => el("div", { class: "odds-tile" }, el("small", {}, label), el("b", { class: cls || "" }, value), el("small", {}, note));
  $("#oddsTiles").replaceChildren(
    tile("Blow it", Odds.percent(res.blown), rules.daily_fails && rules.daily_loss ? "hit a loss limit first" : "hit the drawdown first", "neg"),
    tile("Still going", Odds.percent(res.open), `neither by day ${horizon}`),
    tile("Days to pass", res.daysToPass ?? "–", "typical, when it passes"),
    tile("Edge per trade", signedMoney(S.round2(edge)), edge > 0 ? "average, after fees" : "losing on average", pnlClass(S.round2(edge))));

  const line = (value, colour) => ({ data: res.bands.map(() => value), borderColor: colour, borderWidth: 1.5, borderDash: [5, 5], pointRadius: 0, pointHitRadius: 0 });
  const ink = cssVar("--text"), begin = start?.balance ?? rules.size;
  const goal = S.round2(begin + rules.profit_target - (start?.net ?? 0)), floor = start ? start.floor : S.round2(rules.size - rules.max_dd);
  const edgeLine = { borderWidth: 0, pointRadius: 0, pointHitRadius: 0 };
  const names = ["High", "Low", "Middle", "Target", "Floor at the start"];
  drawChart("oddsChart", {
    type: "line",
    data: { labels: res.bands.map((_, i) => i), datasets: [
      { ...edgeLine, data: res.bands.map((b) => b.high), fill: "+1", backgroundColor: ink + "22" },
      { ...edgeLine, data: res.bands.map((b) => b.low) },
      { data: res.bands.map((b) => b.mid), borderColor: ink, borderWidth: 2, pointRadius: 0 },
      line(goal, cssVar("--pos")), line(floor, cssVar("--neg"))] },
    options: { interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false },
      tooltip: { callbacks: { title: (c) => (c[0].dataIndex ? `Day ${c[0].dataIndex}` : "Now"), label: (c) => `${names[c.datasetIndex]} ${money(c.parsed.y)}` } } } },
  });
  $("#oddsKey").replaceChildren(el("span", {}, el("i", { class: "k-mid" }), "Middle try"), el("span", {}, el("i", { class: "k-band" }), "8 in 10 tries"),
    el("span", {}, el("i", { class: "k-goal" }), `Target ${money(goal)}`), el("span", {}, el("i", { class: "k-floor" }), `Floor at the start ${money(floor)}`));
  $("#oddsAssume").textContent = numbers ? "Each win and loss is drawn between half and one and a half times your average." : "Each try picks whole days from your past, so a day you stopped early or overtraded comes back the way it was.";

  // ----- slower extras, once the main answer is on screen
  setTimeout(() => {
    if (run !== oddsRun) return;
    const same = (day) => Odds.simulate({ ...base, day, runs: 2000 }).passed;
    const rows = [["Half the size", same(maker(0.5))], [numbers ? "Your numbers" : "As you trade now", res.passed], ["One and a half times the size", same(maker(1.5))], ["Double the size", same(maker(2))]];
    if (numbers && numbers.winRate >= 5) rows.push(["Win rate 5 points lower", same(maker(1, { winRate: numbers.winRate - 5 }))]);
    $("#oddsWhat").replaceChildren(...rows.map(([label, p], i) => el("div", { class: `odds-row ${i === 1 ? "now" : ""}` },
      el("span", {}, label), el("span", { class: "meter target" }, el("i", { style: `width:${p * 100}%` })), el("b", {}, Odds.percent(p)))));
    if (!numbers) {
      const r = Odds.range(days, base);
      $("#oddsLine").append(` With only ${info.trades} trades to go on, the true odds are likely between ${Odds.percent(r.low)} and ${Odds.percent(r.high)}.`);
    }
  }, 30);
}

// ---------------------------------------------------------------- render: calendar
function renderCalendar() {
  const m = state.calendarMonth;
  const year = m.getFullYear(), month = m.getMonth();
  $("#calendarTitle").textContent = m.toLocaleString("en-US", { month: "long", year: "numeric" });

  const trades = pageTrades(), payouts = ["all", "futures"].includes(pageKind()) ? viewPayouts() : []; // payouts come from futures firms
  const daily = S.dailyPnl(trades);
  const paidDaily = S.dailyPayouts(payouts);
  let monthPaid = 0;
  const firstDay = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => el("div", { class: "cal-head" }, d));
  for (let i = 0; i < firstDay; i++) cells.push(el("div", { class: "cal-cell blank" }));

  let monthPnl = 0, tradingDays = 0, green = 0;
  const now = today();
  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const d = daily[key];
    const pd = paidDaily[key];
    if (d) { monthPnl += d.pnl; tradingDays++; if (d.pnl > 0) green++; }
    if (pd) monthPaid += pd.amount;
    const open = (d || pd) && ((e) => openTradeList(new Date(key + "T12:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }),
      trades.filter((t) => t.date === key), payouts.filter((p) => p.date === key), e.currentTarget));
    cells.push(el("div", { ...(open && { role: "button", tabindex: "0", onclick: open, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e); } } }),
      class: `cal-cell ${d ? pnlClass(d.pnl) + "-bg" : ""} ${pd ? "paid-day" : ""} ${key === now ? "today" : ""}` },
      el("span", { class: "cal-day" }, day),
      d ? el("span", { class: "cal-pnl" }, el("span", { class: "full" }, signedMoney(d.pnl)), el("span", { class: "short" }, tinyMoney(d.pnl))) : null,
      d ? el("span", { class: "cal-count" }, `${d.count} trade${d.count > 1 ? "s" : ""}`) : null,
      pd ? el("span", { class: "cal-paid", title: `Payout${pd.count > 1 ? "s" : ""} ${money(pd.amount)}` }, el("i", { "aria-hidden": "true" }, "$"), el("span", {}, state.settings.hideAmounts ? "Payout" : compactMoney(pd.amount))) : null));
  }
  $("#calendarGrid").replaceChildren(...cells);
  const weeks = S.monthWeeks(trades, payouts, year, month);
  $("#weekPanel").classList.toggle("hidden", !weeks.length);
  $("#weekList").replaceChildren(...weeks.map((w) => {
    const label = w.start === w.end ? shortDay(w.start) : `${shortDay(w.start)} to ${+w.end.slice(8)}`, s = S.summary(w.trades);
    return el("button", { class: "week-row", type: "button", onclick: (e) => openTradeList(label, w.trades, w.payouts, e.currentTarget) },
      el("b", {}, label),
      el("span", { class: "muted small" }, [plural(w.trades.length, "trade"), s.wins + s.losses ? `${Math.round(s.winRate)}% won` : null].filter(Boolean).join(" · ")),
      w.paidOut ? el("span", { class: "week-paid" }, state.settings.hideAmounts ? "Payout" : `${money(w.paidOut)} paid out`) : null,
      el("span", { class: `week-net ${pnlClass(w.net)}` }, w.trades.length ? signedMoney(w.net) : "–"));
  }));
  $("#monthSummary").textContent = (tradingDays
    ? `${tradingDays} trading day${tradingDays > 1 ? "s" : ""} · ${green} green · Net ${signedMoney(S.round2(monthPnl))}`
    : "No trades this month.") + (monthPaid ? ` · Paid out ${money(S.round2(monthPaid))}` : "");
}

function renderSettings() {
  $("#displayName").value = state.profile.display_name;
  $("#alsoCallMe").value = state.settings.alsoCallMe;
  renderAvatarSetting();
  $("#startingBalance").value = state.settings.startingBalance;
  const zones = [...new Set([browserTz(), "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Toronto", "Europe/London", "Europe/Berlin", "Europe/Paris", "Africa/Lagos", "Asia/Dubai", "Asia/Singapore", "Australia/Sydney", ...(state.settings.timeZone ? [state.settings.timeZone] : [])])];
  $("#timeZone").replaceChildren(...zones.map((z) => el("option", { value: z }, z.replace(/_/g, " ") + (z === browserTz() ? " (this device)" : ""))));
  $("#timeZone").value = myTz();
  renderCarSettings();
  renderSoundSettings();
}

async function renderSoundSettings() {
  $("#soundsOn").checked = state.settings.sounds;
  const me = state.me.id, kinds = Object.entries(Sounds.KINDS);
  await Sounds.sync(me);
  const own = await Promise.all(kinds.map(([kind]) => Sounds.ownClip(me, kind)));
  if (state.me?.id !== me) return;
  const act = (run) => async (e) => {
    try { await run(e); } catch (err) { toast(err.message, "bad"); }
    renderSoundSettings();
  };
  $("#soundList").replaceChildren(...kinds.map(([kind, k], i) => el("div", { class: "sound-row" },
    el("div", { class: "sound-name" }, el("b", {}, k.label), el("small", { class: "muted" }, own[i] ? own[i].name : "No sound yet")),
    el("div", { class: "settings-row" },
      own[i] ? el("button", { class: "btn small", type: "button", "aria-label": `Play the ${k.label.toLowerCase()} sound`, onclick: async () => { if (!await Sounds.play(me, kind)) toast("That sound couldn't play.", "bad"); } }, "Play") : null,
      el("label", { class: "btn small" },
        el("input", { type: "file", accept: "audio/*,video/*", hidden: true, "aria-label": `Your own ${k.label.toLowerCase()} sound`,
          onchange: act(async (e) => { const f = e.target.files[0]; if (!f) return; await Sounds.setOwn(me, kind, f); Sounds.play(me, kind); }) }), own[i] && !own[i].shared ? "Change" : "Use my own"),
      own[i] && !own[i].shared ? el("button", { class: "btn ghost small", type: "button", onclick: act(() => { Sounds.stop(); return Sounds.clearOwn(me, kind); }) }, "Remove") : null),
    own[i] && !own[i].shared ? el("label", { class: "sound-start" }, "Start at second", el("input", { type: "number", min: "0", step: "0.5", inputmode: "decimal", value: String(own[i].start),
      onchange: act(async (e) => { await Sounds.setStart(me, kind, e.target.value); Sounds.play(me, kind); }) })) : null)));
}

function renderCarSettings() {
  const options = () => Cars.CARS.map((c) => el("option", { value: c.id }, c.name));
  const always = Cars.CARS.some((c) => c.id === state.settings.carAlways) ? state.settings.carAlways : "";
  $("#carAlways").replaceChildren(el("option", { value: "" }, "A different car each day"), ...options());
  $("#carAlways").value = always;
  const week = Cars.week(state.settings), now = new Date().getDay();
  $("#carWeek").replaceChildren(...(always ? [] : [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const pick = el("select", { onchange: () => {
      state.settings.carWeek = Object.assign(Cars.week(state.settings), { [day]: pick.value });
      saveSettings(); renderCar(); toast(`${Cars.DAYS[day]}'s car saved.`);
    } }, ...options());
    pick.value = week[day];
    return el("label", {}, el("span", {}, Cars.DAYS[day], day === now ? el("small", { class: "muted" }, " today") : null), pick);
  })));
}

function renderViewing() {
  $("#viewingName").textContent = state.viewing === "all" ? "Everyone" : nameOf(state.viewing);
  $("#viewingYou").classList.toggle("hidden", !(viewingMe() && state.names.size > 1));
  $("#viewingAvatar").replaceWith(state.viewing === "all" ? el("span", { class: "avatar", id: "viewingAvatar" }, icon("crew")) : Object.assign(avatarEl(state.viewing), { id: "viewingAvatar" }));
  $("#viewingBtn").classList.toggle("mine", viewingMe()); // a phone then shows only your picture, beside the greeting
  $("#viewingBtn").setAttribute("aria-label", `Showing ${$("#viewingName").textContent}. People and settings`);
}

// The parts around the page.
function renderFrame() {
  if (!document.body.classList.contains("at-intro")) document.body.dataset.theme = state.settings.theme;
  $("#hideAmounts").checked = state.settings.hideAmounts;
  renderViewing();
}
function renderAll() {
  renderFrame();
  renderKindSwitches();
  // Only draw the page that's on screen; the others draw when you open them.
  const page = $(".page.active")?.id?.replace("-page", "") || "home";
  ({ home: renderHome, journal: renderJournal, notebook: renderNotebook, playbook: renderPlaybook, calendar: renderCalendar, settings: renderSettings, crew: renderCrew, analytics: renderAnalytics, odds: renderOdds, accounts: renderAccounts, news: NewsPage.open, payouts: PayoutsPage.render }[page] || renderHome)();
  renderButler(page);
  popNumbers();
  Tally.again();
  if ($("#noteModal").open) renderNoteLinks(); // a trade it links to may have changed
  noticeRankUp();
}

// Number pop-in: a number that changed (or just appeared) pops in. Only the page on screen
// is checked, and only a handful of elements, so it costs nothing noticeable.
const shownNumbers = new Map();
function popNumbers() {
  const page = $(".page.active");
  if (!page || FX.reduced()) return;
  page.querySelectorAll(".hero-stat b, .card .value, .acc-bal, .sc-big, .crew-pnl, .pb-main b, .cal-pnl").forEach((n, i) => {
    const key = page.id + i, text = n.textContent;
    if (shownNumbers.get(key) === text) return;
    shownNumbers.set(key, text);
    if (calm() || Tally.active()) return;
    n.classList.remove("pop"); void n.offsetWidth; n.classList.add("pop");
    n.style.animationDelay = `${Math.min(i, 10) * 25}ms`;
  });
}

function setViewing(id) {
  state.viewing = id;
  renderAll();
}

// ---------------------------------------------------------------- navigation
// Which tab lights up. Phones have five pages on the bar, and the rest live under More.
const MORE_PAGES = ["accounts", "payouts", "odds", "news", "settings"];
const BOOK_PAGES = ["journal", "notebook", "playbook"]; // they share the Journal tab and the switch at the top
const ACCOUNT_PAGES = ["accounts", "payouts", "odds"]; // the same on bigger screens, under Accounts
// Settings has no tab on bigger screens: it's in the menu under your name.
const tabFor = (page) => {
  if (BOOK_PAGES.includes(page)) return "journal";
  if (onPhone()) return MORE_PAGES.includes(page) ? "more" : page;
  return ACCOUNT_PAGES.includes(page) ? "accounts" : page;
};
const lightTab = (page, opts) => ui.nav.set(tabFor(page), { silent: true, ...opts });
function lightSwitches(page, from) {
  if (BOOK_PAGES.includes(page)) ui.bookSwitch.set(page, { silent: true, animate: BOOK_PAGES.includes(from) });
  if (ACCOUNT_PAGES.includes(page)) ui.accountSwitch.set(page, { silent: true, animate: ACCOUNT_PAGES.includes(from) });
}
function openTray(open) {
  const tray = $("#tray");
  if (tray.inert === !open) return;
  if (open) FX.closeMenu();
  tray.inert = !open;
  document.body.classList.toggle("tray-open", open);
  $("#trayBtn").setAttribute("aria-expanded", String(open));
  $$("#tray button").forEach((b) => b.classList.toggle("current", b.dataset.go === document.body.dataset.page));
}
function showPage(name) {
  if (!document.getElementById(`${name}-page`)) name = "home";
  $$(".page").forEach((p) => p.classList.toggle("active", p.id === `${name}-page`));
  const from = document.body.dataset.page;
  document.body.dataset.page = name;
  renderPageCar(name);
  setTimeout(() => CarPics.warm(state.settings, Object.values(PAGE_CARS)).then(NewsPage.prepare), 1500);
  openTray(false);
  lightTab(name);
  butlerTurn++;
  renderButler(name);
  if (name === "analytics") renderAnalytics(); // charts need a visible canvas to size correctly
  if (name === "home") { replayCount = freshCard = true; renderHome(); ui.cardStage.refresh(); } else ui.cardStage?.rest();
  requestAnimationFrame(popNumbers);
  if (name === "crew") { renderCrew(); ui.crewPills.refresh(); }
  if (name === "journal") { renderJournal(); ui.journalViews.refresh(); }
  if (name === "notebook") { renderNotebook(); ui.noteKinds.refresh(); }
  if (name === "playbook") renderPlaybook(); else stopPlaybookVideo();
  lightSwitches(name, from);
  if (name === "calendar") renderCalendar();
  if (name === "odds") renderOdds();
  if (name === "accounts") { renderAccounts(); ui.firmPills.refresh(); }
  if (name === "news") NewsPage.open(); else NewsPage.close();
  if (name === "payouts") PayoutsPage.open(); else PayoutsPage.close();
  if (name === "settings") renderSettings();
  if (name === "home") ui.periodPills.refresh();
  history.replaceState(null, "", `#${name}`);
  window.scrollTo({ top: 0, behavior: FX.reduced() ? "auto" : "smooth" });
}

// ---------------------------------------------------------------- a list of trades in a sheet
// Used by the calendar (a day or a week) and by Analytics (a square or a half hour).
function openTradeList(title, trades, payouts, origin, note) {
  const s = S.summary(trades);
  const swap = (open) => (item, from) => { $("#detailModal").close(); open(item, from); };
  // Newest day first; within a day by entry time, latest first.
  const rows = S.sortByDate(trades).reverse().sort((a, b) => b.date.localeCompare(a.date) || (a.entry_time && b.entry_time ? b.entry_time.localeCompare(a.entry_time) : 0));
  $("#detailBody").replaceChildren(...[
    el("header", { class: "sheet-head" },
      el("div", {}, el("h3", {}, title),
        el("p", { class: "muted small" }, [note, trades.length ? plural(trades.length, "trade") : "No trades", s.wins + s.losses ? `${s.wins}W · ${s.losses}L` : null].filter(Boolean).join(" · "))),
      el("button", { class: "icon-btn", "data-close": "", "aria-label": "Close" }, icon("x"))),
    trades.length ? el("div", { class: `detail-pnl ${pnlClass(s.netPnl)}` }, signedMoney(s.netPnl), s.avgR === null ? null : el("small", {}, `${fmtR(s.avgR)} average`)) : null,
    payouts.length ? el("div", { class: "payout-list" }, ...payouts.map((p) => payoutRow(p, swap(openPayout)))) : null,
    trades.length ? el("div", { class: "trade-list" }, ...rows.map((t) => tradeItem(t, swap(openDetail)))) : null,
    el("div", { class: "sheet-actions" }, el("button", { class: "btn", "data-close": "" }, "Close"))].filter(Boolean));
  FX.openSheet($("#detailModal"), origin);
  $("#detailModal").scrollTop = 0;
}

// ---------------------------------------------------------------- render: edge score (top of Analytics)
// The maths is in edge.js. A ring cut into the parts of the score, so the gaps show where points went.
function edgeRing(arcs, big, small, label) {
  const NS = "http://www.w3.org/2000/svg", GAP = arcs.length > 1 ? 1.6 : 0;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 120 120"); svg.setAttribute("aria-hidden", "true");
  let from = 0;
  const arc = (cls, length) => {
    const c = document.createElementNS(NS, "circle");
    for (const [k, v] of Object.entries({ class: cls, cx: 60, cy: 60, r: 53, pathLength: 100, "stroke-dasharray": `${length} 100`, "stroke-dashoffset": -from })) c.setAttribute(k, v);
    svg.append(c);
  };
  for (const a of arcs) {
    arc("track", a.size - GAP);
    if (a.fill > 0) arc(a.drag ? "fill drag" : "fill", (a.size - GAP) * a.fill);
    from += a.size;
  }
  return el("div", { class: "edge-ring", role: "img", "aria-label": label }, svg, el("div", {}, el("b", {}, big), el("small", {}, small)));
}

function renderEdge(trades) {
  const mine = viewingMe();
  const e = Edge.report(trades, mine ? mindOf() : null);
  const pct = (v) => Math.round(v) + "%";
  const show = {
    win: (v) => pct(v), pf: (v) => (v === Infinity ? "No losses" : v.toFixed(2)), r: (v) => fmtR(v), plan: (v) => pct(v),
  };
  const why = {
    win: (p) => `${pct(p.value)} of trades win. Full points start at ${p.full}%.`,
    pf: () => `The average win is ${money(e.avgWin)} and the average loss is ${money(-e.avgLoss)}. Full points start at $2 made for every $1 lost.`,
    r: (p) => `A trade makes ${fmtR(p.value)} on average. Full points start at +0.50R.`,
    plan: (p) => `You followed your plan on ${e.followed} of ${plural(p.count, "trade")}. Following it every time gets full points.`,
  };
  const missing = {
    r: (p) => `Needs ${p.needs} trades with a stop loss, ${p.count} so far`,
    plan: (p) => (state.mind ? `Needs ${p.needs} trades with a plan answer, ${p.count} so far` : "Your plan answers couldn't be loaded"),
  };
  const row = (p) => el("div", { class: `edge-row${p === e.drag ? " drag" : ""}${p.counted ? "" : " out"}` },
    el("b", {}, p.name),
    el("span", { class: "edge-val" }, p.value === null ? "–" : show[p.id](p.value)),
    p.points === null ? null : el("span", { class: "edge-bar" }, el("i", { style: `width:${p.points / p.max * 100}%` })),
    p.points === null ? null : el("span", { class: "edge-pts" }, `${p.points} of ${p.max}`),
    p.counted ? null : el("small", {}, missing[p.id](p)));

  const say = e.early ? [e.label, `${e.toGo === 1 ? "One more win or loss" : `${e.toGo} more wins or losses`} and the score shows. With fewer, luck decides it more than skill.`]
    : [e.label, e.drag ? `${e.drag.id === "plan" ? "Breaking your plan" : e.drag.name} costs the most: ${e.drag.max - e.drag.points} points. ${why[e.drag.id](e.drag)}` : "Nothing is really dragging it down."];
  const used = e.parts.filter((p) => p.counted).length;
  const notes = [
    !e.early && used < e.parts.length ? `Based on ${used} of ${e.parts.length} parts so far, so it can move a lot once the rest count.` : "",
    !e.early && !e.settled ? `Early read from ${e.decided} wins and losses. It settles down around ${Edge.SETTLED_TRADES}.` : "",
    mine ? "Your plan answers are private, so the crew sees your score without them." : "Plan answers are private, so they aren't part of this score.",
  ].filter(Boolean).join(" ");

  $("#edgePanel").replaceChildren(
    e.early ? edgeRing([{ size: 100, fill: e.decided / Edge.MIN_TRADES }], e.decided, `of ${Edge.MIN_TRADES}`, `${e.decided} of ${Edge.MIN_TRADES} wins and losses needed for a score`)
      : edgeRing(e.parts.filter((p) => p.counted).map((p) => ({ size: p.max, fill: p.points / p.max, drag: p === e.drag })), e.score, "of 100", `Edge score ${e.score} of 100`),
    el("div", { class: "edge-say" }, el("h3", {}, "Edge score"), el("p", { class: "edge-label" }, say[0]), el("p", {}, say[1]), el("p", { class: "muted small" }, notes)),
    el("div", { class: "edge-rows" }, ...e.parts.map(row)),
    el("details", { class: "howto" }, el("summary", {}, "How the score works"),
      el("ul", {},
        el("li", {}, "Win rate: nothing at 30% or under, full points at 60%."),
        el("li", {}, "Profit factor, what you make for every $1 you lose: nothing at 1 (break even), full points at 2."),
        el("li", {}, "Average R: nothing at 0R, full points at +0.50R. Only trades with a stop loss count."),
        mine ? el("li", {}, "Plan followed: nothing at half the time or less, full points at every time. Only trades where you answered count.") : null,
        el("li", {}, `A part without ${Edge.MIN_PART} trades to go on sits out and its points move to the others. It never counts as a zero.`),
        el("li", {}, "It covers every trade in the journal. It describes how trading has gone, not what happens next."))));
}

// ---------------------------------------------------------------- render: mindset (on Analytics)
const mindOf = () => Mind.lookup(state.mind || new Map(), state.trades.filter(isMine));

function mindRow(name, g) {
  return el("div", { class: "st-row mind-row" },
    el("span", {}, el("b", {}, name), el("small", { class: "muted" }, `${g.trades} trade${g.trades === 1 ? "" : "s"}`)),
    el("span", { class: "st-bar" }, el("i", { style: `width:${g.decided ? g.winRate : 0}%` })),
    el("span", { class: "st-rate" }, g.decided ? Math.round(g.winRate) + "%" : "–"),
    el("span", { class: `st-net ${pnlClass(g.net)}` }, g.trades ? signedMoney(g.net) : "–"));
}

function renderMindset() {
  const box = $("#mindsetPanels");
  if (!viewingMe()) return box.replaceChildren(); // everyone's answers are their own
  const trades = pageTrades();
  if (!trades.length) return box.replaceChildren();
  const r = Mind.report(trades, mindOf(), myTz());
  const panel = (title, ...kids) => el("div", { class: "panel glass" }, el("h3", {}, title), ...kids);
  const say = (text) => el("p", { class: "mind-say" }, text);
  const note = (text) => el("p", { class: "muted small" }, text);
  const table = (...rows) => el("div", { class: "session-table" }, ...rows);
  const times = (n) => `${n} trade${n === 1 ? "" : "s"}`;
  const planned = r.followed.trades + r.broke.trades;

  const plan = !planned
    ? [say("Nothing here yet."), note("Answer \"Did you follow your plan?\" when you log a trade. You can add it to old trades too: open one and tap Edit.")]
    : [say(!r.broke.trades ? `You followed your plan on all ${times(planned)} you rated.`
        : r.broke.net < 0 ? `Breaking your plan has cost you ${money(-r.broke.net)} over ${times(r.broke.trades)}.`
        : `You broke your plan on ${times(r.broke.trades)} and came out ${signedMoney(r.broke.net)}. That won't always happen.`),
      table(mindRow("Followed it", r.followed), mindRow("Broke it", r.broke)),
      r.breaks.length ? el("h4", {}, "What broke it") : null,
      r.breaks.length ? table(...r.breaks.map((b) => mindRow(b.name, b))) : null,
      r.breaks.length ? note("A trade with two reasons counts under both.") : null];

  const l = r.afterLoss, w = r.afterWin;
  const next = [
    say(l.decided && w.decided
      ? `You win ${Math.round(l.winRate)}% of trades right after a loss, and ${Math.round(w.winRate)}% right after a win.`
      : "Log a few days with more than one trade to see how you follow up a loss."),
    table(mindRow("First of the day", r.first), mindRow("After a win", w), mindRow("After a loss", l), mindRow("Revenge trades", r.revenge)),
    note(`A revenge trade is one you opened within ${Mind.REVENGE_MINUTES} minutes of a loss, or tagged as revenge.${r.untimed ? ` ${times(r.untimed)} ${r.untimed === 1 ? "has" : "have"} no entry time, so only your tag counts there and the order is the order you logged them.` : ""}`)];

  const rated = (list) => list.some((b) => b.trades);
  const feel = (title, list, none) => panel(title, ...(rated(list) ? [table(...list.map((b) => mindRow(b.name, b)))] : [note(none)]));
  const showFeel = rated(r.focus) || rated(r.confidence);
  box.replaceChildren(
    el("div", { class: "mind-title" }, el("h2", {}, "Mindset"),
      el("span", { class: "muted small" }, `Only you can see this. ${r.answered ? `Answers on ${r.answered} of ${times(trades.length)}` : "The % is your win rate"}${r.answered ? `. The % is your win rate${r.answered < 20 ? ", and it's early, so read it lightly" : ""}` : ""}.`)),
    el("div", { class: "grid-2" }, panel("Sticking to the plan", ...plan.filter(Boolean)), panel("Your next trade", ...next),
      ...(showFeel ? [feel("Focus", r.focus, "No focus ratings yet."), feel("Confidence", r.confidence, "No confidence ratings yet.")] : [])));
}

// ---------------------------------------------------------------- trade detail
async function openDetail(t, origin) {
  const copies = t.copy_group ? state.trades.filter((x) => x.copy_group === t.copy_group && x.user_id === t.user_id) : [t];
  if (t.copies > 1 || copies.length > 1) t = copies.find((c) => c.id === t.id) || copies[0]; // grouped row: show one copy, totals below
  const p = S.tradePnl(t), r = S.rMultiple(t);
  const kind = S.kindOf(t), opt = kind === "options", sold = t.side === "short";
  const unit = opt ? "contract" : S.INSTRUMENTS[t.symbol]?.micro ? "micro" : "mini", size = kind === "forex" ? S.sizeText(t) : plural(t.qty, unit);
  const cell = (k, v, cls) => el("div", { class: "kv" }, el("small", {}, k), el("b", { class: cls || "" }, v));
  const link = ShotLink.isLink(t.screenshot) ? ShotLink.clean(t.screenshot) : null;
  const shot = t.screenshot ? el("a", { class: "shot skel", target: "_blank", rel: "noopener noreferrer", href: link }) : null;
  const actions = el("div", { class: "sheet-actions" }, el("button", { class: "btn", "data-close": "" }, "Close"));
  if (isMine(t)) {
    const del = el("button", { class: "btn danger hold", "data-hold": "900" }, el("span", { class: "hold-fill" }), el("span", { class: "hold-label" }, copies.length > 1 ? `Hold to delete all ${copies.length}` : "Hold to delete"));
    FX.hold(del, () => deleteTrades(copies));
    actions.prepend(del);
    actions.append(el("button", { class: "btn primary", onclick: () => { $("#detailModal").close(); openForm(t, origin); } }, "Edit"));
  }
  $("#detailBody").replaceChildren(...[
    el("header", { class: "sheet-head" },
      el("div", {},
        el("h3", {}, `${S.titleOf(t)} · ${capital(S.sideWord(t))} · ${size}`),
        el("p", { class: "muted small" }, `${[nameOf(t.user_id), new Date(t.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) + (t.entry_time ? " " + t.entry_time + (t.exit_time ? "–" + t.exit_time : "") : ""), sessionLabel(t), accountLabel(t.account_id), t.setup].filter(Boolean).join(" · ")}`)),
      el("button", { class: "icon-btn", "data-close": "", "aria-label": "Close" }, icon("x"))),
    el("div", { class: `detail-pnl ${pnlClass(p)}` }, signedMoney(p), el("small", {}, `${S.moveText(t)}${r !== null ? " · " + fmtR(r) : ""}${copies.length > 1 ? ` · ${signedMoney(S.round2(copies.reduce((x, c) => x + S.tradePnl(c), 0)))} across ${copies.length} accounts` : ""}`)),
    copies.length > 1 ? el("div", { class: "copy-list" }, ...copies.map((c) => el("span", { class: "chip-s" }, accountLabel(c.account_id) || "No account", el("b", { class: pnlClass(S.tradePnl(c)) }, " " + signedMoney(S.tradePnl(c)))))) : null,
    el("div", { class: "kv-grid" },
      ...(opt ? [cell("Strike", `${t.strike} ${t.opt_type}`), cell("Expiry", new Date(t.expiry + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }))] : []),
      cell(opt ? (sold ? "Premium received" : "Premium paid") : "Entry", tradePrice(t, t.entry)),
      cell(opt ? (sold ? "Paid to close" : "Premium sold at") : "Exit", opt && t.exit === 0 ? "Expired at 0" : tradePrice(t, t.exit)),
      cell("Stop loss", tradePrice(t, t.stop)), cell("Take profit", tradePrice(t, t.target)),
      cell("Risk", S.plannedRisk(t) === null ? "–" : money(S.plannedRisk(t))), cell("Fees", money(t.fees))),
    mindBlock(t),
    shot,
    t.notes ? el("div", { class: "notes-block" }, t.notes) : null,
    notesBlock(copies),
    actions].filter(Boolean));
  FX.openSheet($("#detailModal"), origin);
  if (shot) {
    const justLink = (text) => { shot.classList.remove("skel"); shot.classList.add("shot-link"); shot.replaceChildren(text); };
    try {
      const url = await Store.screenshotUrl(t.screenshot);
      if (!url && link) return justLink(`Open on ${ShotLink.site(link)}`);
      const img = el("img", { alt: `${S.titleOf(t)} trade screenshot`, src: url });
      img.addEventListener("load", () => shot.classList.remove("skel"));
      img.addEventListener("error", () => { if (link) return justLink(`Picture couldn't load. Open on ${ShotLink.site(link)}`); shot.classList.remove("skel"); shot.replaceChildren("Screenshot couldn't load."); });
      shot.href = link || url;
      shot.append(img);
    } catch { shot.classList.remove("skel"); shot.textContent = "Screenshot couldn't load."; }
  }
}

// My own answers on one trade. Nobody else's are ever loaded.
function mindBlock(t) {
  const m = isMine(t) ? mindOf()(t) : null;
  if (Mind.isEmpty(m)) return null;
  const chip = (text) => el("span", { class: "chip-s" }, text);
  return el("div", { class: "copy-list" }, ...[
    m.plan ? chip(m.plan === "yes" ? "Followed the plan" : "Broke the plan") : null,
    ...m.broke.map((id) => chip(Mind.breakName(id))),
    m.focus ? chip(`Focus ${m.focus}/5`) : null, m.confidence ? chip(`Confidence ${m.confidence}/5`) : null].filter(Boolean));
}

// Takes you off the trade at once. A trade that couldn't be deleted comes back to the list.
async function deleteTrades(list) {
  const ids = new Set(list.map((t) => t.id)), gone = new Set();
  $("#detailModal").close();
  state.trades = state.trades.filter((x) => !ids.has(x.id));
  renderAll();
  try {
    for (const t of list) {
      // Copies share one screenshot: only remove the file when nothing else uses it.
      const shared = t.screenshot && state.trades.some((x) => !ids.has(x.id) && x.screenshot === t.screenshot);
      const lastUser = t.screenshot && list.filter((x) => x.screenshot === t.screenshot).at(-1) === t;
      await Store.deleteTrade(t, { keepShot: shared || !lastUser });
      gone.add(t.id);
    }
    toast(list.length > 1 ? `Deleted ${list.length} copies.` : "Trade deleted.");
  } catch (e) { toast("Couldn't delete: " + e.message, "bad"); }
  // The journal may have refreshed meanwhile, so settle the list on what was really deleted.
  const before = state.trades.length, here = new Set(state.trades.map((x) => x.id));
  state.trades = [...state.trades.filter((x) => !gone.has(x.id)), ...list.filter((t) => !gone.has(t.id) && !here.has(t.id))];
  if (state.trades.length !== before) renderAll();
}

// ----- leaving a form: it closes the moment you save, and the saving finishes behind it.
// Nothing can be logged twice: no form opens until the save is done. If the save fails, the
// same form comes back with everything still in it.
let saving = 0;
function stillSaving() {
  if (saving) toast("One second, still saving the last one.");
  return saving > 0;
}
// Returns done(failed), to call once when the save has finished.
function leaveForm(modal, btn) {
  saving++;
  btn.disabled = true;
  const slow = setTimeout(() => toast("Still saving…"), 2000);
  modal.close();
  return (failed) => {
    clearTimeout(slow);
    saving--;
    btn.disabled = false;
    if (!failed) return;
    if (!modal.open) FX.openSheet(modal);
    FX.pulse(btn, "bad");
  };
}
// Confetti bursts from where the button was, since the form has closed by then.
function confettiSpot(btn) {
  const box = btn.getBoundingClientRect();
  return { getBoundingClientRect: () => box };
}

// ---------------------------------------------------------------- trade form
function setForm(name, value) { $("#tradeForm").elements[name].value = value ?? ""; }

// ----- futures, forex or options
// Each kind keeps its own numbers while you flip between them: a pip price means nothing on NQ.
const KIND_FIELDS = ["symbol", "entry", "exit", "stop", "target", "qty", "fees"];
const TICKERS = ["SPY", "QQQ", "SPX", "NVDA", "TSLA"];
const formKind = () => $("#tradeForm").elements.kind.value || "futures";
const feeKey = (t) => (S.kindOf(t) === "futures" ? t.symbol : S.kindOf(t)); // forex and options cost the same whatever the pair or ticker
const lastOf = (kind) => state.settings.lastOther?.[kind] || {};
const lastAccountsFor = (kind) => {
  const ids = (kind === "futures" ? state.settings.lastAccounts : lastOf(kind).accounts) || [];
  return ids.filter((id) => myAccounts(true).some((a) => a.id === id));
};
// With nothing to go on, a lone account is most likely the one, but only for futures.
function defaultPick(kind) {
  const last = lastAccountsFor(kind), active = myAccounts(true);
  return new Set(last.length || kind !== "futures" || active.length !== 1 ? last : [active[0].id]);
}
const newKindFields = (kind) => ({ symbol: kind === "futures" ? state.settings.lastSymbol : lastOf(kind).symbol || (kind === "forex" ? "EUR/USD" : "SPY"), qty: kind === "forex" ? lastOf(kind).qty || 1 : 1 });
// Your own latest tickers first, then the usual ones.
function myTickers() {
  const mine = S.sortByDate(state.trades.filter((t) => isMine(t) && S.kindOf(t) === "options")).reverse().map((t) => t.symbol);
  return [...new Set([...mine.slice(0, 200), ...TICKERS])].slice(0, 5);
}
function setTicker(symbol) {
  const list = myTickers(), other = !list.includes(symbol), group = $("#tickerPills");
  group.replaceChildren(group.querySelector(".pill-glider"), ...[...list, "other"].map((v) => el("button", { type: "button", class: "pill", "data-value": v }, v === "other" ? "Other" : v)));
  ui.tickerPills.set(other ? "other" : symbol, { silent: true, animate: false });
  $("#tickerInput").classList.toggle("hidden", !other);
  $("#tickerInput").value = other ? symbol : "";
}
// Shows the right fields for a kind and fills in its instrument, size and prices.
function showKind(kind, v) {
  const form = $("#tradeForm"), forex = kind === "forex", opt = kind === "options";
  form.dataset.kind = kind;
  setForm("kind", kind);
  for (const k of KIND_FIELDS) setForm(k, v[k]);
  if (forex && v.qty) setForm("qty", Number(v.qty).toFixed(2));
  ({ futures: ui.symbolPills, forex: ui.pairPills }[kind])?.set(v.symbol, { silent: true, animate: false });
  if (opt) setTicker(v.symbol || "");
  Object.assign(form.elements.qty, { min: forex ? "0.01" : "1", step: forex ? "0.01" : "1", inputMode: forex ? "decimal" : "numeric" });
  $("#worthless").checked = opt && v.exit !== "" && v.exit !== undefined && v.exit !== null && Number(v.exit) === 0;
  state.resultPick = null;
  state.exitAuto = false;
  nameLevels();
  requestAnimationFrame(refreshFields);
}
function nameLevels() {
  const opt = formKind() === "options", sold = $("#tradeForm").elements.side.value === "short";
  $("#entryLabel").textContent = opt ? (sold ? "Premium received" : "Premium paid") : "Entry";
  $("#exitLabel").textContent = opt ? (sold ? "Paid to close" : "Premium sold at") : "Exit";
}
function switchKind(kind) {
  const was = formKind(), f = $("#tradeForm").elements;
  if (kind === was) return;
  const untouched = [...state.pick].join() === [...defaultPick(was)].join();
  state.kindStash[was] = { ...Object.fromEntries(KIND_FIELDS.map((k) => [k, f[k].value])), feesTouched: state.feesTouched };
  const back = state.kindStash[kind];
  state.feesTouched = Boolean(back?.feesTouched);
  clearTypoCheck();
  $("#formError").textContent = "";
  $("#tradeModal").dataset.dirty = "1";
  showKind(kind, back || newKindFields(kind));
  // An option shouldn't land on the futures account you used last, unless you picked that account yourself.
  if (!state.editing && untouched) { state.pick = defaultPick(kind); renderPicker(); }
  if (!back) suggestFees();
  updatePreview();
}
const refreshFields = () => [ui.symbolPills, ui.pairPills, ui.tickerPills, ui.sidePills, ui.optSidePills, ui.optTypePills, ui.resultPills].forEach((g) => g.refresh());
const refreshPills = () => { refreshFields(); [ui.kindFormPills, ui.sessionPills, ui.planPills, ui.focusPills, ui.confidencePills].forEach((g) => g.refresh()); };

// `quick` starts a new trade with what was typed in the quick log. `hidden` fills the form in without showing it.
function openForm(trade, origin, { quick = null, hidden = false } = {}) {
  if (stillSaving()) return;
  const form = $("#tradeForm");
  form.reset();
  $("#tradeModal").dataset.dirty = "";
  clearTypoCheck();
  state.formReady = false; // don't save a draft while the form is being filled in
  state.exitAuto = false;
  $("#formError").textContent = "";
  state.editing = trade || null;
  const draft = trade || quick ? null : loadDraft();
  state.resultPick = null;
  state.shot = null;
  state.feesTouched = Boolean(trade);
  $("#modalTitle").textContent = trade ? "Edit trade" : "Log trade";
  state.sessionTouched = Boolean(trade?.session);
  state.editingPayout = null;
  state.tradeFormNew = !trade;
  $("#setupList").replaceChildren(...mySetups().map((s) => el("option", { value: s })));
  $("#draftNote").classList.toggle("hidden", !draft);
  $("#planNote").replaceChildren((!trade && planLine(state.checkins?.get(checkinDay()), true)) || "");
  const active = new Set(myAccounts(true).map((a) => a.id));
  const v = trade || draft?.fields || { date: today(), side: "long", kind: quick ? "futures" : state.settings.lastKind, ...quick };
  const kind = S.KINDS.some((k) => k.id === v.kind) ? v.kind : "futures";
  state.kindStash = {};
  state.pick = new Set(trade ? [trade.account_id].filter(Boolean) : draft ? draft.pick.filter((id) => active.has(id)) : defaultPick(kind));
  state.copies = trade?.copy_group ? state.trades.filter((x) => x.copy_group === trade.copy_group && isMine(x)) : [];
  $("#applyAllWrap").classList.toggle("hidden", state.copies.length < 2);
  $("#applyAllLabel").textContent = `Apply changes to all ${state.copies.length} copies (each keeps its account)`;
  $("#applyAll").checked = true;
  renderPicker();
  ["date", "entry_time", "setup", "notes", "strike", "expiry"].forEach((k) => setForm(k, v[k]));
  setMindForm(trade ? mindOf()(trade) : draft?.fields);
  setSide(v.side);
  setForm("opt_type", v.opt_type || "call");
  ui.optTypePills.set(v.opt_type || "call", { silent: true, animate: false });
  ui.kindFormPills.set(kind, { silent: true, animate: false });
  showKind(kind, trade || draft ? v : { ...newKindFields(kind), ...quick });
  if (draft) { state.sessionTouched = Boolean(draft.sessionTouched); state.feesTouched = Boolean(draft.feesTouched); }
  if (quick?.fees) state.feesTouched = true;
  if (!trade && !draft) suggestFees();
  setSession(trade?.session || draft?.fields.session || null);
  autoSession();
  linkNote("");
  const link = trade ? trade.screenshot : draft?.link;
  showShot(trade?.screenshot && !ShotLink.isLink(link) ? "loading" : null);
  if (ShotLink.isLink(link)) { $("#shotLink").value = link; pickLink(); if (trade) state.shot = null; } // unchanged so far
  else if (trade?.screenshot) Store.screenshotUrl(trade.screenshot).then((url) => { if (state.editing === trade && !state.shot) showShot(url); }).catch(() => { if (state.editing === trade && !state.shot) showShot(null); });
  if (draft && state.draftShot) { state.shot = state.draftShot; showShot(state.shot.url); }
  updatePreview();
  state.formReady = true;
  // Editing, coming from Quick log's Add details, or a draft with details in it: show them all.
  showMoreFields(Boolean(trade || quick || draft && (draft.link || state.shot || DETAIL_FIELDS.some((k) => draft.fields[k]) || draft.fields.date !== today())));
  setMode("trade");
  if (hidden) return;
  if (!$("#tradeModal").open) FX.openSheet($("#tradeModal"), origin);
  ui.modePills.forEach((g) => g.refresh());
}
// Everything past the basics is folded away until you ask for it.
const DETAIL_FIELDS = ["entry_time", "target", "setup", "notes", "plan", "focus", "confidence"];
function showMoreFields(open) {
  if ($("#moreFields").hidden === !open) return;
  $("#moreFields").hidden = !open;
  $("#moreFieldsBtn").setAttribute("aria-expanded", String(open));
  $("#moreFieldsBtn b").textContent = open ? "Fewer details" : "Add details";
  if (open) refreshPills();
}
// Opens the fold when the field is inside it, then puts the cursor there.
function focusField(field) {
  if ($("#moreFields").contains(field)) showMoreFields(true);
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: "center", behavior: FX.reduced() ? "auto" : "smooth" }); // clear of the buttons at the bottom
}
function setSide(side) {
  setForm("side", side);
  [ui.sidePills, ui.optSidePills].forEach((g) => syncPills(g, side));
}
// Setup names you've used or written a playbook page for, each once.
function mySetups() {
  const names = new Map();
  for (const n of [...(state.playbook || []).map((p) => p.name), ...state.trades.filter(isMine).map((t) => t.setup)]) if (n && !names.has(Playbook.keyOf(n))) names.set(Playbook.keyOf(n), n);
  return [...names.values()];
}

// ----- mindset: every answer is optional, and tapping a picked one clears it
const RATINGS = ["plan", "focus", "confidence"];
function setMindForm(answers) {
  $("#mindFields").classList.toggle("hidden", !state.mind);
  const m = Mind.normalize(answers || {});
  for (const k of RATINGS) { setForm(k, m[k]); ui[k + "Pills"].set(m[k] === null ? null : String(m[k]), { silent: true, animate: false }); }
  setForm("broke", m.broke.join(","));
  renderBroke();
}
function mindPills(k) {
  return FX.pills($(`#${k}Pills`), (v) => {
    const same = $("#tradeForm").elements[k].value === v;
    setForm(k, same ? "" : v);
    if (same) ui[k + "Pills"].set(null, { silent: true });
    $("#tradeModal").dataset.dirty = "1";
    if (k === "plan") renderBroke();
    saveDraft();
  });
}
function renderBroke() {
  const f = $("#tradeForm").elements, picked = new Set(f.broke.value.split(",").filter(Boolean));
  $("#brokeField").classList.toggle("hidden", f.plan.value !== "no");
  $("#brokeChips").replaceChildren(...Mind.BREAKS.map((b) => el("button", { type: "button", class: `chip-s acct ${picked.has(b.id) ? "on" : ""}`, "aria-pressed": String(picked.has(b.id)),
    onclick: () => { if (!picked.delete(b.id)) picked.add(b.id); setForm("broke", [...picked].join(",")); $("#tradeModal").dataset.dirty = "1"; renderBroke(); saveDraft(); } }, b.name)));
}
function formMindset() {
  const f = $("#tradeForm").elements;
  const m = Mind.normalize({ plan: f.plan.value, broke: f.broke.value, focus: f.focus.value, confidence: f.confidence.value });
  return Mind.isEmpty(m) ? null : m;
}
// Runs after the trade itself is saved, so a problem here never loses the trade. Returns false if it failed.
async function saveMindset(ids, answers) {
  if (!state.mind) return true;
  const changed = ids.filter((id) => answers || state.mind.has(id));
  if (!changed.length) return true;
  try {
    await Store.saveMindset(changed.map((trade_id) => ({ trade_id, answers })));
    for (const id of changed) if (answers) state.mind.set(id, answers); else state.mind.delete(id);
    return true;
  } catch (e) { console.warn("Mindset not saved:", e.message); return false; }
}
const MIND_FAILED = "Trade saved, but your mindset answers weren't. Open the trade and tap Edit to add them again.";

// ----- drafts: a half-finished new trade is kept on this device until it's saved or cancelled
const DRAFT_KEY = "tradeJournal.draft.";
const DRAFT_FIELDS = ["date", "entry_time", "qty", "entry", "exit", "stop", "target", "fees", "setup", "notes", "kind", "symbol", "opt_type", "strike", "expiry", "side", "session", "plan", "broke", "focus", "confidence"];
function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY + state.me.id) || "null");
    return d?.fields && Array.isArray(d.pick) ? d : null;
  } catch { return null; }
}
function saveDraft() {
  if (!state.formReady || state.editing) return;
  const f = $("#tradeForm").elements;
  const fields = Object.fromEntries(DRAFT_FIELDS.map((k) => [k, f[k].value]));
  const started = state.shot?.blob || state.shot?.link || ["entry_time", "strike", "entry", "exit", "stop", "target", "setup", "notes", "plan", "focus", "confidence"].some((k) => fields[k].trim());
  if (!started) return clearDraft(false);
  state.draftShot = state.shot?.blob ? state.shot : null;
  try { localStorage.setItem(DRAFT_KEY + state.me.id, JSON.stringify({ fields, link: state.shot?.link, pick: [...(state.pick || [])], sessionTouched: state.sessionTouched, feesTouched: state.feesTouched })); }
  catch { /* storage full or off: the form still works, it just isn't kept */ }
}
function clearDraft(done = true) {
  if (done) state.formReady = false;
  state.draftShot = null;
  try { localStorage.removeItem(DRAFT_KEY + state.me.id); } catch { /* nothing stored */ }
}

// ----- typo check: the first Save explains what looks wrong, a second one keeps it
function clearTypoCheck() {
  state.typoAt = 0;
  $("#formWarn").textContent = "";
  $("#saveTrade").textContent = "Save trade";
}
function typoCheckPasses(t) {
  if (state.typoAt) return Date.now() - state.typoAt > 1200; // a double tap isn't a second look
  const warn = S.typoWarnings(t, state.trades.filter(isMine), today());
  if (!warn.length) return true;
  state.typoAt = Date.now();
  if (t.date !== today()) showMoreFields(true); // the date is one of the things it checks
  $("#formWarn").textContent = `${warn.join(". ")}. That would log ${signedMoney(S.tradePnl(t))}. Fix it, or save anyway.`;
  $("#saveTrade").textContent = "Save anyway";
  FX.pulse($("#saveTrade"), "bad");
  return false;
}

// ----- trade / payout toggle in the Log sheet
function setMode(mode) {
  const editing = mode === "trade" ? state.editing : state.editingPayout;
  $("#tradeForm").classList.toggle("hidden", mode !== "trade");
  $("#payoutForm").classList.toggle("hidden", mode !== "payout");
  $("#tradeModal").dataset.mode = mode;
  // Editing keeps its title; a new entry shows the Trade | Payout switch.
  $("#modalTitle").classList.toggle("hidden", !state.editing);
  $("#payoutTitle").classList.toggle("hidden", !state.editingPayout);
  $$("[data-mode-pills]").forEach((g) => g.classList.toggle("hidden", Boolean(editing)));
  ui.modePills.forEach((g) => g.set(mode, { silent: true, animate: false }));
  requestAnimationFrame(() => {
    ui.modePills.forEach((g) => g.refresh());
    if (mode === "trade") refreshPills();
  });
}

// ----- sessions
function setSession(id) {
  setForm("session", id || "");
  ui.sessionPills.set(id || null, { silent: true, animate: false });
}
function autoSession() {
  const f = $("#tradeForm").elements;
  const auto = S.sessionAt(f.date.value, f.entry_time.value, myTz());
  if (!state.sessionTouched && auto) { setForm("session", auto); ui.sessionPills.set(auto, { silent: true }); }
  $("#sessionHint").textContent = state.sessionTouched ? "" : auto ? "· picked from your entry time" : "· add an entry time to pick it for you";
}

// ----- payouts
function openPayout(payout, origin, accountId) {
  if (stillSaving()) return;
  const form = $("#payoutForm");
  form.reset();
  $("#payoutError").textContent = "";
  state.editingPayout = payout || null;
  $("#payoutTitle").textContent = payout ? "Edit payout" : "Log payout";
  state.payoutAcct = payout ? payout.account_id : accountId || S.defaultPayoutAccount(myAccounts(true), state.payouts.filter(isMine));
  form.elements.date.value = payout?.date || today();
  form.elements.amount.value = payout ? payout.amount : "";
  form.elements.note.value = payout?.note || "";
  $("#deletePayout").classList.toggle("hidden", !payout);
  renderPayoutPicker();
  updatePayoutPreview();
  if (!$("#tradeModal").open) { state.tradeFormNew = false; state.formReady = false; $("#tradeModal").dataset.dirty = ""; }
  setMode("payout");
  if (!$("#tradeModal").open) FX.openSheet($("#tradeModal"), origin);
  setTimeout(() => form.elements.amount.focus({ preventScroll: true }), 80);
}

function renderPayoutPicker() {
  const accts = myAccounts(true);
  const cur = accountById(state.payoutAcct);
  if (cur && !accts.includes(cur)) accts.push(cur);
  const chip = (id, label) => el("button", { type: "button", class: `chip-s acct ${state.payoutAcct === id ? "on" : ""}`, "aria-pressed": String(state.payoutAcct === id),
    onclick: () => { state.payoutAcct = id; $("#payoutError").textContent = ""; renderPayoutPicker(); updatePayoutPreview(); } }, label);
  $("#payoutPicker").replaceChildren(el("div", { class: "pick-chips" },
    ...accts.map((a) => chip(a.id, a.name)), chip(null, accts.length ? "Not from an account" : "No accounts yet")));
}

function updatePayoutPreview() {
  const amt = Number($("#payoutForm").elements.amount.value) || 0;
  const a = accountById(state.payoutAcct);
  if (state.payoutAcct === undefined) { $("#payoutPreview").textContent = "Pick the account this payout came from."; return; }
  if (!a) { $("#payoutPreview").textContent = amt > 0 ? `Shows on your calendar and adds ${money(amt)} to your paid out total.` : "Shows on your calendar, your account cards and the crew board."; return; }
  const others = state.payouts.filter((p) => p.id !== state.editingPayout?.id);
  const before = S.accountStatus(a, state.trades, S.tradingToday(), others, accountTz(a));
  const after = S.accountStatus(a, state.trades, S.tradingToday(), amt > 0 ? [...others, { account_id: a.id, date: $("#payoutForm").elements.date.value || today(), amount: amt }] : others, accountTz(a));
  $("#payoutPreview").textContent = amt > 0
    ? `${a.name}: balance ${money(before.balance)} → ${money(after.balance)}${after.ddRoom !== null ? ` · drawdown room ${money(after.ddRoom)}` : ""}`
    : `${a.name} balance is ${money(before.balance)}${before.paidOut ? `, ${money(before.paidOut)} paid out so far` : ""}.`;
}

async function submitPayout(e) {
  e.preventDefault();
  const btn = $("#savePayout"), f = e.target.elements;
  if (state.payoutAcct === undefined) { $("#payoutError").textContent = "Pick the account this payout came from."; FX.pulse(btn, "bad"); return; }
  const p = S.normalizePayout({ ...state.editingPayout, user_id: state.me.id, account_id: state.payoutAcct, date: f.date.value, amount: f.amount.value, note: f.note.value });
  const problem = S.validatePayout(p);
  if (problem) { $("#payoutError").textContent = capital(problem) + "."; FX.pulse(btn, "bad"); return; }
  const spot = confettiSpot(btn);
  const done = leaveForm($("#tradeModal"), btn);
  if (!state.editingPayout) playSound("payout");
  try {
    const saved = await Store.savePayout(p);
    const i = state.payouts.findIndex((x) => x.id === saved.id);
    if (i >= 0) state.payouts[i] = saved; else state.payouts.push(saved);
    if (i < 0) FX.confetti(spot);
    renderAll();
    done();
    toast(i >= 0 ? `Payout updated: ${money(saved.amount)}` : `💸 ${money(saved.amount)} paid out. Logged.`, "ok");
  } catch (err) {
    Sounds.stop();
    done(true);
    $("#payoutError").textContent = "Couldn't save: " + err.message;
  }
}

async function deletePayout() {
  const p = state.editingPayout;
  if (!p) return;
  try {
    await Store.deletePayout(p);
    state.payouts = state.payouts.filter((x) => x.id !== p.id);
    setTimeout(() => $("#tradeModal").close(), 380);
    renderAll();
    toast("Payout deleted.");
  } catch (err) { toast("Couldn't delete: " + err.message, "bad"); }
}

// Account chips. New trades can go to several accounts at once (copy trading); edits stay on one.
function renderPicker() {
  const accts = myAccounts(true);
  if (state.editing?.account_id && !accts.some((a) => a.id === state.editing.account_id) && accountById(state.editing.account_id)) accts.push(accountById(state.editing.account_id));
  const multi = !state.editing;
  const box = $("#acctPicker");
  if (!accts.length) {
    box.replaceChildren(el("span", { class: "muted small" }, "No accounts yet. Add them on the Accounts page to track limits per account."));
    $("#pickHint").textContent = "";
    return;
  }
  const toggle = (id) => {
    if (!multi) state.pick = new Set(state.pick.has(id) ? [] : [id]);
    else if (state.pick.has(id)) state.pick.delete(id); else state.pick.add(id);
    renderPicker(); updatePreview();
  };
  const firms = [...new Set(accts.map((a) => a.firm || "Other"))].sort();
  const quick = multi && accts.length > 1 ? el("div", { class: "pick-quick" },
    ...firms.filter((f) => accts.filter((a) => (a.firm || "Other") === f).length > 1).map((f) => {
      const ids = accts.filter((a) => (a.firm || "Other") === f).map((a) => a.id);
      const all = ids.every((id) => state.pick.has(id));
      return el("button", { type: "button", class: `chip-s ${all ? "on" : ""}`, onclick: () => { ids.forEach((id) => (all ? state.pick.delete(id) : state.pick.add(id))); renderPicker(); updatePreview(); } }, `All ${f} (${ids.length})`);
    }),
    el("button", { type: "button", class: `chip-s ${state.pick.size === accts.length ? "on" : ""}`, onclick: () => { state.pick = state.pick.size === accts.length ? new Set() : new Set(accts.map((a) => a.id)); renderPicker(); updatePreview(); } }, `All (${accts.length})`),
    state.pick.size ? el("button", { type: "button", class: "chip-s", onclick: () => { state.pick.clear(); renderPicker(); updatePreview(); } }, "Clear") : null) : null;
  box.replaceChildren(...[quick, el("div", { class: "pick-chips" }, ...accts.map((a) => el("button", { type: "button", class: `chip-s acct ${state.pick.has(a.id) ? "on" : ""}`, "aria-pressed": String(state.pick.has(a.id)), onclick: () => toggle(a.id) }, a.name)))].filter(Boolean));
  $("#pickHint").textContent = state.pick.size > 1 ? `· same trade on ${state.pick.size} accounts` : multi && accts.length > 1 ? "· tap several to copy the trade" : "";
}

function formTrade() {
  const data = Object.fromEntries(new FormData($("#tradeForm")));
  return S.normalizeTrade({
    ...state.editing, ...data,
    id: state.editing?.id, user_id: state.me.id, created_at: state.editing?.created_at,
    account_id: [...(state.pick || [])][0] || null,
    screenshot: state.editing?.screenshot,
  });
}

function suggestFees() {
  if (state.feesTouched) return;
  const f = $("#tradeForm").elements;
  const per = state.settings.feePerContract[feeKey({ kind: formKind(), symbol: f.symbol.value })];
  if (per !== undefined) setForm("fees", S.round2(per * (Number(f.qty.value) || 0)));
}

function updatePreview() {
  const t = formTrade();
  saveDraft();
  const box = $("#preview");
  const kind = S.kindOf(t), opt = kind === "options", inst = kind === "futures" ? S.INSTRUMENTS[t.symbol] : null;
  $("#qtyLabel").textContent = kind === "forex" ? "Lots" : inst ? (inst.micro ? "Micros" : "Minis") : "Contracts";
  const ready = t.entry > 0 && (opt ? t.exit >= 0 : t.exit > 0) && t.qty > 0;
  const worth = kind === "forex" ? "1 lot is 100,000 units." : opt ? "One contract covers 100 shares." : inst ? `${inst.name}: $${inst.pointValue} per point per contract.` : "";
  const warnings = t.entry > 0 ? S.levelWarnings(t) : [];
  if (ready) ui.resultPills.set(S.outcome(t), { silent: true });
  else ui.resultPills.set(state.resultPick || null, { silent: true });
  if (!ready) {
    const risk = t.entry > 0 && t.qty > 0 ? S.plannedRisk(t) : null;
    const reward = t.entry > 0 && t.qty > 0 ? S.plannedReward(t) : null;
    box.replaceChildren(el("span", { class: "muted small" },
      risk || reward ? `Risk ${risk ? money(risk) : "–"} · Reward ${reward ? money(reward) : "–"}${risk && reward ? ` · ${(reward / risk).toFixed(2)} R:R` : ""}`
        : `${worth} Fill in ${opt ? "both premiums" : "entry and exit"} to see your P&L.`),
      ...warnings.map((w) => el("p", { class: "warn" }, w)));
    box.dataset.tone = "";
    return;
  }
  const p = S.tradePnl(t), r = S.rMultiple(t);
  const n = state.editing ? 1 : Math.max(1, state.pick?.size || 0);
  box.dataset.tone = pnlClass(p);
  box.replaceChildren(
    el("span", { class: "pv-big" }, signedMoney(p), n > 1 ? el("small", { class: "pv-each" }, ` each · ${signedMoney(S.round2(p * n))} on ${n} accounts`) : null),
    el("span", { class: "pv-meta" }, `${S.moveText(t)}${r !== null ? " · " + fmtR(r) : ""}${t.fees ? ` · after ${money(t.fees)} fees` : ""}`),
    ...warnings.map((w) => el("p", { class: "warn" }, w)));
}

// Picking Win / Loss / B/E fills the exit from your take profit, stop, or entry.
function onResultPick(result) {
  const f = $("#tradeForm").elements;
  state.resultPick = result; // keep the tapped pill lit even before the levels are filled in
  const pick = { win: f.target.value, loss: f.stop.value, be: f.entry.value }[result];
  $("#tradeModal").dataset.dirty = "1";
  clearTypoCheck();
  state.exitAuto = Boolean(pick) || !f.exit.value;
  if (pick) setForm("exit", pick);
  else if (result === "win" && !f.exit.value) focusField(f.target);
  if (!pick) toast(result === "win" ? "Add your take profit (or type the exit) first." : result === "loss" ? "Add your stop loss (or type the exit) first." : "Add your entry first.");
  updatePreview();
}

// ----- screenshots
function showShot(url) {
  if (url && state.formReady) showMoreFields(true); // a picture pasted while the details were folded away
  const img = $("#shotPreview");
  $("#dropZone").classList.toggle("skel", url === "loading");
  if (url && url !== "loading") { img.src = url; img.classList.remove("hidden"); } else { img.removeAttribute("src"); img.classList.add("hidden"); }
  $("#shotHint").classList.toggle("hidden", Boolean(url));
  $("#shotRemove").classList.toggle("hidden", !url || url === "loading");
}

// A picture by link, from the box under the drop zone. Replaces an uploaded one, and the other way round.
function linkNote(text, bad = false) {
  const note = $("#shotLinkNote");
  note.textContent = text;
  note.classList.toggle("hidden", !text);
  note.classList.toggle("bad", bad);
}
function pickLink() {
  const text = $("#shotLink").value.trim();
  const link = ShotLink.clean(text), url = link && ShotLink.imageUrl(link);
  if (state.shot?.url) URL.revokeObjectURL(state.shot.url);
  state.shot = link ? { link } : text ? { badLink: true } : { removed: true };
  showShot(url);
  $("#shotRemove").classList.toggle("hidden", !text);
  linkNote(text && !link ? BAD_LINK : link && !url ? `Saved as a link to ${ShotLink.site(link)}. For the picture itself, use TradingView's camera button and Copy link.` : "", Boolean(text && !link));
}
const BAD_LINK = "That doesn't look like a link. It should start with https://";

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
    $("#shotLink").value = "";
    linkNote("");
    showShot(state.shot.url);
    $("#tradeModal").dataset.dirty = "1";
    saveDraft();
  } catch (e) { toast(e.message, "bad"); }
}

// What the next new trade starts with. `accounts` is null after an edit, which says nothing about the next one.
function rememberLast(t, accounts) {
  const kind = S.kindOf(t), s = state.settings;
  s.feePerContract[feeKey(t)] = S.round2(t.fees / t.qty);
  if (accounts) s.lastKind = kind;
  if (kind === "futures") { s.lastSymbol = t.symbol; if (accounts) s.lastAccounts = accounts; }
  else s.lastOther = { ...s.lastOther, [kind]: { symbol: t.symbol, qty: t.qty, accounts: accounts || lastOf(kind).accounts || [] } };
}

// `from` is the button that was pressed, when it isn't the form's own.
async function submitTrade(e, from) {
  e?.preventDefault();
  const btn = $("#saveTrade");
  const t = formTrade();
  const problem = S.validateTrade(t);
  if (problem) {
    $("#formError").textContent = capital(problem) + ".";
    FX.pulse(btn, "bad");
    if (problem.startsWith("ticker")) $("#tickerInput").focus();
    const field = { contracts: "qty", lots: "qty", strike: "strike", expiry: "expiry", entry: "entry", exit: "exit", stop: "stop", take: "target", fees: "fees", date: "date" }[problem.split(" ")[0]];
    if (field) focusField($("#tradeForm").elements[field]);
    return;
  }
  if (state.shot?.badLink) {
    $("#formError").textContent = "Fix the picture link, or clear it.";
    FX.pulse(btn, "bad");
    focusField($("#shotLink"));
    return;
  }
  $("#formError").textContent = "";
  if (!typoCheckPasses(t)) return;
  const spot = confettiSpot(from || btn);
  const done = leaveForm($("#tradeModal"), btn);
  if (!state.editing) playSound(Sounds.kindFor(S.tradePnl(t)));
  const oldShot = state.editing?.screenshot || null;
  const answers = formMindset();
  try {
    if (state.shot?.blob) t.screenshot = await Store.uploadScreenshot(state.shot.blob);
    else if (state.shot?.link) t.screenshot = state.shot.link;
    else if (state.shot?.removed) t.screenshot = null;
    const picks = [...state.pick];
    if (!state.editing && picks.length > 1) {
      // Copy trading: one trade per account, linked by copy_group.
      const group = S.newId();
      const rows = picks.map((id) => ({ ...t, id: S.newId(), account_id: id, copy_group: group }));
      await Store.saveMany(rows);
      const mindOk = await saveMindset(rows.map((r) => r.id), answers);
      rememberLast(t, picks);
      saveSettings();
      clearDraft();
      await reload();
      if (S.tradePnl(t) > 0) FX.confetti(spot);
      done();
      if (mindOk) toast(`Logged on ${picks.length} accounts: ${signedMoney(S.round2(S.tradePnl(t) * picks.length))}`, S.tradePnl(t) >= 0 ? "ok" : "");
      else toast(MIND_FAILED, "bad");
      return;
    }
    if (state.editing && state.copies.length > 1 && $("#applyAll").checked) {
      for (const c of state.copies.filter((c) => c.id !== t.id)) {
        await Store.saveTrade({ ...t, id: c.id, account_id: c.account_id, created_at: c.created_at, import_key: c.import_key, copy_group: c.copy_group });
      }
    }
    const saved = await Store.saveTrade(t);
    const allCopies = state.editing && state.copies.length > 1 && $("#applyAll").checked;
    const mindOk = await saveMindset(allCopies ? state.copies.map((c) => c.id) : [saved.id], answers);
    if (oldShot && oldShot !== saved.screenshot && !state.trades.some((x) => x.id !== saved.id && x.screenshot === oldShot && !(state.copies.length > 1 && $("#applyAll").checked && state.copies.some((c) => c.id === x.id)))) Store.removeScreenshot(oldShot).catch(() => {});
    if (state.editing && state.copies.length > 1 && $("#applyAll").checked) await reload();
    const i = state.trades.findIndex((x) => x.id === saved.id);
    if (i >= 0) state.trades[i] = saved; else state.trades.push(saved);

    rememberLast(saved, state.editing ? null : saved.account_id ? [saved.account_id] : []);
    saveSettings();
    if (!state.editing) clearDraft();

    if (i < 0 && S.tradePnl(saved) > 0) FX.confetti(spot); // a new winning trade
    renderAll();
    done();
    if (mindOk) toast(`${i >= 0 ? "Updated" : "Logged"} ${S.titleOf(saved)} ${S.sideWord(saved)}: ${signedMoney(S.tradePnl(saved))}`, S.tradePnl(saved) >= 0 ? "ok" : "");
    else toast(MIND_FAILED, "bad");
  } catch (err) {
    Sounds.stop();
    // Don't leave a just-uploaded screenshot in storage if the trade didn't save.
    if (state.shot?.blob && t.screenshot && t.screenshot !== oldShot) Store.removeScreenshotIfUnused?.(t.screenshot).catch(() => {});
    done(true);
    $("#formError").textContent = /quota/i.test(err.name + err.message)
      ? "This browser's storage is full. Remove the screenshot, or connect the shared journal (see docs/SETUP.md)."
      : "Couldn't save: " + err.message;
  }
}

// ---------------------------------------------------------------- import / export / demo
function exportCsv() {
  const mine = state.trades.filter(isMine);
  if (!mine.length) return toast("You have no trades to export yet.");
  ShareCard.deliver(new File([S.toCsv(mine, accountLabel, mindOf())], `my-trades-${today()}.csv`, { type: "text/csv" }), false)
    .catch((err) => toast("Couldn't export your trades: " + err.message, "bad"));
}

// ----- yearly report: always your own year. The PDF is made while you look at the preview, because phones
// only open the share sheet straight from a tap.
let reportFile = null, reportJob = 0;
function openReport(origin) {
  const years = Report.years(state.trades.filter(isMine), state.payouts.filter(isMine)), now = new Date().getFullYear();
  $("#reportYear").replaceChildren(...years.map((y) => el("option", { value: y }, y)));
  if (years.includes(now)) $("#reportYear").value = now;
  $("#reportYearField").classList.toggle("hidden", !years.length);
  renderReport();
  FX.openSheet($("#reportModal"), origin);
}

function renderReport() {
  const year = Number($("#reportYear").value), save = $("#saveReport"), share = $("#shareReport"), job = ++reportJob;
  reportFile = null;
  $("#reportError").textContent = "";
  save.disabled = share.disabled = true;
  save.textContent = "Save PDF";
  if (!year) return $("#reportPreview").replaceChildren(el("p", { class: "muted" }, "Nothing to report yet. Log a trade or a payout first."));
  const m = Report.model({ trades: state.trades.filter(isMine), payouts: state.payouts.filter(isMine), accounts: myAccounts(false), year, name: state.profile.display_name });
  const row = (label, net, paid, cls = "") => el("div", { class: `report-row ${cls}` }, el("span", {}, label), el("span", { class: pnlClass(net) }, signedMoney(net)), el("span", { class: paid ? "paid-text" : "muted" }, paid ? money(paid) : "–"));
  $("#reportPreview").replaceChildren(
    el("div", { class: "report-top" },
      el("div", {}, el("small", {}, "Paid out to you"), el("b", { class: m.paidOut ? "paid-text" : "" }, money(m.paidOut)), el("small", {}, m.payoutCount ? plural(m.payoutCount, "payout") : "No payouts logged")),
      el("div", {}, el("small", {}, "Trading P&L"), el("b", { class: pnlClass(m.net) }, signedMoney(m.net)), el("small", {}, plural(m.stats.totalTrades, "trade")))),
    el("div", { class: "report-rows" }, el("div", { class: "report-row report-head" }, el("span", {}, "Account type"), el("span", {}, "P&L"), el("span", {}, "Paid out")),
      ...m.groups.map((g) => row(g.label.replace(" accounts", ""), g.net, g.paidOut))),
    el("p", { class: "muted small" }, "The PDF also has every month, account, payout and instrument. It's a summary of your journal, not a tax document."));
  save.textContent = "Making the PDF…";
  Report.pdfFile(m).then((file) => {
    if (job !== reportJob) return; // another year was picked meanwhile
    reportFile = file;
    save.textContent = "Save PDF"; save.disabled = share.disabled = false;
    share.classList.toggle("hidden", !navigator.canShare?.({ files: [file] }));
  }).catch((err) => {
    if (job !== reportJob) return;
    save.textContent = "Try again"; save.disabled = false;
    $("#reportError").textContent = "Couldn't make the PDF: " + err.message;
  });
}

function saveReport(btn) {
  if (!reportFile) return renderReport(); // it failed, so this is the "Try again" tap
  if (ShareCard.homeScreen()) return shareReport(btn); // downloads do nothing there; its menu has Save to Files
  const a = el("a", { href: URL.createObjectURL(reportFile), download: reportFile.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  FX.pulse(btn, "ok");
}
async function shareReport(btn) {
  try { await navigator.share({ files: [reportFile] }); FX.pulse(btn, "ok"); }
  catch (err) { if (err.name !== "AbortError") $("#reportError").textContent = ShareCard.homeScreen() ? "The share menu didn't open. Tap again." : "Couldn't share it. Save the PDF instead."; }
}

// ----- platform import: pick file -> preview -> confirm
function openImport(origin) {
  state.importing = null;
  $("#importResult").replaceChildren();
  FX.openSheet($("#importModal"), origin);
}

async function readImport(file) {
  if (!file) return;
  if (file.size > 10_000_000) return toast("File is too large (10 MB max).", "bad");
  const res = Importer.parse(await file.text());
  const mine = state.trades.filter(isMine);
  const have = new Set(mine.map((t) => t.import_key).filter(Boolean));
  const fresh = res.own ? S.newFromOwnCsv(res.trades, mine) : res.trades.filter((t) => !t.import_key || !have.has(t.import_key));
  state.importing = { ...res, fresh, dupes: res.trades.length - fresh.length, fileName: file.name };
  renderImportPreview();
}

function renderImportPreview() {
  const r = state.importing, box = $("#importResult");
  if (!r) return box.replaceChildren();
  if (!r.platform || (!r.trades.length && r.errors.length)) {
    box.replaceChildren(el("div", { class: "import-msg bad" }, el("b", {}, r.platform ? `Read as ${r.platform}, but no trades came out.` : "Couldn't read that file."),
      ...r.errors.slice(0, 4).map((e) => el("p", { class: "small" }, e))));
    return;
  }
  const s = S.summary(r.fresh);
  const dates = r.fresh.map((t) => t.date).sort();
  const unknown = [...new Set(r.fresh.filter((t) => S.kindOf(t) === "futures").map((t) => t.symbol).filter((x) => !S.INSTRUMENTS[x]))];
  // One account dropdown per platform account found in the file.
  const platformAccts = [...new Set(r.fresh.map((t) => t.platform_account || ""))];
  const accts = myAccounts(false);
  const guess = (pa) => (accts.find((a) => pa && a.platform_account && a.platform_account.toLowerCase() === pa.toLowerCase())
    || accts.find((a) => pa && a.name.toLowerCase() === pa.toLowerCase())
    || (platformAccts.length === 1 && accts.length === 1 ? accts[0] : null))?.id || "";
  const mapRows = platformAccts.map((pa) => {
    const sel = el("select", { "data-pa": pa }, el("option", { value: "" }, "No account"), ...accts.map((a) => el("option", { value: a.id }, a.name)));
    sel.value = guess(pa);
    return el("label", { class: "map-row" }, el("span", {}, pa ? `${r.own ? "Account" : "Platform account"} ${pa}` : "Put these trades on"), sel);
  });
  const unmatched = r.own ? [] : platformAccts.filter((pa) => pa && !guess(pa));
  let creator = null;
  if (unmatched.length) {
    const sel = el("select", {}, el("option", { value: "" }, "Pick a plan…"), ...Presets.firms().map((firm) => el("optgroup", { label: firm }, ...Presets.PRESETS.filter((x) => x.firm === firm).map((x) => el("option", { value: x.id }, x.label)))));
    const make = el("button", { class: "btn small", type: "button" }, `Create ${unmatched.length} account${unmatched.length > 1 ? "s" : ""}`);
    make.addEventListener("click", async () => {
      const preset = Presets.byId(sel.value);
      if (!preset) return toast("Pick the plan these accounts are on first.");
      make.disabled = true;
      try {
        for (const pa of unmatched) {
          const saved = await Store.saveAccount({ name: `${preset.firm.split(" ")[0]} ${pa}`.slice(0, 40), firm: preset.firm, kind: preset.kind, size: preset.size, max_dd: preset.max_dd,
            dd_type: preset.dd_type, dd_locks: preset.dd_locks, lock_buffer: preset.lock_buffer, daily_loss: preset.daily_loss, profit_target: preset.profit_target, platform_account: pa.slice(0, 60), active: true });
          state.accounts.push(saved);
        }
        toast(`Created ${unmatched.length} account${unmatched.length > 1 ? "s" : ""}.`, "ok");
        renderImportPreview();
      } catch (err) { make.disabled = false; toast("Couldn't create accounts: " + err.message, "bad"); }
    });
    creator = el("div", { class: "import-msg" }, el("b", {}, `${unmatched.length} platform account${unmatched.length > 1 ? "s" : ""} not in your journal yet`),
      el("p", { class: "small muted" }, "Create them in one go, all on the same plan (you can edit each one later):"),
      el("div", { class: "creator" }, sel, make));
  }
  const copied = new Set(r.fresh.filter((t) => t.copy_group).map((t) => t.copy_group)).size;
  const btn = el("button", { class: "btn primary wide", type: "button", disabled: r.fresh.length ? null : true }, r.fresh.length ? `Import ${r.fresh.length} trade${r.fresh.length > 1 ? "s" : ""}` : "Nothing new to import");
  btn.addEventListener("click", () => confirmImport(btn));
  box.replaceChildren(
    el("div", { class: "import-msg" },
      el("b", {}, `${r.platform}: ${r.trades.length} trade${r.trades.length === 1 ? "" : "s"} found`),
      r.fresh.length ? el("p", { class: "small" }, `${dates[0]} to ${dates.at(-1)} · Net ${signedMoney(s.netPnl)} after ${money(s.fees)} fees · ${s.winRate.toFixed(0)}% wins`) : null,
      r.dupes ? el("p", { class: "small muted" }, `${r.dupes} already in your journal, skipped.`) : null,
      copied ? el("p", { class: "small muted" }, `${copied} trade${copied > 1 ? "s were" : " was"} copied across accounts. They're linked, so stats count each once.`) : null,
      r.open.length ? el("p", { class: "small warn" }, `Not imported, position never closed in this file: ${r.open.join(", ")}.`) : null,
      unknown.length ? el("p", { class: "small warn" }, `Not one of our 6 futures, P&L uses $1 per point: ${unknown.join(", ")}.`) : null,
      r.errors.length ? el("p", { class: "small warn" }, `${r.errors.length} row(s) skipped: ${r.errors.slice(0, 2).join("; ")}`) : null),
    creator,
    accts.length ? el("div", { class: "map" }, ...mapRows) : unmatched.length ? null : el("p", { class: "muted small" }, "Tip: add your prop accounts on the Accounts page first, so imports land on the right account."),
    el("div", { class: "import-preview" }, ...r.fresh.slice(-6).reverse().map((t) => el("div", { class: "ip-row" },
      el("span", {}, `${dayText(t.date)} ${t.entry_time || ""}`), el("b", {}, `${S.titleOf(t)} ${S.sideWord(t)} ${S.sizeText(t)}`),
      el("span", { class: pnlClass(S.tradePnl(t)) }, signedMoney(S.tradePnl(t)))))),
    btn);
}

async function confirmImport(btn) {
  const r = state.importing;
  if (!r?.fresh.length) return;
  const mapping = Object.fromEntries([...$$("#importResult select[data-pa]")].map((s) => [s.dataset.pa, s.value]));
  btn.disabled = true;
  try {
    const answers = r.fresh.filter((t) => t.mindset).map((t) => ({ trade_id: t.id, answers: Mind.normalize(t.mindset) })).filter((x) => !Mind.isEmpty(x.answers));
    const rows = r.fresh.map(({ platform_account, source_id, mindset, ...t }) => ({ ...t, account_id: mapping[platform_account || ""] || null, session: t.session || S.sessionAt(t.date, t.entry_time, myTz()) }));
    const added = await Store.saveMany(rows);
    if (state.mind && answers.length) await Store.saveMindset(answers).catch((e) => console.warn("Mindset not imported:", e.message));
    // Remember platform IDs on accounts that didn't have one, so next time it's automatic.
    for (const [pa, id] of Object.entries(mapping)) {
      const a = accountById(id);
      if (pa && a && !a.platform_account && !r.own) await Store.saveAccount({ ...a, platform_account: pa.slice(0, 60) }).catch(() => {});
    }
    FX.pulse(btn, "ok");
    await reload();
    setTimeout(() => $("#importModal").close(), 450);
    toast(`Imported ${added} trade${added === 1 ? "" : "s"} from ${r.platform}.`, "ok");
  } catch (err) {
    btn.disabled = false;
    FX.pulse(btn, "bad");
    toast("Import failed: " + err.message, "bad");
  }
}

// ----- prop accounts
function openAccountForm(acct, origin) {
  if (stillSaving()) return;
  const f = $("#accountForm");
  f.reset();
  $("#accountModal").dataset.dirty = "";
  $("#accountError").textContent = "";
  f.dataset.id = acct?.id || "";
  f.dataset.added = 0;
  $("#accountTitle").textContent = acct ? "Edit account" : "Add account";
  const v = acct || { kind: "eval", dd_type: "eod", dd_locks: true, active: true };
  for (const k of ["name", "firm", "kind", "size", "daily_loss", "max_dd", "dd_type", "profit_target", "platform_account", "lock_buffer"]) f.elements[k].value = v[k] ?? "";
  $("#presetSelect").value = "";
  $("#presetNote").classList.add("hidden");
  f.elements.dd_locks.checked = v.dd_locks !== false;
  f.elements.active.checked = v.active !== false;
  $("#deleteAccount").classList.toggle("hidden", !acct);
  $("#accountOdds").classList.toggle("hidden", !acct || acct.kind !== "eval");
  $("#bulkWrap").classList.toggle("hidden", Boolean(acct));
  f.elements.count.value = 1;
  fillPayoutPlan(acct?.payout_rules);
  FX.openSheet($("#accountModal"), origin);
}

async function submitAccount(e) {
  e.preventDefault();
  const f = e.target, btn = e.submitter;
  const n = (k) => (f.elements[k].value === "" ? null : Number(f.elements[k].value));
  const a = {
    ...(accountById(f.dataset.id) || {}),
    id: f.dataset.id || undefined,
    name: f.elements.name.value.trim().slice(0, 40), firm: f.elements.firm.value.trim().slice(0, 40),
    kind: f.elements.kind.value, size: n("size"), daily_loss: n("daily_loss"), max_dd: n("max_dd"),
    dd_type: f.elements.dd_type.value, dd_locks: f.elements.dd_locks.checked, lock_buffer: n("lock_buffer") || 0, profit_target: n("profit_target"),
    platform_account: f.elements.platform_account.value.trim().slice(0, 60), active: f.elements.active.checked,
    payout_rules: formPayoutRules(),
  };
  const problem = !a.name ? "Give the account a name." : !(a.size > 0) ? "Starting balance must be above 0."
    : [a.daily_loss, a.max_dd, a.profit_target].some((x) => x !== null && !(x > 0)) ? "Limits must be above 0, or left empty." : null;
  if (problem) { $("#accountError").textContent = problem; return FX.pulse(btn, "bad"); }
  const count = a.id ? 1 : Math.min(20, Math.max(1, Math.round(Number(f.elements.count.value) || 1)));
  const done = leaveForm($("#accountModal"), btn);
  try {
    // When only some of several were added, saving again carries on from there.
    for (let k = Number(f.dataset.added) + 1; k <= count; k++) {
      const one = count > 1 ? { ...a, name: `${a.name.slice(0, 35)} #${k}`, platform_account: "" } : a;
      const saved = await Store.saveAccount(one);
      const i = state.accounts.findIndex((x) => x.id === saved.id);
      if (i >= 0) state.accounts[i] = saved; else state.accounts.push(saved);
      if (!a.id) f.dataset.added = k;
    }
    renderAll();
    done();
    toast(a.id ? `Saved ${a.name}.` : count > 1 ? `Added ${count} accounts.` : `Added ${a.name}.`, "ok");
  } catch (err) {
    done(true);
    renderAll();
    const added = Number(f.dataset.added);
    $("#accountError").textContent = `${added ? `Added ${added} of ${count}. Save again to add the rest. ` : ""}Couldn't save: ${err.message}`;
  }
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
      fees: S.round2(qty * (inst.micro ? 0.74 : 2.25)), setup: setups[(i * 3) % setups.length], notes: "Demo trade",
      entry_time: ["02:40", "08:35", "08:50", "09:10", "11:30", "13:05", "19:45"][(i * 3) % 7] }));
    out.at(-1).session = S.sessionAt(out.at(-1).date, out.at(-1).entry_time, "America/Chicago");
  }
  let acct = myAccounts(false).find((x) => x.name === "Demo 50K eval");
  if (!acct) acct = await Store.saveAccount({ name: "Demo 50K eval", firm: "Topstep", kind: "eval", size: 50000, max_dd: 2000, dd_type: "eod", dd_locks: true, daily_loss: 1000, profit_target: 3000, platform_account: "", active: true });
  out.forEach((t, i) => { if (i % 2 === 0) t.account_id = acct.id; });
  await Store.saveMany(out);
  await Store.saveMindset(out.filter((_, i) => i % 5).map((t) => {
    const good = Math.random() < (S.tradePnl(t) > 0 ? 0.85 : 0.5), pick = (a) => a[Math.floor(Math.random() * a.length)];
    return { trade_id: t.id, answers: Mind.normalize({ plan: good ? "yes" : "no", broke: [pick(Mind.BREAKS).id], focus: pick(good ? [3, 4, 5] : [1, 2, 3]), confidence: pick(good ? [3, 4, 5] : [1, 2, 3, 4]) }) };
  }));
  const payDay = new Date(); payDay.setDate(payDay.getDate() - 6);
  await Store.savePayout(S.normalizePayout({ account_id: acct.id, date: payDay.toLocaleDateString("en-CA"), amount: 1500, note: "Demo payout" }));
  await reload();
  toast("Loaded 60 demo trades, a demo account and a demo payout.");
}

// ---------------------------------------------------------------- data loading
function fetchData() {
  return Promise.all([Store.listProfiles(), Store.listTrades(), Store.listAccounts(),
    Store.listPayouts().catch((e) => { console.warn("Payouts not loaded (run the latest schema.sql):", e.message); return []; }),
    // null hides the questions, so saving a trade can't wipe answers we failed to load.
    Store.listMindset().catch((e) => { console.warn("Mindset not loaded (run the latest schema.sql):", e.message); return null; }),
    Store.listNotes().catch((e) => { console.warn("Notebook not loaded (run the latest schema.sql):", e.message); return null; }),
    Store.listCheckins().catch((e) => { console.warn("Check-ins not loaded (run the latest schema.sql):", e.message); return null; }),
    Store.listReviews().catch((e) => { console.warn("Reviews not loaded (run the latest schema.sql):", e.message); return null; }),
    Store.listPlaybook().catch((e) => { console.warn("Playbook not loaded (run the latest schema.sql):", e.message); return null; }),
    Store.crewEffort().catch((e) => { console.warn("Crew points not loaded (run the latest schema.sql):", e.message); return null; })]);
}

// Start loading the journal while the start screen is still showing (and while
// the headlights flare), so it's ready the moment you go in. The result is used once, then thrown away.
let preloaded = null, preloadReady = false;
function preload() {
  if (!Store || !state.me || preloaded) return preloaded;
  preloadReady = false;
  const writes = Kept.writes();
  const mine = preloaded = (async () => {
    const list = fetchData();
    list.catch(() => {}); // someone off the invite list gets an error here, and never sees it
    const profile = await Store.ensureProfile();
    return { profile, data: profile ? await list : null, at: Date.now(), writes };
  })();
  mine.then(() => { if (preloaded === mine) preloadReady = true; }, () => { if (preloaded === mine) preloaded = null; });
  return preloaded;
}
// The preloaded journal, or a new download if that is old, failed, or missed something you saved since.
async function takePreload() {
  const pre = await preload()?.catch(() => null);
  preloaded = null; preloadReady = false;
  if (pre && Date.now() - pre.at < 5 * 60_000) return { profile: pre.profile, data: pre.writes === Kept.writes() ? pre.data : undefined };
  return { profile: await Store.ensureProfile() };
}

// What the database sent, in the shape the app uses.
function shape([profiles, trades, accounts, payouts, mindset, notes, checkins, reviews, playbook, effort]) {
  return {
    trades, accounts, payouts, effort,
    mind: mindset && new Map(mindset.map((m) => [m.trade_id, Mind.normalize(m)])),
    notes: notes && notes.map(Notes.normalize),
    playbook: playbook && playbook.map(Playbook.normalize),
    checkins: checkins && new Map(checkins.map((c) => [c.day, Ranks.normalizeCheckin(c)])),
    reviews: reviews && new Map(reviews.map(Reviews.normalize).map((r) => [Reviews.keyOf(r), r])),
    names: new Map(profiles.map((p) => [p.id, p.display_name])).set(state.me.id, state.profile.display_name),
    avatarPaths: new Map(profiles.filter((p) => p.avatar).map((p) => [p.id, p.avatar])),
  };
}
const JOURNAL = ["trades", "accounts", "payouts", "effort", "mind", "notes", "playbook", "checkins", "reviews", "names", "avatarPaths"];
const journalNow = () => Object.fromEntries(JOURNAL.map((k) => [k, state[k]]));
const asText = (journal) => JSON.stringify(journal, (_, v) => (v instanceof Map ? [...v] : v));
Kept.from(() => (state.me && state.profile && JOURNAL.every((k) => state[k])
  ? { id: state.me.id, data: { profile: state.profile, journal: journalNow(), faces: new Map([...state.faces].filter(([p]) => [...state.avatarPaths.values()].includes(p))) } } : null));

// quiet: draw only if something is different from what's on screen.
async function reload(data, { draw = true, quiet = false } = {}) {
  const visit = Kept.visit();
  // Saved something while this was downloading? The download may not have it, so get it again.
  for (let tries = 0; !data; tries++) {
    const writes = Kept.writes(), got = await fetchData();
    if (writes === Kept.writes() || tries === 3) data = got;
  }
  if (visit !== Kept.visit()) return; // signed out meanwhile
  const next = shape(data), same = quiet && asText(next) === asText(journalNow());
  Object.assign(state, next);
  if (state.viewing !== "all" && !state.names.has(state.viewing)) state.viewing = state.me.id;
  state.loadedAt = Date.now();
  Kept.saveSoon();
  if (draw && !same) renderAll();
  loadAvatars(); // pictures fill in a moment later, so they never hold up the journal
}

// Profile pictures are held as files, so they can be kept with the copy of the journal.
const faceUrls = new Map(); // stored path -> address of the file in memory
function holdFace(path, blob) {
  state.faces.set(path, blob);
  if (!faceUrls.has(path)) faceUrls.set(path, URL.createObjectURL(blob));
  return faceUrls.get(path);
}
async function loadAvatars() {
  const visit = Kept.visit();
  try {
    const need = [...new Set(state.avatarPaths.values())].filter((p) => !faceUrls.has(p));
    const urls = need.length ? await Store.avatarUrls(need) : {};
    if (Store.mode === "cloud") {
      await Promise.all(need.filter((p) => urls[p]).map(async (p) => {
        const res = await fetch(urls[p]).catch(() => null); // if it fails, the link itself still works as a picture
        const blob = res?.ok && await res.blob().catch(() => null);
        if (blob && visit === Kept.visit()) holdFace(p, blob);
      }));
    }
    if (visit !== Kept.visit()) return;
    const at = (p) => faceUrls.get(p) || urls[p];
    const next = new Map([...state.avatarPaths].filter(([, p]) => at(p)).map(([id, p]) => [id, at(p)]));
    const same = next.size === state.avatars.size && [...next].every(([id, u]) => state.avatars.get(id) === u);
    state.avatars = next;
    if (!same) { renderAll(); Kept.saveSoon(); }
  } catch (e) { console.warn("Profile pictures not loaded:", e.message); }
}

// Signing out takes the copy of the journal off this device.
function forgetJournal() {
  state.profile = null; // so nothing still finishing can make a new copy
  state.faces.clear(); state.avatars = new Map();
  for (const u of faceUrls.values()) URL.revokeObjectURL(u);
  faceUrls.clear();
  preloaded = null; preloadReady = false;
  return Kept.clear();
}

// Square, 256 px, JPEG: a few KB, sharp on any screen at avatar size.
async function squareImage(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Use a PNG, JPG or WebP image.");
  if (file.size > 20_000_000) throw new Error("That image is over 20 MB.");
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height), out = 256;
  const c = document.createElement("canvas");
  c.width = c.height = out;
  c.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  return await new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
}

function renderAvatarSetting() {
  const has = state.avatars.has(state.me.id);
  $("#avatarPreview").replaceWith(Object.assign(avatarEl(state.me.id, "avatar-lg"), { id: "avatarPreview" }));
  $("#avatarRemove").classList.toggle("hidden", !has);
  $("#avatarPickLabel").textContent = has ? "Change picture" : "Add a picture";
}

async function pickAvatar(file) {
  if (!file) return;
  const btn = $("#avatarPick");
  try {
    btn.classList.add("busy");
    const blob = await squareImage(file);
    const path = await Store.setAvatar(blob);
    state.avatarPaths.set(state.me.id, path);
    state.avatars.set(state.me.id, Store.mode === "solo" ? path : holdFace(path, blob));
    renderAll(); renderAvatarSetting();
    FX.pulse(btn, "ok");
    toast("Profile picture updated.", "ok");
  } catch (err) {
    FX.pulse(btn, "bad");
    toast("Couldn't update your picture: " + err.message, "bad");
  } finally { btn.classList.remove("busy"); }
}

// ---------------------------------------------------------------- landing / auth
// A refresh puts you back on the page you were on. Opening the journal fresh always shows the start screen.
const INSIDE_KEY = "wdt-inside"; // kept by this tab only, so a new tab or window starts at the start screen
const setInside = (on) => { try { if (on) sessionStorage.setItem(INSIDE_KEY, "1"); else sessionStorage.removeItem(INSIDE_KEY); } catch { /* storage disabled: a refresh shows the start screen */ } };
function refreshedInside() {
  try { return sessionStorage.getItem(INSIDE_KEY) === "1" && performance.getEntriesByType("navigation")[0]?.type === "reload"; } catch { return false; }
}
function pageInAddress() {
  const page = location.hash.slice(1);
  return document.getElementById(`${page}-page`) ? page : "home";
}

function showIntro(which) {
  setInside(false);
  $("#app").classList.add("hidden");
  $("#intro").classList.remove("hidden");
  ["#loginForm", "#soloStart", "#notMember", "#configError"].forEach((s) => $(s).classList.add("hidden"));
  if (which) $(which).classList.remove("hidden");
  $("#intro").classList.remove("opening");
  $("#intro").classList.toggle("signin", which !== "#soloStart");
  document.body.dataset.theme = "dark"; // the start screen is always dark; your theme comes back when you go in
  document.body.classList.add("at-intro");
  if (state.me) {
    loadSettings(); // your own pick of car, before the picture loads
    CarPics.first.then(renderCar); // Home's car next, while the start screen is up
  }
  window.StartScene?.start(Cars.forDate(state.settings, new Date()).id);
  if (which === "#soloStart") {
    // Signed in: the butler greets you by name as soon as we know it.
    preload()?.then(({ profile }) => {
      if (!profile) return;
      loadSettings();
      $("#introLine").textContent = Voice.line(Voice.partOfDay(new Date().getHours()), Voice.names(profile.display_name, state.settings.alsoCallMe), butlerTurn);
    }).catch(() => {});
  }
  document.body.classList.remove("booting");
}

// After a refresh the page is simply back: nothing fades in. Only the numbers count up (tally.js).
const calm = () => document.body.classList.contains("calm");

const SCROLL_KEY = "wdt-scroll"; // how far down the page you were, so a refresh leaves you there
addEventListener("pagehide", () => { try { sessionStorage.setItem(SCROLL_KEY, String(Math.round(scrollY))); } catch { /* storage disabled */ } });
function countUpAgain() {
  let top = 0;
  try { top = Number(sessionStorage.getItem(SCROLL_KEY)) || 0; } catch { /* storage disabled */ }
  popNumbers(); // remembers the real numbers first, so none of them pops afterwards
  window.scrollTo({ top, behavior: "instant" });
  Tally.start(popNumbers);
}

async function enterApp({ refreshed = false } = {}) {
  // What's on this device shows first, and the download that is already under way brings it up to date.
  preload();
  const kept = preloadReady ? null : await Kept.load(state.me.id);
  window.StartScene?.stop();
  document.body.classList.remove("at-intro");
  document.body.classList.toggle("calm", refreshed);
  if (!refreshed) {
    document.body.classList.add("arriving");
    setTimeout(() => document.body.classList.remove("arriving"), 900);
  }
  document.body.dataset.theme = state.settings.theme;
  $("#intro").classList.add("hidden");
  $("#app").classList.remove("hidden");
  document.body.classList.remove("booting");
  setInside(true);
  // Your page is up while the trades load, not Home first.
  const page = pageInAddress();
  $$(".page").forEach((p) => p.classList.toggle("active", p.id === `${page}-page`));
  document.body.dataset.page = page;
  lightTab(page, { animate: false });
  lightSwitches(page);
  renderPageCar(page);
  if (!kept) showSkeletons();
  const show = () => {
    loadSettings();
    document.body.dataset.theme = state.settings.theme;
    if (calm()) document.body.classList.remove("loading"); else handoff();
    renderFrame();
    showPage(pageInAddress());
    if (refreshed) countUpAgain();
    noticeRankUp();
    if (state.settings.sounds) (window.requestIdleCallback || setTimeout)(() => state.me && Sounds.warm(state.me.id));
  };
  try {
    if (kept) {
      state.profile = kept.profile;
      Object.assign(state, kept.journal);
      for (const [path, blob] of kept.faces) holdFace(path, blob);
      state.avatars = new Map([...state.avatarPaths].filter(([, p]) => faceUrls.has(p)).map(([id, p]) => [id, faceUrls.get(p)]));
      state.viewing = state.me.id;
      show();
      return catchUp();
    }
    const { profile, data } = await takePreload();
    state.profile = profile;
    if (!profile) return showIntro("#notMember");
    state.viewing = state.me.id;
    await reload(data, { draw: false });
    show();
  } catch (e) {
    if (kept) { // the copy didn't fit: start over without it
      console.warn("Copy of the journal not used:", e.message);
      await forgetJournal();
      return enterApp({ refreshed });
    }
    // Don't leave a half-loaded app on screen: without a profile, nothing in it works.
    console.error(e);
    document.body.classList.remove("loading");
    state.profile = null;
    $("#configError").textContent = "Couldn't load the journal: " + e.message + ". Refresh to try again; if it keeps happening, the database setup (supabase/schema.sql) needs to be run again.";
    showIntro("#configError");
  } finally {
    if (!kept) setTimeout(() => document.body.classList.remove("calm"), 300); // once the page has been drawn
  }
}

// The journal is up from the copy on this device. Now make it match the database.
async function catchUp() {
  const visit = Kept.visit();
  try {
    const { profile, data } = await takePreload();
    if (visit !== Kept.visit()) return;
    if (!profile) { // taken off the invite list since
      await forgetJournal();
      return showIntro("#notMember");
    }
    state.profile = profile;
    await reload(data, { quiet: true });
  } catch (e) {
    if (visit !== Kept.visit()) return;
    console.warn("Journal not updated:", e.message);
    toast("Couldn't reach the journal, so this is how it looked last time.", "bad");
  } finally {
    setTimeout(() => document.body.classList.remove("calm"), 300);
  }
}

// ---------------------------------------------------------------- wire up
function wire() {
  ui.nav = FX.pills($("#nav"), (page) => showPage(page));
  // More isn't a page, so its tap stops here and never reaches the pills.
  $("#trayBtn").addEventListener("click", (e) => { e.stopPropagation(); openTray($("#tray").inert); });
  for (const size of ["(max-width: 860px)", "(min-width: 1280px)"]) matchMedia(size).addEventListener("change", () => { FX.closeMenu(); openTray(false); lightTab(document.body.dataset.page, { animate: false }); });
  $("#trayShade").addEventListener("click", () => openTray(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#tray").inert) { openTray(false); $("#trayBtn").focus(); } });
  $("#tray").addEventListener("click", (e) => {
    const go = e.target.closest("button")?.dataset.go;
    if (!go) return;
    if (go === "checkin") { openTray(false); openCheckin($("#trayBtn")); } else showPage(go);
  });
  NewsPage.init({ el, icon, tz: myTz, toast, openPage: () => showPage("news"), isOpen: () => $("#news-page").classList.contains("active") });
  ui.periodPills = FX.pills($("#periodPills"), (p) => { state.period = p; renderHero(); renderSessionClock(); renderAccountStrip(); renderShareCard(); popNumbers(); });
  ui.accountSwitch = FX.pills($("#accountSwitch"), (page) => showPage(page));
  ui.statTabs = FX.pills($("#statTabs"), () => renderAnalytics());
  $("#allTrades").addEventListener("click", () => showPage("journal"));
  $("#moreFieldsBtn").addEventListener("click", () => showMoreFields($("#moreFields").hidden));
  ui.journalViews = FX.pills($("#journalViews"), showJournalView);
  $("#moreDays").addEventListener("click", () => { daysShown += DAYS_AT_ONCE; renderJournal(); });
  let sizing;
  addEventListener("resize", () => { cancelAnimationFrame(sizing); sizing = requestAnimationFrame(() => { if (state.me && document.body.dataset.page === "home") renderHeroCurve(S.tradesInRange(statsTrades(), S.periodRange(state.period, new Date()))); }); });
  ui.crewPills = FX.pills($("#crewPeriodPills"), (p) => { state.crewPeriod = p; renderCrew(); });
  ui.symbolPills = FX.pills($("#symbolPills"), (v) => { setForm("symbol", v); clearTypoCheck(); suggestFees(); updatePreview(); });
  ui.kindPills = $$("[data-kind-pills]").map((g) => FX.pills(g, pickKind));
  $("#kindSelect").addEventListener("change", (e) => pickKind(e.target.value));
  $("#viewSelect").addEventListener("change", (e) => ui.journalViews.set(e.target.value));
  ui.kindFormPills = FX.pills($("#kindFormPills"), switchKind);
  ui.pairPills = FX.pills($("#pairPills"), (v) => { setForm("symbol", v); clearTypoCheck(); suggestFees(); updatePreview(); });
  ui.tickerPills = FX.pills($("#tickerPills"), (v) => {
    const other = v === "other";
    $("#tickerInput").classList.toggle("hidden", !other);
    setForm("symbol", other ? $("#tickerInput").value.trim().toUpperCase() : v);
    if (other) $("#tickerInput").focus();
    clearTypoCheck(); updatePreview();
  });
  $("#tickerInput").addEventListener("input", (e) => setForm("symbol", e.target.value.trim().toUpperCase())); // the form's own listener does the rest
  ui.optTypePills = FX.pills($("#optTypePills"), (v) => { setForm("opt_type", v); clearTypoCheck(); updatePreview(); });
  $("#worthless").addEventListener("input", (e) => setForm("exit", e.target.checked ? "0" : ""));
  const sideTap = (v) => { setSide(v); nameLevels(); clearTypoCheck(); updatePreview(); };
  ui.sidePills = FX.pills($("#sidePills"), sideTap);
  ui.optSidePills = FX.pills($("#optSidePills"), sideTap);
  ui.resultPills = FX.pills($("#resultPills"), onResultPick);
  ui.sessionPills = FX.pills($("#sessionPills"), (v) => { state.sessionTouched = true; setForm("session", v); autoSession(); saveDraft(); });
  for (const k of RATINGS) ui[k + "Pills"] = mindPills(k);
  ui.modePills = $$("[data-mode-pills]").map((g) => FX.pills(g, (mode) => {
    if (mode === "payout") openPayout(null);
    else if (state.tradeFormNew) { state.editingPayout = null; setMode("trade"); }
    else openForm(null);
  }));
  wireNotebook();
  wirePlaybook();
  wireQuickLog();
  wirePayday();
  PayoutsPage.init();
  wireAccounts();
  FX.tilt($("#shareCard"));

  // Landing
  $("#startBtn").addEventListener("click", () => (window.StartScene ? window.StartScene.open() : enterApp()));
  // Tapping the car drives you into the journal (only when the journal can open).
  window.StartScene?.onOpen(() => {
    if ($("#soloStart").classList.contains("hidden")) {
      const f = $("#loginForm");
      if (!f.classList.contains("hidden")) { FX.pulse(f, "bad"); f.elements.email.focus(); toast("Sign in first, then you can go in."); }
      return false;
    }
    preload();
    return true;
  }, () => enterApp());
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
  $("#notMemberOut").addEventListener("click", async () => { await forgetJournal(); await Store.signOut(); showIntro("#loginForm"); });

  // On a phone the greeting sits in the top bar, beside your picture.
  const phone = matchMedia("(max-width: 860px)");
  const placeButler = () => (phone.matches ? $("#viewingBtn").after($("#butler")) : $("#pageTop").append($("#butler")));
  phone.addEventListener("change", placeButler);
  placeButler();
  // The strip behind the phone's clock follows the theme.
  new MutationObserver(() => { $('meta[name="theme-color"]').content = document.body.dataset.theme === "light" ? "#d4cdc4" : "#000000"; }).observe(document.body, { attributeFilter: ["data-theme"] });

  // Top bar
  FX.press($("#plusBtn"), (btn) => openForm(null, btn), openQuickLog);
  $("#addTradeBtn").addEventListener("click", (e) => openForm(null, e.currentTarget));
  $("#viewingBtn").addEventListener("click", (e) => {
    const ids = [state.me.id, ...[...state.names.keys()].filter((id) => id !== state.me.id).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))];
    const people = state.names.size < 2 ? [] : [...ids.map((id) => el("button", { role: "menuitem", class: id === state.viewing ? "current" : "", onclick: () => { FX.closeMenu(); setViewing(id); } },
        avatarEl(id), id === state.me.id ? `${nameOf(id)} (you)` : nameOf(id))),
      el("button", { role: "menuitem", class: state.viewing === "all" ? "current" : "", onclick: () => { FX.closeMenu(); setViewing("all"); } },
        el("span", { class: "avatar" }, icon("crew")), "Everyone")];
    $("#viewingMenu").replaceChildren(...people,
      el("button", { role: "menuitem", class: `${people.length ? "apart" : ""} ${document.body.dataset.page === "settings" ? "current" : ""}`.trim(), onclick: () => { FX.closeMenu(); showPage("settings"); } }, icon("settings"), "Settings"));
    FX.menu($("#viewingMenu"), e.currentTarget);
  });
  $("#moreBtn").addEventListener("click", (e) => FX.menu($("#moreMenu"), e.currentTarget));
  $("#moreMenu").addEventListener("click", async (e) => {
    const action = e.target.closest("button")?.dataset.action;
    if (!action) return;
    FX.closeMenu();
    if (action === "quick") openQuickLog($("#moreBtn"));
    if (action === "export") exportCsv();
    if (action === "report") openReport($("#moreBtn"));
    if (action === "import") openImport($("#moreBtn"));
    if (action === "checkin") openCheckin($("#moreBtn"));
    if (action === "payout") { state.editing = null; openPayout(null, $("#moreBtn")); }
    if (action === "theme") toggleTheme(e.target.closest("button"), e);
    if (action === "signout") { clearDraft(); clearNoteDrafts(); clearReviewDraft(); await forgetJournal(); await Store.signOut(); state.trades = []; state.notes = state.reviews = state.playbook = null; showIntro("#loginForm"); }
  });

  // Share card
  ui.cardStage = CardStage.start({ settings: () => state.settings, saveSettings, car: () => Cars.forDate(state.settings, new Date()), still: () => FX.reduced() || calm(), counting: () => Tally.active(), toast });
  $("#hideAmounts").addEventListener("change", (e) => { state.settings.hideAmounts = e.target.checked; saveSettings(); renderHero(); renderShareCard(); });
  const doExport = async (share, btn) => {
    try {
      const m = ShareCard.model({ trades: statsTrades(), payouts: viewPayouts(), period: state.period, name: viewName(), hideAmounts: state.settings.hideAmounts, avatar: state.viewing === "all" ? null : state.avatars.get(state.viewing) });
      const res = await ShareCard.exportCard(m, { share, scene: CardStage.scene() });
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
    const f = form.elements, name = e.target.name;
    $("#tradeModal").dataset.dirty = "1";
    $("#formError").textContent = "";
    clearTypoCheck();
    if (name === "exit") { state.exitAuto = false; $("#worthless").checked = formKind() === "options" && f.exit.value !== "" && Number(f.exit.value) === 0; }
    // Picked Win / Loss / B/E before typing the levels? Fill the exit as they come in.
    if (state.exitAuto && name === { win: "target", loss: "stop", be: "entry" }[state.resultPick]) setForm("exit", f[name].value);
    if (e.target.name === "fees") state.feesTouched = true;
    if (e.target.name === "qty") suggestFees();
    if (e.target.name === "entry_time" || e.target.name === "date") autoSession();
    updatePreview();
  });
  $("#payoutForm").addEventListener("submit", submitPayout);
  $("#payoutForm").addEventListener("input", () => { $("#tradeModal").dataset.dirty = "1"; updatePayoutPreview(); });
  $("#accountForm").addEventListener("input", () => { $("#accountModal").dataset.dirty = "1"; });
  $("#draftClear").addEventListener("click", () => { clearDraft(); openForm(null); });
  FX.hold($("#deletePayout"), deletePayout);
  form.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => {
    const q = form.elements.qty, now = Number(q.value) || 0, by = Number(b.dataset.step);
    // Lots go by 0.1, and by 0.01 for the smallest sizes.
    if (formKind() === "forex") q.value = Math.max(0.01, now + by * (now < 0.1 || (now === 0.1 && by < 0) ? 0.01 : 0.1)).toFixed(2);
    else q.value = Math.max(1, now + by);
    suggestFees();
    updatePreview();
  }));
  $("#shotInput").addEventListener("change", (e) => { pickShot(e.target.files[0]); e.target.value = ""; });
  $("#shotRemove").addEventListener("click", () => { $("#shotLink").value = ""; pickLink(); $("#tradeModal").dataset.dirty = "1"; saveDraft(); });
  $("#shotLink").addEventListener("input", (e) => { e.stopPropagation(); pickLink(); $("#formError").textContent = ""; $("#tradeModal").dataset.dirty = "1"; clearTypoCheck(); saveDraft(); });
  $("#shotPreview").addEventListener("error", () => {
    if (!ShotLink.clean($("#shotLink").value)) return;
    $("#shotPreview").classList.add("hidden");
    $("#shotHint").classList.remove("hidden");
    linkNote("The picture couldn't load, so check the link. You can still save it.", true);
  });
  const dz = $("#dropZone");
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("over"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("over"));
  dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("over"); pickShot(e.dataTransfer.files[0]); });
  document.addEventListener("paste", (e) => {
    if (!$("#tradeModal").open || $("#tradeModal").dataset.mode !== "trade") return;
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
    if (file) { e.preventDefault(); return pickShot(file); }
    // A link pasted anywhere but a text box goes in the picture box.
    const text = e.clipboardData?.getData("text/plain")?.trim() || "";
    if (!e.target.closest?.("input, textarea") && /^https?:\/\//i.test(text) && ShotLink.clean(text)) {
      e.preventDefault();
      $("#shotLink").value = text;
      $("#shotLink").dispatchEvent(new Event("input"));
    }
  });

  // Sheets: close buttons and tapping the backdrop
  ["#tradeModal", "#detailModal", "#accountModal", "#importModal", "#reportModal"].forEach((sel) => {
    const d = $(sel);
    d.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) {
        if (e.target.closest("[data-discard]") && !state.editing) clearDraft();
        return d.close();
      }
      if (e.target !== d) return;
      // Tapping outside closes a sheet, unless you've typed something in it.
      if (d.dataset.dirty) FX.pulse(d.querySelector("form:not(.hidden) .btn.primary"), "bad");
      else d.close();
    });
  });

  // Journal
  ["#groupCopies", "#searchInput", "#accountFilter", "#sessionFilter", "#symbolFilter", "#sideFilter", "#resultFilter", "#fromFilter", "#toFilter"].forEach((s) => $(s).addEventListener("input", renderJournal));
  openSearch(false);
  $("#searchToggle").addEventListener("click", () => openSearch(!$(".journal-bar").classList.contains("searching")));
  $("#searchInput").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); }); // puts the keyboard away
  $("#filterToggle").addEventListener("click", () => openFilters($("#filterPanel").hidden));
  $("#filterDone").addEventListener("click", () => { openFilters(false); $("#filterToggle").focus({ preventScroll: true }); });
  $("#filterClear").addEventListener("click", () => { JOURNAL_FILTERS.forEach((x) => { $(x).value = ""; }); renderJournal(); $("#filterDone").focus({ preventScroll: true }); });
  document.addEventListener("pointerdown", (e) => { if (!$("#filterPanel").hidden && !e.target.closest("#filterPanel, #filterToggle")) openFilters(false); });
  $("#filterPanel").addEventListener("keydown", (e) => { if (e.key === "Escape") { openFilters(false); $("#filterToggle").focus({ preventScroll: true }); } });
  $("#sortSelect").addEventListener("change", (e) => {
    const [key, dir] = e.target.value.split(":");
    state.sort = { key, dir: Number(dir) };
    renderJournal();
  });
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
      state.settings.alsoCallMe = $("#alsoCallMe").value.trim();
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
  $("#openReport").addEventListener("click", (e) => openReport(e.currentTarget));
  $("#reportYear").addEventListener("change", renderReport);
  $("#saveReport").addEventListener("click", (e) => saveReport(e.currentTarget));
  $("#shareReport").addEventListener("click", (e) => shareReport(e.currentTarget));
  $("#openImport").addEventListener("click", (e) => openImport(e.currentTarget));
  $("#importFile").addEventListener("change", (e) => { readImport(e.target.files[0]); e.target.value = ""; });
  const idrop = $("#importDrop");
  idrop.addEventListener("dragover", (e) => { e.preventDefault(); idrop.classList.add("over"); });
  idrop.addEventListener("dragleave", () => idrop.classList.remove("over"));
  idrop.addEventListener("drop", (e) => { e.preventDefault(); idrop.classList.remove("over"); readImport(e.dataTransfer.files[0]); });
  $("#accountForm").addEventListener("submit", submitAccount);
  $("#accountOdds").addEventListener("click", () => {
    saveOdds({ pick: $("#accountForm").dataset.id });
    $("#accountModal").close();
    showPage("odds");
  });
  $("#oddsForm").addEventListener("submit", (e) => e.preventDefault());
  $("#oddsForm").addEventListener("input", onOddsInput);
  // Firm presets, grouped by firm.
  $("#presetSelect").append(...Presets.firms().map((firm) => el("optgroup", { label: firm },
    ...Presets.PRESETS.filter((p) => p.firm === firm).map((p) => el("option", { value: p.id }, p.label)))));
  $("#presetSelect").addEventListener("change", (e) => {
    const p = Presets.byId(e.target.value);
    $("#presetNote").classList.toggle("hidden", !p);
    if (!p) return;
    const f = $("#accountForm").elements;
    for (const k of ["firm", "kind", "size", "max_dd", "dd_type", "daily_loss", "profit_target", "lock_buffer"]) f[k].value = p[k] ?? "";
    f.dd_locks.checked = p.dd_locks;
    const firmWord = p.firm.split(" ")[0];
    if (!f.name.value.trim()) f.name.value = (p.label.startsWith(firmWord) ? p.label : `${firmWord} ${p.label}`).slice(0, 40);
  });
  FX.hold($("#deleteAccount"), async () => {
    const a = accountById($("#accountForm").dataset.id);
    if (!a) return;
    if (await deleteAccount(a)) setTimeout(() => $("#accountModal").close(), 380);
  });
  $("#loadDemo").addEventListener("click", () => loadDemo().catch((err) => toast(err.message, "bad")));
  FX.hold($("#clearAll"), async () => {
    try { await Store.deleteAllMine(); await reload(); toast("All your trades and check-ins were deleted."); }
    catch (err) { toast("Couldn't delete: " + err.message, "bad"); }
  });
  $("#themeToggle").addEventListener("click", (e) => toggleTheme(e.currentTarget, e));
  $("#avatarInput").addEventListener("change", (e) => { pickAvatar(e.target.files[0]); e.target.value = ""; });
  $("#avatarRemove").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    try {
      await Store.removeAvatar();
      state.avatarPaths.delete(state.me.id); state.avatars.delete(state.me.id);
      renderAll(); renderAvatarSetting();
      toast("Profile picture removed.");
    } catch (err) { FX.pulse(btn, "bad"); toast("Couldn't remove it: " + err.message, "bad"); }
  });
  $("#timeZone").addEventListener("change", (e) => { state.settings.timeZone = e.target.value === browserTz() ? "" : e.target.value; saveSettings(); renderAll(); toast("Time zone saved."); });
  $("#soundsOn").addEventListener("change", (e) => { state.settings.sounds = e.target.checked; saveSettings(); if (!e.target.checked) Sounds.stop(); });
  // iPhones don't count the start of a press as a tap, so sound is switched on by any earlier tap.
  document.addEventListener("click", () => { if (state.settings.sounds) Sounds.unlock(); }, true);
  FX.onHold = (step, ms, progress) => {
    if (step === "cancel") Sounds.holdCancel();
    else if (!state.settings.sounds) return;
    else if (step === "start") Sounds.holdStart(ms, progress);
    else Sounds.holdPop();
  };
  $("#carAlways").addEventListener("change", (e) => { state.settings.carAlways = e.target.value; saveSettings(); renderCar(); renderCarSettings(); toast("Car saved."); });
  $("#replayIntro").addEventListener("click", () => showIntro("#soloStart"));

  // The top controls get a backing once the page scrolls under them.
  const scene = $("#stageScene"), total = $(".hero-total");
  const onScroll = () => {
    document.body.classList.toggle("scrolled", scrollY > 8);
    // The car dims as the accounts slide over it, so they stay easy to read.
    if (!scene.offsetHeight) return;
    const shown = 1 - 0.8 * Math.min(1, Math.max(0, (scrollY - 40) / (scene.offsetHeight * 0.55)));
    scene.style.opacity = shown;
    // Once the picture is dim, light text reads fine everywhere on it.
    const bright = shown > 0.6;
    total.classList.toggle("inked", bright);
    if (bright) placeInk();
  };
  new ResizeObserver(onScroll).observe(total);
  addEventListener("scroll", onScroll, { passive: true });

  // Pick up friends' new trades when you come back to the tab.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.profile && Date.now() - state.loadedAt > 60_000) reload().catch(() => {});
  });
}

// The new look spreads out from where you tapped (or from the button, when it was pressed with the keyboard).
function toggleTheme(button, { detail, clientX, clientY }) {
  const box = button.getBoundingClientRect();
  const spot = detail ? { x: clientX, y: clientY } : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  Spread.from(spot, async () => {
    state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
    saveSettings();
    const page = document.body.dataset.page, wasCalm = calm();
    document.body.classList.add("calm"); // only the colours change: nothing counts up or draws itself again
    renderAll();
    renderPageCar(page);
    if (!wasCalm) document.body.classList.remove("calm");
    await themePictures(page);
  });
}

// The new look's pictures, ready to draw. A slow connection doesn't hold the switch up for long.
function themePictures(page) {
  const ready = [];
  if (state.settings.theme === "light") ready.push(CarPics.get(CarPics.placePic(page)).decode());
  if (page === "home") ready.push(carShown);
  if (PAGE_CARS[page]) ready.push($("#pageCar").decode().then(() => $("#pageCar").classList.add("in")));
  return Promise.race([Promise.allSettled(ready), new Promise((done) => setTimeout(done, 500))]);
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
  $("#modeBadge").textContent = $("#modeNote").textContent = Store.mode === "cloud" ? "Shared journal" : "Solo mode · saved in this browser";
  try {
    state.me = await Store.init();
  } catch (e) {
    $("#configError").textContent = "Couldn't reach Supabase: " + e.message;
    return showIntro("#configError");
  }
  if (Store.mode === "cloud") {
    Store.onAuth((event) => { if (event === "SIGNED_OUT") { forgetJournal(); showIntro("#loginForm"); } });
    if (!state.me) return showIntro("#loginForm");
  }
  if (refreshedInside()) return enterApp({ refreshed: true });
  showIntro("#soloStart"); // opened fresh: always the start screen
}

document.addEventListener("DOMContentLoaded", init);
