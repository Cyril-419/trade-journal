// The golden book on the start screen. Drag to spin it all the way round; it keeps
// turning slowly when left alone. Double-tap (or double-click, or Enter) opens it:
// it turns to face you, the cover swings open, and the journal fades in (~1 s).
// Only one transform changes per frame, and the loop runs only while it's on screen.
(function () {
  const stage = document.getElementById("book");
  if (!stage) return;
  const book = stage.querySelector(".book");
  const intro = document.getElementById("intro");
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  let ry = -28, rx = 10, vy = 0, raf = 0, running = false, dragging = false, opening = false;
  let lastX = 0, lastY = 0, lastT = 0, moved = 0, lastTap = 0, idleSince = 0;
  let canOpen = () => true, onOpened = () => {};

  const paint = () => { book.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`; };

  function tick(t) {
    if (!running) return;
    if (!dragging && !opening) {
      if (Math.abs(vy) > 0.05) { ry += vy; vy *= 0.955; idleSince = t; }
      else if (!reduced() && t - idleSince > 1500) ry += 0.22; // slow showroom turn
      rx += (10 - rx) * 0.04;
    }
    paint();
    raf = requestAnimationFrame(tick);
  }

  function open() {
    if (opening || !canOpen()) return;
    opening = true; vy = 0;
    if (reduced()) { onOpened(); return; }
    // Turn to the nearest front-facing angle, then swing the cover open.
    const target = Math.round(ry / 360) * 360, from = ry, fromX = rx, t0 = performance.now();
    const turn = (t) => {
      const k = Math.min(1, (t - t0) / 260), e = 1 - Math.pow(1 - k, 3);
      ry = from + (target - from) * e; rx = fromX * (1 - e); paint();
      if (k < 1) return requestAnimationFrame(turn);
      stage.classList.add("opening"); intro.classList.add("opening");
      setTimeout(() => intro.classList.add("opened"), 700);
      setTimeout(() => { onOpened(); }, 980);
    };
    requestAnimationFrame(turn);
  }

  stage.addEventListener("pointerdown", (e) => {
    if (opening) return;
    dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; lastT = e.timeStamp; vy = 0;
    stage.setPointerCapture(e.pointerId); stage.classList.add("grab");
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY, dt = Math.max(1, e.timeStamp - lastT);
    moved += Math.abs(dx) + Math.abs(dy);
    ry += dx * 0.55; rx = Math.max(-28, Math.min(28, rx - dy * 0.3));
    vy = (dx * 0.55 * 16) / dt;
    lastX = e.clientX; lastY = e.clientY; lastT = e.timeStamp;
  });
  stage.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    dragging = false; idleSince = e.timeStamp; stage.classList.remove("grab");
    if (moved > 8) return; // that was a spin, not a tap
    if (e.timeStamp - lastTap < 350) { lastTap = 0; open(); } else lastTap = e.timeStamp;
  });
  stage.addEventListener("pointercancel", () => { dragging = false; stage.classList.remove("grab"); });
  stage.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    else if (e.key === "ArrowLeft") vy -= 6; else if (e.key === "ArrowRight") vy += 6;
  });

  window.Book3D = {
    start() {
      opening = false; stage.classList.remove("opening");
      if (running) return; running = true; idleSince = performance.now(); raf = requestAnimationFrame(tick);
    },
    stop() { running = false; cancelAnimationFrame(raf); },
    onOpen(check, done) { canOpen = check; onOpened = done; },
  };
  paint();
})();
