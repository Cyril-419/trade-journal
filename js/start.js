// The start screen: today's car, head-on in the dark. Its headlights come on, a tube of light passes over it,
// and the arch behind it lights up. Drag to move the light over the car. Tap, Enter or the button drives you in.
// Each car is one picture with six greyscale tiles, one per light (headlights, arch, four tubes from left to right).
// The page adds them up the way real light adds up, so it can relight the car live. The loop only runs on this screen.
(function () {
  "use strict";
  const stage = document.getElementById("start"), canvas = document.getElementById("startCanvas"), intro = document.getElementById("intro");
  if (!stage || !canvas) return;
  const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => reducedQuery.matches;

  // Where each car's headlights are in its picture (0 to 1, from the top left).
  const LAMPS = {
    cybertruck: [0.2666, 0.609, 0.7334, 0.609], // on its light bar
    aventador: [0.2888, 0.7089, 0.711, 0.7089],
    gt3rs: [0.2831, 0.6575, 0.717, 0.6575],
    cullinan: [0.3026, 0.6248, 0.6981, 0.6248],
    "720s": [0.2698, 0.6972, 0.7302, 0.6972],
    gwagon: [0.3176, 0.6484, 0.683, 0.6484],
    laferrari: [0.2859, 0.6917, 0.7141, 0.6917],
    corvette: [0.27, 0.6719, 0.7072, 0.6719],
    jesko: [0.2467, 0.6837, 0.7535, 0.6837],
    chiron: [0.271, 0.681, 0.729, 0.681],
    utopia: [0.2757, 0.688, 0.7243, 0.688],
    urus: [0.304, 0.6326, 0.696, 0.6326],
    m4: [0.2927, 0.6794, 0.7073, 0.6794],
    revuelto: [0.2614, 0.7241, 0.7386, 0.7241],
    gt500: [0.2801, 0.667, 0.7274, 0.6658],
    r8: [0.275, 0.6877, 0.721, 0.6877],
    amggt: [0.2865, 0.6883, 0.7135, 0.6883],
    c63: [0.2944, 0.6756, 0.7056, 0.6756],
  };
  const PIC = { ratio: 4 / 3, floor: 0.757, top: 0.285 }; // height over width; where the arch meets the floor, and its top

  const VERT = `#version 300 es
    in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  const FRAG = `#version 300 es
    precision highp float;
    uniform sampler2D tex; uniform vec2 res; uniform vec4 rect; uniform float w[6]; uniform vec4 lamps; uniform float reveal, gain, seed;
    out vec4 color;
    float light(int i, vec2 uv, float lod) {
      vec2 inset = vec2(lod > 0.0 ? 0.05 : 0.004), q = clamp(uv, inset, 1.0 - inset);
      return pow(textureLod(tex, (q + vec2(i % 3, i / 3)) / vec2(3.0, 2.0), lod).r, 2.2);
    }
    void main() {
      vec2 uv = (vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) - rect.xy) / rect.zw;
      float x = 0.0, edge = smoothstep(0.0, 0.1, uv.x) * smoothstep(1.0, 0.9, uv.x) * smoothstep(0.99, 0.76, uv.y);
      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
        float front = mix(${PIC.floor.toFixed(3)}, ${(PIC.top - 0.05).toFixed(3)}, reveal), lit = smoothstep(front - 0.012, front + 0.05, uv.y);
        for (int i = 0; i < 6; i++) if (w[i] > 0.001) {
          float k = i == 0 ? mix(1.0, 0.16, smoothstep(0.76, 0.84, uv.y)) : i == 1 ? lit : 1.0; // the beams on the floor stay soft
          x += w[i] * k * (light(i, uv, 0.0) + light(i, uv, 4.0) * 0.03 + light(i, uv, 5.5) * 0.025);
        }
        x = max(0.0, x - 0.006) * edge;
      }
      // The glare around each headlight, with the thin sideways streak a camera lens adds.
      for (int k = 0; k < 2; k++) {
        vec2 d = (uv - (k == 0 ? lamps.xy : lamps.zw)) * vec2(1.0, ${PIC.ratio.toFixed(4)});
        float r = dot(d, d);
        x += w[0] * (0.16 * exp(-r * 900.0) + 0.05 * exp(-r * 90.0) + 0.06 * exp(-abs(d.y) * 260.0) * exp(-abs(d.x) * 9.0));
      }
      x = 1.0 - exp(-x * gain);
      x = pow(x, 1.0 / 2.2 + 0.16 * (1.0 - x)); // a little contrast, so the dark parts stay dark
      x += (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 90.0 * smoothstep(0.0, 0.06, x); // film grain, and no banding
      color = vec4(vec3(x), 1.0);
    }`;

  let gl = null, u = null, tex = null, car = "", ready = false, isFlat = false;
  let running = false, raf = 0, bornAt = 0, opening = 0, box = null, last = 0, quality = 1, slow = 0;
  let aim = 1.5, at = 1.5, touched = -1e9, down = null, start = null;
  let canOpen = () => true, onOpened = () => {};

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };

  function setup() {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) return;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "no graphics");
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    u = Object.fromEntries(["res", "rect", "w", "lamps", "reveal", "gain", "seed"].map((n) => [n, gl.getUniformLocation(prog, n)]));
    tex = gl.createTexture();
  }

  // No graphics, or the picture didn't load: show the picture from Home instead, standing still.
  function flat(id) {
    isFlat = true; canvas.classList.add("hidden");
    stage.style.backgroundImage = `url("${CarPics.url(Cars.CARS.find((c) => c.id === id).src)}")`;
    measure();
  }

  async function load(id) {
    const path = CarPics.startPic({ id }), img = CarPics.get(path, "high");
    await img.decode();
    CarPics.drop(path); // it's big, and the graphics card keeps its own copy
    if (id !== car || !gl) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (!ready) bornAt = performance.now(); // the show starts when the picture is here
    ready = true;
  }

  const TALL = ["cybertruck", "gwagon", "cullinan", "urus"]; // less room between the roof and the arch

  function measure() {
    intro.classList.toggle("tall-car", TALL.includes(car));
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / (w * h))) * quality;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const r = stage.getBoundingClientRect(), foot = intro.querySelector(".start-foot");
    // The sign-in form is tall, so there the car moves up above it.
    const s = { left: r.left, top: r.top, width: r.width, height: intro.classList.contains("signin") ? Math.max(180, foot.offsetTop + 30) : r.height };
    if (isFlat) { // the same place and size as on Home
      const w = Math.min(s.width * (s.width < 860 ? 1.78 : 1), 1240), h = w * 0.4673;
      stage.style.backgroundSize = `${w}px ${h}px`;
      stage.style.backgroundPosition = `50% ${s.height * 0.45 - h / 2}px`;
      intro.style.setProperty("--arch-top", `${s.height * 0.45 - h * 0.27}px`);
      intro.style.setProperty("--arch-width", `${w * 0.3}px`);
      return;
    }
    const pw = Math.min(s.width * 1.24, s.height / PIC.ratio * 1.12), ph = pw * PIC.ratio;
    box = { dpr, x: s.left + s.width / 2 - pw / 2, y: s.top + s.height * 0.45 - ph * 0.53, w: pw, h: ph };
    // Lets the words sit inside the arch.
    intro.style.setProperty("--arch-top", `${(box.y - s.top + ph * (PIC.top + 0.072)).toFixed(1)}px`);
    intro.style.setProperty("--arch-width", `${(pw * 0.5).toFixed(1)}px`);
  }

  function draw(now) {
    const t = reduced() ? 9 : (now - bornAt) / 1000, out = opening ? clamp((now - opening) / 850) : 0;
    // Headlights: two quick blinks, then on.
    const blink = t < 0.35 ? 0 : t < 0.43 ? 0.7 : t < 0.58 ? 0.03 : t < 0.66 ? 0.9 : t < 0.74 ? 0.25 : 1;
    const head = blink * (1 + 26 * out ** 3);
    // The tube of light: one pass across, then it drifts, or follows your finger.
    const free = 1.5 + 1.35 * Math.sin((t - 3) * 0.55);
    const goal = t < 2.6 ? -1.2 + 5.4 * ease((t - 0.8) / 1.8) : now - touched < 2500 ? aim : free;
    at = t < 2.6 ? goal : at + (goal - at) * 0.07;
    const tube = (k) => Math.exp(-(((at - k) / 0.72) ** 2)) * 1.15 * ease((t - 0.7) / 0.5);
    const arch = ease((t - 1.7) / 0.25) * 1.5;
    const zoom = 1.1 - 0.1 * (1 - (1 - clamp(t / 3.2)) ** 3) + 0.55 * out * out;
    const cx = box.x + box.w / 2, cy = box.y + box.h * 0.62, w = box.w * zoom, h = box.h * zoom;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform4f(u.rect, (cx - w / 2) * box.dpr, (cy - h * 0.62) * box.dpr, w * box.dpr, h * box.dpr);
    gl.uniform1fv(u.w, [head, arch, tube(0), tube(1), tube(2), tube(3)]);
    gl.uniform4fv(u.lamps, LAMPS[car]);
    gl.uniform1f(u.reveal, ease((t - 1.75) / 0.95));
    gl.uniform1f(u.gain, 1.5 * (1 - ease((out - 0.72) / 0.28)));
    gl.uniform1f(u.seed, (now * 0.06) % 61);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    if (!running || isFlat) return;
    raf = requestAnimationFrame(tick);
    if (!ready || gl.isContextLost()) return;
    if (!box) measure();
    const dt = now - last; last = now;
    // On a slow device, draw fewer pixels instead of dropping frames.
    if (dt > 0 && dt < 200) { slow = Math.max(0, slow + (dt > 40 ? 1 : -0.5)); if (slow > 20 && box.dpr > 0.75) { quality *= 0.75; slow = 0; measure(); } }
    draw(now);
  }

  function open() {
    if (opening || !canOpen()) return;
    if (reduced() || !ready || isFlat) { onOpened(); return; }
    opening = performance.now(); intro.classList.add("opening");
    setTimeout(() => { if (opening) onOpened(); }, 860);
  }

  const aimAt = (e) => { if (!box) return; aim = clamp((e.clientX - box.x) / box.w * 1.6 - 0.3) * 3; touched = performance.now(); };
  stage.addEventListener("pointerdown", (e) => { down = start = { x: e.clientX, y: e.clientY }; aimAt(e); });
  addEventListener("pointermove", (e) => { if (running && (down || e.pointerType === "mouse")) aimAt(e); });
  addEventListener("pointercancel", () => { down = null; });
  addEventListener("pointerup", () => { down = null; });
  // A drag moves the light. Only a tap opens the journal.
  stage.addEventListener("click", (e) => { if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10) open(); });
  stage.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  const remeasure = () => { if (running) measure(); };
  // Phones can take the graphics away while the page is in the background: set it all up again.
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { const id = car; gl = null; car = ""; if (running) window.StartScene.start(id); });
  addEventListener("resize", remeasure);
  addEventListener("scroll", remeasure, { passive: true });
  const watch = new ResizeObserver(remeasure);
  watch.observe(stage); watch.observe(intro.querySelector(".start-foot"));

  window.StartScene = {
    start(id) {
      try { if (!gl) setup(); } catch (e) { console.warn("Start screen without motion:", e.message); gl = null; }
      running = true; opening = 0; quality = 1; slow = 0; touched = -1e9; bornAt = last = performance.now();
      if (!gl) { flat(id); return; }
      measure();
      if (id !== car) { car = id; ready = false; load(id).catch((e) => { console.warn("Start picture not loaded:", e.message); if (id === car) { car = ""; flat(id); } }); }
      cancelAnimationFrame(raf);
      if (!isFlat) raf = requestAnimationFrame(tick);
    },
    stop() { running = false; opening = 0; cancelAnimationFrame(raf); },
    open,
    onOpen(check, done) { canOpen = check; onOpened = done; },
  };
})();
