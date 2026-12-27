// Reviewing the day and the week: the nudge on Home, the panel on the Notebook page, and the review sheet.
// The rules are in review.js; helpers like el() and state come from app.js.
"use strict";

const REVIEW_WORDS = {
  day: { hint: "1 broke my rules, 5 by the book", focus: "One focus for next time", worked: "Waited for the sweep before I got in", change: "Cut my size after the first loss", aim: "One trade, A+ only" },
  week: { hint: "1 broke my rules, 5 by the book", focus: "One focus for next week", worked: "Only traded the New York open", change: "Stop trading after two losses", aim: "Two trades a day, A+ only" },
};
const reviewView = { week: null, all: false, draft: null };
const reviewName = (r, long = true) => r.period === "week" ? `Week of ${Notes.weekLabel(r.start)}`
  : new Date(r.start + "T12:00").toLocaleDateString("en-US", long ? { weekday: "long", month: "short", day: "numeric" } : { weekday: "short", month: "short", day: "numeric" });
const scoreDots = (n) => el("span", { class: "score-dots", role: "img", "aria-label": `${n} out of 5` }, ...[1, 2, 3, 4, 5].map((i) => el("i", { class: i <= n ? "on" : "" })));

// Kept on this device until it's saved or cancelled, so closing the tab never loses what you wrote.
const REVIEW_DRAFT = "tradeJournal.reviewDraft.";
function reviewDraft(key) {
  try { const d = JSON.parse(localStorage.getItem(REVIEW_DRAFT + state.me.id) || "null"); return d && Reviews.keyOf(d) === key ? Reviews.normalize(d) : null; } catch { return null; }
}
function clearReviewDraft() { try { localStorage.removeItem(REVIEW_DRAFT + state.me.id); } catch { /* nothing stored */ } }

// The review you closed on Home with the X. It stays closed on this device; the next day or week is offered again.
const REVIEW_CLOSED = "tradeJournal.reviewClosed.";
const closedReview = () => { try { return localStorage.getItem(REVIEW_CLOSED + state.me.id); } catch { return null; } };

// ---------------------------------------------------------------- Home: offered once you've traded, and for the week once the market shuts
function renderReviewRow() {
  const due = state.reviews && viewingMe() && Reviews.due(S.collapseCopies(myTrades()), state.reviews, today(), Ranks.marketShut());
  if (!due || closedReview() === Reviews.keyOf(due)) return $("#reviewRow").replaceChildren();
  const week = due.period === "week";
  const row = el("div", { class: "review-row" },
    el("button", { class: "checkin-row glass", type: "button", onclick: (e) => openReview(due, e.currentTarget) },
      el("span", {}, el("b", {}, week ? "Week done?" : "Done for today?"), el("small", {}, "What worked, what to change")),
      el("span", { class: "checkin-go" }, week ? "Review week" : "Review day")),
    el("button", { class: "row-x", type: "button", "aria-label": "Close until the next review", onclick: async () => {
      try { localStorage.setItem(REVIEW_CLOSED + state.me.id, Reviews.keyOf(due)); } catch { /* it comes back on the next draw */ }
      toast(`Closed for ${week ? "this week" : "today"}. You can still review it in your Notebook.`);
      await FX.fold(row);
      row.remove();
    } }, icon("x")));
  $("#reviewRow").replaceChildren(row);
}

