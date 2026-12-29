// The Crew page's ranks, and the check-in before trading. Loads after app.js and uses its helpers.
// The maths is in ranks.js.
"use strict";

const plus = (n) => `+${n}`;
const points = (n) => NF.price.format(n);
const checkinDay = () => Ranks.dayOf(today());
const dayName = (day) => new Date(day + "T12:00").toLocaleDateString("en-US", { weekday: "long" });

// ---------------------------------------------------------------- scores
// Mine comes from what's on this device, so it moves the moment I save something.
function scoreOf(id) {
  const trades = state.trades.filter((t) => t.user_id === id), me = id === state.me.id;
  const answered = me && state.mind
    ? [...state.mind].filter(([, m]) => m.plan).map(([trade]) => trade)
    : state.effort?.answered || [];
  const checkins = me && state.checkins
    ? [...state.checkins.values()].map((c) => ({ day: c.day, at: c.created_at }))
    : (state.effort?.checkins || []).filter((c) => c.user_id === id);
  const has = Mind.lookup(new Map(answered.map((trade) => [trade, true])), trades);
  return Ranks.score(S.collapseCopies(trades), { checkins, answered: (t) => Boolean(has(t)) }, today());
}

// A toast and confetti the first time a new rank shows on this device.
function noticeRankUp() {
  if (!state.checkins || !state.effort) return; // without them the score is short, so don't trust it
  const { level, rank } = scoreOf(state.me.id), seen = state.settings.seenRank;
  if (seen === level) return;
  state.settings.seenRank = level;
  saveSettings();
  // After the "Logged NQ long" toast has had its turn.
  if (seen !== undefined && level > seen) setTimeout(() => { toast(`New rank: ${rank}.`, "ok"); FX.confetti($("#toast")); }, 3400);
}

// ---------------------------------------------------------------- Crew page
function renderRanks() {
  const people = [...state.names.keys()].map((id) => ({ id, s: scoreOf(id) }))
    .sort((a, b) => b.s.points - a.s.points || b.s.week - a.s.week || nameOf(a.id).localeCompare(nameOf(b.id)));
  const s = people.find((p) => p.id === state.me.id).s;
  const box = $("#rankPanels"), open = box.querySelector("details")?.open;
  box.replaceChildren(
    el("div", { class: "rank-grid" }, myRank(s), todayPanel(s)),
    rankPath(s),
    people.length > 1 ? el("div", { class: "panel glass" }, el("h3", {}, "Ranks"), el("div", { class: "rank-list" }, ...people.map(rankRow))) : "",
    pointsHelp(open));
}

function myRank(s) {
  const toBonus = s.streak % 5;
  return el("div", { class: "panel glass rank-me" },
    el("h3", {}, "Your rank"),
    el("div", { class: "rank-name" }, el("b", {}, s.rank), el("span", { class: "muted" }, `${s.level + 1} of ${Ranks.RANKS.length}`)),
    el("span", { class: "meter target", role: "img", "aria-label": s.next ? `${Math.round(s.progress)}% of the way to ${s.next.name}` : "Top rank" }, el("i", { style: `width:${Math.max(2, s.progress)}%` })),
    el("p", { class: "rank-next" }, el("span", {}, s.next ? `${points(s.toNext)} to ${s.next.name}` : "Nowhere left to climb"), el("b", {}, `${points(s.points)} points`)),
    el("div", { class: "rank-stats" },
      el("div", {}, el("small", {}, "This week"), el("b", {}, points(s.week))),
      el("div", {}, el("small", {}, "Streak"), el("b", {}, plural(s.streak, "day")),
        el("span", { class: "rank-pips", "aria-hidden": "true" }, ...[1, 2, 3, 4, 5].map((n) => el("i", { class: n <= toBonus || (s.streak && !toBonus) ? "on" : "" })))),
      el("div", {}, el("small", {}, "Best streak"), el("b", {}, plural(s.best, "day")))),
    el("p", { class: "muted small" }, "Profit earns nothing here, and neither does taking more trades."));
}

