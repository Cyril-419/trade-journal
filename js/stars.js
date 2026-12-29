// The night sky in the dark look: a slow flight through faint stars and the Milky Way. Home also gets shooting stars flying towards you; other pages only have the stars, behind the car at the top (stars.css).
// Drawn on one canvas by the graphics card. It draws less often on a device that struggles, and not at all when it is off screen.
"use strict";

(function (root) {
  const PEAK = 0.7; // the brightest a shooting star gets
  const FROM = { x: 0.5, y: 0.42 }; // the point they all come from: behind the arch

  function random(seed) { // the same numbers every time, so the sky doesn't change on a refresh
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  // Every star, for a screen of this size: { x, y, size, alpha }.
  function sky(width, height, seed = 419) {
    const rnd = random(seed), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const stars = [], area = width * height, long = Math.hypot(width, height);
    const add = (x, y, size, alpha) => { if (x >= 0 && y >= 0 && x <= width && y <= height) stars.push({ x, y, size, alpha }); };
    for (let i = 0; i < area / 1300; i++) {
      const glow = rnd() ** 4; // most are faint, a few are bright
      add(rnd() * width, rnd() * height, 0.8 + glow * 1.1, 0.12 + glow * 0.38);
    }
    // Fine dust, evenly everywhere, so no corner is empty.
    for (let i = 0; i < area / 105; i++) add(rnd() * width, rnd() * height, 0.6 + rnd() * 0.5, 0.06 + rnd() * 0.22);
    // The Milky Way: more of it gathered along a line from the bottom left to the top right, in uneven clouds.
    const ux = width / long, uy = -height / long, thick = Math.min(long * 0.17, 230);
    for (let i = 0; i < area / 200; i++) {
      const along = rnd() * long, off = bell() * thick;
      if (rnd() > 0.55 + 0.45 * Math.sin(along / 95) * Math.cos(along / 41 + off / 60)) continue;
      add(ux * along - uy * off, height + uy * along + ux * off, 0.6 + rnd() * 0.5, 0.06 + rnd() * 0.22);
    }
    return stars;
  }

  // One shooting star: it leaves a far point, heads for a random spot and flies on past the edge of the screen, growing all the way.
  function shot(width, height, rnd = Math.random, x = width * FROM.x, y = height * FROM.y, skip = 0.35) {
    const near = rnd(); // near ones are longer, faster and brighter
    let tx, ty, tries = 0;
    do { tx = rnd() * width; ty = rnd() * height; } while (Math.hypot(tx - x, ty - y) < Math.min(width, height) * 0.3 && ++tries < 20);
    const turn = Math.atan2(ty - y, tx - x), c = Math.cos(turn), s = Math.sin(turn);
    const edge = Math.min(c > 0 ? (width - x) / c : c < 0 ? -x / c : Infinity, s > 0 ? (height - y) / s : s < 0 ? -y / s : Infinity);
    const length = (130 + near * 170) * Math.min(1, 0.5 + width / 2600);
    return { x, y, angle: turn * 180 / Math.PI, length, begin: 20 + rnd() * edge * skip, end: edge + length, ms: 3100 - near * 1050, alpha: PEAK * (0.7 + near * 0.3) };
  }

  // The others fly at the screen too, but at another part of it: each has its own far point, anywhere in the sky.
  const aside = (width, height, rnd = Math.random) => shot(width, height, rnd, width * (0.08 + rnd() * 0.84), height * (0.08 + rnd() * 0.84), 0);

  // At most two on screen may fly the same way (within an eighth of a turn), or they look bunched up.
  const apart = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
  const room = (angle, flying) => flying.filter((other) => apart(angle, other) <= 45).length < 2;
  // The next star, given the directions already flying: four in five come from behind the car. Nothing if every direction tried is full.
  function pick(width, height, flying, rnd = Math.random) {
    const make = rnd() < 0.2 ? aside : shot;
    for (let i = 0; i < 20; i++) { const s = make(width, height, rnd); if (room(s.angle, flying)) return s; }
    return null;
  }

  // The stars drift by on the graphics card, which only needs the time: nothing is worked out per star here.
  const SKY = `attribute vec2 spot; attribute vec3 star; uniform vec2 screen, from; uniform float time, dpr; varying float glow;
    void main() {
      float age = fract(star.z + time / 60.0), near = pow(2.4, age); // each star takes a minute to pass, then starts again far away
      vec2 at = from + (spot - from) * near;
      float size = star.x * near * dpr;
      glow = min(0.6, star.y * 1.6) * smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.7, 1.0, age)) * min(1.0, size * size / 1.8);
      gl_Position = vec4(at.x / screen.x * 2.0 - 1.0, 1.0 - at.y / screen.y * 2.0, 0, 1);
      gl_PointSize = max(size * 1.15, 1.8);
    }`;
  const DOT = `precision mediump float; varying float glow;
    void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(glow * (1.0 - smoothstep(0.5, 1.0, r))), 1); }`;
  const STREAK = `attribute vec4 corner; uniform vec2 screen; varying vec2 at; varying float glow;
    void main() { at = vec2(corner.z, fract(corner.w) * 2.0 - 0.5); glow = floor(corner.w) / 1000.0; gl_Position = vec4(corner.x / screen.x * 2.0 - 1.0, 1.0 - corner.y / screen.y * 2.0, 0, 1); }`;
  const TAIL = `precision mediump float; varying vec2 at; varying float glow;
    void main() { gl_FragColor = vec4(vec3(glow * at.x * at.x * (1.0 - smoothstep(0.35, 1.0, abs(at.y - 0.5) * 2.0))), 1); }`;

  function painter(canvas) {
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return null; // no graphics: Home is plain black, as it was
    const program = (vertex, fragment) => {
      const p = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p);
      return p;
    };
    const dots = program(SKY, DOT), tails = program(STREAK, TAIL), stars = gl.createBuffer(), corners = gl.createBuffer();
    const attr = (p, name, size, stride, offset) => { const n = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(n); gl.vertexAttribPointer(n, size, gl.FLOAT, false, stride, offset); };
    const uni = (p, name) => gl.getUniformLocation(p, name);
    const time = uni(dots, "time");
    let count = 0;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); // light adds up
    return {
      size(w, h, dpr) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
        const rnd = random(77), list = sky(w, h);
        count = list.length;
        gl.bindBuffer(gl.ARRAY_BUFFER, stars);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flatMap((s) => [s.x, s.y, s.size, s.alpha, rnd()])), gl.STATIC_DRAW);
        gl.useProgram(dots);
        gl.uniform2f(uni(dots, "screen"), w, h); gl.uniform2f(uni(dots, "from"), w * FROM.x, h * FROM.y); gl.uniform1f(uni(dots, "dpr"), dpr);
        gl.useProgram(tails);
        gl.uniform2f(uni(tails, "screen"), w, h);
      },
      draw(seconds, quads) {
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(dots); gl.bindBuffer(gl.ARRAY_BUFFER, stars);
        attr(dots, "spot", 2, 20, 0); attr(dots, "star", 3, 20, 8);
        gl.uniform1f(time, seconds); gl.drawArrays(gl.POINTS, 0, count);
        if (!quads.length) return;
        gl.useProgram(tails); gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quads), gl.DYNAMIC_DRAW);
        attr(tails, "corner", 4, 16, 0); gl.drawArrays(gl.TRIANGLES, 0, quads.length / 4);
      },
    };
  }

  // Where a shooting star is, `p` of the way through its flight: two triangles, each corner { x, y, along the tail, side + brightness }.
  function streak(s, p) {
    const close = p ** 2.6, grow = 0.04 + 0.96 * p ** 1.8;
    const c = Math.cos(s.angle * Math.PI / 180), n = Math.sin(s.angle * Math.PI / 180), head = s.begin + (s.end - s.begin) * close, tail = head - s.length * grow;
    const half = 1.1 + 1.1 * grow, glow = Math.floor(1000 * s.alpha * Math.min(1, p * 2.4));
    const corner = (far, side, along) => [s.x + c * far - n * side * half, s.y + n * far + c * side * half, along, glow + 0.5 + side * 0.25];
    const a = corner(tail, -1, 0), b = corner(tail, 1, 0), d = corner(head, -1, 1), e = corner(head, 1, 1);
    return [...a, ...b, ...d, ...d, ...b, ...e];
  }

  // How long to leave between drawings: up to 60 a second, fewer when the device can't keep up. The last step stops the sky, so the rest of the page stays quick.
  const GAPS = [14, 30, 46], STILL = GAPS.length;
  // `frame` is the usual time between frames over a second, `late` how many of them took far too long. (A phone saving power is steady at 33, which is fine.)
  const struggling = (level, frame, late) => (level === 0 ? frame > 21 : late >= 4);

  function start(box) {
    const canvas = box.querySelector("canvas"), still = matchMedia("(prefers-reduced-motion: reduce)");
    let paint = null, tried = false, size = "", raf = 0, clock = 20, flying = [], due = 0, level = 0, last = 0, drawn = 0, frames = 0, late = 0, bad = 0, since = 0, before = 0, top = 0, moved = 0;

    function fit() {
      const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, w > 860 ? 1.5 : 2), now = `${w}x${h}@${dpr}`;
      if (!w || !h || now === size) return;
      size = now; paint.size(w, h, dpr); paint.draw(clock, []);
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (now - before > 45) late++;
      before = now; frames++;
      if (now - since > 1000) { // once a second: is the page keeping up?
        const slow = now - since < 1500 && struggling(level, (now - since) / frames, late);
        bad = slow ? bad + 1 : 0; since = now; frames = late = 0;
        if (bad === 2) { bad = 0; level++; } // twice in a row, so one busy moment doesn't count
        if (level === STILL) { check(); return; }
      }
      // Further down, the cards cover nearly all of it: half as often is plenty.
      // On other pages 20 times a second looks the same, because no star moves a whole pixel in that time, and it waits while you scroll.
      const home = document.body.dataset.page === "home";
      if (scrollY !== top) { top = scrollY; moved = now; }
      if (now - drawn < Math.max(GAPS[level], !home ? 48 : scrollY > innerHeight * 0.6 ? 30 : 0) || (!home && now - moved < 150)) return;
      drawn = now;
      const passed = Math.min(100, now - last); last = now;
      if (document.querySelector("dialog[open]")) return; // hidden behind a sheet
      clock = (clock + passed / 1000) % 60;
      if (!home) { // only stars there, and nothing to draw once the car is scrolled away
        flying = [];
        if (scrollY < box.clientHeight) paint.draw(clock, []);
        return;
      }
      flying = flying.filter((s) => (s.age += passed) < s.ms);
      if ((due -= passed) <= 0) {
        const wide = box.clientWidth > 860, s = pick(box.clientWidth, box.clientHeight, flying.map((f) => f.angle));
        if (s) flying.push({ ...s, age: 0 });
        due = (wide ? 170 : 340) + Math.random() * (wide ? 725 : 1070);
      }
      paint.draw(clock, flying.flatMap((s) => streak(s, s.age / s.ms)));
    }

    // Nothing runs unless the sky is on screen (stars.css decides where it shows).
    function check() {
      const { page, theme } = document.body.dataset;
      const shown = !document.hidden && page && theme === "dark" && !document.body.classList.contains("at-intro");
      if (shown && !tried) { tried = true; paint = painter(canvas); }
      if (shown && paint) fit();
      const run = shown && paint && !still.matches && level < STILL;
      if (run && !raf) { level = bad = frames = late = 0; before = last = performance.now(); since = last + 2000; /* let the page settle first */ raf = requestAnimationFrame(frame); }
      if (!run && raf) { cancelAnimationFrame(raf); raf = 0; flying = []; }
      if (shown && paint && !run) paint.draw(clock, []); // standing still
    }
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; paint = null; });
    canvas.addEventListener("webglcontextrestored", () => { tried = false; size = ""; check(); });
    new MutationObserver(check).observe(document.body, { attributes: true, attributeFilter: ["data-page", "data-theme", "class"] });
    new ResizeObserver(check).observe(box);
    document.addEventListener("visibilitychange", check);
    still.addEventListener("change", check);
    check();
    return { flying: () => flying.map((s) => s.angle), level: () => level };
  }

  const Stars = { sky, shot, aside, pick, streak, struggling, PEAK };
  if (typeof module !== "undefined" && module.exports) module.exports = Stars; // Node (tests)
  else root.Stars = { ...Stars, ...start(document.getElementById("sky")) };
})(typeof window !== "undefined" ? window : globalThis);