// ---------------------------------------------------------------- Notebook: the week's days, your streak, and what you wrote before
function renderReviews(rows) {
  const box = $("#reviewPanel");
  box.classList.toggle("hidden", !state.reviews);
  if (!state.reviews) return;
  const now = Reviews.mondayOf(today()), week = reviewView.week || now, run = Reviews.streaks(rows, state.reviews, today());
  const move = (n) => el("button", { class: "icon-btn", type: "button", "aria-label": n < 0 ? "Week before" : "Week after", ...(n > 0 && week >= now && { disabled: "" }),
    onclick: () => { reviewView.week = Reviews.addDays(week, n * 7); renderReviews(rows); $("#reviewPanel").querySelectorAll(".icon-btn")[n < 0 ? 0 : 1].focus(); } }, n < 0 ? "‹" : "›");
  const tile = (day) => {
    const r = { period: "day", start: day }, trades = Reviews.tradesFor(r, rows), done = state.reviews.get(Reviews.keyOf(r)), net = Reviews.numbers(trades).net;
    const d = new Date(day + "T12:00"), open = trades.length || done;
    return el("button", { class: `day-tile ${done ? "done" : ""} ${day === today() ? "now" : ""}`, type: "button", ...(!open && { disabled: "" }), onclick: (e) => openReview(r, e.currentTarget),
      "aria-label": `${reviewName(r)}: ${trades.length ? signedMoney(net) : "no trades"}${done ? `, reviewed, ${done.score} out of 5` : trades.length ? ", not reviewed" : ""}` },
      el("small", {}, d.toLocaleDateString("en-US", { weekday: "short" }), " ", el("span", {}, d.getDate())),
      trades.length ? el("b", { class: pnlClass(net) }, el("span", { class: "wide" }, signedMoney(net)), el("span", { class: "narrow" }, (net < 0 ? "-$" : "+$") + NF.compact.format(Math.round(Math.abs(net))))) : el("b", { class: "muted" }, "–"),
      done ? scoreDots(done.score) : el("span", { class: "day-todo" }, trades.length ? "Review" : ""));
  };
  const w = { period: "week", start: week }, wDone = state.reviews.get(Reviews.keyOf(w)), wTrades = Reviews.tradesFor(w, rows);
  const past = Reviews.newest(state.reviews), shown = reviewView.all ? past : past.slice(0, 4);
  box.replaceChildren(...[
    el("div", { class: "panel-head" }, el("h3", {}, "Reviews"),
      el("span", { class: "review-runs" }, run.days ? el("span", { class: "tag" }, `${plural(run.days, "day")} in a row`) : null, run.weeks ? el("span", { class: "tag" }, `${plural(run.weeks, "week")} in a row`) : null)),
    el("div", { class: "review-week" }, move(-1), el("b", { "aria-live": "polite" }, Notes.weekLabel(week)), move(1),
      wTrades.length || wDone ? el("button", { class: `btn ${wDone ? "" : "primary"}`, type: "button", onclick: (e) => openReview(w, e.currentTarget) }, wDone ? "Open week review" : "Review the week") : null),
    el("div", { class: "day-tiles" }, ...Reviews.weekDays(week).map(tile)),
    past.length ? el("div", { class: "review-list" }, ...shown.map((r) => {
      const n = Reviews.numbers(Reviews.tradesFor(r, rows));
      return el("button", { class: "review-item", type: "button", onclick: (e) => openReview(r, e.currentTarget) },
        el("span", { class: "review-when" }, el("b", {}, reviewName(r, false)), scoreDots(r.score)),
        el("span", { class: "review-said" }, r.focus || r.change || r.worked || "No words, just the score"),
        n.trades ? el("b", { class: pnlClass(n.net) }, signedMoney(n.net)) : null);
    })) : el("p", { class: "muted small" }, "Review a day you traded and it stays here, so you can see what you keep repeating."),
    past.length > 4 ? el("button", { class: "link-btn small", type: "button", onclick: () => { reviewView.all = !reviewView.all; renderReviews(rows); } }, reviewView.all ? "Show fewer" : `Show all ${past.length}`) : null].filter(Boolean));
}

// ---------------------------------------------------------------- the sheet
function openReview(which, origin) {
  if (!state.reviews) return;
  const key = Reviews.keyOf(which), saved = state.reviews.get(key), draft = reviewDraft(key), modal = $("#reviewModal");
  reviewView.draft = { ...(draft || saved || Reviews.normalize(which)) };
  modal.dataset.dirty = draft ? "1" : "";
  drawReview(Boolean(saved));
  FX.openSheet(modal, origin);
  modal.scrollTop = 0;
}

