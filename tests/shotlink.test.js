"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../js/shotlink.js");
const S = require("../js/stats.js");

test("TradingView share links turn into their picture", () => {
  const img = "https://s3.tradingview.com/snapshots/a/AbC123xy.png";
  for (const link of ["https://www.tradingview.com/x/AbC123xy/", "http://tradingview.com/x/AbC123xy", " www.tradingview.com/x/AbC123xy/ ", "https://in.tradingview.com/x/AbC123xy/?a=1"])
    assert.equal(L.imageUrl(link), img, link);
  assert.equal(L.imageUrl(img), img);
});

test("other links are kept, but only known sites show a picture", () => {
  assert.equal(L.imageUrl("https://i.imgur.com/abcde12.jpg"), "https://i.imgur.com/abcde12.jpg");
  assert.equal(L.imageUrl("https://imgur.com/abcde12"), "https://i.imgur.com/abcde12.png");
  assert.equal(L.imageUrl("https://www.tradingview.com/chart/NQ1!/qdazKFlf-idea/"), null);
  assert.ok(L.isLink("https://www.tradingview.com/chart/abc/"));
  assert.equal(L.imageUrl("https://example.com/chart.png"), null);
  assert.equal(L.imageUrl("https://tradingview.com.evil.example/x/AbC123xy/"), null);
  assert.equal(L.site("https://www.tradingview.com/x/AbC123xy/"), "tradingview.com");
});

test("unsafe or broken links are refused", () => {
  for (const bad of ["", "nq long", "hello", "javascript:alert(1)", "data:image/png;base64,AAAA", "ftp://a.com/x", "https://a:b@example.com/", "https://example.com/" + "a".repeat(600)])
    assert.equal(L.clean(bad), null, bad);
  assert.equal(L.isLink("3f1c/abc.jpg"), false);
  assert.equal(L.isLink("data:image/jpeg;base64,AAAA"), false);
});

test("the page's security policy allows exactly the picture sites", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const imgSrc = html.match(/img-src ([^;]+);/)[1].split(" ").filter((x) => /^https:/.test(x) && !x.includes("supabase"));
  assert.deepEqual(imgSrc, [...L.IMAGE_HOSTS.map((h) => "https://" + h), "https://i.ytimg.com"]); // the last one is the Playbook's video pictures
});

test("a picture link survives a CSV round trip, and nothing else gets in that way", () => {
  const link = "https://www.tradingview.com/x/AbC123xy/";
  const base = S.normalizeTrade({ date: "2026-12-01", symbol: "NQ", side: "long", qty: 1, entry: 21000, exit: 21010 });
  assert.equal(S.fromCsv(S.toCsv([{ ...base, screenshot: link }])).trades[0].screenshot, link);
  assert.ok(!S.toCsv([{ ...base, screenshot: "user/file.jpg" }]).includes("file.jpg"));
  const csv = (v) => `date,symbol,side,qty,entry,exit,screenshot\n2026-12-01,NQ,long,1,21000,21010,${v}`;
  assert.equal(S.fromCsv(csv("javascript:alert(1)")).trades[0].screenshot, null);
  assert.equal(S.fromCsv(csv("someone/else.jpg")).trades[0].screenshot, null);
});

// The database checks pictures too. If its rule forgets links, saving one fails in the shared journal.
test("the database rule accepts picture links as well as uploads", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../supabase/schema.sql"), "utf8");
  const rule = sql.match(/function public\.check_trade_screenshot\(\)[\s\S]*?end \$\$;/)[0];
  assert.match(rule, /'\^https:\/\//);
  assert.match(rule, /user_id::text/);
});
