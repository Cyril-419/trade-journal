// The update pill: who sees it, what it says, and that each announced update is wired up.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { pick, MAX_NOTES } = require("../js/updates.js");

const root = path.join(__dirname, "..");
const note = (title) => ({ title, text: "x" });
const list = [{ id: "2026-12-30", notes: [note("c"), note("d")] }, { id: "2026-12-29", notes: [note("b")] }, { id: "2026-12-28", notes: [note("a")] }];
const titles = (p) => p.notes.map((n) => n.title);

test("an old page is told to refresh, with the notes it missed", () => {
  const p = pick(list, "2026-12-29", "2026-12-29");
  assert.equal(p.kind, "refresh");
  assert.deepEqual(titles(p), ["c", "d"]);
  assert.deepEqual(titles(pick(list, "2026-12-28", "2026-12-28")), ["c", "d", "b"]);
  assert.equal(pick(list, "2026-12-28", null).notes.length, MAX_NOTES);
});

test("a page that is already new only offers the notes", () => {
  assert.equal(pick(list, "2026-12-30", "2026-12-29").kind, "updated");
});

test("nothing shows once the update was closed or read, or when the list is behind the page", () => {
  assert.equal(pick(list, "2026-12-30", "2026-12-30"), null);
  assert.equal(pick(list, "2026-12-28", "2026-12-30"), null);
  assert.equal(pick(list, "2026-12-31", "2026-12-29"), null);
  assert.equal(pick([], "2026-12-30", null), null);
});

test("updates.json is newest first with short notes, and index.html is on the newest one", () => {
  const updates = JSON.parse(fs.readFileSync(path.join(root, "updates.json"), "utf8"));
  const ids = updates.map((u) => u.id);
  assert.deepEqual(ids, [...new Set(ids)].sort().reverse());
  for (const u of updates) {
    assert.match(u.id, /^\d{4}-\d\d-\d\d[b-z]?$/);
    assert.ok(u.notes.length >= 1 && u.notes.length <= MAX_NOTES, `${u.id} has ${u.notes.length} notes`);
    for (const n of u.notes) assert.ok(n.title.length <= 40 && n.text.length <= 90, `"${n.title}" is too long`);
  }
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.equal(html.match(/<meta name="update" content="([^"]+)"/)[1], ids[0]);
});
