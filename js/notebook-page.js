// The Notebook page and the note sheet. The rules are in notebook.js; helpers like el() and state come from app.js.
"use strict";

const Notes = window.Notebook;
const onPhone = () => matchMedia("(max-width: 860px)").matches;
const myTrades = () => state.trades.filter(isMine);
const noteDay = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(new Date(iso).getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
const notebook = { kind: "", open: null }; // open: { note, links: Set of trade ids, isNew }

// ---------------------------------------------------------------- unsaved writing
// Kept on this device until it's saved or cancelled, so closing the sheet or the tab never loses a paragraph.
const NOTE_DRAFTS = "tradeJournal.noteDrafts.";
function noteDrafts() {
  try { return new Map(Object.entries(JSON.parse(localStorage.getItem(NOTE_DRAFTS + state.me.id) || "{}")).map(([id, n]) => [id, Notes.normalize(n)])); }
  catch { return new Map(); }
}
function setNoteDraft(id, note) {
  const all = noteDrafts();
  if (note) all.set(id, note); else all.delete(id);
  try { localStorage.setItem(NOTE_DRAFTS + state.me.id, JSON.stringify(Object.fromEntries(all))); }
  catch { /* storage full or off: the sheet still works, it just isn't kept */ }
}
function clearNoteDrafts() {
  try { localStorage.removeItem(NOTE_DRAFTS + state.me.id); } catch { /* nothing stored */ }
}

// ---------------------------------------------------------------- the page
// Always your own notebook, whoever is picked in the top bar: nobody else's notes are ever loaded.
function renderNotebook() {
  const ready = Boolean(state.notes);
  $("#notebookOff").classList.toggle("hidden", ready);
  $("#notebookBody").classList.toggle("hidden", !ready);
  if (!ready) return;
  const all = myTrades(), rows = S.collapseCopies(all);
  renderWeekPlan(rows);
  renderReviews(rows);
  renderLesson();
  renderNoteGrid(rows, all);
}

function renderWeekPlan(rows) {
  const week = Notes.weekToPlan(), now = S.periodRange("week").start, ahead = week !== now;
  const plan = Notes.planFor(state.notes, week);
  const box = $("#weekPlan");
  const head = el("div", { class: "panel-head" }, el("h3", {}, ahead ? "Next week" : "This week"), el("span", { class: "muted small" }, Notes.weekLabel(week)));
  // At the weekend, the week that just ended is still one tap away.
  const back = ahead ? Notes.planFor(state.notes, now) : null;
  const foot = back ? el("button", { class: "link-btn small", type: "button", onclick: (e) => openNote(back, e.currentTarget) }, "Open this week's plan") : null;
  const focus = state.reviews && Reviews.focusFor(state.reviews, week);
  const result = [ahead ? null : weekResult(week, rows), focus ? el("p", { class: "week-focus" }, el("small", {}, "Your focus"), focus) : null];
  if (plan) {
    const text = Notes.preview(plan);
    box.replaceChildren(...[head, ...result,
      el("button", { class: "plan-open", type: "button", onclick: (e) => openNote(plan, e.currentTarget) },
        plan.title ? el("b", {}, plan.title) : null, el("span", { class: "plan-text" }, ...(text ? planLines(text) : ["Nothing under the headings yet. Tap to fill it in."]))), foot].filter(Boolean));
  } else {
    box.replaceChildren(...[head, ...result,
      el("p", { class: "mind-say" }, ahead ? "Decide now what you'll trade, before the market decides for you." : "No plan for this week yet."),
      el("p", { class: "muted small" }, "What you're watching, your levels and your rules. Your results for the week show up beside it."),
      el("div", { class: "plan-actions" }, el("button", { class: "btn primary", type: "button", onclick: (e) => openNote({ kind: "plan", week }, e.currentTarget) }, ahead ? "Plan next week" : "Plan this week"), foot)].filter(Boolean));
  }
}

// The template's own headings stand out from what's written under them.
const planLines = (text) => text.split("\n").map((l) => el("span", { class: Notes.isHeading(l) ? "plan-head" : "" }, l + "\n"));

// How a week went: shown next to its plan.
function weekResult(week, rows) {
  const trades = Notes.weekTrades(week, rows);
  if (!trades.length) return null;
  const s = S.summary(trades);
  return el("div", { class: "week-result" },
    el("b", { class: pnlClass(s.netPnl) }, signedMoney(s.netPnl)),
    el("span", { class: "muted small" }, `${plural(trades.length, "trade")} · ${s.wins}W · ${s.losses}L`),
    el("button", { class: "link-btn small", type: "button", onclick: (e) => openTradeList(Notes.weekLabel(week), trades, [], e.currentTarget) }, "See them"));
}

function renderLesson() {
  const lesson = Notes.lessonOfTheDay(state.notes), box = $("#lessonDay");
  const head = el("div", { class: "panel-head" }, el("h3", {}, "Worth remembering"));
  if (!lesson) {
    return box.replaceChildren(head, el("p", { class: "mind-say" }, "Your lessons come back here, one a day."),
      el("p", { class: "muted small" }, "Write down what a trade taught you and you'll read it again before you forget it."),
      el("div", { class: "plan-actions" }, el("button", { class: "btn", type: "button", onclick: (e) => openNote({ kind: "lesson" }, e.currentTarget) }, "Write a lesson")));
  }
  box.replaceChildren(head, el("button", { class: "plan-open", type: "button", onclick: (e) => openNote(lesson, e.currentTarget) },
    el("b", { class: "lesson-title" }, Notes.titleOf(lesson)), el("span", { class: "plan-text" }, Notes.preview(lesson)),
    el("small", { class: "muted" }, `You wrote this ${noteDay(lesson.created_at)}`)));
}

function renderNoteGrid(rows = S.collapseCopies(myTrades()), all = myTrades()) {
  const drafts = noteDrafts(), saved = new Set(state.notes.map((n) => n.id));
  const fresh = [...drafts.values()].filter((d) => !saved.has(d.id)); // started, never saved
  const query = { kind: notebook.kind, text: $("#noteSearch").value };
  const list = [...Notes.search(fresh, query), ...Notes.search(state.notes, query)];
  $("#noteGrid").replaceChildren(...list.map((n) => {
    const trades = n.kind === "plan" ? Notes.weekTrades(n.week, rows) : Notes.linkedTrades(n, rows, all);
    const net = S.round2(trades.reduce((a, t) => a + S.tradePnl(t), 0));
    return el("button", { class: "note-card", type: "button", onclick: (e) => openNote(n, e.currentTarget) },
      el("span", { class: "note-top" }, el("span", { class: "tag note-kind" }, Notes.kindName(n.kind)),
        drafts.has(n.id) ? el("span", { class: "note-unsaved" }, "Not saved yet") : null,
        n.pinned ? el("span", { class: "note-pin", title: "Pinned" }, icon("pin")) : null),
      el("b", {}, Notes.titleOf(n)),
      el("span", { class: "note-text" }, Notes.preview(n)),
      el("span", { class: "note-foot" }, el("span", {}, n.updated_at ? noteDay(n.updated_at) : "Draft"),
        trades.length ? el("span", {}, `${plural(trades.length, "trade")} `, el("b", { class: pnlClass(net) }, signedMoney(net))) : null));
  }));
  const any = state.notes.length + fresh.length;
  $("#noteEmpty").classList.toggle("hidden", list.length > 0 || !any);
}

// ---------------------------------------------------------------- the note sheet
const noteForm = () => $("#noteForm").elements;

// Opens a saved note, or starts a new one from { kind, week, trade_ids }.
function openNote(from, origin) {
  if (!state.notes) return;
  // One plan a week: asking for a second one opens the first, even if it isn't saved yet.
  if (!from.id && from.kind === "plan") from = Notes.planFor([...state.notes, ...noteDrafts().values()], from.week) || from;
  const saved = state.notes.find((n) => n.id === from.id) || null;
  const draft = from.id ? noteDrafts().get(from.id) : null;
  if ($("#noteModal").open) $("#noteModal").close();
  notebook.open = { note: saved || Notes.normalize({ ...from, body: from.body ?? (from.kind === "plan" ? Notes.PLAN_TEMPLATE : "") }), isNew: !saved };
  $("#noteDraft").classList.toggle("hidden", !(draft && saved));
  fillNote(draft || notebook.open.note);
  $("#noteDelete").classList.toggle("hidden", !saved);
  FX.openSheet($("#noteModal"), origin);
  $("#noteModal").scrollTop = 0;
  growNote();
  ui.notePills.refresh();
  // On a phone the keyboard would cover what you came to read.
  if (!saved && !onPhone()) noteForm()[from.kind === "plan" ? "body" : "title"].focus();
}

function fillNote(n) {
  const f = noteForm(), o = notebook.open;
  o.kind = n.kind; o.week = n.week || Notes.weekToPlan(); o.links = new Set(n.trade_ids);
  f.title.value = n.title; f.body.value = n.body; f.pinned.checked = n.pinned;
  $("#notePickSearch").value = "";
  $("#notePick").classList.add("hidden");
  $("#noteError").textContent = "";
  $("#noteModal").dataset.dirty = "";
  ui.notePills.set(n.kind, { silent: true, animate: false });
  renderNoteKind();
  renderNoteLinks();
}

// The textarea is as tall as the writing in it, so there's only one thing to scroll.
function growNote() {
  const t = noteForm().body, sheet = $("#noteModal"), at = sheet.scrollTop;
  t.style.height = "auto";
  t.style.height = `${t.scrollHeight + 2}px`;
  sheet.scrollTop = at;
}

const NOTE_HINT = {
  plan: ["Name this week (optional)", ""],
  lesson: ["The lesson in one line", "What happened, what it taught you, and what you'll do next time."],
  note: ["Title", "Anything worth keeping."],
};
function renderNoteKind() {
  const f = noteForm(), { kind, week, isNew } = notebook.open;
  $("#noteTitle").textContent = `${isNew ? "New " : ""}${isNew ? Notes.kindName(kind).toLowerCase() : Notes.kindName(kind)}`;
  [f.title.placeholder, f.body.placeholder] = NOTE_HINT[kind];
  $("#noteWeek").classList.toggle("hidden", kind !== "plan");
  if (kind !== "plan") return;
  $("#noteWeekLabel").textContent = Notes.weekLabel(week);
  $("#noteWeekResult").replaceChildren(weekResult(week, S.collapseCopies(myTrades())) || "");
}

// The linked trades, and the list to pick more from.
function renderNoteLinks() {
  const all = myTrades(), rows = S.sortByDate(S.collapseCopies(all)).reverse(), { links } = notebook.open;
  const on = Notes.linkedTrades({ trade_ids: [...links] }, rows, all);
  const picking = !$("#notePick").classList.contains("hidden");
  $("#noteLinks").replaceChildren(...on.map((t) => el("div", { class: "note-link" }, tradeItem(t),
    el("button", { class: "icon-btn", type: "button", "aria-label": `Unlink ${S.titleOf(t)} from ${shortDay(t.date)}`, onclick: () => linkTrade(t, false) }, icon("x")))));
  $("#notePickBtn").classList.toggle("hidden", !rows.length);
  $("#notePickBtn").textContent = picking ? "Done" : on.length ? "+ Link another" : "+ Link a trade";
  $("#notePickBtn").setAttribute("aria-expanded", String(picking));
  if (!picking) return;
  const words = $("#notePickSearch").value.toLowerCase().split(/\s+/).filter(Boolean), used = new Set(on);
  const found = rows.filter((t) => !used.has(t) && words.every((w) => `${S.titleOf(t)} ${S.kindOf(t)} ${S.sideWord(t)} ${t.setup} ${t.date} ${shortDay(t.date)} ${S.outcome(t)}`.toLowerCase().includes(w)));
  $("#notePickList").replaceChildren(...(found.length ? found.slice(0, 20).map((t) => tradeItem(t, () => linkTrade(t, true))) : [el("p", { class: "muted small" }, "No other trades match.")]),
    found.length > 20 ? el("p", { class: "muted small" }, `Showing the newest 20 of ${found.length}. Search to find older ones.`) : "");
}
function linkTrade(t, add) {
  const { links } = notebook.open;
  if (add && links.size >= Notes.MAX_TRADES) return toast(`A note can link up to ${Notes.MAX_TRADES} trades.`, "bad");
  // A copied trade is linked by one of its copies, and unlinked by all of them.
  const ids = t.copy_group ? myTrades().filter((x) => x.copy_group === t.copy_group).map((x) => x.id) : [t.id];
  if (add) links.add(t.id); else ids.forEach((id) => links.delete(id));
  renderNoteLinks();
  noteChanged();
}

function formNote() {
  const f = noteForm(), { note, kind, week, links } = notebook.open;
  const have = new Set(state.trades.map((t) => t.id)); // a deleted trade drops off
  return Notes.normalize({ ...note, kind, week, title: f.title.value, body: f.body.value, pinned: f.pinned.checked, trade_ids: [...links].filter((id) => have.has(id)) });
}
function noteChanged() {
  $("#noteModal").dataset.dirty = "1";
  $("#noteError").textContent = "";
  const n = formNote();
  setNoteDraft(n.id, Notes.isBlank(n) && notebook.open.isNew ? null : n);
}

async function submitNote(e) {
  e.preventDefault();
  const btn = $("#noteSave"), n = formNote();
  const problem = Notes.problem(n, state.notes);
  if (problem) { $("#noteError").textContent = problem; return FX.pulse(btn, "bad"); }
  btn.disabled = true;
  try {
    const saved = Notes.normalize(await Store.saveNote(n));
    state.notes = [...state.notes.filter((x) => x.id !== saved.id), saved];
    setNoteDraft(saved.id, null);
    $("#noteModal").dataset.dirty = "";
    FX.pulse(btn, "ok");
    setTimeout(() => { $("#noteModal").close(); btn.disabled = false; }, 420);
    renderAll();
    toast(`${Notes.kindName(saved.kind)} saved.`, "ok");
  } catch (err) {
    btn.disabled = false;
    FX.pulse(btn, "bad");
    $("#noteError").textContent = `Couldn't save: ${err.message}. What you wrote is kept on this device.`;
  }
}

async function deleteNote() {
  const { id } = notebook.open.note;
  try {
    await Store.deleteNote(id);
    state.notes = state.notes.filter((n) => n.id !== id);
    setNoteDraft(id, null);
    $("#noteModal").dataset.dirty = "";
    setTimeout(() => $("#noteModal").close(), 350);
    renderAll();
    toast("Deleted.");
  } catch (err) { $("#noteError").textContent = "Couldn't delete: " + err.message; }
}

// ---------------------------------------------------------------- on a trade
// Inside the trade sheet: the notes that mention it, and a way to write one.
function notesBlock(copies) {
  if (!state.notes || !isMine(copies[0])) return null;
  const go = (note) => (e) => {
    $("#detailModal").close();
    if (note.id && $("#noteModal").open && notebook.open.note.id === note.id) return; // it's right underneath
    openNote(note, e.currentTarget);
  };
  return el("div", { class: "trade-notes" },
    ...Notes.notesFor(copies, state.notes).map((n) => el("button", { class: "chip-s", type: "button", onclick: go(n) }, icon("notebook"), ` ${Notes.titleOf(n)}`)),
    el("button", { class: "chip-s", type: "button", onclick: go({ kind: "lesson", trade_ids: [copies[0].id] }) }, "+ Write a lesson"));
}

// ---------------------------------------------------------------- wire up
function wireNotebook() {
  ui.noteKinds = FX.pills($("#noteKinds"), (kind) => { notebook.kind = kind; renderNoteGrid(); });
  ui.notePills = FX.pills($("#notePills"), (kind) => {
    const f = noteForm(), o = notebook.open;
    o.kind = kind;
    // The plan's headings come and go with the plan, unless you've written under them.
    if (kind === "plan" && !f.body.value.trim()) f.body.value = Notes.PLAN_TEMPLATE;
    else if (kind !== "plan" && Notes.isTemplate(f.body.value)) f.body.value = "";
    growNote(); renderNoteKind(); noteChanged();
  });
  // Trades | Notebook | Playbook, on phones, where the tab bar has no room for another tab.
  ui.bookSwitch = FX.pills($("#bookSwitch"), (page) => showPage(page));
  $("#noteSearch").addEventListener("input", () => renderNoteGrid());
  // Under a filter, "New" makes that kind.
  $("#noteNew").addEventListener("click", (e) => openNote(notebook.kind === "plan" ? { kind: "plan", week: Notes.weekToPlan() } : { kind: notebook.kind || "note" }, e.currentTarget));

  const form = $("#noteForm"), modal = $("#noteModal");
  form.addEventListener("submit", submitNote);
  form.addEventListener("input", (e) => {
    if (e.target.id === "notePickSearch") return renderNoteLinks();
    if (e.target.name === "body") growNote();
    noteChanged();
  });
  // Enter in a one-line field shouldn't save the note.
  form.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); if (e.target.name === "title") form.elements.body.focus(); } });
  form.querySelectorAll("[data-week]").forEach((b) => b.addEventListener("click", () => {
    notebook.open.week = Notes.shiftWeek(notebook.open.week, Number(b.dataset.week));
    renderNoteKind(); noteChanged();
  }));
  $("#notePickBtn").addEventListener("click", () => { $("#notePick").classList.toggle("hidden"); renderNoteLinks(); });
  $("#noteDraftClear").addEventListener("click", () => {
    setNoteDraft(notebook.open.note.id, null);
    $("#noteDraft").classList.add("hidden");
    fillNote(notebook.open.note); growNote();
  });
  FX.hold($("#noteDelete"), deleteNote);
  modal.addEventListener("click", (e) => {
    if (e.target.closest("[data-discard]")) { setNoteDraft(notebook.open.note.id, null); return modal.close(); }
    if (e.target.closest("[data-close]")) return modal.close();
    if (e.target !== modal) return;
    if (modal.dataset.dirty) FX.pulse($("#noteSave"), "bad"); else modal.close();
  });
  modal.addEventListener("close", () => { if (state.notes && $("#notebook-page").classList.contains("active")) renderNotebook(); });
  addEventListener("resize", () => { if (modal.open) growNote(); });
}
