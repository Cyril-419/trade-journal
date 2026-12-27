"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../js/stats.js");
const B = require("../js/playbook.js");
const trade = (setup, exit) => S.normalizeTrade({ user_id: "me", date: "2026-12-22", symbol: "MNQ", side: "long", qty: 1, entry: 21000, exit, setup });

test("every way YouTube writes a link, and nothing else", () => {
  const id = "dQw4w9WgXcQ";
  for (const l of [`https://www.youtube.com/watch?v=${id}&t=30s`, `youtu.be/${id}?si=x`, `https://m.youtube.com/shorts/${id}`, `https://youtube.com/live/${id}`]) assert.equal(B.videoId(l), id, l);
  for (const l of ["", "https://vimeo.com/1234", "https://youtube.com/@someone", `https://evil.com/watch?v=${id}`, "javascript:alert(1)"]) assert.equal(B.videoId(l), null, l);
});

test("a rule can start with its moment in the video", () => {
  assert.deepEqual(B.lines("2:13 Wait for the close\n\nStop goes under the range\n1:02:05 - Add here"), [
    { time: "2:13", at: 133, text: "Wait for the close" }, { time: "", at: null, text: "Stop goes under the range" }, { time: "1:02:05", at: 3725, text: "Add here" }]);
});

test("setups from trades and pages come together whatever the capitals", () => {
  const list = B.list([B.normalize({ name: "ORB" }), B.normalize({ name: "Unused" })], [trade("orb", 21010), trade("VWAP", 21050), trade("", 21050)]);
  assert.deepEqual(list.map((x) => [x.name, x.trades.length, Boolean(x.page)]), [["VWAP", 1, false], ["ORB", 1, true], ["Unused", 0, true]]);
});

test("one page a setup", () => {
  const a = B.normalize({ name: "ORB" });
  assert.match(B.problem(B.normalize({ name: "orb " }), [a]), /already/);
  assert.equal(B.problem(a, [a]), null);
  assert.match(B.problem(B.normalize({ name: "x", video: "https://vimeo.com/1" }), []), /YouTube/);
});
