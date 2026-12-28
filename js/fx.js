// Interaction effects: pill glide, hold to confirm, pulse to confirm,
// origin-aware menus and sheets, velocity tilt. No dependencies.
"use strict";

(function () {
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const WIDE = "(min-width: 1280px)"; // the menu lies along the top from here up
  const finePointer = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

  // ---------------------------------------------------------------- tap pill glide
  // A segmented control whose highlight slides (with a little stretch) to the tapped pill.
  function pills(group, onChange) {
    const glider = group.querySelector(".pill-glider");
    const items = () => [...group.querySelectorAll(".pill")];
    const vertical = group.classList.contains("vertical");
    let current = items().find((p) => p.classList.contains("active")) || null;

    function place(target, animate = true) {
      if (!glider) return;
      // Already there, or on its way: a resize halfway through must not cut the glide short.
      const to = target && `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
      if (!animate && target?.offsetParent && glider.style.opacity === "1" && glider.style.transform === to && glider.style.width === target.offsetWidth + "px" && glider.style.height === target.offsetHeight + "px") return;
      if (!target || target.offsetParent === null) { glider.style.opacity = target ? glider.style.opacity : "0"; return; }
      glider.style.transition = animate && !reduced() ? "" : "none";
      glider.style.opacity = "1";
      glider.style.width = target.offsetWidth + "px";
      glider.style.height = target.offsetHeight + "px";
      glider.style.transform = to;
      if (animate && !reduced()) {
        glider.classList.remove("stretch");
        void glider.offsetWidth;
        glider.classList.add(vertical && !matchMedia(WIDE).matches ? "stretch-v" : "stretch");
        setTimeout(() => glider.classList.remove("stretch", "stretch-v"), 360);
      }
    }

    function set(value, { silent = false, animate = true } = {}) {
      const target = items().find((p) => (p.dataset.value ?? p.dataset.period ?? p.dataset.page) === value) || null;
      items().forEach((p) => { p.classList.toggle("active", p === target); p.setAttribute("aria-selected", String(p === target)); });
      current = target;
      place(target, animate);
      if (!silent && onChange && target) onChange(value);
    }

    group.addEventListener("click", (e) => {
      const p = e.target.closest(".pill");
      if (!p || !group.contains(p)) return;
      set(p.dataset.value ?? p.dataset.period ?? p.dataset.page);
    });
    new ResizeObserver(() => place(current, false)).observe(group);
    requestAnimationFrame(() => place(current, false));

    return { set, get: () => current && (current.dataset.value ?? current.dataset.period ?? current.dataset.page), refresh: () => place(current, false) };
  }

  // ---------------------------------------------------------------- pulse to confirm
  function pulse(el, kind = "ok") {
    if (!el) return;
    el.classList.remove("pulse-ok", "pulse-bad");
    void el.offsetWidth; // restart the animation
    el.classList.add(kind === "ok" ? "pulse-ok" : "pulse-bad");
    setTimeout(() => el.classList.remove("pulse-ok", "pulse-bad"), 700);
    if (navigator.vibrate && kind !== "ok") navigator.vibrate(30);
  }

  // ---------------------------------------------------------------- hold to confirm
  // The button fills while held. Let go early and it drains back. Works with mouse, touch,
  // and keyboard (hold Space or Enter). Ends with a pulse.
  // FX.onHold, if set, hears about each step: "start" (ms left, how full), "cancel", "done".
  function hold(btn, onConfirm) {
    const ms = Number(btn.dataset.hold) || 900;
    let start = 0, raf = 0, progress = 0, holding = false, done = false;

    const paint = () => btn.style.setProperty("--p", progress.toFixed(3));
    function tick(now) {
      if (holding) {
        progress = Math.min(1, (now - start) / ms);
        paint();
        if (progress >= 1) {
          holding = false; done = true;
          btn.classList.remove("holding");
          pulse(btn, "ok");
          window.FX.onHold?.("done");
          if (navigator.vibrate) navigator.vibrate(20);
          setTimeout(() => { progress = 0; paint(); done = false; }, 450);
          onConfirm();
          return;
        }
      } else {
        progress = Math.max(0, progress - 0.06);
        paint();
        if (progress <= 0) return;
      }
      raf = requestAnimationFrame(tick);
    }
    function down(e) {
      if (done || (e.button !== undefined && e.button !== 0)) return;
      holding = true;
      start = performance.now() - progress * ms;
      window.FX.onHold?.("start", ms * (1 - progress), progress);
      btn.classList.add("holding");
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    }
    function up() {
      if (!holding) return;
      holding = false;
      window.FX.onHold?.("cancel");
      btn.classList.remove("holding");
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    }
    btn.addEventListener("pointerdown", (e) => { btn.setPointerCapture?.(e.pointerId); down(e); });
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    btn.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); down(e); } });
    btn.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") up(); });
    btn.addEventListener("click", (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- origin-aware menu
  // The menu grows out of the button that opened it, whichever side of the screen it's on.
  let openMenuEl = null;
  function menu(menuEl, trigger) {
    if (openMenuEl === menuEl) return closeMenu();
    closeMenu();
    const r = trigger.getBoundingClientRect();
    menuEl.classList.remove("hidden");
    const mw = menuEl.offsetWidth, mh = menuEl.offsetHeight;
    const vw = innerWidth, vh = innerHeight;
    let left = r.left;
    if (left + mw > vw - 8) left = Math.max(8, r.right - mw);
    let top = r.bottom + 8;
    if (top + mh > vh - 8) top = Math.max(8, r.top - mh - 8);
    menuEl.style.left = left + "px";
    menuEl.style.top = top + "px";
    const ox = r.left + r.width / 2 - left;
    const oy = top > r.top ? -4 : mh + 4;
    menuEl.style.transformOrigin = `${ox}px ${oy}px`;
    morphFrom(menuEl, r, left, top, mw, mh);
    trigger.setAttribute("aria-expanded", "true");
    openMenuEl = menuEl;
    openMenuEl._trigger = trigger;
    menuEl.querySelector("button")?.focus({ preventScroll: true });
  }
  // Dropdown morph: the menu starts as the shape of the button that opened it and
  // grows into the full menu (and shrinks back into it on close). One clip-path animation.
  function triggerInset(r, left, top, mw, mh) {
    const w = Math.min(r.width, mw), h = Math.min(r.height, mh);
    const x = Math.max(0, Math.min(mw - w, r.left - left));
    const y = top > r.top ? 0 : mh - h;
    return `inset(${y}px ${mw - x - w}px ${mh - y - h}px ${x}px round ${Math.min(h / 2, 14)}px)`;
  }
  function morphFrom(menuEl, r, left, top, mw, mh) {
    menuEl._morph = triggerInset(r, left, top, mw, mh);
    if (reduced() || !menuEl.animate) return;
    menuEl.getAnimations().forEach((a) => a.cancel());
    menuEl.animate([{ clipPath: menuEl._morph, opacity: 0.4 }, { clipPath: "inset(0px 0px 0px 0px round 18px)", opacity: 1 }],
      { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    [...menuEl.children].forEach((c, i) => c.animate?.([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }],
      { duration: 220, delay: 80 + i * 22, easing: "ease-out", fill: "backwards" }));
  }
  function closeMenu() {
    if (!openMenuEl) return;
    const m = openMenuEl;
    m._trigger?.setAttribute("aria-expanded", "false");
    openMenuEl = null;
    if (reduced() || !m.animate || !m._morph) { m.classList.add("hidden"); return; }
    const a = m.animate([{ clipPath: "inset(0px 0px 0px 0px round 18px)", opacity: 1 }, { clipPath: m._morph, opacity: 0 }],
      { duration: 200, easing: "cubic-bezier(0.4, 0, 1, 1)" });
    a.onfinish = () => { if (openMenuEl !== m) m.classList.add("hidden"); };
  }
  document.addEventListener("pointerdown", (e) => {
    if (openMenuEl && !openMenuEl.contains(e.target) && !openMenuEl._trigger.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

  // ---------------------------------------------------------------- origin-aware sheets
  function openSheet(dialog, origin) {
    const box = origin?.getBoundingClientRect?.();
    if (box && !reduced()) {
      dialog.style.setProperty("--ox", `${box.left + box.width / 2 - innerWidth / 2}px`);
      dialog.style.setProperty("--oy", `${box.top + box.height / 2 - innerHeight / 2}px`);
    } else {
      dialog.style.setProperty("--ox", "0px");
      dialog.style.setProperty("--oy", "40px");
    }
    dialog.classList.remove("sheet-in");
    dialog.showModal();
    void dialog.offsetWidth;
    dialog.classList.add("sheet-in");
  }

  // ---------------------------------------------------------------- velocity tilt
  // Tilts with how fast the pointer is moving across the card, then springs back.
  function tilt(el, max = 10) {
    if (reduced() || !finePointer()) return;
    let rx = 0, ry = 0, vx = 0, vy = 0, lastX = 0, lastY = 0, lastT = 0, raf = 0, inside = false;
    function step() {
      // Spring toward 0, pushed by pointer velocity.
      const k = 0.12, damp = 0.78;
      vx = (vx + (0 - rx) * k) * damp;
      vy = (vy + (0 - ry) * k) * damp;
      rx += vx; ry += vy;
      el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      if (Math.abs(rx) + Math.abs(ry) + Math.abs(vx) + Math.abs(vy) > 0.02 || inside) raf = requestAnimationFrame(step);
      else { el.style.transform = ""; raf = 0; }
    }
    el.addEventListener("pointerenter", (e) => { inside = true; lastX = e.clientX; lastY = e.clientY; lastT = performance.now(); if (!raf) raf = requestAnimationFrame(step); });
    el.addEventListener("pointerleave", () => { inside = false; });
    el.addEventListener("pointermove", (e) => {
      const now = performance.now();
      const dt = Math.max(8, now - lastT);
      const speedX = (e.clientX - lastX) / dt; // px per ms
      const speedY = (e.clientY - lastY) / dt;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      vy += Math.max(-max, Math.min(max, speedX * 4)) * 0.25;
      vx += Math.max(-max, Math.min(max, -speedY * 4)) * 0.25;
      ry = Math.max(-max, Math.min(max, ry));
      rx = Math.max(-max, Math.min(max, rx));
      if (!raf) raf = requestAnimationFrame(step);
    });
  }

  // ---------------------------------------------------------------- confetti burst
  // Gold and bone paper bursting up from an element. Only for payouts and winning trades.
  // One short-lived canvas, removed when the pieces have fallen (about 1.6 s).
  function confetti(from) {
    if (reduced()) return;
    const box = from?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight * 0.7, width: 0, height: 0 };
    const ox = box.left + box.width / 2, oy = box.top + box.height / 2;
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    const c = document.createElement("canvas");
    c.className = "confetti"; c.width = W * dpr; c.height = H * dpr;
    document.body.append(c);
    const ctx = c.getContext("2d"); ctx.scale(dpr, dpr);
    const colors = ["#ffffff", "#d6d6d6", "#9c9c9c", "#6e6e6e", "#22e39a"];
    const n = W < 600 ? 60 : 100;
    const bits = Array.from({ length: n }, () => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 9 + Math.random() * 11;
      return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 5 + Math.random() * 6, h: 3 + Math.random() * 4,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.5, col: colors[(Math.random() * colors.length) | 0], f: Math.random() * 6 };
    });
    const t0 = performance.now();
    (function frame(t) {
      const k = (t - t0) / 1600;
      ctx.clearRect(0, 0, W, H);
      if (k >= 1) { c.remove(); return; }
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      for (const b of bits) {
        b.vy += 0.32; b.vx *= 0.985; b.vy *= 0.985; b.x += b.vx; b.y += b.vy; b.r += b.vr; b.f += 0.2;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.scale(1, Math.cos(b.f)); // flutter
        ctx.fillStyle = b.col; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
      }
      requestAnimationFrame(frame);
    })(t0);
  }

  // ---------------------------------------------------------------- fold a row away (or open it) so the page slides instead of jumping
  function fold(node, open = false) {
    if (reduced() || !node.animate || !node.offsetHeight) return Promise.resolve();
    const css = getComputedStyle(node), shut = { height: 0, paddingTop: 0, paddingBottom: 0, marginBottom: 0, opacity: 0 };
    const full = { height: css.height, paddingTop: css.paddingTop, paddingBottom: css.paddingBottom, marginBottom: css.marginBottom, opacity: 1 };
    node.style.overflow = "hidden";
    return node.animate(open ? [shut, full] : [full, shut], { duration: 340, easing: "cubic-bezier(0.3, 0.8, 0.3, 1)" }).finished
      .catch(() => {}).then(() => { node.style.overflow = ""; });
  }

  // ---------------------------------------------------------------- one button, two jobs: a tap, or a press of about half a second
  // .held shows the press has landed. The second job starts when you let go, because iPhones only open the keyboard then.
  function press(btn, onTap, onHold) {
    let timer = 0, from = null, skip = 0;
    const reset = () => { clearTimeout(timer); btn.classList.remove("pressed", "held"); };
    btn.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      reset();
      from = e;
      btn.classList.add("pressed");
      timer = setTimeout(() => { btn.classList.add("held"); if (navigator.vibrate) navigator.vibrate(15); }, 450);
    });
    btn.addEventListener("pointermove", (e) => { if (from && !btn.classList.contains("held") && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 14) reset(); });
    btn.addEventListener("pointerup", () => {
      const held = btn.classList.contains("held");
      reset();
      if (held) { skip = performance.now() + 500; onHold(btn); }
    });
    ["pointercancel", "pointerleave"].forEach((t) => btn.addEventListener(t, reset));
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    btn.addEventListener("click", () => { if (performance.now() > skip) onTap(btn); });
  }

  window.FX = { pills, pulse, press, hold, menu, closeMenu, openSheet, tilt, reduced, confetti, fold };
})();
