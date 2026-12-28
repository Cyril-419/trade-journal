// Numbers counting up after a refresh: which ones count, and what they look like on the way.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { parts, textAt } = require("../js/tally.js");

const at = (text, k, every) => { const p = parts(text, every); return p && textAt(p, k); };

test("results count and keep their shape", () => {
  assert.equal(at("+$5,302.50", 0), "+$0.00");
  assert.equal(at("-$3,074.35", 0.5), "-$1,537.18");
  assert.equal(at("+1.99R", 0), "+0.00R");
  assert.equal(at("63%", 0.5), "32%");
  assert.equal(at("+1.1k", 0), "+0.0k");
  assert.equal(at("−386", 0.5, true), "−193");
  assert.equal(at("60 trades · Net +$5,302.50 · Win rate 53.3%", 0), "60 trades · Net +$0.00 · Win rate 0.0%");
});

test("a finished count is exactly the number that was there", () => {
  for (const text of ["+$5,302.50", "-$0.07", "$1,500", "53.3%", "-$361.14 avg loss · 1.33x", "+12k"]) assert.equal(at(text, 1), text);
  for (const text of ["21W · 19L", "9/20", "16 of 20", "1.52"]) assert.equal(at(text, 1, true), text);
});

test("the total in 9/20 and 16 of 20 holds still", () => {
  assert.equal(at("9/20", 0, true), "0/20");
  assert.equal(at("16 of 20", 0, true), "0 of 20");
});

test("dates, names, prices, times and zeros don't count", () => {
  for (const text of ["2026-12-28", "Dec 22, 2026", "Demo 50K eval", "21,429.25", "9:30 PM", "closes in 4h 33m", "$0.00", "0%", "–", "S&P 500"]) assert.equal(parts(text), null, text);
});
