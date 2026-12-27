"use strict";
const test = require("node:test");
const assert = require("node:assert");
const Sounds = require("../js/sounds.js");

test("wins, losses and break even pick the right sound", () => {
  assert.equal(Sounds.kindFor(120), "win");
  assert.equal(Sounds.kindFor(-0.5), "loss");
  assert.equal(Sounds.kindFor(0), null);
});

test("trade sounds stop at 7 seconds and payouts at 10", () => {
  assert.deepEqual(Sounds.span("win", 200, 0), { from: 0, length: 7 });
  assert.deepEqual(Sounds.span("loss", 200, 30), { from: 30, length: 7 });
  assert.deepEqual(Sounds.span("payout", 200, 61.5), { from: 61.5, length: 10 });
});

test("a start past the end or a bad one still plays something", () => {
  assert.deepEqual(Sounds.span("win", 3, 99), { from: 2.5, length: 0.5 });
  assert.deepEqual(Sounds.span("win", 3, "abc"), { from: 0, length: 3 });
  assert.deepEqual(Sounds.span("win", 3, -4), { from: 0, length: 3 });
  assert.deepEqual(Sounds.span("win", 0.2, 0), { from: 0, length: 0.2 });
});

test("only the part that plays is saved, as a WAV", () => {
  const data = new Float32Array(1000 * 20).fill(0.5);
  const out = Sounds.wav({ sampleRate: 1000, numberOfChannels: 1, length: data.length, getChannelData: () => data }, Sounds.span("win", 20, 5));
  assert.equal(out.byteLength, 44 + 7000 * 2);
  assert.equal(Buffer.from(out).toString("latin1", 0, 4), "RIFF");
  assert.equal(new DataView(out).getInt16(44, true), 16383);
});
