// The light / dark switch must start at the button and end with the whole screen covered.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { pools, outline } = require("../js/spread.js");

test("the liquid starts at the button and ends covering the whole screen", () => {
  for (const [width, height] of [[390, 844], [1440, 900], [2560, 1300]]) {
    for (const [x, y] of [[width - 40, 60], [width / 2, height / 2], [0, height]]) {
      const frames = pools({ x, y, width, height });
      assert.deepEqual(frames[0], [[x, y, 0]]);
      const last = outline(frames.at(-1), { width, height });
      assert.equal(last.split("M").length, 2, "one outline, no holes");
      const points = [...last.matchAll(/Q(\S+) (\S+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      // Every point of the last outline is off the screen, on all four sides.
      assert.ok(points.every(([px, py]) => px <= 0 || py <= 0 || px >= width || py >= height), `screen not covered from ${x},${y}`);
      assert.ok(points.some(([px]) => px <= 0) && points.some(([px]) => px >= width) && points.some(([, py]) => py <= 0) && points.some(([, py]) => py >= height));
    }
  }
});

test("a drop on its own gets its own outline, and joins the pool when close", () => {
  const screen = { width: 400, height: 800 };
  const count = (circles) => outline(circles, screen).split("M").length - 1;
  assert.equal(count([[100, 100, 60], [300, 600, 30]]), 2);
  assert.equal(count([[100, 100, 60], [185, 100, 30]]), 1);
});
