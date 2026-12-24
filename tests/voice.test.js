"use strict";
const test = require("node:test");
const assert = require("node:assert");
const V = require("../voice.js");

test("the butler's line fits the page, the hour and the day's result", () => {
  assert.equal(V.mood("home", { hour: 8 }), "morning");
  assert.equal(V.mood("home", { hour: 2 }), "night");
  assert.equal(V.mood("home", { hour: 8, pnl: 250 }), "up");
  assert.equal(V.mood("home", { hour: 8, pnl: -10 }), "down");
  assert.equal(V.mood("calendar", { hour: 8, pnl: -10 }), "calendarDown");
  assert.equal(V.mood("calendar", { hour: 8 }), "calendar");
  assert.equal(V.mood("journal", { hour: 8, pnl: 99 }), "journal");
});

test("names take turns, and every line fills in", () => {
  const who = V.names("Sam", " Ace ,, ");
  assert.deepEqual(who, ["Sam", "Ace"]);
  assert.match(V.line("morning", who, 0), /Sam/);
  assert.match(V.line("morning", who, 1), /Ace/);
  for (const key of Object.keys(V.LINES)) for (let i = 0; i < 6; i++) assert.doesNotMatch(V.line(key, who, i), /[{}]|undefined/);
  for (const tone of ["up", "down", "flat", "odd"]) for (let i = 0; i < 8; i++) {
    assert.doesNotMatch(V.caption(tone, i), /[{}]|undefined/);
    assert.equal(V.story(tone, i).length, 2);
  }
});
