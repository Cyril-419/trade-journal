// News page logic: when releases land, how risky a day is, what to warn about, and which place a headline is about. No DOM.
"use strict";

(function (root) {
  const node = typeof module !== "undefined" && module.exports;
  const S = node ? require("./stats.js") : root.Stats;
  const Data = node ? require("./news-data.js") : root.NewsData;
  const NY = "America/New_York", MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

  // ---------------------------------------------------------------- releases
  const at = (date, time, tz) => S.nyClock(date, time, tz)?.ms ?? null;
  // Every release as one list, soonest first: { key, id, name, short, tier, ms, ny (New York date), ... }.
  let built = null;
  function events() {
    return built ||= Data.RELEASES.flatMap((r) => r.dates.map((date) => {
      const clock = S.nyClock(date, r.time, r.tz);
      return { key: `${r.id} ${date}`, id: r.id, name: r.name, short: r.short, tier: r.tier, place: r.place, source: r.source, noTime: Boolean(r.noTime), expected: Boolean(r.expectedFrom && date >= r.expectedFrom), ms: clock.ms, ny: clock.date };
    })).sort((a, b) => a.ms - b.ms || b.tier - a.tier);
  }
  const JUST_OUT = 15 * MIN; // how long a release counts as "just out"

  const upcoming = (now, list = events()) => list.filter((e) => e.ms > now - JUST_OUT);
  const nextHigh = (now, list = events()) => list.find((e) => e.tier >= 2 && e.ms > now) || null;

  // The trading day's risk, by its biggest release: { level, today, high }. The day starts at 6 PM New York, like the futures.
  function risk(now, list = events()) {
    const day = S.tradingToday(now), today = list.filter((e) => e.ny === day), high = today.filter((e) => e.tier >= 2);
    const level = today.some((e) => e.tier === 3) ? "Extreme" : high.length ? "High" : today.length ? "Medium" : "Low";
    return { level, today, high };
  }

  // What Home should warn about: high impact releases in the next 24 hours, or one that just came out.
  // stage: "out" (last 15 minutes), "now" (within 30 minutes), "soon" (within 24 hours), "later".
  function warning(now, list = events()) {
    const high = list.filter((e) => e.tier >= 2 && e.ms > now - JUST_OUT);
    if (!high.length) return null;
    // Something about to land matters more than something that just did.
    const next = high.find((e) => e.ms > now), first = high[0];
    const event = first.ms <= now && !(next && next.ms - now <= 30 * MIN) ? first : next || first;
    const gap = event.ms - now;
    const stage = gap <= 0 ? "out" : gap <= 30 * MIN ? "now" : gap <= DAY ? "soon" : "later";
    return { stage, event, gap, together: high.filter((e) => e.ms === event.ms) };
  }

  // The banner on Home runs once, then stays away for an hour. A release under 30 minutes out gets one extra run.
  const QUIET = HOUR;
  const urgentKey = (w) => (w?.stage === "now" ? w.event.key : null);
  function bannerDue(w, seen, now) {
    if (!seen || !(now >= seen.at && now - seen.at < QUIET)) return true;
    return Boolean(urgentKey(w)) && urgentKey(w) !== seen.urgent;
  }
  const bannerSeen = (w, seen, now) => ({ at: now, urgent: urgentKey(w) || seen?.urgent || null });

  // Is the list still safe to lean on? Dates move, so an old check has to say so.
  const MAX_AGE = 45;
  function freshness(now, sources = Data.SOURCES, list = events()) {
    const checked = Object.values(sources).map((s) => s.checked).sort()[0];
    const age = Math.floor((now - at(checked, "12:00", NY)) / DAY);
    return { checked, age, stale: age > MAX_AGE, over: !nextHigh(now, list) };
  }

  // "2d 4h", "3h 12m", "12m", "under a minute".
  function countdown(ms) {
    const m = Math.floor(ms / MIN), h = Math.floor(m / 60), d = Math.floor(h / 24);
    return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : m > 0 ? `${m}m` : "under a minute";
  }
  const ago = (ms) => (ms < MIN ? "just now" : `${countdown(ms).split(" ")[0]} ago`);

  // ---------------------------------------------------------------- places
  // iso: the country to light up (none for the euro area). words: how headlines name it. Case matters, so "us" isn't the US.
  const P = (id, name, lat, lon, iso, words) => ({ id, name, lat, lon, iso, re: new RegExp(`(?<![\\w-])(?:${words})(?![\\w])`) });
  const PLACES = [
    P("us", "United States", 38.9, -77, "US", "U\\.S\\.|US|USA|United States|America|American|Fed|Federal Reserve|FOMC|Powell|Wall Street|White House|Trump|Nasdaq|Dow|S&P 500|Treasury|Treasuries|Washington"),
    P("ca", "Canada", 45.4, -75.7, "CA", "Canada|Canadian|Ottawa"),
    P("mx", "Mexico", 19.4, -99.1, "MX", "Mexico|Mexican"),
    P("br", "Brazil", -15.8, -47.9, "BR", "Brazil|Brazilian"),
    P("ar", "Argentina", -34.6, -58.4, "AR", "Argentina|Argentine"),
    P("ve", "Venezuela", 10.5, -66.9, "VE", "Venezuela|Venezuelan|Caracas"),
    P("co", "Colombia", 4.7, -74.1, "CO", "Colombia|Colombian"),
    P("cl", "Chile", -33.4, -70.7, "CL", "Chile|Chilean"),
    P("cu", "Cuba", 23.1, -82.4, "CU", "Cuba|Cuban"),
    P("gb", "United Kingdom", 51.5, -0.1, "GB", "U\\.K\\.|UK|Britain|British|England|London|FTSE"),
    P("ecb", "Euro area", 50.1, 8.7, null, "ECB|European Central Bank|Lagarde|[Ee]uro ?zone|[Ee]uro area|EU|European Union|Europe|European|Brussels"),
    P("de", "Germany", 52.5, 13.4, "DE", "Germany|German|Berlin|DAX"),
    P("fr", "France", 48.9, 2.4, "FR", "France|French|Paris|CAC 40"),
    P("it", "Italy", 41.9, 12.5, "IT", "Italy|Italian"),
    P("es", "Spain", 40.4, -3.7, "ES", "Spain|Spanish"),
    P("ch", "Switzerland", 46.9, 7.4, "CH", "Switzerland|Swiss|SNB"),
    P("no", "Norway", 59.9, 10.8, "NO", "Norway|Norwegian"),
    P("se", "Sweden", 59.3, 18.1, "SE", "Sweden|Swedish"),
    P("pl", "Poland", 52.2, 21, "PL", "Poland"),
    P("ua", "Ukraine", 50.4, 30.5, "UA", "Ukraine|Ukrainian|Kyiv|Kiev|Zelensky+"),
    P("ru", "Russia", 55.8, 37.6, "RU", "Russia|Russian|Moscow|Kremlin|Putin"),
    P("tr", "Turkey", 39.9, 32.9, "TR", "Turkey|Turkish|T[uü]rkiye|Ankara"),
    P("il", "Israel", 31.8, 35.2, "IL", "Israel|Israeli|Gaza|Netanyahu"),
    P("lb", "Lebanon", 33.9, 35.5, "LB", "Lebanon|Lebanese|Hezbollah|Beirut"),
    P("sy", "Syria", 33.5, 36.3, "SY", "Syria|Syrian"),
    P("ir", "Iran", 35.7, 51.4, "IR", "Iran|Iranian|Tehran|Hormuz"),
    P("iq", "Iraq", 33.3, 44.4, "IQ", "Iraq|Iraqi|Baghdad"),
    P("sa", "Saudi Arabia", 24.7, 46.7, "SA", "Saudi|Saudis|Riyadh|OPEC\\+?"),
    P("ae", "United Arab Emirates", 24.5, 54.4, "AE", "UAE|Dubai|Abu Dhabi"),
    P("qa", "Qatar", 25.3, 51.5, "QA", "Qatar|Doha"),
    P("ye", "Yemen", 15.4, 44.2, "YE", "Yemen|Houthis?|Red Sea"),
    P("eg", "Egypt", 30, 31.2, "EG", "Egypt|Egyptian|Suez"),
    P("sd", "Sudan", 15.5, 32.5, "SD", "Sudan|Sudanese"),
    P("ly", "Libya", 32.9, 13.2, "LY", "Libya|Libyan"),
    P("ng", "Nigeria", 9.1, 7.5, "NG", "Nigeria|Nigerian|Naira|Lagos|Abuja"),
    P("gh", "Ghana", 5.6, -0.2, "GH", "Ghana|Ghanaian"),
    P("za", "South Africa", -25.7, 28.2, "ZA", "South Africa|South African"),
    P("ke", "Kenya", -1.3, 36.8, "KE", "Kenya|Kenyan"),
    P("in", "India", 28.6, 77.2, "IN", "India|Indian|Sensex|Nifty|RBI|Rupee"),
    P("pk", "Pakistan", 33.7, 73.1, "PK", "Pakistan|Pakistani"),
    P("cn", "China", 39.9, 116.4, "CN", "China|Chinese|Beijing|Shanghai|PBOC|Hong Kong|Xi Jinping"),
    P("tw", "Taiwan", 25, 121.6, "TW", "Taiwan|Taiwanese|TSMC"),
    P("jp", "Japan", 35.7, 139.7, "JP", "Japan|Japanese|Tokyo|BOJ|BoJ|Nikkei|[Yy]en"),
    P("kr", "South Korea", 37.6, 127, "KR", "South Korea|South Korean|Seoul|Kospi|KOSPI"),
    P("kp", "North Korea", 39, 125.8, "KP", "North Korea|North Korean|Pyongyang"),
    P("id", "Indonesia", -6.2, 106.8, "ID", "Indonesia|Indonesian"),
    P("vn", "Vietnam", 21, 105.9, "VN", "Vietnam|Vietnamese"),
    P("sg", "Singapore", 1.35, 103.8, null, "Singapore"),
    P("au", "Australia", -35.3, 149.1, "AU", "Australia|Australian|RBA|ASX"),
    P("nz", "New Zealand", -41.3, 174.8, "NZ", "New Zealand|RBNZ"),
  ];
  const place = (id) => PLACES.find((p) => p.id === id) || null;
  const placeByIso = (iso) => PLACES.find((p) => p.iso === iso) || null;

  // The place a headline is about. Somewhere abroad wins over the US, because US names are in nearly every market headline.
  function placeOf(title) {
    const hits = PLACES.map((p) => ({ p, i: title.search(p.re) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
    return (hits.find((x) => x.p.id !== "us") || hits[0])?.p || null;
  }

  // ---------------------------------------------------------------- headlines
  const CONFLICT = /\b(war|wars|missiles?|air ?strikes?|drone strikes?|drone attacks?|attacks?|invasion|invades?|ceasefire|troops|bomb(?:s|ed|ing)?|shelling|military|killed|sanctions?|hormuz|warships?)\b/i;
  const TOPICS = [
    ["Fed", /\b(fed|fomc|federal reserve|powell|rate (?:cut|hike)s?|interest rates?)\b/i],
    ["Inflation", /\b(inflation|cpi|ppi|pce|consumer prices)\b/i],
    ["Gold", /\b(gold|bullion|silver)\b/i],
    ["Stocks", /\b(stocks?|nasdaq|s&p|dow|futures|shares|wall street)\b/i],
    ["Oil", /\b(oil|crude|brent|opec)\b/i],
    ["Trade", /\b(tariffs?|trade (?:war|deal|talks))\b/i],
    ["Jobs", /\b(jobs|payrolls?|unemployment|jobless)\b/i],
  ];
  const topicOf = (title) => (CONFLICT.test(title) && !/\btrade war\b/i.test(title) ? "Conflict" : TOPICS.find(([, re]) => re.test(title))?.[0] || "Markets");

  // Headlines big enough to move NQ, ES or gold on their own: strikes that happened, oil routes hit, a Fed decision,
  // a US inflation or jobs surprise, new US tariffs, a market plunge. Talks, warnings, questions and old years don't count.
  const HIGH = [
    /\b(?:missiles?|air ?strikes?|drones?|rockets?|bombs?)\b.*\b(?:hits?|struck|strikes?|kill(?:s|ed|ing)?|dead|fired|launched|attacks?|shot down|shoots down|explo\w+)\b/i,
    /\b(?:hits?|struck|strikes?|kill(?:s|ed)|dead|fire[sd]|launch(?:es|ed)|attack(?:s|ed)|shot down|shoots down|bomb(?:s|ed))\b.*\b(?:missiles?|air ?strikes?|drones?|rockets?|bombs?)\b/i,
    /\b(?:hormuz|red sea|tankers?|pipelines?|refiner(?:y|ies)|oil ?fields?)\b.*\b(?:ablaze|attack(?:s|ed)?|hit|struck|seized|closed|blocked|on fire)\b/i,
    /\b(?:ablaze|attack(?:s|ed)?|hits?|struck|seizes?|closes?|blocks?)\b.*\b(?:hormuz|red sea|tankers?|pipelines?|refiner(?:y|ies)|oil ?fields?)\b/i,
    /\b(?:invades|declares war|nuclear (?:strike|test|attack))\b/i,
    /\b(?:fed|federal reserve|fomc) (?:cuts?|hikes?|raises?|holds?|keeps?|leaves?|slashes|lowers)\b/i,
    /\b(?:US|U\.S\.|American?) (?:consumer prices|inflation|CPI|payrolls|jobs|unemployment)\b.*\b(?:jumps?|surges?|soars?|falls?|drops?|slows?|cools?|rises?|hotter|cooler|above|below|unexpectedly|tops|misses|beats)\b/,
    /\b(?:Trump|US|U\.S\.|White House) (?:imposes|announces|raises|hikes|slaps|doubles)\b.*\btariffs?\b/,
    /\b(?:stocks?|wall street|nasdaq|s&p 500|dow|futures|gold|oil|crude)(?: prices?)? (?:plunges?|crash(?:es)?|plummets?|tumbles?|soars?)\b/i,
  ];
  const NOT_HIGH = /\?|\b(?:talks|could|may|might|would|sanctions?|condemns|accuses?|warns?|fears?|anniversary|drills?|exercises?|editorial|opinion|explained|history|letters)\b/i;
  function isHigh(title, now) {
    const year = new Date(now).getUTCFullYear();
    return HIGH.some((re) => re.test(title)) && !NOT_HIGH.test(title) && !(title.match(/\b(?:19|20)\d\d\b/g) || []).some((y) => +y < year);
  }

  // GDELT is a free, open news index that allows any use with a credit and a link. One request, English only, last 24 hours.
  const HEADLINES_URL = "https://api.gdeltproject.org/api/v2/doc/doc?" + new URLSearchParams({
    query: '("federal reserve" OR "stock futures" OR "gold price" OR "gold prices" OR nasdaq OR inflation OR tariffs OR "oil prices" OR airstrike OR "missile attack") sourcelang:english',
    mode: "artlist", format: "json", maxrecords: "150", timespan: "24h", sort: "datedesc",
  });

  // The search is often too busy to answer. GDELT also publishes every article it finds as plain files, one big one
  // a minute after each quarter hour, which never turn you away. They hold all news, so pick out what moves markets here.
  const FILES_URL = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv3/gal/";
  const fileUrls = (now, count = 3) => {
    const quarter = Math.floor((now - 3 * MIN) / (15 * MIN)) * 15 * MIN; // give the newest a couple of minutes to arrive
    return Array.from({ length: count }, (_, i) => FILES_URL + new Date(quarter - i * 15 * MIN + MIN).toISOString().replace(/[-:T]|\.\d+Z/g, "") + ".gal.json.gz");
  };
  const MOVES = /\b(federal reserve|fomc|fed(?:'s|’s)? (?:chair|rate|rates|officials?|minutes|decision|cuts?|hikes?|holds?|keeps?|meeting|governor|president)|powell|interest rates?|rate (?:cut|hike)s?|central bank|inflation|stock (?:futures|market)|stocks (?:rise|fall|slip|climb|gain|drop|end|open|close|edge|jump|slide|surge|tumble|rally)\w*|wall street|nasdaq|s&p 500|dow jones|gold (?:price|prices|futures|rate|hits|rises|falls|slips|climbs)|bullion|oil prices?|crude|brent|opec|tariffs?|treasury yields?|bond yields?|payrolls?|jobless claims|recession|gdp)\b/i;
  const WAR = /\b(missiles?|air ?strikes?|drone (?:strikes?|attacks?)|ceasefire|invasion|troops|shelling|sanctions|strait of hormuz|red sea)\b/i;
  function fromFile(text) {
    const articles = [];
    for (const line of text.split("\n")) {
      if (!line.includes('"lang": "en"') && !line.includes('"lang":"en"')) continue;
      let a; try { a = JSON.parse(line); } catch { continue; }
      const title = tidy(a.title);
      if (!MOVES.test(title) && !(WAR.test(title) && placeOf(title))) continue;
      articles.push({ title, url: a.url, domain: a.domain, seendate: String(a.date || "").replace(/[-:]|\.\d+/g, "") });
    }
    return { articles };
  }
  // New headlines on top of the ones we had, a day's worth at most.
  function merge(fresh, old, now) {
    const had = new Set(), key = (h) => h.title.toLowerCase().slice(0, 40);
    return [...fresh, ...old].filter((h) => now - h.ms < DAY && !had.has(key(h)) && had.add(key(h))).sort((a, b) => b.ms - a.ms).slice(0, 80);
  }

  const seen = (s) => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(s || ""); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
  // GDELT puts spaces around punctuation: "Stocks rise , gold falls" and "S & P 500".
  const tidy = (t) => String(t || "").replace(/\s+/g, " ").replace(/ ([,.:;!?%)])/g, "$1").replace(/([($]) /g, "$1").replace(/\bS & P\b/g, "S&P").replace(/ (['’]) ?s\b/g, "$1s").trim();

  // Stock tips and explainers use the same words as market news, but nobody trades NQ off them.
  const JUNK = /\b(?:NYSE|NASDAQ|OTC\w*): ?[A-Z]|motley fool|should you buy|stocks? to (?:buy|watch|own)|\bETF\b|smartest|here's why|^what (?:is|are) |price target|dividend|shares (?:sold|bought) by|analyst rating/i;
  // GDELT's reply as clean headlines, newest first, with repeats of the same story dropped.
  function headlines(json, now) {
    const had = new Set(), out = [];
    for (const a of Array.isArray(json?.articles) ? json.articles : []) {
      const title = tidy(a.title).replace(/ [-–|] [^-–|]{2,40}$/, ""), ms = seen(a.seendate); // without the outlet's name on the end
      if (title.length < 20 || title.length > 220 || !ms || ms > now + HOUR || now - ms > DAY || JUNK.test(a.title) || !/^https?:\/\//i.test(a.url || "")) continue;
      const key = title.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").slice(0, 6).join(" ");
      if (had.has(key)) continue;
      had.add(key);
      out.push({ title, url: a.url, ms, from: String(a.domain || "").replace(/^www\./, ""), place: placeOf(title)?.id || null, topic: topicOf(title), high: isHigh(title, now) });
    }
    return out.sort((a, b) => b.ms - a.ms).slice(0, 60);
  }

  // Red (3) is a high impact release or headline, amber (2) other conflict or a medium release, grey (1) the rest.
  // Where the globe puts markers: one per place, with its headlines and its next release in the coming 24 hours.
  function markers(now, news, list = events()) {
    const map = new Map();
    const get = (id) => { if (!map.has(id)) map.set(id, { ...place(id), news: [], releases: [], conflict: 0, high: 0 }); return map.get(id); };
    for (const h of news) if (h.place) { const m = get(h.place); m.news.push(h); if (h.high) m.high++; if (h.topic === "Conflict") m.conflict++; }
    for (const e of list) if (e.ms > now - JUST_OUT && e.ms < now + DAY) get(e.place).releases.push(e);
    const out = [...map.values()].map((m) => ({ ...m, level: m.high || m.releases.some((e) => e.tier >= 2) ? 3 : m.conflict || m.releases.length ? 2 : 1 }));
    return out.sort((a, b) => b.level - a.level || b.news.length - a.news.length);
  }

  // Where the sun is overhead, for the day and night shading.
  function sun(now) {
    const day = (now - Date.UTC(2000, 0, 1, 12)) / DAY, rad = Math.PI / 180;
    const g = (357.529 + 0.98560028 * day) * rad, q = 280.459 + 0.98564736 * day;
    const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / rad, gmst = (18.697374558 + 24.06570982441908 * day) * 15;
    return { lat: Math.asin(Math.sin(e) * Math.sin(l)) / rad, lon: ((((ra - gmst) % 360) + 540) % 360) - 180 };
  }

  const News = { NY, MIN, HOUR, DAY, MAX_AGE, HEADLINES_URL, SOURCES: Data.SOURCES, PLACES, events, upcoming, nextHigh, risk, warning, bannerDue, bannerSeen, freshness, countdown, ago, place, placeByIso, placeOf, topicOf, isHigh, headlines, fileUrls, fromFile, merge, markers, sun };
  if (node) module.exports = News;
  else root.News = News;
})(typeof window !== "undefined" ? window : globalThis);