function drawReview(saved) {
  const r = reviewView.draft, words = REVIEW_WORDS[r.period], modal = $("#reviewModal");
  const rows = S.collapseCopies(myTrades()), trades = Reviews.tradesFor(r, rows), n = Reviews.numbers(trades, state.mind ? mindOf() : null);
  const dirty = () => {
    modal.dataset.dirty = "1"; $("#reviewError").textContent = "";
    try { localStorage.setItem(REVIEW_DRAFT + state.me.id, JSON.stringify(r)); } catch { /* storage full or off: the sheet still works */ }
  };
  const stat = (label, value, cls = "") => el("div", {}, el("small", {}, label), el("b", { class: cls }, value));
  const reviewed = r.period === "week" ? Reviews.weekDays(r.start).filter((d) => state.reviews.has(`day:${d}`)).length : 0;
  const score = el("div", { class: "pill-group", role: "group", "aria-label": "How well you traded" }, el("span", { class: "pill-glider", "aria-hidden": "true" }),
    ...[1, 2, 3, 4, 5].map((v) => el("button", { type: "button", class: `pill ${r.score === v ? "active" : ""}`, dataset: { value: v } }, v)));
  FX.pills(score, (v) => { r.score = Number(v); dirty(); });
  const grow = (t) => { t.style.height = "auto"; t.style.height = `${t.scrollHeight + 2}px`; };
  const box = (key, label, placeholder, max) => {
    const input = el("textarea", { rows: key === "focus" ? 1 : 2, maxlength: max, placeholder, oninput: () => { r[key] = input.value; grow(input); dirty(); } });
    input.value = r[key];
    requestAnimationFrame(() => grow(input));
    return el("label", { class: "field" }, el("span", { class: "field-label" }, label), input);
  };
  // What you set out to do, beside how it went: the day's plan, or last week's focus.
  const plan = r.period === "day" ? planLine(state.checkins?.get(r.start)) : null, aim = r.period === "week" ? Reviews.focusFor(state.reviews, r.start) : "";
  const del = saved ? el("button", { type: "button", class: "btn danger hold", dataset: { hold: "900" } }, el("span", { class: "hold-fill" }), el("span", { class: "hold-label" }, "Hold to delete")) : null;
  if (del) FX.hold(del, deleteReview);
  modal.replaceChildren(el("form", { class: "sheet-form", novalidate: true, onsubmit: submitReview },
    el("header", { class: "sheet-head" },
      el("div", {}, el("h3", {}, reviewName(r)), el("p", { class: "muted small" }, "Only you can see this.")),
      el("button", { type: "button", class: "icon-btn", "data-close": "", "aria-label": "Close" }, icon("x"))),
    el("div", { class: "review-stats" },
      stat("Result", n.trades ? signedMoney(n.net) : "–", n.trades ? pnlClass(n.net) : "muted"), stat("Trades", String(n.trades)),
      stat("Win rate", n.winRate === null ? "–" : `${Math.round(n.winRate)}%`), stat("Plan followed", n.answered ? `${n.kept} of ${n.answered}` : "–"),
      r.period === "week" ? stat("Days reviewed", String(reviewed)) : null),
    trades.length ? el("button", { type: "button", class: "link-btn small review-see", onclick: (e) => openTradeList(reviewName(r), trades, [], e.currentTarget) }, trades.length === 1 ? "See the trade" : `See the ${trades.length} trades`) : null,
    plan ? el("div", { class: "review-plan" }, el("small", {}, "Your plan"), plan) : null,
    aim ? el("p", { class: "week-focus" }, el("small", {}, "You said you'd focus on"), aim) : null,
    el("div", { class: "mind-fields" },
      el("div", { class: "field" }, el("span", { class: "field-label" }, "How well did you trade? ", el("small", { class: "muted" }, words.hint)), score),
      box("worked", "What worked", words.worked, Reviews.MAX_TEXT), box("change", "What to change", words.change, Reviews.MAX_TEXT), box("focus", words.focus, words.aim, Reviews.MAX_FOCUS)),
    el("div", { class: "sheet-actions" }, el("p", { id: "reviewError", class: "error", role: "alert" }), del,
      el("button", { type: "button", class: "btn", "data-discard": "" }, "Cancel"),
      el("button", { type: "submit", class: "btn primary pulse-btn" }, "Save"))));
}

async function submitReview(e) {
  e.preventDefault();
  const btn = e.target.querySelector(".btn.primary"), r = Reviews.normalize(reviewView.draft);
  if (!r.score) { $("#reviewError").textContent = "Score how well you traded first."; return FX.pulse(btn, "bad"); }
  btn.disabled = true;
  try {
    const saved = Reviews.normalize(await Store.saveReview(r));
    state.reviews.set(Reviews.keyOf(saved), saved);
    clearReviewDraft();
    $("#reviewModal").dataset.dirty = "";
    FX.pulse(btn, "ok");
    setTimeout(() => { $("#reviewModal").close(); renderAll(); }, 420);
    const run = Reviews.streaks(S.collapseCopies(myTrades()), state.reviews, today())[saved.period === "week" ? "weeks" : "days"];
    toast(run > 1 ? `Reviewed. ${plural(run, saved.period)} in a row.` : "Review saved.", "ok");
  } catch (err) {
    btn.disabled = false;
    FX.pulse(btn, "bad");
    $("#reviewError").textContent = `Couldn't save: ${err.message}. What you wrote is kept on this device.`;
  }
}
async function deleteReview() {
  const r = reviewView.draft;
  try {
    await Store.deleteReview(r);
    state.reviews.delete(Reviews.keyOf(r));
    clearReviewDraft();
    setTimeout(() => $("#reviewModal").close(), 380);
    renderAll();
    toast("Review deleted.");
  } catch (err) { $("#reviewError").textContent = "Couldn't delete: " + err.message; }
}
$("#reviewModal").addEventListener("click", (e) => {
  const d = e.currentTarget;
  if (e.target.closest("[data-discard]")) { clearReviewDraft(); return d.close(); }
  if (e.target.closest("[data-close]")) return d.close();
  if (e.target !== d) return;
  if (d.dataset.dirty) FX.pulse(d.querySelector(".btn.primary"), "bad"); else d.close();
});
