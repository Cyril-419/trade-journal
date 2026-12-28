// The share card on Home: a picture or your car behind the numbers, playing once when it appears.
// You get a new picture each time Home opens, and with the New picture button.
"use strict";

(function () {
  const $ = (id) => document.getElementById(id);
  const SEEN = "wdt-art-seen";
  const SCREEN = 720; // the on-screen card is drawn smaller than the saved one, to stay light on a phone
  let model = null, scene = null, stop = null, ask = 0, video = null, busy = false, hooks = null;

  const style = () => hooks.settings().shareStyle || "art";
  const still = () => hooks.still() || document.hidden;
  const onScreen = (box) => { const r = box.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const key = () => JSON.stringify([model, scene?.art?.id ?? scene?.car?.id]);

  function pick(tone) {
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem(SEEN)) || []; } catch { /* start over */ }
    const next = ArtDeck.next(Art.LIST, tone, Array.isArray(seen) ? seen : []);
    try { localStorage.setItem(SEEN, JSON.stringify(next.seen)); } catch { /* storage disabled: it just won't remember */ }
    return next.art;
  }

  // An iPhone's own menu says Save Video. Other phones and computers word it their own way.
  const iphone = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

  function hint(on) {
    $("videoHint").textContent = !on ? "" : iphone() ? "Tap Share video, then Save Video to put it in Photos." : "Tap Share video to save it or send it.";
    $("videoHint").classList.toggle("hidden", !on);
    $("saveVideoBtn").classList.toggle("primary", on);
  }

  function dropVideo() {
    video = null; hint(false);
    if (!busy) $("saveVideoBtn").textContent = "Save video";
  }

  function plain(m) {
    stop?.(); stop = null; scene = null;
    $("shareCard").classList.remove("pic");
    ShareCard.renderCard($("shareCard"), m);
    $("nextArtBtn").classList.toggle("hidden", style() !== "art" || m.empty);
    $("saveVideoBtn").classList.add("hidden");
  }

  function show(m, animate) {
    const box = $("shareCard");
    let node = box.querySelector("canvas");
    if (!node) {
      node = document.createElement("canvas");
      node.width = SCREEN; node.height = SCREEN * CardArt.H / CardArt.W;
      node.setAttribute("role", "img");
      box.replaceChildren(node);
    }
    box.dataset.tone = m.tone;
    box.classList.add("pic");
    node.setAttribute("aria-label", `${m.title}, ${m.sub}: ${m.big}. ${m.stats.slice(0, 3).map((s) => `${s.k} ${s.v}`).join(", ")}.${scene.art ? ` Behind it: ${scene.art.title}, ${scene.art.artist}.` : ` Behind it: ${scene.car.name}.`}`);
    $("nextArtBtn").classList.toggle("hidden", !scene.art);
    $("saveVideoBtn").classList.toggle("hidden", !CardArt.videoType());
    stop?.(); stop = null;
    if (animate && !still()) stop = CardArt.play(node, m, scene);
    else if (animate && hooks.counting() && onScreen(box)) stop = CardArt.countUp(node, m, scene, Tally.LENGTH);
    else CardArt.draw(node.getContext("2d"), m, scene);
  }

  // `fresh` brings a new picture and plays the card. Otherwise it only redraws when something changed.
  async function render(m, { fresh = false } = {}) {
    const before = scene && key(), mine = ++ask;
    model = m;
    if (style() === "plain" || m.empty) { dropVideo(); plain(m); return; }
    let want;
    if (style() === "car") want = { car: hooks.car() };
    else want = { art: !fresh && scene?.art && (m.tone === "flat" || scene.art.tone === m.tone) ? scene.art : pick(m.tone) };
    let got;
    try { got = await CardArt.ready(want); }
    catch { if (mine === ask) { dropVideo(); plain(m); } return; } // offline: the plain card needs no picture
    if (mine !== ask) return;
    scene = got;
    if (!fresh && before === key() && $("shareCard").querySelector("canvas")) return;
    dropVideo();
    show(m, true);
  }

  async function saveVideo(btn) {
    if (busy || !scene) return;
    // Phones only open the share sheet straight after a tap, so there it takes a second tap once the video is made.
    if (video) {
      try { await hand(btn, true); }
      catch (err) { FX.pulse(btn, "bad"); hooks.toast("Couldn't share the video: " + err.message, "bad"); } // it's kept, so another tap can try again
      return;
    }
    const m = model, sc = scene;
    busy = true; btn.disabled = true;
    try {
      const made = await CardArt.record(m, sc, (k) => { btn.textContent = `Recording ${Math.round(k * 100)}%`; });
      busy = false; btn.disabled = false;
      const sheet = navigator.canShare?.({ files: [made] });
      if ((m !== model || sc !== scene) && !(sheet && ShareCard.homeScreen())) { btn.textContent = "Save video"; await ShareCard.deliver(made, false); hooks.toast("Video saved."); return; }
      // Kept as plain bytes: an iPhone can throw away a recording's file while the journal is in the background.
      video = { bytes: await made.arrayBuffer(), name: made.name, type: made.type };
      if (sheet) { btn.textContent = "Share video"; hint(true); hooks.toast("Your video is ready."); }
      else await hand(btn, false);
    } catch (err) {
      busy = false; btn.disabled = false; dropVideo();
      hooks.toast("Couldn't make the video: " + err.message, "bad");
    }
  }

  async function hand(btn, share) {
    const res = await ShareCard.deliver(new File([video.bytes], video.name, { type: video.type }), share);
    if (res === "cancelled") return;
    if (res === "saved") dropVideo(); // after the share sheet it stays, to save it and then send it too
    FX.pulse(btn, "ok"); hooks.toast(res === "shared" ? "Done." : "Video saved.");
  }

  // `hooks` are what this needs from the app: settings(), saveSettings(), car(), still(), toast().
  function start(h) {
    hooks = h;
    const pills = FX.pills($("cardStyle"), (value) => { hooks.settings().shareStyle = value; hooks.saveSettings(); if (model) render(model, { fresh: true }); });
    $("nextArtBtn").addEventListener("click", () => model && render(model, { fresh: true }));
    $("saveVideoBtn").addEventListener("click", (e) => saveVideo(e.currentTarget));
    return { refresh() { pills.set(style(), { silent: true, animate: false }); pills.refresh?.(); }, rest() { stop?.(); stop = null; if (scene && model) { const c = $("shareCard").querySelector("canvas"); if (c) CardArt.draw(c.getContext("2d"), model, scene); } } };
  }

  window.CardStage = { start, render, scene: () => scene };
})();
