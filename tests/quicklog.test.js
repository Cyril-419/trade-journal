"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { parse } = require("../js/quicklog.js");
const has = (text, want, opt) => { const got = parse(text, opt); for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `${text}: ${k}`); };

test("the usual ways to write a trade", () => {
  const t = { symbol: "MNQ", side: "long", qty: 2, entry: 21050, exit: 21080, missing: [], extra: "" };
  has("MNQ long 2, 21050 to 21080", t);
  has("mnq long 2 21,050 to 21,080", t);
  has("2 mnq long 21050 21080", t);
  has("bought 2 MNQ at 21050 out at 21080", t);
  has("long 2 contracts mnq 21050-21080", t);
  has("mnq x2 long 21050 -> 21080", t);
});

test("stop, target, fees, time and setup", () => {
  has("es short 1 5920.25 to 5912 stop 5925 tp 5905 fees 4.5 9:35 orb", { symbol: "ES", side: "short", qty: 1, entry: 5920.25, exit: 5912, stop: 5925, target: 5905, fees: 4.5, entry_time: "09:35", setup: "ORB", extra: "" }, { setups: ["ORB", "VWAP reclaim"] });
  has("nq long 21050 21060 at 2:05 pm vwap reclaim", { qty: 1, entry_time: "14:05", setup: "VWAP reclaim" }, { setups: ["VWAP", "VWAP reclaim"] });
});

test("short exits and points", () => {
  has("mnq long 3 21050 to 80", { qty: 3, entry: 21050, exit: 21080 });
  has("mnq long 21050 to 80", { qty: 1, entry: 21050, exit: 21080 });
  has("mnq short 21050 +30", { exit: 21020 });
  has("mnq long 2 21050 -12.5 pts", { qty: 2, exit: 21037.5 });
});

test("gold, and the last instrument when none is named", () => {
  has("gold long 1 4100.5 to 4108", { symbol: "GC", entry: 4100.5, exit: 4108 });
  has("micro gold short 5 4100 to 4090", { symbol: "MGC", qty: 5 });
  has("long 21050 to 21060", { symbol: "MNQ" }, { symbol: "MNQ" });
});

test("says what's missing and what it didn't understand", () => {
  has("mnq 21050", { missing: ["long or short", "your exit"] });
  has("", { missing: ["the instrument", "long or short", "your entry", "your exit"], extra: "" });
  has("mnq long 21050 to 21080 felt rushed", { extra: "felt rushed" });
});
