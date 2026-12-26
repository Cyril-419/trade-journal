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
    people.length > 1 ? el("div", { class: "panel glass" }, el("h3", {}, "Ranks"), el("div", { class: "rank-list" }, ...people.map(rankRow))) : "",
    ladder(s, open));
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
    el("span", { class: "rank-who" }, el("b", {}, nameOf(id)), el("small", { class: "muted" }, s.rank)),
    el("span", { class: "rank-streak" }, el("small", { class: "muted" }, "Streak"), plural(s.streak, "day")),
    el("span", { class: "rank-week" }, el("small", { class: "muted" }, "This week"), points(s.week)),
    el("span", { class: "rank-points" }, el("small", { class: "muted" }, "Points"), el("b", {}, points(s.points))));
}

function ladder(s, open) {
  return el("details", { class: "panel glass howto rank-how", open: open || false },
    el("summary", {}, "All ranks and how points work"),
    el("div", { class: "rank-cols" },
      el("ol", { class: "rank-ladder" }, ...Ranks.RANKS.map((r, i) => el("li", { class: i === s.level ? "now" : i < s.level ? "done" : "" }, el("span", {}, r.name), el("span", {}, points(r.at))))),
      el("div", {},
        el("ul", { class: "earn-how" }, ...Ranks.EARN.map((e) => el("li", {}, el("span", {}, el("b", {}, e.name), ` ${e.how}`), el("span", { class: "pts" }, plus(e.points))))),
        el("p", { class: "muted small" }, "Each line pays once a day, however many trades you take. One missed trading day a week doesn't break a streak."),
        el("p", { class: "muted small" }, "The crew sees your points. Your check-in ratings and mindset answers stay private: the journal only shares that you answered."))));
}

// ---------------------------------------------------------------- Home: a nudge until you've checked in or traded
function renderCheckinRow() {
  const box = $("#checkinRow"), day = checkinDay();
  $("#checkinMenu").classList.toggle("hidden", !state.checkins);
  const show = state.checkins && viewingMe() && !state.checkins.has(day) && !Ranks.marketShut()
    && !state.trades.some((t) => isMine(t) && Ranks.dayOf(t.date) === day);
  box.replaceChildren(show ? el("button", { class: "checkin-row glass", type: "button", onclick: (e) => openCheckin(e.currentTarget) },
    el("span", {}, el("b", {}, "Before you trade"), el("small", {}, "Three taps and your checklist")),
    el("span", { class: "checkin-go" }, "Check in")) : "");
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
  const rating = (r) => {
    const group = el("div", { class: "pill-group", role: "group", "aria-label": r.name }, el("span", { class: "pill-glider", "aria-hidden": "true" }),
      ...[1, 2, 3, 4, 5].map((n) => el("button", { type: "button", class: `pill ${c[r.id] === n ? "active" : ""}`, dataset: { value: n } }, n)));
    FX.pills(group, (v) => { c[r.id] = Number(v); dirty(); });
    return el("div", { class: "field" }, el("span", { class: "field-label" }, r.name, " ", el("small", { class: "muted" }, r.hint)), group);
  };
  const del = saved ? el("button", { type: "button", class: "btn danger hold", dataset: { hold: "900" } }, el("span", { class: "hold-fill" }), el("span", { class: "hold-label" }, "Hold to delete")) : null;
  if (del) FX.hold(del, deleteCheckin);
  modal.replaceChildren(el("form", { class: "sheet-form", novalidate: true, onsubmit: submitCheckin },
    el("header", { class: "sheet-head" },
      el("div", {}, el("h3", {}, saved ? "Today's check-in" : "Before you trade"), el("p", { class: "muted small" }, "Only you see your answers. The crew sees that you checked in.")),
      el("button", { type: "button", class: "icon-btn", "data-close": "", "aria-label": "Close" }, icon("x"))),
    el("div", { class: "mind-fields" }, ...Ranks.RATINGS.map(rating)),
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
    $("#checkinError").textContent = missing.length === 3 ? "Rate all three first." : `Rate your ${missing.join(" and ")} first.`;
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
  const box = $("#checkinPanels"), trades = statsTrades();
  if (!viewingMe() || !state.checkins?.size || !trades.length) return box.replaceChildren();
  const r = Ranks.report(trades, state.checkins);
  const panel = (title, ...kids) => el("div", { class: "panel glass" }, el("h3", {}, title), ...kids);
  const say = (text) => el("p", { class: "mind-say" }, text), note = (text) => el("p", { class: "muted small" }, text);
  const table = (rows) => el("div", { class: "session-table" }, ...rows.map(([name, g]) => mindRow(name, g)));
  const [sharp, okay, rough] = r.bands;
  const enough = sharp.trades >= 3 && rough.trades >= 3;
  const pairs = r.ratings.flatMap((x) => [[`${x.name} low`, x.low], [`${x.name} high`, x.high]]).filter(([, g]) => g.trades);
  const lists = [["All ticked", r.full], ["Something left", r.partial]].filter(([, g]) => g.trades);
  box.replaceChildren(
    el("div", { class: "mind-title" }, el("h2", {}, "Check-ins"), el("span", { class: "muted small" },
      r.days ? `Only you can see this. You checked in on ${plural(r.days, "day")} you traded${r.days < 10 ? ", so read it lightly for now" : ""}.` : "Only you can see this. Trade on a day you checked in and it shows up here.")),
    r.days ? el("div", { class: "grid-2" },
      panel("How you showed up",
        say(enough ? `You average ${signedMoney(sharp.avg)} a trade when you're sharp, and ${signedMoney(rough.avg)} when you're rough.` : "Once you have three trades on both sharp and rough days, the difference shows here."),
        table([["Sharp", sharp], ["Okay", okay], ["Rough", rough], ["No check-in", r.none]]),
        note("Sharp is an average of 4 or more with nothing below 3. Rough is an average under 2.75, or a 1 on anything.")),
      panel("What moves it", pairs.length ? table(pairs) : note("No low or high ratings yet."),
        lists.length ? el("h4", {}, "Your checklist") : null, lists.length ? table(lists) : null,
        note("Low is a 1 or 2, high is a 4 or 5."))) : "");
}
