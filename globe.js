// The world on the News page: a globe that unrolls into a flat map. Plain WebGL, no library.
// The land is NASA's satellite picture in black and white, with city lights on the side where it's night.
// Country shapes (world.json, Natural Earth, public domain) are painted onto one picture that wraps the globe;
// borders are drawn as real lines on top, so they stay sharp when you zoom in.
// It only draws while it's on screen, and only when something moves.
(function () {
  "use strict";
  const RAD = Math.PI / 180, PI = Math.PI, TEX_W = 2048, TEX_H = 1024;
  const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

  // Where a point goes. `rel` is longitude from the middle of the view, and latitude, in radians.
  const PLACE = `
    uniform vec2 uView, uFlat; uniform float uTilt, uMorph, uR; // uView: unit -> clip. uFlat: map scale
    vec3 globePos(vec2 rel) {
      vec3 p = vec3(cos(rel.y) * sin(rel.x), sin(rel.y), cos(rel.y) * cos(rel.x));
      float c = cos(uTilt), s = sin(uTilt);
      return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
    }
    vec3 at(vec2 rel) { // xy in screen units, z: above 0 faces you
      vec3 g = globePos(rel);
      return vec3(mix(g.xy * uR, vec2(rel.x, rel.y - uTilt) * uFlat, uMorph), mix(g.z, 1.0, uMorph));
    }`;
  const LAND_VS = `attribute vec2 a; uniform float uLon; varying vec2 vMap; varying vec3 vPos, vN; ${PLACE}
    void main() {
      vPos = at(a); vN = vec3(cos(a.y) * sin(a.x + uLon), sin(a.y), cos(a.y) * cos(a.x + uLon));
      vMap = vec2((a.x + uLon) / 6.2831853 + 0.5, 0.5 - a.y / 3.14159265);
      gl_Position = vec4(vPos.xy * uView, 0.0, 1.0);
    }`;
  const LAND_FS = `precision highp float; varying vec2 vMap; varying vec3 vPos, vN; uniform sampler2D uTex, uDay, uNight; uniform vec3 uSun; uniform float uMorph, uPhoto;
    void main() {
      if (vPos.z < 0.0) discard;
      vec4 t = texture2D(uTex, vMap);
      float day = smoothstep(-0.16, 0.2, dot(normalize(vN), uSun));
      vec3 sea = vec3(0.026, 0.027, 0.03) + 0.02 * day;
      vec3 fill = t.rgb * mix(0.62, 1.12, day);
      vec3 c = mix(sea, fill, smoothstep(0.0, 0.45, t.a));
      float shot = pow(texture2D(uDay, vMap).r, 1.25), lights = texture2D(uNight, vMap).r;
      vec3 photo = vec3(0.012) + shot * vec3(0.93, 0.96, 1.0) * mix(0.24, 0.86, day) + vec3(0.95, 0.93, 0.88) * lights * (1.0 - day);
      float lit = dot(photo, vec3(0.333));
      photo = mix(photo, t.rgb * (0.8 + 0.55 * lit), 0.88 * smoothstep(0.6, 1.0, t.a)); // countries in the news keep their relief
      c = mix(c, photo, uPhoto * (1.0 - uMorph)); // the flat map stays a plain map
      float edge = pow(1.0 - clamp(vPos.z, 0.0, 1.0), 3.0);
      c += (1.0 - uMorph) * vec3(0.30, 0.31, 0.33) * edge * (0.35 + 0.65 * day);
      gl_FragColor = vec4(c, 1.0);
    }`;
  const LINE_VS = `attribute vec4 a; attribute vec4 b; uniform float uLon, uPx; varying float vZ, vA; ${PLACE}
    // a: lon, lat, lon step to the other end, its lat. b: which end, which side, strength, anchor longitude
    void main() {
      float base = mod(b.w - uLon + 3.14159265, 6.2831853) - 3.14159265 + (a.x - b.w);
      vec3 p = at(vec2(base, a.y)), q = at(vec2(base + a.z, a.w));
      vec3 here = b.x < 0.5 ? p : q;
      vec2 dir = q.xy - p.xy; float len = length(dir);
      vec2 n = len > 1e-6 ? vec2(-dir.y, dir.x) / len : vec2(0.0);
      vZ = here.z; vA = b.z;
      gl_Position = vec4((here.xy + n * b.y * uPx) * uView, 0.0, 1.0);
    }`;
  const LINE_FS = `precision mediump float; varying float vZ, vA; uniform float uInk; uniform vec4 uCol; void main() { if (vZ < 0.0) discard; float a = vA * uInk * smoothstep(0.0, 0.25, vZ); gl_FragColor = uCol * a; }`; // uCol.a: 0 adds light to the ground, 1 covers it
  const GLOW_VS = `attribute vec2 a; varying vec2 v; uniform vec2 uView; uniform float uR; void main() { v = a * 1.5; gl_Position = vec4(v * uR * uView, 0.0, 1.0); }`;
  const GLOW_FS = `precision mediump float; varying vec2 v; uniform float uMorph; void main() { float d = length(v); float g = exp(-(d - 1.0) * 9.0) * smoothstep(1.5, 1.2, d) * step(0.985, d); gl_FragColor = vec4(vec3(0.2) * g * (1.0 - uMorph), 0.0); }`;

  function decode(rings) {
    return rings.map((r) => { const pts = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; pts.push([x / 20, y / 20]); } return pts; });
  }

  function create({ stage, canvas, layer, world, photos, onPick }) {
    const countries = Object.entries(world).map(([iso, c]) => ({ iso, name: c.n, rings: decode(c.r) }));
    const paint = document.createElement("canvas");
    paint.width = TEX_W; paint.height = TEX_H;
    const ctx = paint.getContext("2d");
    let gl, prog = {}, buf = {}, tex, w = 0, h = 0, dpr = 1, visible = false, on = false, raf = 0, last = 0, dirty = true, texDirty = true, lost = false;
    let keepOut = [], tint = new Map(), markers = [], picked = null, sun = { lat: 0, lon: 0 };
    const view = { lon: -40, lat: 22, zoom: 1, morph: 0, photo: 0 }, goal = { mode: 0, fly: null, spin: true };
    const listeners = {};

    function compile(vs, fs) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      const u = {}, a = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES) || 0; i < n; i++) { const name = gl.getActiveAttrib(p, i).name; a[name] = gl.getAttribLocation(p, name); }
      return { p, u, a };
    }
    const upload = (kind, data) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };

    // One stretch of line as a thin rectangle: four corners in v, two triangles in idx.
    function seg(v, idx, a, b, alpha) {
      const n = v.length / 8, ax = a[0] * RAD, dx = wrap(b[0] - a[0]) * RAD;
      for (const [end, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) v.push(ax, a[1] * RAD, dx, b[1] * RAD, end, side, alpha, ax + dx / 2);
      idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    function border(v, idx, c, alpha) {
      for (const r of c.rings) for (let i = 0; i + 1 < r.length; i++) {
        if (Math.abs(r[i][0]) > 179.9 && Math.abs(r[i + 1][0]) > 179.9) continue; // the date line cuts Russia and Fiji; it isn't a border
        seg(v, idx, r[i], r[i + 1], alpha);
      }
    }

    function buildLines() {
      const v = [], idx = [];
      for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 5) seg(v, idx, [lon, lat], [lon + 5, lat], 0.07);
      for (let lon = -180; lon < 180; lon += 30) for (let lat = -80; lat < 80; lat += 5) seg(v, idx, [lon, lat], [lon, lat + 5], 0.07);
      for (const c of countries) border(v, idx, c, 0.5);
      buf.lines = upload(gl.ARRAY_BUFFER, new Float32Array(v));
      // Over 65,535 corners needs 32-bit indexes, which every WebGL phone since 2013 has. Without them, draw in blocks.
      const wide = gl.getExtension("OES_element_index_uint");
      buf.lineType = wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      const use = wide ? idx : idx.filter((_, k) => idx[k - (k % 6) + 4] < 65536);
      buf.lineIdx = upload(gl.ELEMENT_ARRAY_BUFFER, wide ? new Uint32Array(use) : new Uint16Array(use));
      buf.lineCount = use.length;
    }

    // Countries in the news get their own thicker outline, the most serious drawn last so a shared border is theirs.
    let outlines = [];
    function buildOutlines() {
      for (const o of outlines) { gl.deleteBuffer(o.lines); gl.deleteBuffer(o.idx); }
      outlines = [1, 2, 3].flatMap((level) => {
        const out = [];
        let v = [], idx = [];
        const flush = () => { if (idx.length) out.push({ level, lines: upload(gl.ARRAY_BUFFER, new Float32Array(v)), idx: upload(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx)), count: idx.length }); v = []; idx = []; };
        for (const c of countries) if (tint.get(c.iso) === level) {
          const corners = c.rings.reduce((n, r) => n + r.length * 4, 0);
          if (v.length / 8 + corners > 65000) flush(); // what 16-bit indexes can reach
          border(v, idx, c, 1);
        }
        flush();
        return out;
      });
    }

    function buildGrid() {
      const X = 128, Y = 64, v = [], idx = [];
      for (let j = 0; j <= Y; j++) for (let i = 0; i <= X; i++) v.push((i / X - 0.5) * 2 * PI, (0.5 - j / Y) * PI);
      for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const n = j * (X + 1) + i; idx.push(n, n + 1, n + X + 1, n + 1, n + X + 2, n + X + 1); }
      buf.grid = upload(gl.ARRAY_BUFFER, new Float32Array(v));
      buf.gridIdx = upload(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx));
      buf.gridCount = idx.length;
      buf.quad = upload(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    }

    function init() {
      gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power" });
      if (!gl) return false;
      prog = { land: compile(LAND_VS, LAND_FS), line: compile(LINE_VS, LINE_FS), glow: compile(GLOW_VS, GLOW_FS) };
      buildGrid(); buildLines();
      tex = gl.createTexture();
      if (shots) sendShots();
      texDirty = dirty = true;
      return true;
    }

    // The satellite pictures arrive after the globe is already up, and fade in.
    let shots = null, shotTex = [];
    function sendShots() { shotTex = shots.map((s) => { const x = gl.createTexture(); send(x, s, gl.LUMINANCE); return x; }); }
    if (photos) Promise.all(photos.map((src) => { const i = new Image(); i.src = src; return i.decode().then(() => i); }))
      .then((list) => { shots = list; if (!lost) sendShots(); redraw(); }).catch((e) => console.warn("Satellite pictures not loaded:", e.message));

    // Land in grey, places in the news in amber, a big release in red.
    const FILL = { 0: "#292a2e", 1: "#5a5c63", 2: "#8f5a06", 3: "#a81530" };
    const OUTLINE = { 1: [0.8, 0.82, 0.86], 2: [1, 0.71, 0.28], 3: [1, 0.3, 0.42] };
    function paintWorld() {
      ctx.clearRect(0, 0, TEX_W, TEX_H);
      const X = (lon) => ((lon + 180) / 360) * TEX_W, Y = (lat) => ((90 - lat) / 180) * TEX_H;
      for (const c of countries) {
        ctx.beginPath();
        for (const r of c.rings) r.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](X(x), Y(y)));
        ctx.globalAlpha = tint.has(c.iso) ? 1 : 0.5; // how the shader tells news countries from the rest
        ctx.fillStyle = FILL[tint.get(c.iso) || 0];
        ctx.fill("evenodd");
        if (tint.has(c.iso)) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke(); }
      }
      send(tex, paint, gl.RGBA);
      buildOutlines();
      texDirty = false;
    }
    function send(texture, picture, format) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }

    // Everything is measured in units where the stage is 2 units tall.
    function frame() {
      const aspect = w / h || 1, R = 0.86 * Math.min(1, aspect) * view.zoom;
      const k = Math.max(aspect / PI, 0.95 / (70 * RAD)) * view.zoom; // the flat map always fills the stage
      const m = view.morph;
      return { aspect, R, flat: [k, k * 1.2], m: m * m * (3 - 2 * m) };
    }
    function limits() {
      view.lon = wrap(view.lon);
      const f = frame(), room = Math.max(0, 80 - 1 / f.flat[1] / RAD);
      view.lat = clamp(view.lat, -(70 + (room - 70) * f.m), 70 + (room - 70) * f.m);
    }
    // Screen position of a place, in CSS pixels, and whether it faces you.
    function project(lon, lat) {
      const f = frame(), x = wrap(lon - view.lon) * RAD, y = lat * RAD, t = view.lat * RAD;
      const gx = Math.cos(y) * Math.sin(x), gy = Math.sin(y), gz = Math.cos(y) * Math.cos(x), c = Math.cos(t), s = Math.sin(t);
      const px = gx * f.R + (x * f.flat[0] - gx * f.R) * f.m, sy = (gy * c - gz * s) * f.R, py = sy + ((y - t) * f.flat[1] - sy) * f.m;
      const z = (gy * s + gz * c) * (1 - f.m) + f.m;
      return { x: ((px / f.aspect + 1) / 2) * w, y: ((1 - py) / 2) * h, z };
    }
    // The other way round: which longitude and latitude is under a point.
    function unproject(px, py) {
      const f = frame(), x = ((px / w) * 2 - 1) * f.aspect, y = 1 - (py / h) * 2, t = view.lat * RAD;
      if (f.m > 0.5) return [wrap(view.lon + x / f.flat[0] / RAD), (t + y / f.flat[1]) / RAD];
      const X = x / f.R, Y = y / f.R, d = 1 - X * X - Y * Y;
      if (d < 0) return null;
      const Z = Math.sqrt(d), c = Math.cos(t), s = Math.sin(t), gy = Y * c + Z * s, gz = -Y * s + Z * c;
      return [wrap(view.lon + Math.atan2(X, gz) / RAD), Math.asin(clamp(gy, -1, 1)) / RAD];
    }
    function countryAt([lon, lat]) {
      const inside = (r) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > lat !== r[j][1] > lat && lon < ((r[j][0] - r[i][0]) * (lat - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };
      return countries.find((c) => c.rings.reduce((n, r) => n + inside(r), 0) % 2) || null;
    }

    function resize() {
      w = stage.clientWidth; h = stage.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
      const s = stage.getBoundingClientRect(); // labels stay out from under the buttons
      keepOut = [...stage.querySelectorAll(".globe-tools > div")].map((n) => { const r = n.getBoundingClientRect(); return [r.left - s.left, r.top - s.top, r.right - s.left, r.bottom - s.top]; });
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      dirty = true; wake();
    }

    const bind = (loc, size, stride, offset) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset); };
    function draw() {
      if (texDirty) paintWorld();
      const f = frame(), sl = sun.lon * RAD, sa = sun.lat * RAD;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const common = (p) => {
        gl.useProgram(p.p);
        gl.uniform2f(p.u.uView, 1 / f.aspect, 1); gl.uniform1f(p.u.uR, f.R); gl.uniform1f(p.u.uMorph, f.m);
        if (p.u.uFlat) { gl.uniform2f(p.u.uFlat, f.flat[0], f.flat[1]); gl.uniform1f(p.u.uTilt, view.lat * RAD); gl.uniform1f(p.u.uLon, view.lon * RAD); }
      };
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      if (f.m < 1) { common(prog.glow); gl.bindBuffer(gl.ARRAY_BUFFER, buf.quad); bind(prog.glow.a.a, 2, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.disable(gl.BLEND);
      common(prog.land);
      gl.uniform3f(prog.land.u.uSun, Math.cos(sa) * Math.sin(sl), Math.sin(sa), Math.cos(sa) * Math.cos(sl));
      gl.uniform1f(prog.land.u.uPhoto, view.photo);
      [tex, ...shotTex].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); });
      gl.uniform1i(prog.land.u.uTex, 0); gl.uniform1i(prog.land.u.uDay, 1); gl.uniform1i(prog.land.u.uNight, 2);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.grid); bind(prog.land.a.a, 2, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.gridIdx);
      gl.drawElements(gl.TRIANGLES, buf.gridCount, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.BLEND);
      common(prog.line);
      gl.uniform1f(prog.line.u.uInk, 1 - 0.2 * view.photo * (1 - f.m)); // quieter borders over the satellite picture
      const px = (1 / h) * (dpr > 1 ? 0.75 : 1);
      const lines = (corners, order, count, type, width, col) => {
        gl.uniform1f(prog.line.u.uPx, width * px); gl.uniform4f(prog.line.u.uCol, ...col);
        gl.bindBuffer(gl.ARRAY_BUFFER, corners); bind(prog.line.a.a, 4, 32, 0); bind(prog.line.a.b, 4, 32, 16);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
        gl.drawElements(gl.TRIANGLES, count, type, 0);
      };
      lines(buf.lines, buf.lineIdx, buf.lineCount, buf.lineType, 1.3, [1, 1, 1, 0]);
      gl.uniform1f(prog.line.u.uInk, 1);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const o of outlines) lines(o.lines, o.idx, o.count, gl.UNSIGNED_SHORT, o.level === 1 ? 1.5 : 2.4, [...OUTLINE[o.level], 1]);
      gl.disableVertexAttribArray(prog.line.a.b);
    }

    // Markers are real buttons laid over the map, so they can be tapped, focused and read out.
    // Labels that would cover a more important one are left off until there's room.
    function layout() {
      const boxes = [...keepOut];
      for (const m of markers) {
        const p = project(m.lon, m.lat), show = p.z > 0.12 && p.x > 6 && p.x < w - 6 && p.y > 6 && p.y < h - 6;
        m.node.classList.toggle("off", !show);
        m.node.tabIndex = show ? 0 : -1;
        if (!show) continue;
        m.node.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        const wide = m.wide ||= m.node.querySelector(".gm-label")?.offsetWidth || 60, left = p.x + wide + 22 > w;
        const box = left ? [p.x - wide - 16, p.y - 13, p.x + 8, p.y + 13] : [p.x - 8, p.y - 13, p.x + wide + 16, p.y + 13];
        const clash = m.id !== picked && boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
        m.node.classList.toggle("bare", clash);
        m.node.classList.toggle("left", left);
        boxes.push(clash ? [p.x - 8, p.y - 8, p.x + 8, p.y + 8] : box);
      }
    }

    // ---------------------------------------------------------------- the loop
    let drag = null, coast = 0;
    const running = () => on && visible && !lost && !document.hidden;
    const wake = () => { if (!raf && running()) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    function tick(now) {
      raf = 0;
      if (!running()) return;
      const dt = Math.min(0.05, (now - last) / 1000), still = reducedQuery.matches;
      last = now;
      let moving = false;
      if (view.morph !== goal.mode) {
        view.morph = still ? goal.mode : clamp(view.morph + Math.sign(goal.mode - view.morph) * dt / 0.9, Math.min(view.morph, goal.mode), Math.max(view.morph, goal.mode));
        moving = true;
      }
      if (shotTex.length && view.photo < 1) { view.photo = still ? 1 : Math.min(1, view.photo + dt / 0.8); moving = true; }
      if (goal.fly) {
        const g = goal.fly, e = still ? 1 : 1 - Math.exp(-dt * (g.pace || 4.5)), dx = wrap(g.lon - view.lon), dy = g.lat - view.lat, dz = g.zoom - view.zoom;
        view.lon += dx * e; view.lat += dy * e; view.zoom += dz * e;
        const before = view.lat; limits();
        if (Math.abs(dx) < 0.05 && Math.abs(dz) < 0.002 && (Math.abs(dy) < 0.05 || before !== view.lat)) goal.fly = null;
        // The opening goes on to its dive before it has fully stopped, so the two read as one move.
        if (g.then && Math.abs(dx) < 4 && Math.abs(dz) < 0.05) { const d = g.then(); goal.fly = d && { ...d, pace: 1.9 }; if (d) goal.spin = false; }
        moving = true;
      } else if (Math.abs(coast) > 0.5) { view.lon += coast * dt; coast *= Math.exp(-dt * 3); moving = true; }
      else if (goal.spin && !still && !drag && goal.mode === 0) { view.lon += dt * 4; moving = true; }
      if (moving || dirty) { limits(); draw(); layout(); dirty = false; }
      if (moving || drag) raf = requestAnimationFrame(tick);
    }
    const redraw = () => { dirty = true; wake(); };

    // ---------------------------------------------------------------- touch and mouse
    // Sideways drags turn the world; up and down still scrolls the page on a phone (touch-action: pan-y).
    const fingers = new Map();
    const perPixel = () => { const f = frame(); return 2 / h / (f.m > 0.5 ? f.flat[0] : f.R) / RAD; };
    listeners.pointerdown = (e) => {
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      goal.fly = null; coast = 0;
      if (fingers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0, at: e.timeStamp, touch: e.pointerType === "touch" };
      canvas.setPointerCapture?.(e.pointerId);
      wake();
    };
    listeners.pointermove = (e) => {
      const was = fingers.get(e.pointerId);
      if (!was || !drag) return;
      const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      const before = fingers.size === 2 ? spread() : 0;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      const dx = e.clientX - was[0], dy = e.clientY - was[1];
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (before) view.zoom = clamp(view.zoom * (spread() / before), 1, 6);
      else {
        const k = perPixel();
        view.lon -= dx * k; view.lat += dy * k * (frame().m > 0.5 ? 1 / 1.2 : 1);
        coast = (-dx * k) / Math.max(0.008, (e.timeStamp - drag.at) / 1000); drag.at = e.timeStamp;
      }
      if (drag.moved > 6) goal.spin = false;
      redraw();
    };
    const lift = (e) => {
      if (!fingers.delete(e.pointerId) || !drag || fingers.size) return;
      const tap = e.type === "pointerup" && drag.moved < 8, idle = e.timeStamp - drag.at > 80;
      drag = null;
      if (tap || idle || reducedQuery.matches) coast = 0;
      coast = clamp(coast, -220, 220);
      if (tap) {
        const r = canvas.getBoundingClientRect(), p = unproject(e.clientX - r.left, e.clientY - r.top), c = p && countryAt(p);
        onPick({ iso: c?.iso || null, name: c?.name || "" });
      }
      redraw();
    };
    listeners.pointerup = listeners.pointercancel = lift;
    listeners.webglcontextlost = (e) => { e.preventDefault(); lost = true; };
    listeners.webglcontextrestored = () => { lost = !init(); redraw(); };

    if (!init()) return null;
    for (const [k, fn] of Object.entries(listeners)) canvas.addEventListener(k, fn);
    new ResizeObserver(resize).observe(stage);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; redraw(); }).observe(stage);
    document.addEventListener("visibilitychange", wake);
    resize();

    return {
      start() { on = true; redraw(); },
      stop() { on = false; },
      setSun(s) { sun = s; redraw(); },
      // list: [{ id, iso, lat, lon, level, node }]
      setMarkers(list) {
        const next = new Map(list.filter((m) => m.iso).map((m) => [m.iso, m.level]));
        if (next.size !== tint.size || [...next].some(([k, v]) => tint.get(k) !== v)) { tint = next; texDirty = true; }
        markers = list;
        layer.replaceChildren(...list.map((m) => m.node));
        redraw();
      },
      pick(id) { picked = id; redraw(); },
      flyTo(lon, lat, zoom = Math.max(view.zoom, 1.5)) { goal.spin = false; coast = 0; goal.fly = { lon, lat: clamp(lat, -60, 60), zoom }; wake(); },
      setMode(flat) { goal.mode = flat ? 1 : 0; wake(); },
      zoom(by) { goal.spin = false; goal.fly = { lon: view.lon, lat: view.lat, zoom: clamp((goal.fly?.zoom || view.zoom) * by, 1, 6) }; wake(); },
      home() { coast = 0; goal.fly = { lon: view.lon, lat: 22, zoom: 1 }; goal.spin = true; wake(); },
      // The opening move: grow from a dot while turning to a place, then dive to wherever `then` says (nowhere: drift).
      arrive(lon, lat, then) {
        if (reducedQuery.matches) { Object.assign(view, { lon, lat, zoom: 1 }, then()); goal.spin = false; }
        else { Object.assign(view, { lon: lon - 80, lat: lat - 10, zoom: 0.15 }); goal.fly = { lon, lat, zoom: 1, then }; }
        redraw();
      },
    };
  }

  window.Globe = { create };
})();