function todayPanel(s) {
  const shut = Ranks.marketShut(), ch = Ranks.challengeFor(s.day), got = s.today.got;
  const c = state.checkins?.get(s.day);
  const traded = state.trades.some((t) => isMine(t) && Ranks.dayOf(t.date) === s.day);
  const lines = ["checkin", "logged", "stop", "respected", "honest", "review"].filter((id) => id !== "checkin" || state.checkins).map((id) => Ranks.EARN.find((e) => e.id === id));
  const when = shut ? dayName(s.day) : "Today";
  return el("div", { class: "panel glass" },
    el("div", { class: "panel-head" }, el("h3", {}, when), el("span", { class: "muted small" }, shut ? "Markets are shut" : `${points(s.today.total)} points so far`)),
    el("div", { class: `challenge ${got.challenge ? "done" : ""}` },
      el("div", {}, el("small", {}, "Challenge"), el("b", {}, ch.name), el("span", {}, ch.what)),
      got.challenge ? icon("check") : el("span", { class: "pts" }, plus(Ranks.EARN.find((e) => e.id === "challenge").points))),
    el("ul", { class: "earn" }, ...lines.map((e) => el("li", { class: got[e.id] ? "done" : "" },
      el("span", { class: "tick" }, got[e.id] ? icon("check") : null), el("span", {}, e.name, got[e.id] ? el("span", { class: "sr-only" }, " (done)") : null), el("span", { class: "pts" }, plus(e.points))))),
    state.checkins && !shut && !c && !traded ? el("button", { class: "btn primary", type: "button", onclick: (e) => openCheckin(e.currentTarget) }, "Check in") : null);
}

function rankRow({ id, s }, i) {
  return el("button", { class: `rank-row ${id === state.me.id ? "me" : ""}`, type: "button", onclick: () => { setViewing(id); showPage("home"); } },
    el("span", { class: "rank-pos" }, i + 1), avatarEl(id),
    el("span", { class: "rank-who" }, el("b", {}, nameOf(id)), el("small", { class: "muted" }, s.rank),
      el("span", { class: "path-pips", "aria-hidden": "true" }, ...Ranks.RANKS.map((_, n) => el("i", { class: n <= s.level ? "on" : "" })))),
    el("span", { class: "rank-streak" }, el("small", { class: "muted" }, "Streak"), plural(s.streak, "day")),
    el("span", { class: "rank-week" }, el("small", { class: "muted" }, "This week"), points(s.week)),
    el("span", { class: "rank-points" }, el("small", { class: "muted" }, "Points"), el("b", {}, points(s.points))));
}

// Every rank from first to last, always on show: the ones behind you, the one you're on, and what the rest cost.
function rankPath(s) {
  return el("div", { class: "panel glass" },
    el("div", { class: "panel-head" }, el("h3", {}, "Rank path"), el("span", { class: "muted small" }, s.next ? `${points(s.toNext)} points to ${s.next.name}` : "You made it to the top")),
    el("ol", { class: "rank-path" }, ...Ranks.RANKS.map((r, i) => el("li", { class: i === s.level ? "now" : i < s.level ? "done" : "", "aria-current": i === s.level ? "step" : null,
      style: `--fill:${i < s.level ? 100 : i === s.level ? Math.round(s.progress) : 0}%` },
      el("span", { class: "gem" }, i < s.level ? icon("check") : i + 1), el("b", {}, r.name), el("small", {}, points(r.at))))));
}

function pointsHelp(open) {
  return el("details", { class: "panel glass howto rank-how", open: open || false },
    el("summary", {}, "How points work"),
    el("ul", { class: "earn-how" }, ...Ranks.EARN.map((e) => el("li", {}, el("span", {}, el("b", {}, e.name), ` ${e.how}`), el("span", { class: "pts" }, plus(e.points))))),
    el("p", { class: "muted small" }, "Each line pays once a day, however many trades you take. One missed trading day a week doesn't break a streak."),
    el("p", { class: "muted small" }, "The crew sees your points. Your check-in answers and mindset answers stay private: the journal only shares that you answered."));
}

