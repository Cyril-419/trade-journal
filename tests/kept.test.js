// The copy of the journal on the device must go when a person signs out.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const app = fs.readFileSync(require("node:path").join(__dirname, "..", "js", "app.js"), "utf8");

test("every way of signing out deletes the copy of the journal first", () => {
  const outs = app.split("\n").filter((l) => l.includes("Store.signOut()"));
  assert.ok(outs.length >= 2);
  for (const l of outs) assert.match(l, /await forgetJournal\(\);.*Store\.signOut\(\)/);
  assert.match(app, /"SIGNED_OUT"\) \{ forgetJournal\(\);/); // signed out by the server, or in another tab
});
