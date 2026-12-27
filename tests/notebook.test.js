"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");
const N = require("../js/notebook.js");

const day = (ymd) => new Date(`${ymd}T10:00:00`);
const note = (over) => N.normalize({ body: "text", ...over });
const trade = (id, over = {}) => S.normalizeTrade({ id, user_id: "me", date: "2026-12-22", symbol: "MNQ", side: "long", qty: 1, entry: 21000, exit: 21010, ...over });

test("from Saturday, the week to plan is the one ahead", () => {
  assert.equal(N.weekToPlan(day("2026-12-25")), "2026-12-21"); // Friday
  assert.equal(N.weekToPlan(day("2026-12-26")), "2026-12-28");
  assert.equal(N.weekToPlan(day("2026-12-27")), "2026-12-28");
  assert.equal(N.weekToPlan(day("2026-12-28")), "2026-12-28");
  assert.equal(N.weekLabel("2026-12-28"), "Dec 28 to Jan 3");
  assert.equal(N.shiftWeek("2026-12-28", 1), "2027-01-04");
});

test("only plans have a week, and it's always a Monday", () => {
  assert.equal(note({ kind: "plan", week: "2026-12-24" }).week, "2026-12-21");
  assert.equal(note({ kind: "lesson", week: "2026-12-24" }).week, null);
  assert.equal(note({ kind: "hack" }).kind, "note");
});

test("an untouched plan isn't worth saving, and a week has one plan", () => {
  const blank = note({ kind: "plan", week: "2026-12-21", body: N.PLAN_TEMPLATE });
  assert.match(N.problem(blank, []), /Write something/);
  const a = note({ kind: "plan", week: "2026-12-21" }), b = note({ kind: "plan", week: "2026-12-23" });
  assert.match(N.problem(b, [a]), /already have a plan/);
  assert.equal(N.problem(a, [a]), null, "editing the plan itself is fine");
});

test("a note without a title uses its first line once", () => {
  const n = note({ body: "\nWait for the retest\nIt always comes." });
  assert.equal(N.titleOf(n), "Wait for the retest");
  assert.equal(N.preview(n), "It always comes.");
  assert.equal(N.preview(note({ body: "" })), "");
});

test("a plan's preview skips headings with nothing under them", () => {
  const body = N.PLAN_TEMPLATE.replace("My levels\n", "My levels\n21,400");
  assert.equal(N.preview(note({ kind: "plan", body })), "My levels\n21,400");
  assert.equal(N.preview(note({ kind: "plan", body: N.PLAN_TEMPLATE })), "");
});

test("search needs every word, filters by kind and puts pinned notes first", () => {
  const list = [note({ id: "a", body: "ORB on NQ", updated_at: "2026-12-03" }), note({ id: "b", kind: "lesson", body: "NQ chop", updated_at: "2026-12-02" }), note({ id: "c", body: "gold", pinned: true, updated_at: "2026-12-01" })];
  const ids = (q) => N.search(list, q).map((n) => n.id);
  assert.deepEqual(ids({}), ["c", "a", "b"]);
  assert.deepEqual(ids({ text: "nq orb" }), ["a"]);
  assert.deepEqual(ids({ kind: "lesson" }), ["b"]);
});

test("a copied trade counts once, whichever copy was linked", () => {
  const all = [trade("x", { copy_group: "g", account_id: "1" }), trade("y", { copy_group: "g", account_id: "2" }), trade("z")];
  const rows = S.collapseCopies(all), n = note({ trade_ids: ["y", "gone"] });
  const linked = N.linkedTrades(n, rows, all);
  assert.equal(linked.length, 1);
  assert.equal(S.tradePnl(linked[0]), 40);
  assert.deepEqual(N.notesFor(all.slice(0, 2), [n]).map((x) => x.id), [n.id]);
  assert.deepEqual(N.notesFor([all[2]], [n]), []);
});

test("a plan picks up its own week's trades", () => {
  const rows = [trade("a", { date: "2026-12-20" }), trade("b", { date: "2026-12-21" }), trade("c", { date: "2026-12-27" }), trade("d", { date: "2026-12-28" })];
  assert.deepEqual(N.weekTrades("2026-12-21", rows).map((t) => t.id), ["b", "c"]);
});

test("the lesson changes by the day and holds still within it", () => {
  const list = ["a", "b", "c"].map((id) => note({ id, kind: "lesson" }));
  const on = (d) => N.lessonOfTheDay(list, d).id;
  assert.equal(on(new Date("2026-12-26T00:05:00")), on(new Date("2026-12-26T23:55:00")));
  assert.equal(new Set(["2026-12-26", "2026-12-27", "2026-12-28"].map((d) => on(day(d)))).size, 3);
  assert.equal(N.lessonOfTheDay([note({})]), null);
});
