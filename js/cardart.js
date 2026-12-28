// The share cards with a picture or a car behind the numbers. One drawing does it all: the card on Home, the saved
// picture and the saved video, so what you see is what you post.
"use strict";

(function () {
  const W = 1080, H = 1350, LENGTH = 5; // a video is 5 seconds
  const FAM = '-apple-system, "SF Pro Display", "Inter", "Segoe UI", Roboto, system-ui, sans-serif';
  const TONE = { up: "#22e39a", down: "#ff5c78", flat: "#e6e6e6" };
  let blur = 1; // how much smaller than full size the card is being drawn
  const ease = (t) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

  // ------------------------------------------------------------------ pictures
  const held = new Map();
  function load(src) {
    if (!held.has(src)) {
      const img = new Image();
      img.src = src;
      const ready = img.decode().then(() => img);
      ready.catch(() => held.delete(src)); // so the next ask tries again
      held.set(src, ready);
      if (held.size > 6) held.delete(held.keys().next().value);
    }
    return held.get(src);
  }
  const artSrc = (a) => `art/${a.id}.webp${Art.VERSION}`;

  // ------------------------------------------------------------------ parts both cards share
  function fit(ctx, text, weight, size, width) {
    do { ctx.font = `${weight} ${size}px ${FAM}`; size -= 4; } while (size > 40 && ctx.measureText(text).width > width);
  }

  // The P&L line, drawn up to `k` (0 to 1) of its length.
  function line(ctx, curve, box, k, { color, width, dot, fill }) {
    const c = curve.length > 1 ? curve : [0, 0];
    const min = Math.min(...c), span = Math.max(...c) - min;
    const p = c.map((v, i) => [box.x + (i / (c.length - 1)) * box.w, box.y + (span ? 1 - (v - min) / span : 0.5) * box.h]);
    const n = (p.length - 1) * k, q = p.slice(0, Math.floor(n) + 1), to = p[Math.floor(n) + 1], f = n % 1;
    if (to && f) { const a = q[q.length - 1]; q.push([a[0] + (to[0] - a[0]) * f, a[1] + (to[1] - a[1]) * f]); }
    const end = q[q.length - 1];
    ctx.beginPath();
    q.forEach((a, i) => (i ? ctx.lineTo(a[0], a[1]) : ctx.moveTo(a[0], a[1])));
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = ctx.lineCap = "round";
    ctx.stroke();
    if (fill) {
      ctx.shadowBlur = 0;
      ctx.lineTo(end[0], box.y + box.h + 30); ctx.lineTo(p[0][0], box.y + box.h + 30); ctx.closePath();
      const g = ctx.createLinearGradient(0, box.y, 0, box.y + box.h + 30);
      g.addColorStop(0, color + "44"); g.addColorStop(1, color + "00");
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(end[0], end[1], dot, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
  }

  // The line across the bottom of both cards: green when up, red when down. On grey it gets a dark edge to stand out.
  function plLine(ctx, m, k, grey = false) {
    if (k <= 0) return;
    const color = TONE[m.tone];
    ctx.save();
    ctx.shadowOffsetY = 0; ctx.shadowColor = grey ? "rgba(0,0,0,.85)" : color; ctx.shadowBlur = 22 * blur;
    line(ctx, m.curve, { x: 60, y: 930, w: 960, h: 170 }, k, { color, width: grey ? 8 : 6, dot: 11, fill: true });
    ctx.restore();
  }

  const stats = (m) => m.stats.slice(0, 3);
  const amount = (m, k) => (k >= 1 || m.value === null ? m.big : m.format(m.value * k));
  const heading = (m) => (/^\d{4}$/.test(m.sub) ? `${m.title} ${m.sub}` : `${m.title}, ${m.sub}`);

  // ------------------------------------------------------------------ a picture behind the numbers
  function drawArt(ctx, m, { art, img }, t, count) {
    const grey = art.kind === "cut", zoom = 1 + 0.05 * Math.min(1, t / LENGTH); // a slow push in
    ctx.fillStyle = grey ? "#bababa" : "#000"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, (W - W * zoom) / 2, (H - H * zoom) / 2, W * zoom, H * zoom);
    if (!grey) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "rgba(0,0,0,.5)"); g.addColorStop(0.45, "rgba(0,0,0,.34)"); g.addColorStop(1, "rgba(0,0,0,.68)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    const k = ease((t - 0.3) / 2.2);
    // White on grey needs a stronger shadow to read, so small text there is drawn twice.
    const small = (text, x, y) => { ctx.fillText(text, x, y); if (grey) ctx.fillText(text, x, y); };
    ctx.save();
    ctx.shadowColor = grey ? "rgba(0,0,0,.75)" : "rgba(0,0,0,.7)"; ctx.shadowBlur = 26 * blur; ctx.shadowOffsetY = 2 * blur;
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#fff";
    ctx.font = `700 46px ${FAM}`; small(heading(m), W / 2, 128);
    fit(ctx, m.big, 800, 178, W - 130); ctx.fillText(amount(m, Math.min(k, count)), W / 2, 745);
    plLine(ctx, m, k, grey);
    ctx.globalAlpha = ease((t - 1.9) / 0.7);
    stats(m).forEach((s, i) => {
      const x = [200, 540, 880][i];
      fit(ctx, s.v, 700, 58, 290); small(s.v, x, 1215);
      ctx.font = `600 30px ${FAM}`; small(s.k, x, 1257);
    });
    ctx.globalAlpha = 0.9; ctx.font = `600 27px ${FAM}`; small(m.paid ? `${m.paid}  ·  WDT Trade Journal` : "WDT Trade Journal", W / 2, 1315);
    ctx.restore();
  }

  // ------------------------------------------------------------------ the car: its lights come on, one by one
  // The picture holds six tiles, one per light. Added together they light the car.
  function drawCar(ctx, m, { img }, t, count) {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    const lights = [ease((t - 0.1) / 0.25), ease(t - 0.9), ease(t - 1.3) * 0.9, ease((t - 1.1) / 1.2), ease((t - 1.2) / 1.2) * 0.6, ease(t - 1.3) * 0.7];
    const tw = img.naturalWidth / 3, th = img.naturalHeight / 2;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    lights.forEach((a, i) => {
      if (a <= 0) return;
      ctx.globalAlpha = a;
      ctx.drawImage(img, (i % 3) * tw + 2, Math.floor(i / 3) * th + 2, tw - 4, th - 4, -60, -105, 1200, 1600);
    });
    ctx.restore();
    const g = ctx.createLinearGradient(0, 900, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.45, "rgba(0,0,0,.8)"); g.addColorStop(1, "#000");
    ctx.fillStyle = g; ctx.fillRect(0, 900, W, 450);

    const k = ease((t - 0.9) / 2.1), color = TONE[m.tone];
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#a3a3a3"; ctx.font = `500 34px ${FAM}`; ctx.fillText(heading(m), W / 2, 92);
    ctx.fillStyle = color; fit(ctx, m.big, 800, 128, W - 120); ctx.fillText(amount(m, Math.min(k, count)), W / 2, 222);
    plLine(ctx, m, k);
    ctx.globalAlpha = ease((t - 2.4) / 0.7);
    stats(m).forEach((s, i) => {
      const x = [200, 540, 880][i];
      ctx.fillStyle = "#f6f6f6"; fit(ctx, s.v, 700, 56, 290); ctx.fillText(s.v, x, 1215);
      ctx.fillStyle = "#a3a3a3"; ctx.font = `500 28px ${FAM}`; ctx.fillText(s.k, x, 1257);
    });
    ctx.globalAlpha = 1; ctx.fillStyle = "#8a8a8a"; ctx.font = `600 25px ${FAM}`;
    ctx.fillText(m.paid ? `${m.paid}  ·  WDT Trade Journal` : "WDT Trade Journal", W / 2, 1315);
    ctx.restore();
  }

  // `scene` is { art } or { car }. Resolves once its picture is ready to draw.
  async function ready(scene) {
    return { ...scene, img: await load(scene.art ? artSrc(scene.art) : CarPics.url(CarPics.startPic(scene.car))) };
  }
  // Draws at the size of the canvas it's given. Shadows don't scale by themselves, so they're told how much.
  // `count` is how far the big number has counted (0 to 1), for when only that moves.
  function draw(ctx, m, scene, t = LENGTH, count = 1) {
    blur = ctx.canvas.width / W;
    ctx.save(); ctx.scale(blur, blur);
    (scene.art ? drawArt : drawCar)(ctx, m, scene, t, count);
    ctx.restore();
  }

  function canvas() { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; }
  function still(m, scene) { const c = canvas(); draw(c.getContext("2d"), m, scene); return c; }

  // Counts the big number up on a card that is otherwise all there (after a refresh). Returns a way to stop it.
  function countUp(node, m, scene, ms) {
    const ctx = node.getContext("2d");
    let frame, start;
    const step = (now) => {
      start ??= now;
      const t = Math.min(1, (now - start) / ms);
      draw(ctx, m, scene, LENGTH, ease(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    draw(ctx, m, scene, LENGTH, 0);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }

  // Plays the card once on `node`. Returns a way to stop it.
  function play(node, m, scene, onEnd) {
    const ctx = node.getContext("2d");
    let frame, start;
    const step = (now) => {
      start ??= now;
      const t = (now - start) / 1000;
      draw(ctx, m, scene, Math.min(t, LENGTH));
      if (t < LENGTH) frame = requestAnimationFrame(step); else onEnd?.();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ video
  // Instagram and iPhones want MP4. Where the browser can't make one, WebM is the next best.
  const TYPES = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
  function videoType() {
    if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null;
    return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || null;
  }

  async function record(m, scene, onProgress) {
    const type = videoType();
    if (!type) throw new Error("this browser can't make videos");
    const c = canvas(), ctx = c.getContext("2d");
    draw(ctx, m, scene, 0);
    const stream = c.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9_000_000 }), parts = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const done = new Promise((res, rej) => { rec.onstop = res; rec.onerror = (e) => rej(e.error || new Error("recording stopped")); });
    // A hidden tab stops drawing, which would leave a frozen video.
    let hidden = document.hidden;
    const onHide = () => { if (document.hidden) hidden = true; };
    document.addEventListener("visibilitychange", onHide);
    try {
      rec.start();
      await new Promise((res) => {
        const start = performance.now();
        const step = () => {
          const t = (performance.now() - start) / 1000;
          draw(ctx, m, scene, Math.min(t, LENGTH));
          onProgress?.(Math.min(1, t / LENGTH));
          if (hidden || t >= LENGTH + 0.4) res(); else requestAnimationFrame(step);
        };
        document.addEventListener("visibilitychange", () => { if (document.hidden) res(); }, { once: true });
        step();
      });
      rec.stop();
      await done;
    } finally {
      document.removeEventListener("visibilitychange", onHide);
      stream.getTracks().forEach((t) => t.stop());
    }
    if (hidden) throw new Error("keep the journal open while it records");
    const mp4 = type.startsWith("video/mp4");
    return new File(parts, `pnl-${m.title.toLowerCase().replace(/\s+/g, "-")}-${new Date().toLocaleDateString("en-CA")}.${mp4 ? "mp4" : "webm"}`, { type: mp4 ? "video/mp4" : "video/webm" });
  }

  window.CardArt = { W, H, load, artSrc, ready, draw, still, countUp, play, canvas, videoType, record };
})();
