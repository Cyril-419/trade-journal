"use strict";
const test = require("node:test");
const assert = require("node:assert");
const N = require("../js/news.js");
const D = require("../js/news-data.js");
const ny = (iso) => Date.parse(iso); // written with an offset

test("releases land at the right moment, in winter and in summer", () => {
  const at = (key) => new Date(N.events().find((e) => e.key === key).ms).toISOString();
  assert.equal(at("cpi 2027-01-13"), "2027-01-13T13:30:00.000Z");
  assert.equal(at("cpi 2027-07-14"), "2027-07-14T12:30:00.000Z");
  assert.equal(at("fomc 2027-03-17"), "2027-03-17T18:00:00.000Z"); // New York has already changed its clocks
  assert.equal(at("ecb 2027-03-18"), "2027-03-18T13:15:00.000Z"); // Frankfurt hasn't yet
  assert.equal(at("boe 2027-06-17"), "2027-06-17T11:00:00.000Z");
});

test("the hand-copied dates hold together", () => {
  for (const r of D.RELEASES) {
    assert.ok(D.SOURCES[r.source], `${r.id} has no source`);
    assert.ok(N.place(r.place), `${r.id} has no place`);
    assert.deepEqual([...new Set(r.dates)].sort(), r.dates, `${r.id} dates are repeated or out of order`);
    for (const d of r.dates) assert.ok(![0, 6].includes(new Date(d + "T12:00Z").getUTCDay()), `${r.id} ${d} is on a weekend`);
  }
  // The Fed's own rule: minutes come out three weeks after the decision.
  const [fomc, minutes] = ["fomc", "minutes"].map((id) => D.RELEASES.find((r) => r.id === id).dates);
  for (const d of fomc) assert.ok(minutes.includes(new Date(Date.parse(d + "T12:00Z") + 21 * N.DAY).toISOString().slice(0, 10)), `no minutes for ${d}`);
});

test("a day's risk follows its biggest release", () => {
  assert.equal(N.risk(ny("2027-01-13T06:00-05:00")).level, "Extreme"); // CPI
  assert.equal(N.risk(ny("2027-01-14T06:00-05:00")).level, "High"); // PPI
  assert.equal(N.risk(ny("2027-02-02T06:00-05:00")).level, "Medium"); // job openings
  assert.equal(N.risk(ny("2027-01-02T06:00-05:00")).level, "Low");
  assert.equal(N.risk(ny("2027-01-12T17:59-05:00")).level, "Low");
  assert.equal(N.risk(ny("2027-01-12T18:01-05:00")).level, "Extreme"); // the 13th's session has opened
});

test("the warning counts down, holds after the release, then moves on", () => {
  const w = (iso) => N.warning(ny(iso));
  assert.equal(w("2027-01-10T08:30-05:00").stage, "later");
  assert.equal(w("2027-01-12T09:00-05:00").stage, "soon");
  assert.equal(w("2027-01-13T08:10-05:00").stage, "now");
  assert.deepEqual([w("2027-01-13T08:35-05:00").stage, w("2027-01-13T08:35-05:00").event.id], ["out", "cpi"]);
  assert.equal(w("2027-01-13T08:46-05:00").event.id, "ppi");
  // The press conference is 30 minutes behind the decision, so it takes over as the thing to watch.
  assert.deepEqual([w("2027-01-27T14:05-05:00").stage, w("2027-01-27T14:05-05:00").event.id], ["now", "presser"]);
  assert.equal(w("2028-06-01T09:00-04:00"), null);
});

test("the banner rests for an hour, with one extra run when a release is close", () => {
  const at = (iso) => { const now = ny(iso); return [N.warning(now), now]; };
  const due = (iso, seen) => N.bannerDue(at(iso)[0], seen, ny(iso));
  assert.equal(due("2027-01-13T07:00-05:00", null), true);
  const seen = N.bannerSeen(at("2027-01-13T07:30-05:00")[0], null, ny("2027-01-13T07:30-05:00"));
  assert.equal(due("2027-01-13T07:50-05:00", seen), false);
  assert.equal(due("2027-01-13T08:05-05:00", seen), true); // CPI in 25 minutes
  const again = N.bannerSeen(at("2027-01-13T08:05-05:00")[0], seen, ny("2027-01-13T08:05-05:00"));
  assert.equal(due("2027-01-13T08:20-05:00", again), false);
  assert.equal(due("2027-01-13T08:35-05:00", again), false);
  assert.equal(due("2027-01-13T09:06-05:00", again), true);
  assert.equal(due("2027-01-13T06:00-05:00", again), true); // a clock set back can't hide it for good
  assert.equal(N.bannerDue(null, null, 0), true);
});

test("an old or finished list says so", () => {
  assert.equal(N.freshness(ny("2026-12-26T09:00-05:00")).stale, false);
  assert.equal(N.freshness(ny("2027-03-26T09:00-05:00")).stale, true);
  assert.equal(N.freshness(ny("2028-01-02T09:00-05:00")).over, true);
});

