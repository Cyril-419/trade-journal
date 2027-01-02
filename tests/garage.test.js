// The garage on the Payouts page: a car for every $10,000 paid out.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const G = require("../js/garage.js");

const root = path.join(__dirname, "..");
const pay = (...amounts) => amounts.map((amount, i) => ({ id: "p" + i, amount }));

test("nothing paid out: no cars, and the first is fully see-through", () => {
  const s = G.standing([]);
  assert.deepEqual(s, { total: 0, own: 0, into: 0 });
  assert.equal(G.fill(s, 0), 0);
  assert.equal(G.toGo(s, 0), 10000);
});

test("the first payout fills the front however small, and the rest follows the money", () => {
  assert.ok(G.fill(G.standing(pay(50)), 0) >= 0.3);
  assert.ok(Math.abs(G.fill(G.standing(pay(5000)), 0) - 0.65) < 1e-9);
  assert.equal(G.fill(G.standing(pay(5000)), 1), 0);
});

test("each $10,000 unlocks the next car, to the cent", () => {
  assert.equal(G.standing(pay(9999.99)).own, 0);
  assert.deepEqual(G.standing(pay(9999.99, 0.01)), { total: 10000, own: 1, into: 0 });
  const s = G.standing(pay(12000, 11500.5));
  assert.deepEqual(s, { total: 23500.5, own: 2, into: 3500.5 });
  assert.deepEqual([0, 1].map((i) => G.fill(s, i)), [1, 1]);
  assert.equal(G.toGo(s, 2), 6499.5);
  assert.equal(G.toGo(s, 3), 16499.5);
});

test("after the last car there is nothing left to fill", () => {
  const s = G.standing(pay(90000));
  assert.deepEqual([s.own, s.into, G.toGo(s, 3)], [G.CARS.length, 0, 0]);
});

test("amounts saved as text still add up", () => assert.equal(G.standing([{ amount: "10000.00" }, { amount: "250.5" }]).total, 10250.5));

test("only payouts you haven't watched count as new, and only a new one unlocks a car", () => {
  const list = pay(6000, 5000, 400);
  assert.deepEqual([G.fresh(list, ["p0"]).list.length, G.fresh(list, ["p0"]).unlocked], [2, 0]);
  assert.equal(G.fresh(list, ["p0", "p1"]).unlocked, null);
  assert.deepEqual(G.fresh(list, ["p0", "p1", "p2"]), { list: [], unlocked: null });
  assert.equal(G.fresh(pay(31000), undefined).unlocked, 2);
});

test("every car has its model, small picture and credit", () => {
  const credits = fs.readFileSync(path.join(root, "cars/CREDITS.txt"), "utf8");
  for (const { id } of G.CARS) {
    assert.ok(fs.statSync(path.join(root, `cars/3d/${id}.bin`)).size > 1e6, id);
    assert.ok(fs.existsSync(path.join(root, `cars/3d/${id}.webp`)), id);
    assert.match(credits, new RegExp(`^3d/${id}\\.bin`, "m"));
  }
});

test("the 3D files' version changes when one of them does", () => {
  const hash = require("node:crypto").createHash("sha256");
  for (const f of fs.readdirSync(path.join(root, "cars/3d")).sort()) hash.update(`cars/3d/${f}\0`).update(fs.readFileSync(path.join(root, "cars/3d", f)));
  assert.equal(G.VERSION, "?c=" + hash.digest("hex").slice(0, 10), "a file in cars/3d changed: put this value in VERSION in garage.js");
});
