// Release dates for the News page, copied by hand from each organisation's own published calendar.
// Dates and times are local to `tz`. `checked` is the day that calendar was last read: update it only after re-reading `url`.
// tier 3: the ones that move NQ, ES and gold most. 2: high impact. 1: medium.
// expected: the date isn't confirmed by the source yet. noTime: no fixed time is published.
"use strict";

(function (root) {
  const NY = "America/New_York";
  const SOURCES = {
    bls: { name: "Bureau of Labor Statistics", url: "https://www.bls.gov/schedule/news_release/", checked: "2026-12-25" },
    fed: { name: "Federal Reserve", url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", checked: "2026-12-25" },
    bea: { name: "Bureau of Economic Analysis", url: "https://www.bea.gov/news/schedule", checked: "2026-12-25" },
    census: { name: "Census Bureau", url: "https://www.census.gov/retail/release_schedule.html", checked: "2026-12-25" },
    ism: { name: "Institute for Supply Management", url: "https://www.ismworld.org/supply-management-news-and-reports/reports/rob-report-calendar/", checked: "2026-12-25", note: "Read from a calendar site, because ISM's own page wouldn't open. From February the dates are expected, not confirmed." },
    ecb: { name: "European Central Bank", url: "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html", checked: "2026-12-21" },
    boe: { name: "Bank of England", url: "https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates", checked: "2026-12-25" },
    boj: { name: "Bank of Japan", url: "https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm", checked: "2026-12-25" },
  };

  // The day of the rate decision (the second day of each meeting).
  const FOMC = ["2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-10-27", "2027-11-17"];

  const RELEASES = [
    { id: "cpi", name: "CPI inflation", short: "CPI", tier: 3, time: "08:30", tz: NY, place: "us", source: "bls",
      dates: ["2027-01-13", "2027-02-11", "2027-03-10", "2027-04-13", "2027-05-12", "2027-06-10", "2027-07-14", "2027-08-11", "2027-09-14", "2027-10-14", "2027-11-10", "2027-12-10"] },
    { id: "nfp", name: "Jobs report (NFP)", short: "NFP", tier: 3, time: "08:30", tz: NY, place: "us", source: "bls",
      dates: ["2027-01-08", "2027-02-05", "2027-03-05", "2027-04-02", "2027-05-07", "2027-06-04", "2027-07-02", "2027-08-06", "2027-09-03", "2027-10-08", "2027-11-05", "2027-12-03"] },
    { id: "fomc", name: "Fed rate decision (FOMC)", short: "FOMC", tier: 3, time: "14:00", tz: NY, place: "us", source: "fed", dates: FOMC },
    { id: "presser", name: "Fed press conference", short: "Fed press conference", tier: 3, time: "14:30", tz: NY, place: "us", source: "fed", dates: FOMC },
    { id: "minutes", name: "Fed meeting minutes", short: "Fed minutes", tier: 2, time: "14:00", tz: NY, place: "us", source: "fed", // three weeks after each decision
      dates: ["2026-12-30", "2027-02-17", "2027-04-07", "2027-05-19", "2027-06-30", "2027-08-18", "2027-10-06", "2027-11-17", "2027-12-08"] },
    { id: "ppi", name: "PPI producer prices", short: "PPI", tier: 2, time: "08:30", tz: NY, place: "us", source: "bls",
      dates: ["2027-01-14", "2027-02-12", "2027-03-12", "2027-04-14", "2027-05-13", "2027-06-11", "2027-07-15", "2027-08-10", "2027-09-10", "2027-10-15", "2027-11-12", "2027-12-15"] },
    { id: "pce", name: "PCE inflation and GDP", short: "PCE and GDP", tier: 2, time: "08:30", tz: NY, place: "us", source: "bea",
      dates: ["2027-01-28", "2027-02-25", "2027-03-31", "2027-04-29", "2027-05-27", "2027-06-25", "2027-07-29", "2027-08-25", "2027-09-30", "2027-10-28", "2027-11-24", "2027-12-22"] },
    { id: "retail", name: "Retail sales", short: "Retail sales", tier: 2, time: "08:30", tz: NY, place: "us", source: "census",
      dates: ["2027-01-15", "2027-02-17", "2027-03-16", "2027-04-16", "2027-05-14", "2027-06-16", "2027-07-16", "2027-08-16", "2027-09-16", "2027-10-15", "2027-11-16", "2027-12-15"] },
    { id: "ism-m", name: "ISM manufacturing PMI", short: "ISM manufacturing", tier: 2, time: "10:00", tz: NY, place: "us", source: "ism", expectedFrom: "2027-02-01",
      dates: ["2027-01-05", "2027-02-01", "2027-03-01", "2027-04-01", "2027-05-03", "2027-06-01", "2027-07-01", "2027-08-02", "2027-09-01", "2027-10-01", "2027-11-01", "2027-12-01"] },
    { id: "ism-s", name: "ISM services PMI", short: "ISM services", tier: 2, time: "10:00", tz: NY, place: "us", source: "ism", expectedFrom: "2027-02-01",
      dates: ["2027-01-07", "2027-02-03", "2027-03-03", "2027-04-05", "2027-05-05", "2027-06-03", "2027-07-06", "2027-08-04", "2027-09-03", "2027-10-05", "2027-11-03", "2027-12-03"] },
    { id: "jolts", name: "Job openings (JOLTS)", short: "JOLTS", tier: 1, time: "10:00", tz: NY, place: "us", source: "bls",
      dates: ["2027-01-05", "2027-02-02", "2027-03-09", "2027-03-30", "2027-05-04", "2027-06-02", "2027-06-29", "2027-08-03", "2027-08-31", "2027-10-05", "2027-11-02", "2027-12-01"] },
    { id: "eci", name: "Employment cost index", short: "Employment costs", tier: 1, time: "08:30", tz: NY, place: "us", source: "bls",
      dates: ["2027-01-29", "2027-04-30", "2027-07-30", "2027-10-29"] },
    { id: "ecb", name: "ECB rate decision", short: "ECB", tier: 1, time: "14:15", tz: "Europe/Berlin", place: "ecb", source: "ecb",
      dates: ["2027-02-04", "2027-03-18", "2027-04-29", "2027-06-10", "2027-07-22", "2027-09-09", "2027-10-28", "2027-12-16"] },
    { id: "boe", name: "Bank of England decision", short: "Bank of England", tier: 1, time: "12:00", tz: "Europe/London", place: "gb", source: "boe",
      dates: ["2027-02-04", "2027-03-18", "2027-04-29", "2027-06-17", "2027-07-29", "2027-09-16", "2027-11-04", "2027-12-16"] },
    { id: "boj", name: "Bank of Japan decision", short: "Bank of Japan", tier: 1, time: "12:00", tz: "Asia/Tokyo", place: "jp", source: "boj", noTime: true, // comes out around midday in Tokyo
      dates: ["2027-01-22", "2027-03-18", "2027-04-28", "2027-06-11", "2027-07-22", "2027-09-22", "2027-10-29", "2027-12-17"] },
  ];

  const NewsData = { SOURCES, RELEASES };
  if (typeof module !== "undefined" && module.exports) module.exports = NewsData;
  else root.NewsData = NewsData;
})(typeof window !== "undefined" ? window : globalThis);
