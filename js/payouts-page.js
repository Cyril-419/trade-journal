// The Payouts page. Garage: your payouts fly past in a tunnel and land as a giant screen with your car in front; every $10,000
// unlocks a car (garage.js). Payouts: the same cards turning behind the car. Runs after app.js and uses its helpers.
// The 3D parts are only fetched when the page is opened, and nothing is drawn while it's closed, covered or in the background.
"use strict";

const PayoutsPage = (() => {
  const LAND = 5, DUR = 2, END = LAND + DUR, HIT = LAND + DUR * 0.9; // seconds: cards start landing, done, the car drops
  const FLIP = 1.1, SWAP = 1.3, SKIP = 6; // seconds, seconds, times faster
  const SHOWN = 20; // cards kept on the graphics card: your newest ones
  // How sharp it is: most pixels drawn, and the blur's step. A device that can't keep up moves down this list.
  const LEVELS = [[2.6e6, 1.1], [1.5e6, 1.7], [0.85e6, 2.6], [0.45e6, 0]];
  const clamp = (x) => Math.min(1, Math.max(0, x)), ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const file = (id, kind) => `cars/3d/${id}.${kind}${Garage.VERSION}`;
  const still = () => FX.reduced();

  let view = "garage", wall = null, car = null, canvas = null, loading = null, failed = false;
  let raf = 0, last = 0, letGo = 0, level = null, settled = false, deltas = [], before = 0;
  let key = "", list = [], all = [], standing = Garage.standing([]);
  const scene = { T: END, clock: 0, rate: 1, spin: 0, turn: 0, speed: 0, now: 0, solid: false, to: null, swap: 0, cur: 0, next: 0, flip: 0, win: false, flying: false };

  const isOpen = () => $("#payouts-page").classList.contains("active");
  const mine = () => viewingMe();
  const hidden = () => Boolean(state.settings.payoutsHidden);
  const whole = (n) => (Number.isInteger(n) ? "$" + n.toLocaleString("en-US") : money(n));

  // ---------------------------------------------------------------- what's on the cards
  function read() {
    all = viewPayouts().slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at || "").localeCompare(String(b.created_at || "")));
    standing = Garage.standing(all);
    const noMoney = state.settings.hideAmounts;
    list = all.map((p, i) => {
      const firm = accountById(p.account_id)?.firm;
      return { id: p.id, design: i, title: "Paid out", amount: noMoney ? "Paid" : whole(Number(p.amount)), name: nameOf(p.user_id), date: p.date, logo: firm ? Firms.logo(firm) : null };
    }).slice(-SHOWN);
  }
  const cardKey = () => JSON.stringify([state.viewing, list]);
  const blank = () => (list.length || 14); // the grey card comes after the others
  async function drawCards() {
    const made = key = cardKey();
    // With no payouts the tunnel is made of the designs, still to be filled in.
    const faces = list.length ? list : Array.from({ length: 14 }, (_, i) => ({ design: i, amount: "Your payout" }));
    const cards = await PayoutCards(faces, { font: "vendor/bodoni-moda-500.woff2", picture: (id) => `art/${id}.webp${Art.VERSION}` });
    if (made !== key || !wall) return;
    wall.setCards(cards);
  }

  // ---------------------------------------------------------------- loading and letting go
  function script(name) {
    const v = document.querySelector('script[src*="js/payouts-page.js"]').src.split("?")[1] || "";
    return new Promise((ok, no) => {
      const s = Object.assign(document.createElement("script"), { src: `js/${name}.js?${v}`, onload: ok, onerror: () => { s.remove(); no(new Error(`${name}.js didn't load`)); } });
      document.head.append(s);
    });
  }
  async function start() {
    await Promise.all([["payout-wall", "PayoutWall"], ["payout-car", "PayoutCar"], ["payout-cards", "PayoutCards"]].map(([f, name]) => window[name] || script(f)));
    canvas = el("canvas", { class: "pay-canvas", "aria-hidden": "true" });
    $("#payStage").replaceChildren(canvas);
    const c = canvas;
    c.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (c === canvas) { stop(); if (isOpen() && !document.hidden) open(); } });
    wall = PayoutWall(canvas);
    const made = await PayoutCar(canvas, wall.gl, (id) => file(id, "bin"));
    await Promise.all([made.add(Garage.CARS[scene.now].id), drawCards()]);
    if (c !== canvas) return;
    car = made;
  }
  // Give the memory back: a phone closes the whole app when a page holds on to too much.
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    const gl = wall?.gl;
    wall = car = canvas = loading = null;
    key = "";
    $("#payStage").replaceChildren();
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }

  // ---------------------------------------------------------------- opening the page
  const bestCar = () => {
    const pick = Garage.CARS.findIndex((c) => c.id === state.settings.garageCar);
    return mine() && pick >= 0 && pick < standing.own ? pick : Math.max(0, standing.own - 1);
  };
  function settle() { // no flight: everything already in its place
    Object.assign(scene, { T: END, rate: 1, flying: false, win: false, to: null, swap: 0, flip: 0, now: bestCar(), cur: list.length ? list.length - 1 : blank() });
    scene.next = scene.cur;
    scene.solid = scene.now < standing.own;
  }
  function fly({ unlocked = null, again = false } = {}) {
    settle();
    if (still()) { seenAll(); return; }
    // What comes down the tunnel: the car this payout unlocked, or the one it's filling up.
    const next = Math.min(standing.own, Garage.CARS.length - 1);
    scene.now = unlocked ?? (again ? scene.now : next);
    Object.assign(scene, { T: 0, flying: true, solid: false, win: scene.now < standing.own });
    view = "garage";
  }
  function seenAll() {
    if (!mine()) return;
    state.settings.payoutsSeen = all.map((p) => p.id);
    saveSettings();
  }
  async function open() {
    clearTimeout(letGo);
    read();
    if (!wall) {
      const first = mine() && !state.settings.payoutsSeen, fresh = Garage.fresh(all, state.settings.payoutsSeen);
      if (mine() && (first || fresh.list.length)) fly(fresh); else settle();
    } else changed();
    hud();
    if (failed) return;
    if (!loading) {
      const page = $("#payouts-page");
      page.classList.add("waiting");
      loading = start();
      const mineNow = loading;
      try { await loading; } catch (e) {
        if (mineNow !== loading) return;
        console.warn("Payouts in 3D not available:", e.message);
        failed = true; stop(); plain();
      }
      page.classList.remove("waiting");
    }
    play();
  }
  function close() {
    cancelAnimationFrame(raf); raf = 0;
    clearTimeout(letGo);
    if (wall) letGo = setTimeout(stop, 30000);
  }
  // Payouts were added, edited or deleted, or you're looking at someone else's.
  function changed() {
    if (cardKey() === key) return;
    const fresh = Garage.fresh(all, state.settings.payoutsSeen);
    if (mine() && fresh.list.length) fly(fresh); else settle();
    if (wall) drawCards().then(() => car?.add(Garage.CARS[scene.now].id)).then(play).catch(() => {});
  }
  function render() {
    if (!isOpen()) return;
    read();
    if (car) changed();
    hud();
    if (failed) plain();
  }
  // No WebGL: the same payouts as a list.
  function plain() {
    $("#payouts-page").classList.add("plain");
    $("#payPlain").replaceChildren(el("p", { class: "muted" }, "The 3D garage doesn't work in this browser, so here are your payouts as a list."),
      el("div", { class: "payout-list" }, ...all.slice().reverse().map((p) => payoutRow(p))));
  }

  // ---------------------------------------------------------------- drawing
  function play() { if (!raf && car && isOpen() && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
  function size() {
    level ??= onPhone() ? 1 : 0;
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(LEVELS[level][0] / (w * h)));
    const W = Math.round(w * k), H = Math.round(h * k);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    wall.blur(LEVELS[level][1]);
  }
  // Too slow for this device: draw fewer pixels. If that didn't help (a phone saving battery runs at 30 a second whatever
  // it draws), go back up and leave it alone.
  function pace(ms) {
    if (settled) return;
    deltas.push(Math.min(ms, 400));
    // A second's worth, or 24 frames. The middle one, so a single hiccup doesn't count.
    if (deltas.length < 24 && (deltas.length < 5 || deltas.reduce((a, b) => a + b) < 1000)) return;
    const mid = deltas.sort((a, b) => a - b)[deltas.length >> 1];
    deltas = [];
    if (before && mid < 40 && mid > before * 0.85) { level--; settled = true; return; }
    if (mid > 24 && level < LEVELS.length - 1) { before = mid; level++; } else if (mid <= 24) before = 0;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.querySelector("dialog[open]")) { last = 0; return; } // a sheet covers it
    if (last) pace(now - last);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    step(dt);
    if (!car?.has(Garage.CARS[scene.now].id) || (scene.to !== null && !car.has(Garage.CARS[scene.to].id))) return;
    size();
    wall.draw(scene.view.t, scene.view, car);
    canvas.classList.add("in");
  }
  function step(dt) {
    const s = scene, id = (i) => Garage.CARS[i].id, fill = (i) => Garage.fill(standing, i);
    if (!still()) s.clock += dt;
    if (view === "ring" && !s.flying) {
      s.speed *= Math.exp(-1.6 * dt);
      if (!drag) s.turn += (s.speed - (still() ? 0 : 0.15)) * dt;
      s.view = { t: s.clock, spin: 0, flow: 0, loose: 0, land: 0, cur: blank(), next: blank(), flip: 0, globe: 1, turn: s.turn, face: -0.72, own: [], now: id(s.now), solid: s.solid, fill: fill(s.now), goal: false, hit: -1 };
      return;
    }
    if (s.flying) {
      s.T += dt * s.rate;
      if (s.T >= END) s.rate = 1;
      if (s.T >= (s.win ? HIT + 2 : END)) { s.flying = false; if (s.win) s.solid = true; s.win = false; seenAll(); hud(); }
    }
    if (s.to !== null && car.has(id(s.to))) {
      s.swap += still() ? 1 : dt / SWAP;
      if (s.swap >= 1) { Object.assign(s, { now: s.to, solid: s.to < standing.own, to: null, swap: 0 }); hud(); }
    }
    if (s.next !== s.cur && !s.flying) {
      s.flip += still() ? 1 : dt / FLIP;
      if (s.flip >= 1) Object.assign(s, { cur: s.next, flip: 0 });
    }
    const T = s.T, land = clamp((T - LAND) / DUR);
    s.view = {
      t: s.flying ? T : END + s.clock, spin: s.spin + 0.16 * T + 2.3 * ease((T - 1.5) / 1.5), flow: 0.75 * T - (T > 3.3 ? 0.75 * (T - 3.3) * ease((T - 3.3) / 0.8) : 0),
      loose: clamp((T - 3.3) / 1.9), land, cur: s.cur, next: s.next, flip: s.flip, own: [], side: list.length > 1 ? 1 : 0,
      now: id(s.now), solid: s.solid, fill: s.win ? 1 : fill(s.now), to: s.to === null ? null : id(s.to), toSolid: s.to !== null && s.to < standing.own, toFill: s.to === null ? 0 : fill(s.to), swap: s.to === null ? 0 : clamp(s.swap),
      goal: s.win, hit: s.win ? T - HIT : -1,
    };
    phase();
  }

  // ---------------------------------------------------------------- the words and buttons on top
  let shownPhase = "";
  function phase() {
    const p = view === "ring" && !scene.flying ? "ring" : !scene.flying || scene.T > LAND + 0.7 ? "land" : scene.T < 3.2 ? "fly" : "drop";
    if (p === shownPhase) return;
    shownPhase = p;
    $("#payouts-page").dataset.phase = p;
    hud();
  }
  function hud() {
    const page = $("#payouts-page"), noMoney = state.settings.hideAmounts, n = plural(all.length, "payout");
    page.classList.toggle("hide-nums", hidden());
    const eye = $("#payEye");
    eye.setAttribute("aria-pressed", String(hidden()));
    eye.setAttribute("aria-label", hidden() ? "Show my numbers" : "Hide my numbers");
    eye.replaceChildren(icon(hidden() ? "eye-off" : "eye"));
    $$("#payTabs [data-view]").forEach((b) => { const on = b.dataset.view === view; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    $("#paySpoken").textContent = all.length ? `${n}. ` + (noMoney ? "" : `${whole(standing.total)} paid out. `) + `${plural(standing.own, "car")} unlocked.` : "No payouts yet.";
    const p = page.dataset.phase || "fly", box = $("#payHud");
    if (p === "fly" || p === "ring") {
      if (!all.length) { box.replaceChildren(...(p === "ring" ? [el("span", {}, "Log a payout and it turns here."), ...logButton()] : [])); return; }
      const since = new Date(all[0].date + "T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });
      box.replaceChildren(el("b", { class: "num" }, noMoney ? n : whole(standing.total)),
        el("span", { class: "num" }, p === "ring" ? [noMoney ? "" : n, standing.own ? `${plural(standing.own, "car")} unlocked` : ""].filter(Boolean).join(", ") : noMoney ? `Since ${since}` : `${n} since ${since}`));
      return;
    }
    if (p === "drop") return; // it fades out as it was
    const at = scene.to ?? scene.now, have = at < standing.own, done = standing.own === Garage.CARS.length;
    const left = (i) => `${whole(Garage.toGo(standing, i))} to go`;
    const line = !all.length ? "Your first payout fills in the front."
      : scene.win ? "Unlocked. Switch to it any time."
      : done ? "All four cars are yours."
      : noMoney ? (have ? `Next is the ${Garage.CARS[standing.own].name}` : "Still to unlock")
      : have ? `Next is the ${Garage.CARS[standing.own].name}, ${left(standing.own)}` : left(at);
    const full = scene.win || done ? 1 : (at > standing.own ? 0 : standing.into / Garage.EACH);
    box.replaceChildren(
      el("div", { class: "pay-name" }, el("b", {}, Garage.CARS[at].name), still() ? null : el("button", { type: "button", class: "pay-round", "aria-label": "Play the tunnel again", title: "Play the tunnel again", onclick: () => { fly({ again: true }); phase(); } }, icon("play"))),
      el("span", { class: "num" }, line),
      el("div", { class: "pay-bar num" }, el("i", { style: `width:${Math.round(full * 1000) / 10}%` })),
      ...(all.length ? [] : logButton()),
      el("div", { class: "pay-pick num", role: "group", "aria-label": "Cars" }, ...Garage.CARS.map((c, i) => {
        const locked = i >= standing.own;
        return el("button", { type: "button", class: `${i === at ? "on" : ""} ${locked ? "locked" : ""}`, style: `background-image:url(${file(c.id, "webp")})`, "aria-pressed": String(i === at),
          "aria-label": locked ? `${c.name}, unlocks at ${whole((i + 1) * Garage.EACH)}` : c.name, onclick: () => pick(i) }, locked ? el("em", {}, `$${(i + 1) * Garage.EACH / 1000}k`) : null);
      })));
  }
  const logButton = () => (mine() ? [el("button", { type: "button", class: "btn primary pay-log", onclick: (e) => { state.editing = null; openPayout(null, e.currentTarget); } }, "Log a payout")] : []);

  // ---------------------------------------------------------------- what you can do
  function pick(i) {
    if (scene.to !== null || scene.flying || i === scene.now || !car) return;
    if (mine() && i < standing.own) { state.settings.garageCar = Garage.CARS[i].id; saveSettings(); }
    Object.assign(scene, { to: i, swap: 0 });
    hud();
    car.add(Garage.CARS[i].id).catch(() => { scene.to = null; hud(); toast("Couldn't load that car. Check your connection.", "bad"); });
  }
  function turnCard(by) {
    if (scene.flying || scene.next !== scene.cur || list.length < 2) return;
    Object.assign(scene, { next: (scene.cur + by + list.length) % list.length, flip: 0 });
  }
  function show(name) {
    if (scene.flying) scene.rate = SKIP;
    if (view === name) return;
    view = name;
    if (name === "ring" && !scene.flying && scene.to !== null) Object.assign(scene, { now: scene.to, solid: scene.to < standing.own, to: null, swap: 0 });
    canvas?.classList.remove("in");
    if (!scene.flying) { shownPhase = ""; if (car) { step(0); } phase(); }
    hud();
  }
  let drag = null;
  function touch(layer) {
    layer.addEventListener("pointerdown", (e) => {
      if (e.button || !e.isPrimary) return;
      drag = { x: e.clientX, from: e.clientX, at: e.timeStamp, speed: 0 };
      layer.setPointerCapture(e.pointerId);
    });
    layer.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const by = (e.clientX - drag.x) / innerWidth * (onPhone() ? 1.1 : 1.9), dt = Math.max(1, e.timeStamp - drag.at) / 1000;
      if (view === "ring" && !scene.flying) { scene.turn += by; drag.speed = drag.speed * 0.6 + by / dt * 0.4; } else if (scene.flying) scene.spin += by * 1.4;
      drag.x = e.clientX; drag.at = e.timeStamp;
    });
    const up = (e) => {
      if (!drag) return;
      const moved = e.clientX - drag.from, held = e.timeStamp - drag.at;
      if (view === "ring" && !scene.flying) { if (e.type === "pointerup" && held < 90) scene.speed = Math.max(-6, Math.min(6, drag.speed)); }
      else if (e.type === "pointerup") {
        if (scene.flying) { if (Math.abs(moved) < 10) scene.rate = SKIP; }
        else turnCard(moved > 40 ? 1 : -1); // newest first; swipe right to go back to a newer one
      }
      drag = null;
    };
    layer.addEventListener("pointerup", up);
    layer.addEventListener("pointercancel", up);
    layer.addEventListener("wheel", (e) => { if (view === "ring") scene.speed = Math.max(-6, Math.min(6, scene.speed - (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * 0.004)); }, { passive: true });
    layer.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: 1, ArrowRight: -1, Enter: -1, " ": -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      if (scene.flying) scene.rate = SKIP; else if (view === "ring") scene.speed = by * 1.6; else turnCard(by);
    });
  }
  function init() {
    touch($("#payLayer"));
    $("#payTabs").addEventListener("click", (e) => { const v = e.target.closest("[data-view]")?.dataset.view; if (v) show(v); });
    $("#payEye").addEventListener("click", () => { state.settings.payoutsHidden = !hidden(); saveSettings(); hud(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (isOpen()) { if (wall) play(); else if (!failed) open(); } });
  }
  // For tests: hold the sharpness, or jump to a moment.
  const hold = (n) => { level = n; settled = true; };
  return { init, open, close, render, hold, scene, show, ready: () => Boolean(car) };
})();
