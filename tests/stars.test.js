// The sky behind Home: the same on every refresh, on the screen, and never too bright.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { sky, shot, crossing, pick, PEAK } = require("../js/stars.js");

test("the still sky is the same every time, stays on the screen and stays faint", () => {
  const a = sky(393, 852);
  assert.deepEqual(a, sky(393, 852));
  assert.ok(a.length > 200);
  for (const s of a) assert.ok(s.x >= 0 && s.x <= 393 && s.y >= 0 && s.y <= 852 && s.alpha <= 0.5);
});

test("shooting stars never go over 70% opacity and always move forwards", () => {
  assert.equal(PEAK, 0.7);
  for (let i = 0; i < 500; i++) for (const make of [shot, crossing]) { const s = make(1440, 900); assert.ok(s.alpha > 0 && s.alpha <= PEAK && s.ms > 0 && s.end > s.begin && Number.isFinite(s.end)); }
});

test("no more than two shooting stars fly the same way at once", () => {
  for (const [w, h] of [[1440, 900], [393, 852]]) {
    let live = [], sent = 0;
    for (let t = 0; t < 600000; t += w > 860 ? 532 : 875) { // ten minutes at the usual pace
      live = live.filter((s) => s.until > t);
      const s = pick(w, h, live.map((l) => l.angle));
      if (s) { sent++; live.push({ angle: s.angle, until: t + s.ms }); }
      for (const a of live) assert.ok(live.filter((b) => ((b.angle - a.angle) % 360 + 360) % 360 <= 45).length <= 2);
    }
    assert.ok(sent > (600000 / (w > 860 ? 532 : 875)) * 0.97, "hardly any should be skipped");
  }
});
