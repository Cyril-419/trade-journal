"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Sounds = require("../sounds.js");

test("wins, losses and break even pick the right sound", () => {
  assert.equal(Sounds.kindFor(120), "win");
  assert.equal(Sounds.kindFor(-0.5), "loss");
  assert.equal(Sounds.kindFor(0), null);
});

test("trade sounds stop at 7 seconds and payouts at 10", () => {
  assert.deepEqual(Sounds.span("win", 200, 0), { from: 0, length: 7 });
  assert.deepEqual(Sounds.span("loss", 200, 30), { from: 30, length: 7 });
  assert.deepEqual(Sounds.span("payout", 200, 61.5), { from: 61.5, length: 10 });
});

test("a start past the end or a bad one still plays something", () => {
  assert.deepEqual(Sounds.span("win", 3, 99), { from: 2.5, length: 0.5 });
  assert.deepEqual(Sounds.span("win", 3, "abc"), { from: 0, length: 3 });
  assert.deepEqual(Sounds.span("win", 3, -4), { from: 0, length: 3 });
  assert.deepEqual(Sounds.span("win", 0.2, 0), { from: 0, length: 0.2 });
});

test("every built-in sound is in the repo", () => {
  for (const kind of Object.keys(Sounds.KINDS)) assert.ok(fs.statSync(path.join(__dirname, "..", "sounds", kind + ".mp3")).size > 5000);
});
