// The sky behind Home: the same on every refresh, on the screen, and never too bright.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { sky, shot, aside, pick, streak, struggling, PEAK } = require("../js/stars.js");

test("the still sky is the same every time, stays on the screen and stays faint", () => {
  const a = sky(393, 852);
  assert.deepEqual(a, sky(393, 852));
  assert.ok(a.length > 200);
  for (const s of a) assert.ok(s.x >= 0 && s.x <= 393 && s.y >= 0 && s.y <= 852 && s.alpha <= 0.5);
});

test("shooting stars never go over 70% opacity and always move forwards", () => {
  assert.equal(PEAK, 0.7);
  for (let i = 0; i < 500; i++) for (const make of [shot, aside]) { const s = make(1440, 900); assert.ok(s.alpha > 0 && s.alpha <= PEAK && s.ms > 0 && s.end > s.begin && Number.isFinite(s.end)); }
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

test("the sky gives way when the device can't keep up, but not on a phone saving power", () => {
  assert.equal(struggling(0, 16.7, 0), false);
  assert.equal(struggling(0, 8.3, 0), false);
  assert.equal(struggling(0, 33, 0), true); // draws half as often...
  assert.equal(struggling(1, 33, 0), false); // ...and that is enough
  assert.equal(struggling(1, 35, 9), true);
  assert.equal(struggling(2, 60, 14), true);
});

test("a shooting star is always drawn in one piece, with its head in front", () => {
  for (let i = 0; i < 200; i++) for (const make of [shot, aside]) {
    const s = make(1440, 900), c = Math.cos(s.angle * Math.PI / 180), n = Math.sin(s.angle * Math.PI / 180);
    let head = -Infinity;
    for (let p = 0; p <= 1; p += 0.05) {
      const q = streak(s, p), now = (q[20] - s.x) * c + (q[21] - s.y) * n;
      assert.ok(q.length === 24 && q.every(Number.isFinite));
      assert.ok(now >= head && now > (q[0] - s.x) * c + (q[1] - s.y) * n);
      assert.ok(Math.floor(q[3]) <= 700);
      head = now;
    }
  }
});

test("no part of the screen looks empty next to the rest, all through the drift", () => {
  for (const [w, h] of [[1440, 900], [1920, 1080], [393, 852]]) {
    const cells = Array(12).fill(0);
    for (const s of sky(w, h)) for (let age = 0; age < 1; age += 0.05) {
      const near = 2.4 ** age, x = w * 0.5 + (s.x - w * 0.5) * near, y = h * 0.42 + (s.y - h * 0.42) * near; // as SKY in stars.js moves them
      if (x >= 0 && y >= 0 && x < w && y < h) cells[Math.floor(y / h * 3) * 4 + Math.floor(x / w * 4)] += Math.min(1, age / 0.25) * Math.min(1, (1 - age) / 0.3);
    }
    const usual = cells.reduce((a, b) => a + b) / 12;
    assert.ok(Math.min(...cells) > usual * 0.6, `${w}x${h}: ${cells.map((c) => (c / usual).toFixed(2))}`);
  }
});
