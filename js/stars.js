// The night sky behind Home in the dark look: still stars, a faint Milky Way, and shooting stars passing by.
// The sky is drawn once. Each shooting star is one small element that only moves and fades, so it stays cheap on phones.
"use strict";

(function (root) {
  const PEAK = 0.5; // the brightest a shooting star gets
  const DOWN = 152; // which way they fall, in degrees: to the left and gently down

  function random(seed) { // the same numbers every time, so the sky doesn't change on a refresh
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  // Every still star for a screen of this size: { x, y, size, alpha }.
  function sky(width, height, seed = 419) {
    const rnd = random(seed), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const stars = [], area = width * height, long = Math.hypot(width, height);
    const add = (x, y, size, alpha) => { if (x >= 0 && y >= 0 && x <= width && y <= height) stars.push({ x, y, size, alpha }); };
    for (let i = 0; i < area / 2600; i++) {
      const glow = rnd() ** 4; // most are faint, a few are bright
      add(rnd() * width, rnd() * height, 0.8 + glow * 1.1, 0.12 + glow * 0.38);
    }
    // The Milky Way: fine dust gathered along a line from the bottom left to the top right, in uneven clouds.
    const ux = width / long, uy = -height / long, thick = Math.min(long * 0.17, 230);
    for (let i = 0; i < area / 95; i++) {
      const along = rnd() * long, off = bell() * thick;
      if (rnd() > 0.55 + 0.45 * Math.sin(along / 95) * Math.cos(along / 41 + off / 60)) continue;
      add(ux * along - uy * off, height + uy * along + ux * off, 0.6 + rnd() * 0.5, 0.06 + rnd() * 0.22);
    }
    return stars;
  }

  // One shooting star: where it starts, how it lies, how far and how long it goes.
  function shot(width, height, rnd = Math.random) {
    const angle = DOWN + (rnd() - 0.5) * 8, near = rnd(); // near ones are longer, faster and brighter
    const scale = Math.min(1, 0.55 + width / 2600);
    return {
      x: width * (0.12 + rnd() * 1.05), y: height * (rnd() * 0.75 - 0.08), angle,
      length: (120 + near * 170) * scale, travel: (320 + near * 420) * scale,
      ms: 2100 - near * 800, alpha: PEAK * (0.75 + near * 0.25),
    };
  }

  function start(box) {
    const canvas = box.querySelector("canvas"), still = matchMedia("(prefers-reduced-motion: reduce)");
    let drawn = "", timer = 0;

    function draw() {
      const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), size = `${w}x${h}@${dpr}`;
      if (!w || !h || size === drawn) return;
      drawn = size;
      canvas.width = w * dpr; canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.fillStyle = "#fff";
      for (const s of sky(w, h)) {
        ctx.globalAlpha = s.alpha;
        if (s.size < 1.1) ctx.fillRect(s.x, s.y, s.size, s.size);
        else { ctx.beginPath(); ctx.arc(s.x, s.y, s.size / 2, 0, 7); ctx.fill(); }
      }
    }

    function shoot() {
      const s = shot(box.clientWidth, box.clientHeight), star = document.createElement("span");
      star.style.width = `${s.length}px`;
      const at = (far, stretch) => `translate(${s.x}px, ${s.y}px) rotate(${s.angle}deg) translateX(${far}px) scaleX(${stretch})`;
      box.append(star);
      star.animate([
        { transform: at(0, 0.15), opacity: 0 },
        { transform: at(s.travel * 0.18, 1), opacity: s.alpha, offset: 0.18 },
        { transform: at(s.travel * 0.75, 1), opacity: s.alpha, offset: 0.75 },
        { transform: at(s.travel, 0.6), opacity: 0 },
      ], { duration: s.ms, fill: "both" }).onfinish = () => star.remove();
    }

    function next() {
      const wide = box.clientWidth > 860;
      timer = setTimeout(() => { shoot(); next(); }, (wide ? 150 : 350) + Math.random() * (wide ? 650 : 1000));
    }

    // Nothing runs unless the sky is on screen (stars.css decides where it shows).
    function check() {
      const shown = !document.hidden && getComputedStyle(box).display !== "none";
      if (shown) draw();
      const run = shown && !still.matches;
      if (run && !timer) next();
      if (!run && timer) { clearTimeout(timer); timer = 0; box.querySelectorAll("span").forEach((s) => s.remove()); }
    }
    new MutationObserver(check).observe(document.body, { attributes: true, attributeFilter: ["data-page", "data-theme", "class"] });
    new ResizeObserver(check).observe(box);
    document.addEventListener("visibilitychange", check);
    still.addEventListener("change", check);
    check();
  }

  const Stars = { sky, shot, PEAK };
  if (typeof module !== "undefined" && module.exports) module.exports = Stars; // Node (tests)
  else { root.Stars = Stars; start(document.getElementById("sky")); }
})(typeof window !== "undefined" ? window : globalThis);
