// Light and dark share one layout for the car at the top of each page: only colours may differ between them.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

test("no theme sets its own sizes or places on the page's car at the top", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "looks.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]*\[data-theme[^{}]*(?:page-car|page-top)[^{}]*)\{([^{}]*)\}/g)];
  assert.ok(rules.length >= 2);
  for (const [, selector, body] of rules) {
    const props = [...body.matchAll(/(?:^|;)\s*([\w-]+)\s*:/g)].map((m) => m[1]);
    const moving = props.filter((p) => !/^(background|box-shadow|mix-blend-mode|(-webkit-)?mask-[\w-]+)$/.test(p));
    assert.deepEqual(moving, [], `${selector.trim()} would move things when you switch between light and dark`);
  }
});
