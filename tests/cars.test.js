"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Cars = require("../cars.js");

const monday = new Date(2026, 11, 21, 9);
const onDay = (n) => new Date(2026, 11, 21 + n, 9);

test("every day of the week starts with a different car", () => {
  const seen = new Set([0, 1, 2, 3, 4, 5, 6].map((n) => Cars.forDate({}, onDay(n)).id));
  assert.equal(seen.size, 7);
});

test("a day's pick changes only that day", () => {
  const settings = { carWeek: Object.assign([...Cars.DEFAULT_WEEK], { 1: "gwagon" }) };
  assert.equal(Cars.forDate(settings, monday).id, "gwagon");
  assert.equal(Cars.forDate(settings, onDay(1)).id, Cars.DEFAULT_WEEK[2]);
});

test("one car for every day wins over the week", () => {
  for (let n = 0; n < 7; n++) assert.equal(Cars.forDate({ carAlways: "laferrari" }, onDay(n)).id, "laferrari");
});

test("a saved car that no longer exists falls back to that day's default", () => {
  assert.equal(Cars.forDate({ carAlways: "gone", carWeek: ["x", "gone"] }, monday).id, Cars.DEFAULT_WEEK[1]);
});

test("every car has its picture, small enough for a phone", () => {
  for (const c of Cars.CARS) {
    const size = fs.statSync(path.join(__dirname, "..", c.src)).size;
    assert.ok(size < 90_000, `${c.src} is ${size} bytes`);
    assert.ok(fs.statSync(path.join(__dirname, "..", c.ink)).size < 30_000, `${c.ink} is too big`);
    assert.ok(fs.statSync(path.join(__dirname, "..", c.light.src)).size < 110_000, `${c.light.src} is too big`);
    assert.ok(fs.statSync(path.join(__dirname, "..", c.light.ink)).size < 30_000, `${c.light.ink} is too big`);
  }
});

test("every page's car has a close-up, small enough for a phone", () => {
  const looks = fs.readFileSync(path.join(__dirname, "..", "looks.js"), "utf8");
  const cars = [...looks.match(/const PAGE_CARS = \{(.*?)\}/)[1].matchAll(/: "([\w-]+)"/g)].map((m) => m[1]);
  assert.ok(cars.length >= 7);
  for (const id of cars) for (const dir of ["cars/close", "cars/light/close"]) assert.ok(fs.statSync(path.join(__dirname, "..", dir, `${id}.webp`)).size < 110 * 1024, `${dir}/${id}`);
});

test("every car has a start screen picture and knows where its headlights are", () => {
  const start = fs.readFileSync(path.join(__dirname, "..", "start.js"), "utf8");
  for (const { id } of Cars.CARS) {
    assert.ok(fs.statSync(path.join(__dirname, "..", "cars", "start", `${id}.webp`)).size < 110 * 1024, id);
    assert.match(start, new RegExp(`^ {4}"?${id}"?: \\[`, "m"), id);
  }
});