// ---------------------------------------------------------------- the readiness shape
// One corner per rating, clockwise from the top. It grows as you rate yourself, over a dashed outline of your usual.
// Drawn as a cut stone: a flat table in the middle, facets round it that catch the light differently, a bright rim.
const READY_CORNERS = Ranks.RATINGS.map((_, i) => { const a = (i / Ranks.RATINGS.length) * 2 * Math.PI; return [Math.sin(a), -Math.cos(a)]; });
const FACET_LIGHT = [0.16, 0.04, 0.1, 0.2, 0.34, 0.42]; // the light comes from the upper left
let readyCount = 0;
function readyShape(ratings, { labels = false, usual = null } = {}) {
  const NS = "http://www.w3.org/2000/svg", R = 50, id = `ready${++readyCount}`, N = READY_CORNERS.length;
  const make = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const corners = (at) => READY_CORNERS.map(([x, y], i) => [x * R * at[i], y * R * at[i]]);
  const points = (list) => list.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ");
  const reach = (list) => list.map((v) => (v ? v * 0.2 : 0.06)); // an unrated corner stays at the middle
  const fade = (name, stops, x2, y2) => make("linearGradient", { id: id + name, x1: 0, y1: 0, x2, y2 }, ...stops.map(([offset, cls]) => make("stop", { offset, class: cls })));
  const body = make("polygon", { class: "ready-body", fill: `url(#${id}body)` });
  const facets = READY_CORNERS.map((_, i) => make("polygon", { class: "ready-face", "fill-opacity": FACET_LIGHT[i] }));
  const table = make("polygon", { class: "ready-table" }), rim = make("polygon", { class: "ready-rim", stroke: `url(#${id}rim)` });
  const dots = labels ? READY_CORNERS.map(() => make("circle", { class: "ready-dot", r: 1.9 })) : [];
  const ring = (v) => make("polygon", { class: "ready-ring", points: points(corners(READY_CORNERS.map(() => v * 0.2))) });
  const svg = make("svg", { class: "ready-shape", viewBox: labels ? "-92 -76 184 152" : "-48 -54 96 108", "aria-hidden": "true" },
    make("defs", {}, fade("body", [[0, "g1"], [0.55, "g2"], [1, "g3"]], 0.6, 1), fade("rim", [[0, "r1"], [0.45, "r2"], [1, "r3"]], 1, 1)),
    ...(labels ? [1, 2, 3, 4, 5] : [5]).map(ring),
    ...(labels ? READY_CORNERS.map(([x, y]) => make("line", { class: "ready-ring", x1: 0, y1: 0, x2: x * R, y2: y * R })) : []),
    body, ...facets, table, rim,
    ...(usual ? [make("polygon", { class: "ready-usual", points: points(corners(reach(usual))) })] : []), ...dots);
  const names = labels ? Ranks.RATINGS.map((r, i) => {
    const [x, y] = READY_CORNERS[i], side = Math.abs(x) > 0.1, at = { x: side ? x * 71 : 0, y: side ? y * 60 : y > 0 ? 62 : -66, "text-anchor": "middle" };
    const value = make("tspan", { class: "v", x: at.x, dy: 10.5 });
    const text = make("text", at, make("tspan", {}, r.name), value);
    svg.append(text);
    return { text, value };
  }) : [];
  const name = (list) => {
    dots.forEach((n, i) => n.setAttribute("r", list[i] ? 1.9 : 0));
    const low = Math.min(...list.map((v) => v || 9));
    names.forEach(({ text, value }, i) => { value.textContent = list[i] || "–"; text.setAttribute("class", list[i] && list[i] === low && low < 4 ? "low" : ""); });
  };
  let now = reach(ratings), raf = 0;
  const paint = () => {
    const c = corners(now), inner = c.map(([x, y]) => [x * 0.52, y * 0.52]);
    for (const n of [body, rim]) n.setAttribute("points", points(c));
    table.setAttribute("points", points(inner));
    facets.forEach((n, i) => { const j = (i + 1) % N; n.setAttribute("points", points([c[i], c[j], inner[j], inner[i]])); });
    dots.forEach((n, i) => { n.setAttribute("cx", c[i][0].toFixed(2)); n.setAttribute("cy", c[i][1].toFixed(2)); });
  };
  svg.grow = (next) => {
    const from = now, to = reach(next), t0 = performance.now(), ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 420;
    name(next);
    cancelAnimationFrame(raf);
    const step = (t) => {
      const p = Math.min(1, Math.max(0, t - t0) / ms), e = 1 - (1 - p) ** 4;
      now = p < 1 ? from.map((v, i) => v + (to[i] - v) * e) : to;
      paint();
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  name(ratings);
  paint();
  return svg;
}
const readyNumbers = (c) => Ranks.RATINGS.map((r) => c[r.id]);
const READY_SAID = { Sharp: "Wait for your setup.", Okay: "Stick to the plan.", Rough: "Trade small, or sit out." };

// ---------------------------------------------------------------- Home: a nudge until you've checked in or traded, then your shape for the day
// The X hides the nudge, or the shape, for that day on this device. Each has its own, so checking in after closing the nudge still shows your shape.
const CHECKIN_CLOSED = "tradeJournal.checkinClosed.", NUDGE_CLOSED = "tradeJournal.nudgeClosed.";
const closedOn = (key) => { try { return localStorage.getItem(key + state.me.id); } catch { return null; } };
function checkinPill(kind, key, day, said, ...inside) {
  const row = el("div", { class: `checkin-row mini ${kind} glass` },
    el("button", { class: "checkin-open", type: "button", onclick: (e) => openCheckin(e.currentTarget) }, ...inside),
    el("button", { class: "row-x", type: "button", "aria-label": "Close for today", onclick: async () => {
      try { localStorage.setItem(key + state.me.id, day); } catch { /* it comes back on the next draw */ }
      toast(said);
      await FX.fold(row);
      row.remove();
    } }, icon("x")));
  return row;
}
function renderCheckinRow() {
  const box = $("#checkinRow"), day = checkinDay();
  ["#checkinMenu", "#checkinTile"].forEach((id) => $(id).classList.toggle("hidden", !state.checkins));
  const mine = state.checkins && viewingMe() && state.checkins.get(day);
  if (mine) return box.replaceChildren(closedOn(CHECKIN_CLOSED) === day ? "" : checkinPill("done", CHECKIN_CLOSED, day, "Closed for today. Tap Check in on the menu to see it again.",
    readyShape(readyNumbers(mine)),
    el("span", {}, el("b", {}, `${Ranks.band(mine)} today`), el("small", {}, [`${Ranks.ready(mine).toFixed(1)} of 5`, Ranks.weakest(mine) && `watch your ${Ranks.weakest(mine).name.toLowerCase()}`].filter(Boolean).join(", ")), planLine(mine))));
  const show = state.checkins && viewingMe() && closedOn(NUDGE_CLOSED) !== day && !Ranks.marketShut()
    && !state.trades.some((t) => isMine(t) && Ranks.dayOf(t.date) === day);
  box.replaceChildren(show ? checkinPill("nudge", NUDGE_CLOSED, day, "Closed for today. You can still tap Check in on the menu.",
    el("b", {}, "Before you trade"), el("span", { class: "checkin-go" }, "Check in")) : "");
}

// ---------------------------------------------------------------- the check-in sheet
let checkinDraft = null, checkinEditing = false;

function openCheckin(origin) {
  const day = checkinDay(), saved = state.checkins?.get(day);
  if (!state.checkins) return;
  if (Ranks.marketShut() && !saved) return toast("Markets are shut. Check-in opens Sunday, an hour before they do.");
  // Your checklist carries over from your last check-in, unticked.
  const last = [...state.checkins.values()].sort((a, b) => b.day.localeCompare(a.day))[0];
  const list = last ? last.checks.map((c) => c.text) : Ranks.DEFAULT_CHECKS;
  checkinDraft = saved ? structuredClone(saved) : Ranks.normalizeCheckin({ day, checks: list.map((text) => ({ text })) });
  checkinEditing = false;
  delete $("#checkinModal").dataset.dirty;
  drawCheckin(Boolean(saved));
  FX.openSheet($("#checkinModal"), origin);
  $("#checkinModal").scrollTop = 0;
}

function drawCheckin(saved) {
  const c = checkinDraft, modal = $("#checkinModal");
  const dirty = () => { modal.dataset.dirty = "1"; $("#checkinError").textContent = ""; };
  const usual = Ranks.usual(state.checkins, c.day);
  const shape = readyShape(readyNumbers(c), { labels: true, usual: usual && readyNumbers(usual) }), word = el("b", {}), score = el("span", { class: "ready-score" }), advice = el("small", {}), tip = el("div", { class: "ready-tip", role: "status" });
  const tell = () => {
    const left = Ranks.RATINGS.filter((r) => c[r.id] === null).length, weak = left ? null : Ranks.weakest(c);
    word.textContent = left ? "How are you today?" : Ranks.band(c);
    score.textContent = left ? "" : `${Ranks.ready(c).toFixed(1)} of 5${usual ? `, you're usually ${Ranks.ready(usual).toFixed(1)}` : ""}`;
    advice.textContent = left ? (left === Ranks.RATINGS.length ? "Rate all six and the shape shows where you're strong and where you're not." : `${left} more to go.`) : READY_SAID[Ranks.band(c)];
    tip.replaceChildren(...(weak ? [el("b", {}, `Watch your ${weak.name.toLowerCase()}`), el("span", {}, weak.low)] : []));
    tip.classList.toggle("hidden", !weak);
  };
  tell();
  const rating = (r) => {
    const group = el("div", { class: "pill-group", role: "group", "aria-label": r.name }, el("span", { class: "pill-glider", "aria-hidden": "true" }),
      ...[1, 2, 3, 4, 5].map((n) => el("button", { type: "button", class: `pill ${c[r.id] === n ? "active" : ""}`, dataset: { value: n } }, n)));
    const said = el("small", {});
    const say = () => { said.textContent = c[r.id] ? r.say[c[r.id] - 1] : "Not rated"; };
    say();
    FX.pills(group, (v) => { c[r.id] = Number(v); dirty(); say(); shape.grow(readyNumbers(c)); tell(); });
    return el("div", { class: "rate-row" }, el("span", {}, el("b", {}, r.name), said), group);
  };
  // Tapping a picked answer clears it: both of these are optional.
  const chips = (options, isOn, pick) => {
    const all = options.map((o) => el("button", { type: "button", class: "chip-s", onclick: () => { pick(o.id); dirty(); light(); } }, o.name));
    const light = () => all.forEach((b, i) => { const on = isOn(options[i].id); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    light();
    return el("div", { class: "pick-chips" }, ...all);
  };
  const extras = el("div", { class: "mind-fields" },
    el("div", { class: "field" }, el("span", { class: "field-label" }, "Hours of sleep"), chips(Ranks.SLEEP, (id) => c.sleep === id, (id) => { c.sleep = c.sleep === id ? null : id; })),
    el("div", { class: "field" }, el("span", { class: "field-label" }, "Anything pulling at you? ", el("small", { class: "muted" }, "Pick any")),
      chips(Ranks.PULLS, (id) => c.pulls.includes(id), (id) => { c.pulls = c.pulls.includes(id) ? c.pulls.filter((x) => x !== id) : [...c.pulls, id]; })));
  const del = saved ? el("button", { type: "button", class: "btn danger hold", dataset: { hold: "900" } }, el("span", { class: "hold-fill" }), el("span", { class: "hold-label" }, "Hold to delete")) : null;
  if (del) FX.hold(del, deleteCheckin);
  modal.replaceChildren(el("form", { class: "sheet-form", novalidate: true, onsubmit: submitCheckin },
    el("header", { class: "sheet-head" },
      el("div", {}, el("h3", {}, saved ? "Today's check-in" : "Before you trade"), el("p", { class: "muted small" }, "Only you see your answers. The crew sees that you checked in.")),
      el("button", { type: "button", class: "icon-btn", "data-close": "", "aria-label": "Close" }, icon("x"))),
    el("div", { class: "mind-fields" }, el("div", { class: "ready-top" }, shape, el("div", { role: "status" }, word, score, advice, usual ? el("span", { class: "ready-key" }, "Your usual") : null)), ...Ranks.RATINGS.map(rating), tip),
    extras,
    planFields(c, dirty),
    el("div", { id: "checkList" }),
    el("div", { class: "sheet-actions" }, el("p", { id: "checkinError", class: "error", role: "alert" }), del,
      el("button", { type: "button", class: "btn", "data-close": "" }, "Cancel"),
      el("button", { type: "submit", class: "btn primary pulse-btn" }, saved ? "Save" : "Check in"))));
  drawChecks();
}

function drawChecks() {
  const c = checkinDraft, dirty = () => { $("#checkinModal").dataset.dirty = "1"; };
  const toggle = el("button", { type: "button", class: "link-btn", onclick: () => { checkinEditing = !checkinEditing; c.checks = c.checks.filter((x) => x.text.trim()); drawChecks(); } }, checkinEditing ? "Done" : "Edit list");
  const add = () => { c.checks.push({ text: "", done: false }); dirty(); drawChecks(); $("#checkList").querySelector("li:last-of-type input").focus(); };
  const row = (x, i) => checkinEditing
    ? el("li", {}, checkInput(x, dirty, add), el("button", { type: "button", class: "icon-btn", "aria-label": `Remove ${x.text || "this line"}`, onclick: () => { c.checks.splice(i, 1); dirty(); drawChecks(); } }, icon("x")))
    : el("li", {}, el("button", { type: "button", class: `check ${x.done ? "on" : ""}`, role: "checkbox", "aria-checked": String(x.done),
        onclick: (e) => { x.done = !x.done; dirty(); e.currentTarget.classList.toggle("on", x.done); e.currentTarget.setAttribute("aria-checked", String(x.done)); } },
        el("span", { class: "tick" }, icon("check")), el("span", {}, x.text)));
  $("#checkList").replaceChildren(
    el("div", { class: "check-head" }, el("span", { class: "field-label" }, "Checklist"), toggle),
    el("ul", { class: "checks" }, ...c.checks.map(row)),
    checkinEditing && c.checks.length < Ranks.MAX_CHECKS ? el("button", { type: "button", class: "btn small", onclick: add }, "+ Add a line")
      : !c.checks.length ? el("p", { class: "muted small" }, "Your list is empty. Tap Edit list to add what you check before a trade.") : "");
}
function checkInput(x, dirty, add) {
  const input = el("input", { maxlength: Ranks.CHECK_LENGTH, "aria-label": "Checklist line", placeholder: "What do you check?", oninput: () => { x.text = input.value; dirty(); },
    // Enter adds the next line instead of sending the check-in.
    onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); if (x.text.trim() && checkinDraft.checks.length < Ranks.MAX_CHECKS) add(); } } });
  input.value = x.text;
  return input;
}

// ---------------------------------------------------------------- today's plan: written in the check-in, shown on Home and above a new trade
function planFields(c, dirty) {
  const p = c.plan, focus = state.reviews && Reviews.focusFor(state.reviews, Reviews.mondayOf(c.day));
  const bias = el("div", { class: "pill-group", role: "group", "aria-label": "Which way you lean" }, el("span", { class: "pill-glider", "aria-hidden": "true" }),
    ...Ranks.BIASES.map((b) => el("button", { type: "button", class: `pill ${p.bias === b.id ? "active" : ""}`, dataset: { value: b.id } }, b.name)));
  FX.pills(bias, (v) => { p.bias = v; dirty(); });
  // Enter moves on instead of sending the check-in.
  const line = (key, max, placeholder, label) => {
    const input = el("input", { maxlength: max, placeholder, autocomplete: "off", "aria-label": label, oninput: () => { p[key] = input.value; dirty(); light(); }, onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); input.blur(); } } });
    input.value = p[key];
    return input;
  };
  const levels = line("levels", Ranks.LEVELS_LENGTH, "NQ 21,450 and 21,380", "Your levels"), rule = line("rule", Ranks.RULE_LENGTH, "The one that matters today", "Your rule for today");
  const ideas = Ranks.RULE_IDEAS.map((text) => el("button", { type: "button", class: "chip-s", onclick: () => { p.rule = rule.value = p.rule === text ? "" : text; dirty(); light(); } }, text));
  function light() { ideas.forEach((b) => { const on = b.textContent === p.rule.trim(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }); }
  light();
  return el("div", { class: "mind-fields plan-fields" },
    el("div", { class: "check-head" }, el("b", {}, "Today's plan"), el("small", { class: "muted" }, "Optional")),
    focus ? el("p", { class: "week-focus" }, el("small", {}, "This week's focus"), focus) : null,
    bias,
    el("div", { class: "field" }, el("span", { class: "field-label" }, "Levels"), levels),
    el("div", { class: "field" }, el("span", { class: "field-label" }, "One rule"), rule, el("div", { class: "rule-ideas" }, ...ideas)));
}
function planLine(c, titled = false) {
  if (!Ranks.hasPlan(c)) return null;
  const { levels, rule } = c.plan;
  return el("span", { class: "plan-line" }, titled ? el("small", {}, "Today's plan") : null,
    c.plan.bias ? el("i", { class: "plan-bias" }, Ranks.biasName(c)) : null, rule ? el("b", {}, rule) : null, levels ? el("span", {}, levels) : null);
}

