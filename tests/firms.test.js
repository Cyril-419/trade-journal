"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const F = require("../js/firms.js"), P = require("../js/presets.js");

test("every firm with presets has a logo, and each logo's picture is there", () => {
  for (const firm of P.firms()) assert.ok(F.logo(firm), firm);
  for (const [name] of F.LOGOS) assert.ok(fs.existsSync(path.join(__dirname, "..", "firms", `${name}.webp`)), name);
});

test("the ways people write a firm's name lead to its logo, and other firms have none", () => {
  assert.equal(F.logo("Apex Trader Funding"), F.logo("apex"));
  assert.equal(F.logo("MFFU"), F.logo("MyFundedFutures"));
  assert.equal(F.logo("Lucid"), F.logo("Lucid Trading"));
  assert.equal(F.logo("TPT"), F.logo("Take Profit Trader"));
  for (const other of ["", null, "Other", "Earn2Trade"]) assert.equal(F.logo(other), null);
});
