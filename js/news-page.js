// The News page (globe, releases, headlines) and the news banner on Home. Logic is in news.js, drawing the world in globe.js.
"use strict";

(function () {
  const N = window.News;
  // Goes at the end of the globe files' addresses, so an update to the app doesn't download them again.
  // It only changes when one of them does. tests/news.test.js says what it should be.
  const GLOBE_VERSION = "?c=05ba6a8576";
  const CACHE = "tradeJournal.headlines", FRESH = 15 * N.MIN, DAYS_AHEAD = 45;
  const TIER = { 3: "Moves everything", 2: "High impact", 1: "Medium impact" };
  let el, icon, tz, toast, openPage, isOpen;
  const $ = (s) => document.querySelector(s);

  const feed = { list: [], at: 0, state: "idle", retryAt: 0, fails: 0 };
  let globe = null, globeState = "idle", tab = "ahead", picked = null, flat = false, clock = 0;

  // One formatter per zone and shape: they're slow to make on a phone.
  const formats = new Map();
  function fmt(zone, opts, ms) {
    const key = zone + JSON.stringify(opts);
    if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat("en-US", { ...opts, timeZone: zone }));
    return formats.get(key).format(ms);
  }
  const TIME = { hour: "numeric", minute: "2-digit" }, DATE = { weekday: "short", month: "short", day: "numeric" };
  const dayName = (ms, now, zone) => {
    const key = (t) => fmt(zone, { year: "numeric", month: "2-digit", day: "2-digit" }, t);
    return key(ms) === key(now) ? "Today" : key(ms) === key(now + N.DAY) ? "Tomorrow" : fmt(zone, DATE, ms);
  };
  // "8:30 AM NY · 1:30 PM your time"
  function when(e) {
    if (e.noTime) return "Around midday in Tokyo, no set time";
    const ny = fmt(N.NY, TIME, e.ms), mine = fmt(tz(), TIME, e.ms);
    return ny === mine ? `${ny} NY` : `${ny} NY · ${mine} your time`;
  }
  const plainDate = (iso) => fmt("UTC", { month: "short", day: "numeric", year: "numeric" }, Date.parse(iso + "T12:00Z"));

  // ---------------------------------------------------------------- headlines
  function loadCache() {
    try { const c = JSON.parse(localStorage.getItem(CACHE)); if (Array.isArray(c?.list) && Date.now() - c.at < N.DAY) Object.assign(feed, { list: c.list.filter((h) => /^https?:\/\//i.test(h.url)), at: c.at }); } catch { /* nothing saved */ }
  }
  async function refresh() {
    const now = Date.now();
    if (feed.state === "loading" || now - feed.at < FRESH || now < feed.retryAt) return;
    feed.state = "loading";
    drawHeadlinesStatus();
    try {
      let fresh = await fromSearch().catch((e) => { console.info("Headline search busy, using the files:", e.message); return []; });
      if (!fresh.length) fresh = await fromFiles();
      if (!fresh.length) throw new Error("no headlines came back");
      const list = N.merge(fresh, feed.list, Date.now());
      Object.assign(feed, { list, at: Date.now(), state: "ok", fails: 0 });
      try { localStorage.setItem(CACHE, JSON.stringify({ list, at: feed.at })); } catch { /* storage full: keep them in memory */ }
    } catch (e) {
      console.warn("Headlines not loaded:", e.message);
      // The free service is often busy, so try again soon, then less and less.
      Object.assign(feed, { state: "failed", retryAt: Date.now() + Math.min(5, 0.3 * 2 ** feed.fails++) * N.MIN });
    }
    if (isOpen()) render();
  }
  const get = (url, ms) => fetch(url, { signal: AbortSignal.timeout?.(ms), credentials: "omit", referrerPolicy: "no-referrer" }).then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res; });
  const fromSearch = async () => N.headlines(await (await get(N.HEADLINES_URL, 10_000)).json(), Date.now());
  async function fromFiles() {
    if (!window.DecompressionStream) throw new Error("this browser can't unpack the headline files");
    const texts = await Promise.allSettled(N.fileUrls(Date.now()).map(async (u) => new Response((await get(u, 40_000)).body.pipeThrough(new DecompressionStream("gzip"))).text()));
    return N.headlines({ articles: texts.flatMap((t) => (t.status === "fulfilled" ? N.fromFile(t.value).articles : [])) }, Date.now());
  }
  const feedLine = () => (feed.state === "loading" && !feed.at ? "Getting headlines…"
    : feed.state === "failed" ? (feed.at ? `Couldn't update. These are from ${N.ago(Date.now() - feed.at)}.` : "The headline service is busy. Trying again soon. Release times still work.")
      : feed.at ? `Updated ${N.ago(Date.now() - feed.at)}` : "Getting headlines…");
  const drawHeadlinesStatus = () => { const n = $("#newsFeedLine"); if (n) n.textContent = feedLine(); };

  // ---------------------------------------------------------------- the globe
  // The globe's files, fetched once. prepare() asks for them ahead of time, so opening News doesn't have to wait.
  let files = null;
  function globeFiles() {
    const photo = async (path) => { const img = new Image(); img.src = path + GLOBE_VERSION; await img.decode(); return img; };
    if (!files) {
      const photos = Promise.all(["assets/earth-day.webp", "assets/earth-night.webp"].map(photo));
      photos.catch(() => {}); // the globe works without them, and says so itself
      const world = fetch("assets/world.json" + GLOBE_VERSION).then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); });
      files = { world, photos };
      Promise.all([world, photos]).catch(() => { files = null; }); // offline: ask again next time
    }
    return files;
  }
  function prepare() { if (!navigator.connection?.saveData && !globe) globeFiles(); }

  async function startGlobe() {
    if (globe) return globe.start();
    if (globeState !== "idle") return;
    globeState = "loading";
    try {
      const { world, photos } = globeFiles(), shapes = await world;
      globe = window.Globe.create({ stage: $("#globeStage"), canvas: $("#globeCanvas"), layer: $("#globeMarkers"), world: shapes, photos, onPick: ({ iso, name }) => pick(iso && (N.placeByIso(iso)?.id || { name })) });
      if (!globe) throw new Error("WebGL isn't available");
      globeState = "ok";
      const next = N.nextHigh(Date.now()), p = N.place(next?.place || "us");
      globe.arrive(p.lon + 35, 24, diveTo);
      globe.setMode(flat);
      drawMarkers();
      if (isOpen()) globe.start();
    } catch (e) {
      console.warn("Globe not shown:", e.message);
      globeState = "failed";
      $("#globeStage").classList.add("failed");
    }
  }

  // Where the opening ends up: today's big release, or else where the most serious headlines are, or else the next big release.
  function diveTo() {
    const list = N.markers(Date.now(), feed.list), big = list.find((m) => m.releases.some((e) => e.tier >= 2)), hot = list.filter((m) => m.level >= 2 && m.news.length);
    const p = big || hot[0] || N.place(N.nextHigh(Date.now())?.place || "us");
    return { lon: p.lon, lat: Math.max(-60, Math.min(60, p.lat - 4)), zoom: 2.1 };
  }

  function drawMarkers() {
    if (!globe) return;
    const now = Date.now(), list = N.markers(now, feed.list).slice(0, 24);
    globe.setSun(N.sun(now));
    globe.setMarkers(list.map((m) => {
      const count = m.news.length + m.releases.length, next = m.releases[0];
      const label = next ? `${next.short}${next.noTime ? "" : ` ${fmt(tz(), TIME, next.ms)}`}` : m.name;
      const said = [m.name, next && `${next.name}, ${when(next)}`, m.news.length && `${m.news.length} headline${m.news.length > 1 ? "s" : ""}`].filter(Boolean).join(". ");
      return { ...m, node: el("button", { type: "button", class: `gm l${m.level} ${picked?.id === m.id ? "on" : ""}`, "aria-label": said, onclick: () => pick(m.id) },
        el("i", { class: "gm-dot" }, m.level === 1 ? icon("bolt") : null), el("span", { class: "gm-label" }, label, count > 1 ? el("b", {}, String(count)) : null)) };
    }));
    globe.pick(picked?.id || null);
  }

  // Tapping a country shows its news. A country we don't follow says so instead of doing nothing.
  function pick(what) {
    const id = typeof what === "string" ? what : null, same = id && picked?.id === id;
    picked = !what || same ? null : id ? N.place(id) : { name: what.name };
    if (picked?.id) {
      globe?.flyTo(picked.lon, picked.lat);
      const has = N.markers(Date.now(), feed.list).find((m) => m.id === picked.id);
      tab = has?.releases.length ? "ahead" : "news";
    } else if (picked) tab = "news";
    render();
  }

  // ---------------------------------------------------------------- the side list
  const pickedBar = () => picked && el("div", { class: "news-picked" }, el("b", {}, picked.name), el("button", { type: "button", class: "link-btn", onclick: () => pick(null) }, "Show everywhere"));

  function aheadList(now) {
    const list = N.upcoming(now).filter((e) => e.ms < now + DAYS_AHEAD * N.DAY && (!picked || e.place === picked.id));
    if (!list.length) return [el("p", { class: "muted" }, picked ? `No releases from ${picked.name} in the next ${DAYS_AHEAD} days on our list.` : "Nothing on our list for the coming weeks.")];
    const out = [];
    let day = "";
    for (const e of list) {
      const d = dayName(e.ms, now, tz());
      if (d !== day) { day = d; out.push(el("h4", {}, d)); }
      const gap = e.ms - now;
      out.push(el("button", { type: "button", class: `rel t${e.tier}`, onclick: () => { const p = N.place(e.place); globe?.flyTo(p.lon, p.lat); } },
        el("i", { class: "rel-mark", "aria-hidden": "true" }),
        el("span", { class: "rel-main" }, el("b", {}, e.name), el("small", {}, when(e)), el("small", {}, TIER[e.tier] + (e.expected ? " · expected date, not confirmed" : ""))),
        el("span", { class: `rel-in ${gap <= 30 * N.MIN ? "hot" : ""}` }, gap <= 0 ? "Just out" : e.noTime ? "" : N.countdown(gap))));
    }
    return out;
  }

  function newsList(now) {
    const list = feed.list.filter((h) => !picked || h.place === picked.id);
    const head = el("p", { class: "muted small", id: "newsFeedLine", role: "status" }, feedLine());
    if (!list.length) return [head, feed.list.length ? el("p", { class: "muted" }, `Nothing about ${picked?.name || "this"} in recent market headlines.`) : null];
    return [head, ...list.map((h) => el("a", { class: "hl", href: h.url, target: "_blank", rel: "noopener noreferrer" },
      el("span", { class: `hl-tag ${h.high ? "high" : h.topic === "Conflict" ? "conflict" : ""}` }, h.high ? `High impact · ${h.topic}` : h.topic),
      el("b", {}, h.title),
      el("small", {}, [h.from, N.place(h.place)?.name, N.ago(now - h.ms)].filter(Boolean).join(" · ")))),
    el("p", { class: "muted small" }, "Headlines come from ", el("a", { href: "https://www.gdeltproject.org/", target: "_blank", rel: "noopener noreferrer" }, "the GDELT Project"), ". They're picked by keyword, so read the story before you act on one.")];
  }

  function keyList() {
    const row = (cls, text) => el("li", {}, el("i", { class: `key ${cls}` }, cls === "l1" ? icon("bolt") : null), text);
    return [
      el("h4", {}, "On the map"),
      el("ul", { class: "key-list" }, row("l3", "High impact: a big release in the next 24 hours, or a headline like a missile strike, an oil route hit, a Fed decision or a market plunge"), row("l2", "Other conflict in the headlines, or a medium release today"), row("l1", "In recent market headlines")),
      el("h4", {}, "Event risk"),
      el("p", { class: "small" }, "It follows the trading day, which starts at 6 PM New York. Extreme: CPI, the jobs report or a Fed decision. High: another high impact release. Medium: only smaller ones. Low: nothing on our list."),
      el("h4", {}, "What this can't warn you about"),
      el("p", { class: "small" }, "Fed speeches, weekly jobless claims, surprise news, and releases that move after our last check. Firms set their own news rules, so check yours."),
      el("h4", {}, "Where the times come from"),
      el("ul", { class: "src-list" }, ...Object.values(N.SOURCES).map((s) => el("li", {}, el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.name), el("small", {}, `Checked ${plainDate(s.checked)}`), s.note ? el("small", {}, s.note) : null))),
    ];
  }

  // Forecast, previous and actual numbers: TradingView's free calendar, shown as they serve it with their name on it.
  // Forex Factory's terms rule out using its numbers on another site. It loads the first time the tab is opened,
  // and again only when light and dark switch, because the frame can't be recoloured from here.
  const calendarUrl = (theme) => "https://www.tradingview-widget.com/embed-widget/events/?locale=en#" + encodeURIComponent(JSON.stringify({
    colorTheme: theme, isTransparent: true, width: "100%", height: "100%", importanceFilter: "1", countryFilter: "us" }));
  function numbers() {
    const box = $("#newsNumbers"), theme = document.body.dataset.theme === "light" ? "light" : "dark";
    if (box.dataset.look === theme) return;
    box.dataset.look = theme;
    box.replaceChildren(
      el("p", { class: "muted small" }, "F is the forecast, P is the previous number, A is the result once it's out. Times follow this device's clock."),
      el("iframe", { src: calendarUrl(theme), title: "US economic calendar with forecasts, by TradingView", referrerpolicy: "strict-origin", sandbox: "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" }),
      el("p", { class: "muted small" }, el("a", { href: "https://www.tradingview.com/economic-calendar/", target: "_blank", rel: "noopener noreferrer" }, "Economic calendar by TradingView")));
  }

  // ---------------------------------------------------------------- the page
  let listSig = "";
  function render() {
    const now = Date.now(), r = N.risk(now), next = N.nextHigh(now), fresh = N.freshness(now);
    const stat = (label, value, note, cls) => el("div", { class: "news-stat" }, el("small", {}, label), el("b", { class: cls || "" }, value), el("small", {}, note));
    const conflict = new Set(feed.list.filter((h) => h.topic === "Conflict" && h.place).map((h) => h.place)).size;
    $("#newsStats").replaceChildren(
      stat("Event risk today", r.level, r.today.length ? "Trading day from 6 PM NY" : "Nothing on our list", { Extreme: "hot", High: "hot", Medium: "warm" }[r.level]),
      stat("Releases today", String(r.today.length), `${r.high.length} high impact`),
      stat("Next high impact", next ? N.countdown(next.ms - now) : "–", next ? `${next.short}, ${dayName(next.ms, now, tz()).replace(/^To/, "to")}` : "The list has run out"),
      stat("Conflict in the news", feed.at ? String(conflict) : "–", feed.at ? (conflict === 1 ? "place in recent headlines" : "places in recent headlines") : "No headlines yet"));
    const note = $("#newsStale");
    note.classList.toggle("hidden", !fresh.stale && !fresh.over);
    note.textContent = fresh.over ? "Our list of release dates has run out. Check the official calendars before you trade."
      : `Release times were last checked on ${plainDate(fresh.checked)}, ${fresh.age} days ago. Some may have moved, so check the official calendar before you trade.`;
    $("#newsChecked").textContent = `Release times checked ${plainDate(fresh.checked)} · Headlines: ${feedLine().replace(/^Updated/, "updated").replace(/\.$/, "")}`;

    for (const b of document.querySelectorAll("#newsTabs button")) { b.classList.toggle("on", b.dataset.tab === tab); b.setAttribute("aria-pressed", String(b.dataset.tab === tab)); }
    $("#newsNumbers").classList.toggle("hidden", tab !== "numbers");
    $("#newsList").classList.toggle("hidden", tab === "numbers");
    if (tab === "numbers") numbers();
    // Rebuild the list only when it changed, so a minute passing doesn't steal your place or focus.
    const sig = JSON.stringify([tab, picked?.name, feed.at, feed.state, Math.floor(now / N.MIN), tz()]);
    if (sig !== listSig) {
      const box = $("#newsList"), keep = listSig && JSON.parse(listSig)[0] === tab && JSON.parse(listSig)[1] === picked?.name ? box.scrollTop : 0;
      const focus = box.contains(document.activeElement) ? [...box.querySelectorAll("a, button")].indexOf(document.activeElement) : -1;
      box.replaceChildren(...[pickedBar(), ...(tab === "ahead" ? aheadList(now) : tab === "news" ? newsList(now) : keyList())].filter(Boolean));
      box.scrollTop = keep;
      if (focus >= 0) box.querySelectorAll("a, button")[focus]?.focus({ preventScroll: true });
      listSig = sig;
      drawMarkers();
    }
    for (const b of document.querySelectorAll("#globeMode button")) { b.classList.toggle("on", (b.dataset.mode === "2d") === flat); b.setAttribute("aria-pressed", String((b.dataset.mode === "2d") === flat)); }
  }

  function open() {
    if (!feed.at) loadCache();
    render();
    startGlobe();
    refresh();
  }
  const close = () => globe?.stop();

  // ---------------------------------------------------------------- the banner on Home
  // It scrolls past once, folds away, and comes back an hour later (rules in news.js). The X ends it early.
  const SEEN = "tradeJournal.newsSeen", PACE = 75; // pixels a second, slow enough to read
  let told = "", seen = null, running = false, still = 0;
  function bannerText(now, w) {
    if (!w) return ["News warnings have run out of dates", "Check the official calendars before you trade."];
    const fresh = N.freshness(now), e = w.event, names = w.together.map((x) => x.short).join(" + ");
    const after = N.upcoming(now).find((x) => x.tier >= 2 && x.ms > e.ms);
    return [w.stage === "out" ? `${names} just came out` : `${names} in ${N.countdown(w.gap)}`,
      `${dayName(e.ms, now, tz())}, ${when(e)}`,
      fresh.stale ? `Times last checked ${plainDate(fresh.checked)}, so confirm this one.` : w.stage === "now" || w.stage === "out" ? "Expect fast moves. Some firms limit trading around news." : "",
      after ? `Then ${after.short}, ${dayName(after.ms, now, tz())}` : ""].filter(Boolean);
  }
  function home(arriving = false) {
    const box = $("#newsLine"), now = Date.now(), w = N.warning(now);
    // One nudge per release if the journal is open when it gets close.
    if (w?.stage === "now" && w.gap <= 15 * N.MIN && told !== w.event.key) { told = w.event.key; toast(`${w.together.map((e) => e.short).join(" + ")} in ${N.countdown(w.gap)}. Mind your open trades.`); }
    // Never pushes the page down while you're reading further along.
    if ((running && !arriving) || !box.closest(".page").offsetHeight || (!arriving && scrollY > 8) || !N.bannerDue(w, seen, now)) return;
    running = true;
    const text = bannerText(now, w), done = () => finish(w);
    const line = el("span", { class: "nl-text", onanimationend: done }, el("b", {}, text[0]), ...text.slice(1).map((t) => el("span", {}, t)));
    box.className = `news-line glass ${w ? w.stage : ""} ${FX.reduced() ? "still" : ""}`;
    box.replaceChildren(el("i", { class: "nl-dot", "aria-hidden": "true" }),
      el("button", { type: "button", class: "nl-go", "aria-label": `${text.join(". ")}. Open News`, onclick: () => { tab = "ahead"; finish(w, true); openPage(); } }, line),
      el("button", { type: "button", class: "row-x", "aria-label": "Close for an hour", onclick: done }, icon("x")));
    line.style.setProperty("--run", `${((line.offsetWidth + line.parentElement.clientWidth) / PACE).toFixed(1)}s`);
    clearTimeout(still);
    if (FX.reduced()) still = setTimeout(done, 15_000); // no movement: it just stays long enough to read
    box.parentElement.scrollLeft = 0; // on a phone it shares one line with the other rows, and goes first
    if (!arriving) FX.fold(box, true);
  }
  async function finish(w, atOnce) {
    if (!running) return;
    const box = $("#newsLine"), stage = $("#stageScene").parentElement;
    clearTimeout(still);
    seen = N.bannerSeen(w, seen, Date.now());
    try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch { /* storage full: remembered until you close the journal */ }
    const above = box.getBoundingClientRect().bottom < 0, top = stage.getBoundingClientRect().top;
    if (!atOnce && !above) await FX.fold(box);
    box.classList.add("hidden");
    box.replaceChildren();
    if (above) scrollBy({ top: stage.getBoundingClientRect().top - top, behavior: "instant" }); // scrolled past it: hold your place
    running = false;
  }

  function tick() {
    if (document.hidden || document.body.classList.contains("at-intro")) return;
    home();
    if (isOpen()) { render(); refresh(); }
  }

  function init(deps) {
    ({ el, icon, tz, toast, openPage, isOpen } = deps);
    try { seen = JSON.parse(localStorage.getItem(SEEN) || "null"); } catch { /* shows it again */ }
    $("#newsTabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { tab = b.dataset.tab; render(); $("#newsList").scrollTop = 0; } });
    $("#globeMode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { flat = b.dataset.mode === "2d"; globe?.setMode(flat); render(); } });
    $("#globeIn").addEventListener("click", () => globe?.zoom(1.6));
    $("#globeOut").addEventListener("click", () => globe?.zoom(1 / 1.6));
    $("#globeHome").addEventListener("click", () => { picked = null; globe?.home(); render(); });
    new MutationObserver(() => { if (isOpen() && tab === "numbers") numbers(); }).observe(document.body, { attributeFilter: ["data-theme"] });
    clearInterval(clock);
    clock = setInterval(tick, 20_000);
    document.addEventListener("visibilitychange", tick);
  }

  window.NewsPage = { init, prepare, open, close, home, render };
})();