const CHECKIN_SAID = {
  Sharp: "Checked in, and you're sharp. Wait for your setup.",
  Okay: "Checked in. Stick to the plan.",
  Rough: "Checked in, but it's a rough one. Trade small, or sit out: that pays too.",
};
async function submitCheckin(e) {
  e.preventDefault();
  const btn = e.submitter || e.target.querySelector(".btn.primary"), c = Ranks.normalizeCheckin(checkinDraft);
  if (!Ranks.rated(c)) {
    const missing = Ranks.RATINGS.filter((r) => c[r.id] === null).map((r) => r.name.toLowerCase());
    $("#checkinError").textContent = missing.length > 2 ? `Rate all six first, ${missing.length} to go.` : `Rate your ${missing.join(" and ")} first.`;
    return FX.pulse(btn, "bad");
  }
  btn.disabled = true;
  try {
    const saved = Ranks.normalizeCheckin(await Store.saveCheckin(c));
    state.checkins.set(saved.day, saved);
    FX.pulse(btn, "ok");
    setTimeout(() => { $("#checkinModal").close(); renderAll(); }, 420);
    toast(CHECKIN_SAID[Ranks.band(saved)], "ok");
  } catch (err) {
    btn.disabled = false;
    FX.pulse(btn, "bad");
    $("#checkinError").textContent = "Couldn't save: " + err.message;
  }
}
async function deleteCheckin() {
  try {
    await Store.deleteCheckin(checkinDraft.day);
    state.checkins.delete(checkinDraft.day);
    setTimeout(() => $("#checkinModal").close(), 380);
    renderAll();
    toast("Check-in deleted.");
  } catch (err) { toast("Couldn't delete: " + err.message, "bad"); }
}
$("#checkinModal").addEventListener("click", (e) => {
  const d = e.currentTarget;
  if (e.target.closest("[data-close]")) return d.close();
  if (e.target !== d) return;
  if (d.dataset.dirty) FX.pulse(d.querySelector(".btn.primary"), "bad"); else d.close();
});

