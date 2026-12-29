// The Cyn mark is written in three places: the page's symbol, the browser tab icon, and js/mark.js for cards and the PDF.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Mark = require("../js/mark.js");

test("the page, the tab icon and the cards all draw the same mark", () => {
  for (const f of ["index.html", "favicon.svg"]) assert.ok(fs.readFileSync(path.join(__dirname, "..", f), "utf8").includes(`d="${Mark.PATH}"`), f);
});

test("every point of the mark is inside its 100 x 100 box", () => {
  const shapes = Mark.shapes();
  assert.ok(shapes.length > 1);
  for (const [x, y] of shapes.flat()) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, `${x}, ${y}`);
});