test("headlines are cleaned, deduped, placed, and unsafe links dropped", () => {
  const now = Date.UTC(2026, 11, 26, 12), art = (title, extra) => ({ title, url: "https://example.com/a", seendate: "20261226T110000Z", domain: "www.example.com", ...extra });
  const list = N.headlines({ articles: [
    art("Gold prices rise , S & P 500 futures slip"),
    art("Gold prices rise, S&P 500 futures slip - Example News"),
    art("Iran missile attack sends oil prices higher in US trading"),
    art("Click here to see what the market is doing", { url: "javascript:alert(1)" }),
    art("A headline with no date at all in it", { seendate: "" }),
  ] }, now);
  assert.deepEqual(list.map((h) => h.title), ["Gold prices rise, S&P 500 futures slip", "Iran missile attack sends oil prices higher in US trading"]);
  assert.deepEqual([list[1].place, list[1].topic, list[1].from], ["ir", "Conflict", "example.com"]);
  assert.deepEqual(N.headlines({}, now), []);
  assert.deepEqual(N.headlines(null, now), []);
});

test("places aren't guessed from ordinary words", () => {
  assert.equal(N.placeOf("Give us a break, says trader"), null);
  assert.equal(N.placeOf("Fed holds rates as inflation cools").id, "us");
  assert.equal(N.placeOf("US stocks fall as China answers tariffs").id, "cn");
  assert.equal(N.topicOf("Trade war fears grow over tariffs"), "Trade");
});

test("markers rank a big release above conflict above ordinary news", () => {
  const now = ny("2027-01-13T06:00-05:00"), h = (place, topic) => ({ place, topic, title: "", ms: now });
  assert.deepEqual(N.markers(now, [h("de", "Stocks"), h("ir", "Conflict")]).map((m) => [m.id, m.level]), [["us", 3], ["ir", 2], ["de", 1]]);
});

test("only headlines that move markets are high impact, and they turn their place red", () => {
  const now = Date.UTC(2026, 11, 26, 10), high = (t) => N.isHigh(t, now);
  for (const t of ["Russian missiles hit Kyiv as Christmas truce ends", "Iran Reports Another Oil Tanker Ablaze Near the Strait of Hormuz", "Fed cuts rates by a quarter point",
    "US inflation unexpectedly jumps in December", "Trump announces new tariffs on European cars", "Nasdaq futures tumble after chip warning", "Israel's missile strikes put Damascus airport out of service"]) assert.ok(high(t), t);
  for (const t of ["Iran says no serious ceasefire talks under way with US", "Minister: Denmark could also handle a Russian missile", "Gold prices climb as traders wait for US inflation data",
    "The Federal Reserve cuts rates by 0.50 percentage points in 2020", "Will the Fed cut rates again?", "Utility tariffs rise in Ghana", "Norway aligns itself with new EU sanctions"]) assert.ok(!high(t), t);
  const h = (place, high) => ({ place, topic: "Conflict", title: "", ms: now, high });
  assert.deepEqual(N.markers(now, [h("ir", false), h("ua", true)], []).map((m) => [m.id, m.level]), [["ua", 3], ["ir", 2]]);
});

test("the sun is over the right place", () => {
  const june = N.sun(Date.UTC(2027, 5, 21, 12)), dec = N.sun(Date.UTC(2026, 11, 21, 0));
  assert.ok(Math.abs(june.lat - 23.4) < 0.2 && Math.abs(june.lon) < 2);
  assert.ok(Math.abs(dec.lat + 23.4) < 0.2 && Math.abs(Math.abs(dec.lon) - 180) < 2);
});

test("the backup files are asked for by name, and only market news is kept", () => {
  const now = Date.UTC(2026, 11, 26, 0, 47);
  assert.match(N.fileUrls(now)[0], /\/20261226003100\.gal\.json\.gz$/); // the 00:46 file may not be up yet
  assert.match(N.fileUrls(now + 3 * N.MIN)[0], /\/20261226004600\.gal\.json\.gz$/);
  const row = (title, lang = "en") => JSON.stringify({ date: "2026-12-26T00:30:00.000Z", url: "https://example.com/" + title.length, domain: "example.com", title, lang });
  const text = [row("U.S. stocks fall as early gains fade ahead of results - Example News"), row("Local bakery wins best mince pie award for third year"), row("Teenager attacked outside shop in the town centre"),
    row("Iran says two tankers hit mines west of Strait of Hormuz"), row("Fed cuts interest rates by a quarter point today", "fr"), row("Example (NASDAQ: EXMP) stock: should you buy before inflation data?"), "{broken"].join("\n");
  const list = N.headlines(N.fromFile(text), now);
  assert.deepEqual(list.map((h) => h.title).sort(), ["Iran says two tankers hit mines west of Strait of Hormuz", "U.S. stocks fall as early gains fade ahead of results"]);
  assert.equal(list.find((h) => h.place === "ir").topic, "Conflict");
  const old = [{ title: "Gold prices climb to a new record in London", ms: now - 23 * N.HOUR }, { title: "Something from the day before yesterday", ms: now - 30 * N.HOUR }];
  assert.equal(N.merge([...list, old[0]], old, now).length, 3);
});

test("the globe files' version changes when one of them does, and only then", () => {
  const fs = require("node:fs"), root = require("node:path").join(__dirname, ".."), hash = require("node:crypto").createHash("sha256");
  for (const f of ["assets/earth-day.webp", "assets/earth-night.webp", "assets/world.json"]) hash.update(f + "\0").update(fs.readFileSync(`${root}/${f}`));
  const used = fs.readFileSync(`${root}/js/news-page.js`, "utf8").match(/GLOBE_VERSION = "(.*?)"/)[1];
  assert.equal(used, "?c=" + hash.digest("hex").slice(0, 10), "a globe file changed: put this value in GLOBE_VERSION in news-page.js, or devices keep showing the old one");
});
