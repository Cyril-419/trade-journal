// The light / dark switch must start at the button and end with the whole screen covered.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { outlines } = require("../js/spread.js");

const inside = ([x, y], shape) => {
  let hit = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i], [bx, by] = shape[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};

test("the colour starts at the button and ends covering every corner", () => {
  for (const [width, height] of [[390, 844], [1440, 900], [2560, 1300]]) {
    for (const [x, y] of [[width - 40, 60], [width / 2, height / 2], [0, height]]) {
      const shapes = outlines({ x, y, width, height });
      assert.ok(shapes[0].every(([px, py]) => Math.hypot(px - x, py - y) < 1));
      for (const corner of [[0, 0], [width, 0], [0, height], [width, height]]) assert.ok(inside(corner, shapes.at(-1)), `${corner} left uncovered from ${x},${y}`);
      assert.ok(shapes.every((s) => s.length === shapes[0].length)); // or the browser can't move between them
    }
  }
});
