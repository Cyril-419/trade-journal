// The night sky behind Home in the dark look: a slow flight through faint stars and the Milky Way, and shooting stars flying towards you.
// The sky is three layers, each drawn once, that slowly grow past you one after the other (stars.css). Each shooting star is one small element that only moves and fades, so it stays cheap on phones.
"use strict";

(function (root) {
  const PEAK = 0.7; // the brightest a shooting star gets
  const FROM = { x: 0.5, y: 0.42 }; // the point they all come from: behind the arch

  function random(seed) { // the same numbers every time, so the sky doesn't change on a refresh
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  // Every star in one layer, for a screen of this size: { x, y, size, alpha }.
  function sky(width, height, seed = 419) {
    const rnd = random(seed), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const stars = [], area = width * height, long = Math.hypot(width, height);
    const add = (x, y, size, alpha) => { if (x >= 0 && y >= 0 && x <= width && y <= height) stars.push({ x, y, size, alpha }); };
    for (let i = 0; i < area / 3000; i++) {
      const glow = rnd() ** 4; // most are faint, a few are bright
      add(rnd() * width, rnd() * height, 0.8 + glow * 1.1, 0.12 + glow * 0.38);
    }
    // The Milky Way: fine dust gathered along a line from the bottom left to the top right, in uneven clouds.
    const ux = width / long, uy = -height / long, thick = Math.min(long * 0.17, 230);
    for (let i = 0; i < area / 150; i++) {
      const along = rnd() * long, off = bell() * thick;
      if (rnd() > 0.55 + 0.45 * Math.sin(along / 95) * Math.cos(along / 41 + off / 60)) continue;
      add(ux * along - uy * off, height + uy * along + ux * off, 0.6 + rnd() * 0.5, 0.06 + rnd() * 0.22);
    }
    return stars;
  }

  // One shooting star: it leaves the far point, heads for a random spot and flies on past the edge of the screen.
  function shot(width, height, rnd = Math.random) {
    const x = width * FROM.x, y = height * FROM.y, near = rnd(); // near ones are longer, faster and brighter
    const turn = Math.atan2(rnd() * height - y, rnd() * width - x), c = Math.cos(turn), s = Math.sin(turn);
    const edge = Math.min(c > 0 ? (width - x) / c : c < 0 ? -x / c : Infinity, s > 0 ? (height - y) / s : s < 0 ? -y / s : Infinity);
    const length = (130 + near * 170) * Math.min(1, 0.5 + width / 2600);
    return { x, y, angle: turn * 180 / Math.PI, length, begin: 20 + rnd() * edge * 0.35, end: edge + length, ms: 3100 - near * 1050, alpha: PEAK * (0.7 + near * 0.3) };
  }

  // Some cross the sky instead, each in its own direction.
  function crossing(width, height, rnd = Math.random) {
    const near = rnd(), scale = Math.min(1, 0.5 + width / 2600);
    return {
      x: width * rnd(), y: height * rnd(), angle: rnd() * 360, length: (110 + near * 150) * scale,
      begin: 0, end: (380 + near * 420) * scale, ms: 2400 - near * 850, alpha: PEAK * (0.7 + near * 0.3), crossing: true,
    };
  }

  // At most two on screen may fly the same way (within an eighth of a turn), or they look bunched up.
  const apart = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
  const room = (angle, flying) => flying.filter((other) => apart(angle, other) <= 45).length < 2;
  // The next star, given the directions already flying: four in five come at the viewer. Nothing if every direction tried is full.
  function pick(width, height, flying, rnd = Math.random) {
    const make = rnd() < 0.2 ? crossing : shot;
    for (let i = 0; i < 20; i++) { const s = make(width, height, rnd); if (room(s.angle, flying)) return s; }
    return null;
  }

  function start(box) {
    const layers = box.querySelectorAll("canvas"), still = matchMedia("(prefers-reduced-motion: reduce)");
    const flying = new Map(); // each shooting star on screen and its direction
    let drawn = "", timer = 0;

    function draw() {
      const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), size = `${w}x${h}@${dpr}`;
      if (!w || !h || size === drawn) return;
      drawn = size;
      layers.forEach((canvas, i) => {
        canvas.width = w * dpr; canvas.height = h * dpr;
        const ctx = canvas.getContext("2d");
        ctx.scale(dpr, dpr);
        ctx.fillStyle = "#fff";
        for (const s of sky(w, h, 419 + i * 1000)) {
          ctx.globalAlpha = s.alpha;
          if (s.size < 1.1) ctx.fillRect(s.x, s.y, s.size, s.size);
          else { ctx.beginPath(); ctx.arc(s.x, s.y, s.size / 2, 0, 7); ctx.fill(); }
        }
      });
    }

    function shoot() {
      const s = pick(box.clientWidth, box.clientHeight, [...flying.values()]);
      if (!s) return;
      const star = document.createElement("span");
      flying.set(star, s.angle);
      star.style.width = `${s.length}px`;
      // The head is the end that leads. Coming closer, it speeds up and the whole star grows.
      const at = (p) => {
        const close = s.crossing ? p : p ** 2.6, grow = s.crossing ? Math.min(1, 0.1 + p * 3) : 0.04 + 0.96 * p ** 1.8;
        return `translate(${s.x - s.length}px, ${s.y}px) rotate(${s.angle}deg) translateX(${s.begin + (s.end - s.begin) * close}px) scale(${grow}, ${0.35 + 0.65 * grow})`;
      };
      const frames = Array.from({ length: 13 }, (_, i) => ({ transform: at(i / 12), opacity: s.alpha * Math.min(1, i / (s.crossing ? 2 : 5), s.crossing ? (12 - i) / 3 : 1) }));
      box.append(star);
      star.animate(frames, { duration: s.ms, fill: "both" }).onfinish = () => { star.remove(); flying.delete(star); };
    }

    function next() {
      const wide = box.clientWidth > 860;
      timer = setTimeout(() => { shoot(); next(); }, (wide ? 170 : 340) + Math.random() * (wide ? 725 : 1070));
    }

    // Nothing runs unless the sky is on screen (stars.css decides where it shows).
    function check() {
      const shown = !document.hidden && getComputedStyle(box).display !== "none";
      if (shown) draw();
      const run = shown && !still.matches;
      if (run && !timer) next();
      if (!run && timer) { clearTimeout(timer); timer = 0; flying.forEach((_, star) => star.remove()); flying.clear(); }
    }
    new MutationObserver(check).observe(document.body, { attributes: true, attributeFilter: ["data-page", "data-theme", "class"] });
    new ResizeObserver(check).observe(box);
    document.addEventListener("visibilitychange", check);
    still.addEventListener("change", check);
    check();
  }

  const Stars = { sky, shot, crossing, pick, PEAK };
  if (typeof module !== "undefined" && module.exports) module.exports = Stars; // Node (tests)
  else { root.Stars = Stars; start(document.getElementById("sky")); }
})(typeof window !== "undefined" ? window : globalThis);