// ---------------------------------------------------------------- Analytics: how you showed up
function renderCheckinReport() {
  const box = $("#checkinPanels"), trades = pageTrades();
  if (!viewingMe() || !state.checkins?.size || !trades.length) return box.replaceChildren();
  const r = Ranks.report(trades, state.checkins);
  const panel = (title, ...kids) => el("div", { class: "panel glass" }, el("h3", {}, title), ...kids);
  const say = (text) => el("p", { class: "mind-say" }, text), note = (text) => el("p", { class: "muted small" }, text);
  const table = (rows) => el("div", { class: "session-table" }, ...rows.map(([name, g]) => mindRow(name, g)));
  const [sharp, okay, rough] = r.bands;
  const enough = sharp.trades >= 3 && rough.trades >= 3;
  // One line per rating: what a trade makes on low days against high days, biggest difference first.
  const gap = (x) => (x.low.trades && x.high.trades ? Math.abs(x.high.avg - x.low.avg) : -1);
  const pairs = r.ratings.filter((x) => x.low.trades || x.high.trades).sort((a, b) => gap(b) - gap(a));
  const each = (g) => el("span", { class: g.trades ? pnlClass(g.avg) : "muted" }, g.trades ? signedMoney(g.avg) : "–", el("small", {}, g.trades ? plural(g.trades, "trade") : ""));
  const compare = () => el("div", { class: "low-high" }, el("div", { class: "lh-head" }, el("span", {}), el("span", {}, "Low days"), el("span", {}, "High days")),
    ...pairs.map((x) => el("div", {}, el("b", {}, x.name), each(x.low), each(x.high))));
  const some = (list) => list.filter((g) => g.trades).map((g) => [g.name, g]);
  const sleep = some(r.sleep), pulls = some(r.pulls);
  const lists = [["All ticked", r.full], ["Something left", r.partial]].filter(([, g]) => g.trades);
  box.replaceChildren(
    el("div", { class: "mind-title" }, el("h2", {}, "Check-ins"), el("span", { class: "muted small" },
      r.days ? `Only you can see this. You checked in on ${plural(r.days, "day")} you traded${r.days < 10 ? ", so read it lightly for now" : ""}.` : "Only you can see this. Trade on a day you checked in and it shows up here.")),
    r.days ? el("div", { class: "grid-2" },
      panel("How you showed up",
        say(enough ? `You average ${signedMoney(sharp.avg)} a trade when you're sharp, and ${signedMoney(rough.avg)} when you're rough.` : "Once you have three trades on both sharp and rough days, the difference shows here."),
        table([["Sharp", sharp], ["Okay", okay], ["Rough", rough], ["No check-in", r.none]]),
        note("Sharp is an average of 4 or more with nothing below 3. Rough is an average under 2.75, or a 1 on anything.")),
      panel("What moves it", ...(pairs.length ? [compare(), note("The average a trade makes you. Low is a 1 or 2, high is a 4 or 5.")] : [note("No low or high ratings yet.")]),
        lists.length ? el("h4", {}, "Your checklist") : null, lists.length ? table(lists) : null),
      sleep.length ? panel("Hours of sleep", table(sleep)) : null,
      pulls.length ? panel("What was pulling at you", table(pulls), note("A day with two of these counts under both.")) : null) : "");
}
