// The hologram on the start screen: a chart that climbs around a reactor with the WDT mark,
// inside spinning rings and a ticker. Drag to spin it. Double-tap (or double-click, or Enter)
// flies you into the core and opens the journal.
// Plain WebGL, no library. The geometry is built once and lives on the graphics chip, so each
// frame only sends a few matrices. The loop runs only while the start screen is showing.
(function () {
  "use strict";
  const stage = document.getElementById("holo"), canvas = document.getElementById("holoCanvas"), intro = document.getElementById("intro");
  if (!stage || !canvas) return;
  const tag = document.getElementById("holoTag"), lock = document.getElementById("holoLock"), wire = document.getElementById("holoWire");
  const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => reducedQuery.matches;
  const TAU = Math.PI * 2;

  const ICE = [0.36, 0.8, 1], BLUE = [0.3, 0.46, 1], VIOLET = [0.62, 0.42, 1], GREEN = [0.1, 1, 0.58], RED = [1, 0.26, 0.38], WHITE = [0.85, 0.96, 1];

  // Shown until your own trades arrive (and to anyone who isn't signed in). Scenery, not records.
  const SCENERY = [["NQ long", 4250], ["GC long", 3180], ["ES short", 2437.5], ["MNQ long", 912], ["NQ short", 6120], ["MGC long", 745], ["ES long", 5362.5], ["MES short", 480]];
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
  let items = SCENERY.map(([label, amount]) => ({ label, amount }));

  // Same random numbers every time, so the hologram always has the same shape.
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ---------------------------------------------------------------- matrices (column-major)
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
  const scale = (k) => new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
  const project = (m, p) => {
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w];
  };

  // ---------------------------------------------------------------- geometry
  // A line is a thin quad that always faces you: a bright core with a soft halo.
  // order: when it appears during start-up (0..1). phase: where the running light is along it.
  class Lines {
    constructor() { this.v = []; this.i = []; }
    add(a, b, col, { alpha = 1, width = 1, phase = 0, order = 0, rise = 0 } = {}) {
      const n = this.v.length / 16;
      for (const [end, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) this.v.push(...a, ...b, end, side, ...col, alpha, width, phase, order, rise);
      this.i.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    // An arc in the flat (x, z) plane at height y.
    arc(r, from, to, col, opt = {}, y = 0) {
      const steps = Math.max(1, Math.ceil(((to - from) / TAU) * 120));
      for (let k = 0; k < steps; k++) {
        const a = from + ((to - from) * k) / steps, b = from + ((to - from) * (k + 1)) / steps;
        this.add([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(b) * r, y, Math.sin(b) * r], col, { ...opt, phase: a / TAU, order: (opt.order || 0) + (a / TAU) * 0.25 });
      }
    }
    ticks(r, len, count, col, opt = {}, y = 0, every = 0) {
      for (let k = 0; k < count; k++) {
        const a = (k / count) * TAU, l = every && k % every === 0 ? len * 2.1 : len;
        this.add([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * (r + l), y, Math.sin(a) * (r + l)], col, { ...opt, phase: k / count, order: (opt.order || 0) + (k / count) * 0.25 });
      }
    }
  }
  class Faces {
    constructor() { this.v = []; this.i = []; }
    quad(p, normal, col, alphas, order = 0, phase = 0) {
      const n = this.v.length / 12;
      p.forEach((q, k) => this.v.push(...q, ...normal, ...col, alphas[k], order, phase));
      this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  }

  // The climb: one wrap and a bit around the core, up more than down.
  const candles = [];
  function buildChart() {
    const lines = new Lines(), faces = new Faces(), N = 46, R = 0.82, W = 0.034;
    let price = 0;
    const raw = [];
    for (let k = 0; k < N; k++) {
      const pull = k % 8 > 5 && rnd() > 0.15; // pullbacks, like a real trend
      const move = pull ? -(0.6 + rnd() * 1.1) : 0.5 + rnd() * 1.5;
      const open = price, close = price + move;
      raw.push({ open, close, hi: Math.max(open, close) + rnd() * 0.6, lo: Math.min(open, close) - rnd() * 0.6 });
      price = close - move * 0.5; // the next one opens halfway back, so the bodies overlap and stay tall
    }
    const lo = Math.min(...raw.map((c) => c.lo)), hi = Math.max(...raw.map((c) => c.hi)), Y = (p) => -0.86 + ((p - lo) / (hi - lo)) * 1.66;
    raw.forEach((c, k) => {
      const a = -(k / N) * TAU * 1.2, up = c.close > c.open, col = up ? GREEN : RED, order = 0.3 + (k / N) * 0.6, phase = k / N;
      const er = [Math.cos(a), 0, Math.sin(a)], et = [-Math.sin(a), 0, Math.cos(a)];
      const at = (t, y, r) => [er[0] * (R + r * W) + et[0] * t * W, y, er[2] * (R + r * W) + et[2] * t * W];
      const y0 = Y(Math.min(c.open, c.close)), y1 = Math.max(Y(Math.max(c.open, c.close)), y0 + 0.012);
      const opt = { alpha: up ? 0.85 : 0.6, width: 0.9, phase, order };
      lines.add(at(0, Y(c.lo), 0), at(0, y0, 0), col, opt);
      lines.add(at(0, y1, 0), at(0, Y(c.hi), 0), col, opt);
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      ring.forEach(([t, r], j) => {
        const [t2, r2] = ring[(j + 1) % 4];
        lines.add(at(t, y0, r), at(t2, y0, r2), col, opt);
        lines.add(at(t, y1, r), at(t2, y1, r2), col, opt);
        lines.add(at(t, y0, r), at(t, y1, r), col, opt);
        const nt = (t + t2) / 2, nr = (r + r2) / 2, normal = [et[0] * nt + er[0] * nr, 0, et[2] * nt + er[2] * nr];
        faces.quad([at(t, y0, r), at(t2, y0, r2), at(t2, y1, r2), at(t, y1, r)], normal, col, [0.22, 0.22, 0.6, 0.6], order, phase);
      });
      faces.quad(ring.map(([t, r]) => at(t, y1, r)), [0, 1, 0], col, [0.7, 0.7, 0.7, 0.7], order, phase);
      // A dotted drop from each candle to the floor.
      if (k % 3 === 0) lines.add(at(0, -1.02, 0), at(0, Y(c.lo), 0), ICE, { alpha: 0.12, width: 0.6, phase, order });
      if (up) candles.push(at(0, (y0 + y1) / 2, 0));
    });
    return { lines, faces };
  }

  function buildCore() { // the reactor, in the (x, y) plane, facing you
    const lines = new Lines(), faces = new Faces();
    const P = (r, a, z = 0) => [Math.cos(a) * r, Math.sin(a) * r, z];
    const circle = (r, col, opt, z = 0, from = 0, to = TAU) => {
      const n = Math.ceil(((to - from) / TAU) * 96);
      for (let k = 0; k < n; k++) { const a = from + ((to - from) * k) / n, b = from + ((to - from) * (k + 1)) / n; lines.add(P(r, a, z), P(r, b, z), col, { ...opt, phase: a / TAU }); }
    };
    for (let k = 0; k < 48; k++) { // a soft bloom behind everything
      const a = (k / 48) * TAU, b = ((k + 1) / 48) * TAU;
      faces.quad([P(0, a, -0.3), P(0, b, -0.3), P(0.75, b, -0.3), P(0.75, a, -0.3)], [0, 0, 0], BLUE, [0.3, 0.3, 0.07, 0.07]);
      faces.quad([P(0.75, a, -0.3), P(0.75, b, -0.3), P(1.7, b, -0.3), P(1.7, a, -0.3)], [0, 0, 0], BLUE, [0.07, 0.07, 0, 0]);
    }
    circle(0.385, WHITE, { alpha: 0.75, width: 1.3, order: 0.05 }, 0.03);
    circle(0.52, ICE, { alpha: 0.8, width: 1.1, order: 0.1 }, 0);
    circle(0.545, BLUE, { alpha: 0.5, width: 0.8, order: 0.12 }, -0.05);
    circle(0.385, BLUE, { alpha: 0.35, width: 0.8, order: 0.05 }, -0.07);
    for (let k = 0; k < 10; k++) { // ten coils
      const a0 = ((k + 0.12) / 10) * TAU, a1 = ((k + 0.88) / 10) * TAU, order = 0.1 + k * 0.02;
      for (let s = 0; s < 6; s++) {
        const a = a0 + ((a1 - a0) * s) / 6, b = a0 + ((a1 - a0) * (s + 1)) / 6;
        faces.quad([P(0.415, a), P(0.415, b), P(0.49, b), P(0.49, a)], [0, 0, 1], ICE, [0.42, 0.42, 0.16, 0.16], order, k / 10);
        for (const r of [0.415, 0.49]) lines.add(P(r, a), P(r, b), ICE, { alpha: 0.7, width: 0.8, order, phase: k / 10 });
      }
      for (const a of [a0, a1]) { lines.add(P(0.415, a), P(0.49, a), ICE, { alpha: 0.7, width: 0.8, order, phase: k / 10 }); lines.add(P(0.49, a), P(0.49, a, -0.09), BLUE, { alpha: 0.4, width: 0.6, order, phase: k / 10 }); }
    }
    return { lines, faces };
  }

  function buildShell() { // the frame: broken latitude and longitude lines
    const lines = new Lines(), R = 1.13;
    const at = (lat, lon) => [Math.cos(lat) * Math.cos(lon) * R, Math.sin(lat) * R, Math.cos(lat) * Math.sin(lon) * R];
    for (let i = -3; i <= 3; i++) for (let k = 0; k < 24; k++) if (rnd() > 0.38) {
      const lat = (i / 4) * (Math.PI / 2), l0 = (k / 24) * TAU, order = 0.05 + rnd() * 0.4;
      for (let s = 0; s < 3; s++) lines.add(at(lat, l0 + (s / 72) * TAU), at(lat, l0 + ((s + 1) / 72) * TAU), BLUE, { alpha: 0.3, width: 0.7, order, phase: k / 24 });
    }
    for (let k = 0; k < 12; k++) for (let i = -4; i < 4; i++) if (rnd() > 0.34) {
      const lon = (k / 12) * TAU, order = 0.05 + rnd() * 0.4, step = Math.PI / 8 / 4;
      for (let s = 0; s < 4; s++) { const a = (i / 4) * (Math.PI / 2) + s * step; lines.add(at(a, lon), at(a + step, lon), BLUE, { alpha: 0.32, width: 0.7, order, phase: (i + 4) / 8 }); }
    }
    for (let k = 0; k < 12; k++) for (let i = -3; i <= 3; i++) if (rnd() > 0.45) { // joints
      const p = at((i / 4) * (Math.PI / 2), (k / 12) * TAU), d = 0.014;
      lines.add([p[0], p[1] - d, p[2]], [p[0], p[1] + d, p[2]], ICE, { alpha: 0.9, width: 2, order: 0.4, phase: rnd() });
    }
    return { lines };
  }

  function buildFloor() { // the projector it stands on, and the light coming out of it
    const lines = new Lines(), faces = new Faces(), y = -1.06;
    [[0.34, 0.8, ICE], [0.62, 0.35, BLUE], [0.95, 0.6, ICE], [1.0, 0.25, BLUE], [1.16, 0.22, BLUE]].forEach(([r, alpha, col]) => lines.arc(r, 0, TAU, col, { alpha, width: 0.9 }, y));
    lines.ticks(1.0, 0.035, 120, ICE, { alpha: 0.5, width: 0.7 }, y, 10);
    for (let k = 0; k < 6; k++) lines.arc(0.8, (k / 6) * TAU, (k / 6 + 0.1) * TAU, ICE, { alpha: 0.85, width: 2.2 }, y);
    for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; lines.add([Math.cos(a) * 0.34, y, Math.sin(a) * 0.34], [Math.cos(a) * 0.62, y, Math.sin(a) * 0.62], BLUE, { alpha: 0.3, width: 0.6, phase: k / 24 }); }
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * TAU, b = ((k + 1) / 40) * TAU, top = 0.2;
      faces.quad([[Math.cos(a) * 0.34, y, Math.sin(a) * 0.34], [Math.cos(b) * 0.34, y, Math.sin(b) * 0.34], [Math.cos(b) * 0.9, top, Math.sin(b) * 0.9], [Math.cos(a) * 0.9, top, Math.sin(a) * 0.9]], [0, 0, 0], ICE, [0.055, 0.055, 0, 0]);
    }
    return { lines, faces };
  }

  function buildSparks() { // money going up
    const lines = new Lines();
    for (let k = 0; k < 150; k++) {
      const a = rnd() * TAU, r = 0.25 + Math.sqrt(rnd()) * 0.95, y = -1.05 + rnd() * 2.3, len = 0.012 + rnd() * 0.05;
      lines.add([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * r, y + len, Math.sin(a) * r], rnd() > 0.45 ? GREEN : ICE, { alpha: 0.25 + rnd() * 0.6, width: 0.9, phase: rnd(), order: 0.4 + rnd() * 0.5, rise: 0.08 + rnd() * 0.22 });
    }
    return { lines };
  }

  function buildRing(r, col, kind) {
    const lines = new Lines();
    if (kind === "dial") {
      lines.arc(r, 0, TAU, col, { alpha: 0.6, width: 0.9 }); lines.ticks(r, 0.03, 180, col, { alpha: 0.5, width: 0.7 }, 0, 15);
      for (const [a, b] of [[0.02, 0.14], [0.36, 0.41], [0.55, 0.74]]) lines.arc(r + 0.075, a * TAU, b * TAU, WHITE, { alpha: 0.8, width: 2.4 });
    } else {
      for (const [a, b] of [[0, 0.3], [0.33, 0.35], [0.38, 0.66], [0.7, 0.96]]) { lines.arc(r, a * TAU, b * TAU, col, { alpha: 0.7, width: 1.1 }); lines.arc(r + 0.03, (a + 0.01) * TAU, (b - 0.01) * TAU, col, { alpha: 0.28, width: 0.7 }); }
      for (const a of [0, 0.38, 0.7]) lines.add([Math.cos(a * TAU) * (r - 0.03), 0, Math.sin(a * TAU) * (r - 0.03)], [Math.cos(a * TAU) * (r + 0.06), 0, Math.sin(a * TAU) * (r + 0.06)], WHITE, { alpha: 1, width: 2.2 });
    }
    return { lines };
  }

  // ---------------------------------------------------------------- shaders
  const LINE_V = `
    attribute vec3 a, b, col; attribute vec2 es; attribute vec4 st; attribute float rise;
    uniform mat4 m; uniform vec2 res; uniform float px, t, boot, dist, gain;
    varying vec3 vc; varying float vs, va;
    void main() {
      vec3 A = a, B = b;
      if (rise > 0.0) { float y = mod(a.y + 1.05 + t * rise, 2.3) - 1.05; B.y += y - A.y; A.y = y; }
      vec4 p = m * vec4(A, 1.0), q = m * vec4(B, 1.0);
      const float N = 0.08; // don't let a line cross behind the eye while flying in
      if (p.w < N && q.w > N) p = mix(p, q, (N - p.w) / (q.w - p.w)); else if (q.w < N && p.w > N) q = mix(q, p, (N - q.w) / (p.w - q.w));
      vec2 s0 = p.xy / p.w * res, s1 = q.xy / q.w * res, d = s1 - s0;
      float l = length(d); d = l > 0.001 ? d / l : vec2(0.0, 1.0);
      vec4 c = es.x < 0.5 ? p : q;
      float depth = clamp((c.w - dist + 1.5) / 3.0, 0.0, 1.0);
      float w = st.y * px * 4.5 * clamp(dist / c.w, 0.6, 2.5);
      c.xy += vec2(-d.y, d.x) * es.y * w / res * c.w;
      if (p.w <= N && q.w <= N) c = vec4(2.0, 2.0, 2.0, 1.0);
      float run = fract(st.z - t * 0.16), glow = smoothstep(0.9, 1.0, run);
      va = st.x * mix(1.15, 0.2, depth) * smoothstep(st.w, st.w + 0.12, boot * 1.15) * (1.0 + glow * 1.6) * gain;
      if (rise > 0.0) va *= smoothstep(-1.05, -0.8, A.y) * smoothstep(1.25, 0.7, A.y);
      vc = col; vs = es.y; gl_Position = vec4(c.xy, 0.0, c.w);
    }`;
  const LINE_F = `precision mediump float; varying vec3 vc; varying float vs, va;
    void main() { float d = abs(vs) * 4.5, core = smoothstep(1.0, 0.35, d), halo = max(0.0, exp(-d * d * 0.22) - 0.012) * 0.2; gl_FragColor = vec4(mix(vc, vec3(1.0), core * 0.3) * (core + halo) * va, 1.0); }`;
  const FACE_V = `
    attribute vec3 p, n, col; attribute vec3 st; uniform mat4 m, model; uniform float boot, t, dist, gain; varying vec4 vc;
    void main() {
      gl_Position = m * vec4(p, 1.0);
      float depth = clamp((gl_Position.w - dist + 1.5) / 3.0, 0.0, 1.0), nz = abs((model * vec4(n, 0.0)).z);
      float glow = smoothstep(0.88, 1.0, fract(st.z - t * 0.16));
      vc = vec4(col, st.x * mix(1.0, 0.2, depth) * mix(1.0, 0.55, nz) * smoothstep(st.y, st.y + 0.12, boot * 1.15) * (1.0 + glow * 1.5) * gain);
      gl_Position.z = 0.0;
    }`;
  const FACE_F = `precision mediump float; varying vec4 vc; void main() { gl_FragColor = vec4(vc.rgb * vc.a, 1.0); }`;
  const TEX_V = `
    attribute vec3 p; attribute vec3 uv; uniform mat4 m; uniform float dist, fade; varying vec2 vu; varying float va;
    void main() { gl_Position = m * vec4(p, 1.0); va = uv.z * mix(1.1, 0.16, clamp((gl_Position.w - dist + 1.5) / 3.0, 0.0, 1.0)) * fade; vu = uv.xy; gl_Position.z = 0.0; }`;
  const TEX_F = `precision mediump float; varying vec2 vu; varying float va; uniform sampler2D tex; void main() { vec4 c = texture2D(tex, vu); gl_FragColor = vec4(c.rgb * va, 1.0); }`;

  let gl = null, prog, groups, ticker, mark;

  function program(vs, fs, attrs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    attrs.forEach(([name], i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (gl.isContextLost()) return null; throw new Error("Hologram shader: " + gl.getProgramInfoLog(p)); }
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    return { p, u, attrs, stride: attrs.reduce((s, a) => s + a[1], 0) * 4 };
  }
  const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
  const upload = (g) => g && { v: buffer(gl.ARRAY_BUFFER, new Float32Array(g.v)), i: buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.i)), n: g.i.length };

  function texture(cv) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  // The ticker: the tape of wins, printed on a band around the outside.
  const TICK_R = 1.27, TICK_H = 0.125;
  function tickerTexture() {
    const c = document.createElement("canvas"), W = c.width = 4096, H = c.height = 64, x = c.getContext("2d");
    x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
    x.fillStyle = "rgba(60,140,255,.13)"; x.fillRect(0, 4, W, H - 8);
    x.fillStyle = "rgba(110,205,255,.8)"; x.fillRect(0, 2, W, 2); x.fillRect(0, H - 4, W, 2);
    x.font = "600 34px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"; x.textBaseline = "middle";
    const parts = items.map((it) => [it.label.toUpperCase() + " ", it.amount == null ? it.note.toUpperCase() : "+" + usd.format(it.amount)]);
    const width = (p) => x.measureText(p[0] + p[1]).width;
    // As many as fit, spread evenly so the tape joins up with itself.
    const run = []; let used = 0;
    for (let k = 0; ; k++) { const p = parts[k % parts.length], w = width(p) + 70; if (used + w > W && run.length) break; run.push(p); used += w; }
    const gap = 70 + (W - used) / run.length;
    let at = gap / 2;
    for (const p of run) {
      x.fillStyle = "#a9e2ff"; x.fillText(p[0], at, H / 2 + 1); at += x.measureText(p[0]).width;
      x.fillStyle = "#3dffa8"; x.fillText(p[1], at, H / 2 + 1); at += x.measureText(p[1]).width + gap;
    }
    return texture(c);
  }
  function tickerMesh() {
    const v = [], i = [], n = 96;
    for (let k = 0; k <= n; k++) { const a = -(k / n) * TAU, x = Math.cos(a) * TICK_R, z = Math.sin(a) * TICK_R; v.push(x, -TICK_H / 2, z, k / n, 1, 1, x, TICK_H / 2, z, k / n, 0, 1); if (k < n) { const b = k * 2; i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
    return { v, i };
  }

  // The WDT mark ("the cut"), stacked in slices so it has depth.
  function markTexture() {
    const c = document.createElement("canvas"); c.width = 512; c.height = 256;
    const x = c.getContext("2d"), k = 512 / 100;
    const path = new Path2D("M6 34 13 66 20 44 27 66 34 34M42 34V66H48A15 16 0 0 0 48 34ZM70 37H95M82.5 37V66");
    const draw = (style, w) => { x.strokeStyle = style; x.lineWidth = w; x.stroke(path); };
    x.fillStyle = "#000"; x.fillRect(0, 0, 512, 256);
    x.setTransform(k, 0, 0, k, 0, 128 - 50 * k); x.miterLimit = 1.5;
    draw("#ffffff", 8.5); draw("#4fb4e8", 6.6);
    x.strokeStyle = "#000"; x.lineWidth = 7; x.beginPath(); x.moveTo(4, 22); x.lineTo(96, 78); x.stroke();
    return texture(c);
  }
  function markMesh() {
    const v = [], i = [], w = 0.335, h = w / 2, n = 7;
    for (let s = 0; s < n; s++) { const z = -0.05 + s * 0.017, b = s * 4, a = s === n - 1 ? 1.1 : 0.16; v.push(-w, -h, z, 0, 1, a, w, -h, z, 1, 1, a, w, h, z, 1, 0, a, -w, h, z, 0, 0, a); i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    return { v, i };
  }

  function setup() {
    seed = 7; candles.length = 0;
    prog = {
      line: program(LINE_V, LINE_F, [["a", 3], ["b", 3], ["es", 2], ["col", 3], ["st", 4], ["rise", 1]]),
      face: program(FACE_V, FACE_F, [["p", 3], ["n", 3], ["col", 3], ["st", 3]]),
      tex: program(TEX_V, TEX_F, [["p", 3], ["uv", 3]]),
    };
    const pack = (g) => ({ lines: upload(g.lines), faces: upload(g.faces) });
    groups = { chart: pack(buildChart()), core: pack(buildCore()), shell: pack(buildShell()), floor: pack(buildFloor()), sparks: pack(buildSparks()),
      ringA: pack(buildRing(1.36, ICE, "dial")), ringB: pack(buildRing(1.46, VIOLET, "arcs")), ringC: pack(buildRing(1.24, BLUE, "arcs")) };
    ticker = { mesh: upload(tickerMesh()), tex: tickerTexture() };
    mark = { mesh: upload(markMesh()), tex: markTexture() };
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); // light only adds
    gl.clearColor(0, 0, 0, 1);
  }

  function bind(pr, mesh) {
    gl.useProgram(pr.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.i);
    let off = 0;
    for (let k = 0; k < 6; k++) {
      const at = pr.attrs[k];
      if (!at) { gl.disableVertexAttribArray(k); continue; }
      gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, at[1], gl.FLOAT, false, pr.stride, off); off += at[1] * 4;
    }
  }

  // ---------------------------------------------------------------- state
  const DIST = 5.2, START_RY = -0.5, START_RX = 0.2;
  let ry = START_RY, rx = START_RX, vy = 0, running = false, raf = 0, dragging = false, opening = 0, bornAt = 0, lastFrame = 0, dirty = true;
  let lastX = 0, lastY = 0, lastT = 0, moved = 0, lastTap = 0;
  let quality = 1, slow = 0, seen = 0, box = null, view = null;
  let canOpen = () => true, onOpened = () => {};

  function measure() {
    const r = stage.getBoundingClientRect(), w = innerWidth, h = innerHeight;
    // Sharp on phones, but never more than about 4 million pixels on a huge screen.
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4e6 / (w * h))) * quality;
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    box = { w, h, dpr, cx: r.left + r.width / 2, cy: r.top + r.height / 2, half: Math.min(r.width, r.height) / 2 };
    dirty = true;
  }

  // Camera: `d` away from the middle, with the hologram centred on the stage element.
  function camera(d) {
    const f = (box.half / 1.5) * DIST, near = 0.02, sx = (2 * f) / box.w, sy = (2 * f) / box.h;
    const ox = (2 * box.cx) / box.w - 1, oy = 1 - (2 * box.cy) / box.h;
    // clip = projection * translate(0, 0, -d)
    return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, -ox, -oy, -1, -1, ox * d, oy * d, d - near, d]);
  }

  const ease = (k) => 1 - Math.pow(1 - k, 3);

  function draw(now) {
    const t = reduced() ? 3 : (now - bornAt) / 1000;
    const boot = reduced() ? 1 : Math.min(1, t / 2.1);
    const fly = opening ? Math.min(1, (now - opening) / 850) : 0, dive = fly * fly * fly;
    const cam = camera(DIST - dive * (DIST - 0.35)), spin = t * 0.24 + dive * 3;
    const world = mul(rotX(rx), rotY(ry + spin)), tilt = rotX(rx);
    const grow = scale(0.55 + 0.45 * ease(Math.min(1, t / 1.3)));
    const flicker = boot < 1 ? 0.75 + 0.25 * Math.sin(t * 61) * Math.sin(t * 23) : 1;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const scene = [
      ["floor", mul(tilt, rotY(-t * 0.12 + ry * 0.5))],
      ["shell", mul(tilt, mul(rotY(ry - t * 0.1), scale(1)))],
      ["sparks", mul(tilt, rotY(ry * 0.8 + t * 0.05))],
      ["chart", world],
      ["ringC", mul(tilt, mul(rotY(ry * 0.4), mul(rotX(-0.55), mul(rotZ(0.5), rotY(t * 0.5 + dive * 8)))))],
      ["ringA", mul(tilt, mul(rotY(ry * 0.6), mul(rotX(0.42), mul(rotZ(-0.32), rotY(-t * 0.28 - dive * 8)))))],
      ["ringB", mul(tilt, mul(rotY(ry * 0.3 + 0.6), mul(rotX(1.2), mul(rotZ(0.25), rotY(t * 0.36 + dive * 8)))))],
      // The core always looks at you and only sways, so the mark can be read.
      ["core", mul(rotX(rx * 0.6), rotY(Math.sin(t * 0.55) * 0.38 + Math.sin(ry - START_RY) * 0.7))],
    ];
    const common = (pr) => { gl.uniform1f(pr.u.dist, DIST - dive * DIST * 0.7); gl.uniform1f(pr.u.t, t); gl.uniform1f(pr.u.boot, boot); gl.uniform1f(pr.u.gain, flicker); };
    gl.useProgram(prog.line.p); common(prog.line); gl.uniform2f(prog.line.u.res, canvas.width / 2, canvas.height / 2);
    gl.uniform1f(prog.line.u.px, Math.max(0.7, 0.75 * box.dpr * Math.min(1.25, Math.max(0.8, box.half / 240))));
    gl.useProgram(prog.face.p); common(prog.face);
    for (const [name, model] of scene) {
      const g = groups[name], mm = mul(model, grow), m = mul(cam, mm);
      if (g.faces) { bind(prog.face, g.faces); gl.uniformMatrix4fv(prog.face.u.m, false, m); gl.uniformMatrix4fv(prog.face.u.model, false, mm); gl.drawElements(gl.TRIANGLES, g.faces.n, gl.UNSIGNED_SHORT, 0); }
      bind(prog.line, g.lines); gl.uniformMatrix4fv(prog.line.u.m, false, m); gl.drawElements(gl.TRIANGLES, g.lines.n, gl.UNSIGNED_SHORT, 0);
      if (name === "chart") view = m;
      if (name === "core") textured(mark, m, flicker * Math.min(1, t / 0.8));
    }
    textured(ticker, mul(cam, mul(mul(tilt, mul(rotZ(0.13), rotY(ry + t * 0.2 + dive * 6))), grow)), flicker * Math.max(0, Math.min(1, (t - 0.9) / 0.8)));
  }
  function textured(obj, m, fade) {
    bind(prog.tex, obj.mesh);
    gl.bindTexture(gl.TEXTURE_2D, obj.tex);
    gl.uniform1f(prog.tex.u.dist, DIST); gl.uniform1f(prog.tex.u.fade, fade); gl.uniformMatrix4fv(prog.tex.u.m, false, m);
    gl.drawElements(gl.TRIANGLES, obj.mesh.n, gl.UNSIGNED_SHORT, 0);
  }

  // ---------------------------------------------------------------- the target lock
  // Every few seconds it picks a green candle facing you, locks on, and calls out a win.
  const HOLD = 3000, GAP = 500;
  let target = null, turn = 0, nextAt = 0;
  const amountEl = tag.querySelector("b"), labelEl = tag.querySelector("span");
  function hideTag() { target = null; for (const el of [tag, lock, wire]) el.classList.remove("on"); }
  function follow(now) {
    if (opening || !view) return hideTag();
    if (!target) {
      if (now < nextAt) return;
      // In front, near the middle, just right of the mark, so it's clear of the letters and stays in view.
      let best = null, score = Infinity;
      for (const p of candles) { const [x, y, w] = project(view, p); const sx = ((x + 1) / 2) * box.w, sy = ((1 - y) / 2) * box.h, s = Math.abs(sx - (box.cx + box.half * 0.2)) / box.half + (w - DIST) * 1.2 + Math.abs(sy - box.cy + box.half * 0.1) / box.half; if (s < score) { score = s; best = p; } }
      const it = items[turn++ % items.length];
      target = { p: best, it, at: now };
      labelEl.textContent = it.label;
      amountEl.textContent = it.amount == null ? it.note : "+" + usd.format(reduced() ? it.amount : 0);
      for (const el of [tag, lock, wire]) el.classList.add("on");
      target.w = tag.offsetWidth; target.h = tag.offsetHeight;
    }
    const age = now - target.at, it = target.it;
    if (age > HOLD && !reduced()) { hideTag(); nextAt = now + GAP; return; }
    if (it.amount != null && !reduced()) {
      const k = Math.min(1, age / 800);
      if (k < 1 || !target.done) { amountEl.textContent = "+" + usd.format(it.amount * ease(k)); target.done = k === 1; target.w = tag.offsetWidth; }
    }
    const [x, y] = project(view, target.p), px = ((x + 1) / 2) * box.w, py = ((1 - y) / 2) * box.h;
    // The callout sits above the hologram's shoulder and never leaves the screen.
    const tx = Math.max(12, Math.min(box.w - target.w - 12, box.cx + box.half * 0.42)), ty = Math.max(12, box.cy - box.half * 0.92);
    const ex = tx, ey = ty + target.h, dx = ex - px, dy = ey - py;
    lock.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    tag.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
    wire.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad) scaleX(${(Math.hypot(dx, dy) * ease(Math.min(1, age / 260))).toFixed(1)})`;
  }

  // ---------------------------------------------------------------- loop
  function tick(now) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (!box) measure();
    const dt = now - lastFrame; lastFrame = now;
    if (!dragging) { ry += vy; vy *= 0.95; rx += (START_RX - rx) * 0.04; }
    if (reduced() && !dragging && Math.abs(vy) < 0.001 && !dirty) return;
    dirty = false;
    // On a slow device, draw fewer pixels instead of dropping frames (never fewer than one per
    // screen point, or it goes blurry). 30 a second is fine: that's an iPhone in Low Power Mode.
    if (dt > 0 && dt < 200 && ++seen > 20) { slow += dt > 40 ? 1 : -0.5; if (slow < 0) slow = 0; if (slow > 25 && box.dpr > 1) { quality *= Math.max(0.75, 1 / box.dpr); slow = 0; measure(); } }
    if (gl.isContextLost()) return;
    draw(now); follow(now);
  }

  function open() {
    if (opening || !canOpen()) return;
    if (reduced() || !gl) { onOpened(); return; }
    opening = performance.now(); hideTag();
    intro.classList.add("opening");
    setTimeout(() => { if (opening) onOpened(); }, 900);
  }

  // ---------------------------------------------------------------- touch, mouse, keys
  stage.addEventListener("pointerdown", (e) => {
    if (opening) return;
    dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; lastT = e.timeStamp; vy = 0;
    stage.setPointerCapture(e.pointerId); stage.classList.add("grab");
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY, dt = Math.max(1, e.timeStamp - lastT);
    moved += Math.abs(dx) + Math.abs(dy);
    ry += dx * 0.009; rx = Math.max(-0.5, Math.min(0.9, rx + dy * 0.005));
    vy = Math.max(-0.3, Math.min(0.3, (dx * 0.009 * 16) / dt));
    lastX = e.clientX; lastY = e.clientY; lastT = e.timeStamp;
  });
  stage.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    dragging = false; stage.classList.remove("grab");
    if (moved > 8) return; // that was a spin, not a tap
    vy = 0;
    if (e.timeStamp - lastTap < 350) { lastTap = 0; open(); } else lastTap = e.timeStamp;
  });
  stage.addEventListener("pointercancel", () => { dragging = false; stage.classList.remove("grab"); });
  stage.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    else if (e.key === "ArrowLeft") vy -= 0.08; else if (e.key === "ArrowRight") vy += 0.08;
  });
  const remeasure = () => { if (running) measure(); };
  addEventListener("resize", remeasure);
  addEventListener("scroll", remeasure, { passive: true });
  new ResizeObserver(remeasure).observe(stage);

  // ---------------------------------------------------------------- start
  // If the graphics chip can't do it, the start screen still works: it shows the plain mark.
  function flat(err) { gl = null; stage.classList.add("flat"); canvas.classList.add("hidden"); hideTag(); if (err) console.warn("Hologram off:", err.message); }
  function begin() {
    if (gl || stage.classList.contains("flat")) return;
    try {
      gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
      if (!gl) return flat();
      setup();
    } catch (e) { flat(e); }
  }
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { try { setup(); dirty = true; } catch (e) { flat(e); } });

  window.Holo = {
    start() {
      begin();
      opening = 0; vy = 0; ry = START_RY; rx = START_RX; hideTag();
      if (!gl) return;
      bornAt = lastFrame = performance.now(); nextAt = bornAt + 2400; seen = slow = 0;
      measure();
      if (running) return;
      running = true; raf = requestAnimationFrame(tick);
    },
    stop() { running = false; opening = 0; cancelAnimationFrame(raf); hideTag(); },
    onOpen(check, done) { canOpen = check; onOpened = done; },
    // What the ticker and the callouts say: [{ label, amount }] or [{ label, note }].
    show(list) {
      items = list.length ? list : SCENERY.map(([label, amount]) => ({ label, amount }));
      turn = 0; hideTag(); dirty = true;
      if (gl && !gl.isContextLost()) { gl.deleteTexture(ticker.tex); ticker.tex = tickerTexture(); }
    },
  };
})();
