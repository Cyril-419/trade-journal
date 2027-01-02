"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Cars = require("../js/cars.js");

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

test("light mode's place behind the cars is small enough for a phone and see-through at its edges", () => {
  for (const name of ["home", "page"]) {
    const file = fs.readFileSync(path.join(__dirname, "..", `cars/light/place/${name}.webp`));
    assert.ok(file.length < 110_000, `${name} is ${file.length} bytes`);
    assert.ok(file[20] & 0x10, `${name} would show a hard edge on the page`);
  }
});

test("every page's car has a close-up, small enough for a phone", () => {
  const looks = fs.readFileSync(path.join(__dirname, "..", "js", "looks.js"), "utf8");
  const cars = [...looks.match(/const PAGE_CARS = \{(.*?)\}/)[1].matchAll(/: "([\w-]+)"/g)].map((m) => m[1]);
  assert.ok(cars.length >= 7);
  for (const id of cars) for (const dir of ["cars/close", "cars/light/close"]) assert.ok(fs.statSync(path.join(__dirname, "..", dir, `${id}.webp`)).size < 110 * 1024, `${dir}/${id}`);
});

test("every car has a start screen picture and knows where its headlights are", () => {
  const start = fs.readFileSync(path.join(__dirname, "..", "js", "start.js"), "utf8");
  for (const { id } of Cars.CARS) {
    assert.ok(fs.statSync(path.join(__dirname, "..", "cars", "start", `${id}.webp`)).size < 110 * 1024, id);
    assert.match(start, new RegExp(`^ {4}"?${id}"?: \\[`, "m"), id);
  }
});

test("the pictures' version changes when a picture does, and only then", () => {
  const root = path.join(__dirname, ".."), hash = require("node:crypto").createHash("sha256");
  const files = fs.readdirSync(path.join(root, "cars"), { recursive: true }).filter((f) => f.endsWith(".webp") && !f.startsWith("3d")).map((f) => "cars/" + f.replaceAll("\\", "/"));
  for (const f of files.sort()) hash.update(f + "\0").update(fs.readFileSync(path.join(root, f)));
  assert.equal(Cars.VERSION, "?c=" + hash.digest("hex").slice(0, 10), "a car picture changed: put this value in VERSION in cars.js, or devices keep showing the old one");
});

test("the dark pictures are see-through, so the sky shows inside the arch and behind the car", () => {
  const close = fs.readdirSync(path.join(__dirname, "../cars/close")).map((f) => ({ src: "cars/close/" + f }));
  for (const c of [...Cars.CARS, ...close]) {
    const file = fs.readFileSync(path.join(__dirname, "..", c.src));
    assert.ok(file.toString("latin1", 12, 16) === "VP8X" && file[20] & 0x10, `${c.src} has a solid background`);
  }
});
