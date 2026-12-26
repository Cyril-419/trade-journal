// Notebook: weekly plans, lessons and notes. What a note is, which week a plan is for, and which
// trades belong to it. No DOM, no storage, so it can be tested with Node.

(function (root) {
  "use strict";
  const S = typeof module !== "undefined" && module.exports ? require("./stats.js") : root.Stats;

  const KINDS = [
    { id: "plan", name: "Plan", many: "Plans" },
    { id: "lesson", name: "Lesson", many: "Lessons" },
    { id: "note", name: "Note", many: "Notes" },
  ];
  const kindName = (id) => KINDS.find((k) => k.id === id)?.name || "Note";
  const MAX_TITLE = 120, MAX_BODY = 20000, MAX_TRADES = 50;

  // A new plan starts with these, so there's never a blank page to stare at.
  const PLAN_TEMPLATE = "What I'm watching\n\n\nMy levels\n\n\nMy rules this week\n";

  // Dates are YYYY-MM-DD, read at noon so no time zone or clock change can move the day.
  const asDate = (ymd) => new Date(`${ymd}T12:00:00`);
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !Number.isNaN(asDate(s).getTime());
  const weekOf = (ymd) => S.periodRange("week", asDate(ymd)); // Monday to Sunday, like the rest of the journal
  function shiftWeek(week, by) {
    const d = asDate(week);
    d.setDate(d.getDate() + 7 * by);
    return S.periodRange("week", d).start;
  }
  // The week to plan for now. From Saturday that's the week ahead.
  function weekToPlan(now = new Date()) {
    const start = S.periodRange("week", now).start;
    return now.getDay() === 6 || now.getDay() === 0 ? shiftWeek(start, 1) : start;
  }
  function weekLabel(week) {
    const { start, end } = weekOf(week);
    const day = (ymd) => asDate(ymd).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `${day(start)} to ${day(end)}`;
  }

  // { id, kind, title, body, week: a Monday (plans only), trade_ids, pinned, created_at, updated_at }
  function normalize(n = {}) {
    const kind = KINDS.some((k) => k.id === n.kind) ? n.kind : "note";
    return {
      id: n.id || S.newId(), kind,
      title: String(n.title || "").trim().slice(0, MAX_TITLE),
      body: String(n.body || "").slice(0, MAX_BODY),
      week: kind === "plan" ? weekOf(isDate(n.week) ? n.week : weekToPlan()).start : null,
      trade_ids: [...new Set(Array.isArray(n.trade_ids) ? n.trade_ids : [])].slice(0, MAX_TRADES),
      pinned: Boolean(n.pinned),
      created_at: n.created_at || null, updated_at: n.updated_at || n.created_at || null,
    };
  }

  // Plans from before reviews existed also end with "How it went".
  const HEADINGS = [...PLAN_TEMPLATE.split("\n").filter(Boolean), "How it went"];
  const isHeading = (line) => HEADINGS.includes(line);
  const isTemplate = (body) => Boolean(body.trim()) && body.split("\n").every((l) => !l.trim() || isHeading(l.trim()));
  const isBlank = (n) => !n.title.trim() && (!n.body.trim() || isTemplate(n.body));
  // What's wrong with a note, or null. `notes` are the others: there's one plan per week.
  function problem(n, notes) {
    if (isBlank(n)) return "Write something first.";
    if (n.kind === "plan" && notes.some((x) => x.kind === "plan" && x.week === n.week && x.id !== n.id)) return `You already have a plan for ${weekLabel(n.week)}. Open that one, or pick another week.`;
    return null;
  }

  const planFor = (notes, week) => notes.find((n) => n.kind === "plan" && n.week === week) || null;
  const firstLine = (body) => body.split("\n").map((l) => l.trim()).find(Boolean) || "";
  const titleOf = (n) => n.title || (n.kind === "plan" ? `Week of ${weekLabel(n.week)}` : firstLine(n.body).slice(0, 80) || "Untitled");
  // The text under the title. Without a title the first line is already up there, and a plan's empty headings say nothing.
  function preview(n) {
    let lines = n.body.split("\n").map((l) => l.trim());
    if (!n.title && n.kind !== "plan") lines.splice(lines.findIndex(Boolean), 1);
    if (n.kind === "plan") {
      const filled = lines.filter(Boolean);
      lines = filled.filter((l, i) => !isHeading(l) || (i + 1 < filled.length && !isHeading(filled[i + 1])));
    }
    return lines.filter(Boolean).join("\n");
  }

  // Pinned first, then the last one touched.
  const sorted = (notes) => [...notes].sort((a, b) => b.pinned - a.pinned || String(b.updated_at).localeCompare(String(a.updated_at)));
  function search(notes, { kind = "", text = "" } = {}) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return sorted(notes).filter((n) => {
      if (kind && n.kind !== kind) return false;
      const hay = `${titleOf(n)}\n${n.body}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }

  // The trades a note links to. `rows` have been through Stats.collapseCopies, so `all` is needed to
  // find a copied trade by any of its copies.
  function linkedTrades(n, rows, all) {
    const ids = new Set(n.trade_ids);
    if (!ids.size) return [];
    const groups = new Set(all.filter((t) => t.copy_group && ids.has(t.id)).map((t) => t.copy_group));
    return rows.filter((t) => ids.has(t.id) || (t.copy_group && groups.has(t.copy_group)));
  }
  // The notes that link to a trade, or to any copy of it.
  function notesFor(copies, notes) {
    const ids = new Set(copies.map((t) => t.id));
    return sorted(notes.filter((n) => n.trade_ids.some((id) => ids.has(id))));
  }
  const weekTrades = (week, rows) => S.tradesInRange(rows, weekOf(week));

  // One of your own lessons to read again. A different one each day, the same one all day.
  function lessonOfTheDay(notes, now = new Date()) {
    const list = notes.filter((n) => n.kind === "lesson").sort((a, b) => a.id.localeCompare(b.id));
    if (!list.length) return null;
    const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    return list[day % list.length];
  }

  const api = { KINDS, kindName, MAX_TITLE, MAX_BODY, MAX_TRADES, PLAN_TEMPLATE, weekOf, shiftWeek, weekToPlan, weekLabel, normalize, isHeading, isTemplate, isBlank, problem,
    planFor, titleOf, preview, search, linkedTrades, notesFor, weekTrades, lessonOfTheDay };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Notebook = api;
})(typeof window !== "undefined" ? window : globalThis);
