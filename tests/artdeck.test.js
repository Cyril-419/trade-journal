"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ArtDeck = require("../js/artdeck.js");
const Art = require("../js/art-list.js");

const dir = path.join(__dirname, "..", "art");

test("every picture shows once before any comes back", () => {
  for (const tone of ["up", "down", "flat"]) {
    const total = Art.LIST.filter((a) => tone === "flat" || a.tone === tone).length;
    let seen = [];
    const shown = [];
    for (let i = 0; i < total; i++) { const n = ArtDeck.next(Art.LIST, tone, seen); shown.push(n.art.id); seen = n.seen; }
    assert.equal(new Set(shown).size, total);
    const again = ArtDeck.next(Art.LIST, tone, seen, () => 0.999);
    assert.notEqual(again.art.id, shown.at(-1), "the same picture came up twice in a row");
    assert.equal(again.seen.length, 1);
  }
});

test("wins get win pictures and losses get loss pictures", () => {
  let seen = [];
  for (let i = 0; i < 300; i++) {
    const tone = i % 2 ? "up" : "down", n = ArtDeck.next(Art.LIST, tone, seen);
    assert.equal(n.art.tone, tone);
    seen = n.seen;
  }
  assert.ok(seen.length <= Art.LIST.length, "the list of shown pictures keeps growing");
});

test("a picture that was taken out later doesn't get in the way", () => {
  const n = ArtDeck.next([{ id: "a", tone: "up" }], "up", ["gone", "a"]);
  assert.equal(n.art.id, "a");
  assert.equal(ArtDeck.next([], "up", ["a"]).art, null);
});

test("there are at least 100 pictures, each with its file and its credit, and no spare files", () => {
  assert.ok(Art.LIST.length >= 100, `only ${Art.LIST.length}`);
  assert.equal(new Set(Art.LIST.map((a) => a.id)).size, Art.LIST.length);
  const credits = fs.readFileSync(path.join(dir, "CREDITS.txt"), "utf8");
  for (const a of Art.LIST) {
    assert.ok(a.title && a.artist && ["up", "down"].includes(a.tone), a.id);
    assert.ok(fs.statSync(path.join(dir, `${a.id}.webp`)).size < 460_000, `${a.id} is too big for a phone`);
    assert.ok(credits.includes(`${a.id}.webp`), `${a.id} has no credit`);
  }
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith(".webp")).length, Art.LIST.length);
});
