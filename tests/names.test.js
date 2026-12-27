// The page's scripts share one space for names. Two files declaring the same one stops the app from opening.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

test("no two scripts declare the same name", () => {
  const files = [...fs.readFileSync(path.join(root, "index.html"), "utf8").matchAll(/<script src="(js\/[\w-]+\.js)/g)].map((m) => m[1]);
  assert.ok(files.includes("js/app.js"));
  const owner = new Map(), clashes = [];
  for (const f of files) {
    for (const [, name] of fs.readFileSync(path.join(root, f), "utf8").matchAll(/^(?:async )?(?:const|let|function\*?|class) +(\w+)/gm)) {
      if (owner.has(name)) clashes.push(`${name} (${owner.get(name)} and ${f})`);
      owner.set(name, f);
    }
  }
  assert.deepEqual(clashes, []);
});
