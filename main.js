/* «Родное» — одноэкранный концепт: петля → бросок → разбитое стекло → финальное меню. */
(() => {
  "use strict";

  // ---------- Константы ----------
  const GRIP_T = 3.75;          // с: кадр петли, где рука держит сферу (= первый кадр throw-edit)
  const MAX_WAIT = 1.5;         // с: дольше ждать нельзя — быстрый кроссфейд
  const XFADE = 0.2;            // с: кроссфейд между роликами (~5 кадров)
  const DRIFT_START = 2.5;      // с в throw-edit: начало slow motion
  const DRIFT = { scale: 0.15, x: 0.06, y: -0.025 }; // уход по касательной
  const SPHERE = { x: 0.685, y: 0.40, r: 0.12 };      // зона клика по сфере, доли кадра
  const IMPACT = { x: 0.57, y: 0.46 };                // точка удара, доли экрана
  const STAGE_INSET = 14;       // px: запас сцены под тряску (см. .stage в CSS)

  const $ = (s) => document.querySelector(s);
  const body = document.body;
  const stage = $("#stage");
  const loopV = $("#loop");
  const throwV = $("#throw");
  const still = $("#still");
  let finalSrc = throwV; // из чего рисуются осколки
  const hero = $("#hero");
  const finalEl = $("#final");
  const dim = $("#dim");
  const flash = $("#flash");
  const sphereHit = $("#sphereHit");
  const canvas = $("#glass");
  const ctx = canvas.getContext("2d");
  const shardsCanvas = $("#shards");
  const sctx = shardsCanvas.getContext("2d");

  const reduceMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  let state = "hero";
  const setState = (s) => { state = s; body.dataset.state = s; };

  // ---------- Видео: загрузка ----------
  const canWebm = !!throwV.canPlayType('video/webm; codecs="vp9"');
  let throwReady = null;
  function loadThrow() {
    if (throwReady) return throwReady;
    throwV.src = canWebm ? "assets/throw-edit.webm" : "assets/throw-edit.mp4";
    throwV.load();
    throwReady = new Promise((res) => {
      if (throwV.readyState >= 3) return res();
      const ok = () => { throwV.removeEventListener("canplaythrough", ok); throwV.removeEventListener("canplay", ok); res(); };
      throwV.addEventListener("canplaythrough", ok);
      throwV.addEventListener("canplay", ok);
    });
    return throwReady;
  }
  // Предзагрузка броска — после старта петли (или через 2,5 с, если автоплей заблокирован)
  loopV.addEventListener("playing", loadThrow, { once: true });
  setTimeout(loadThrow, 2500);
  const tryPlay = (v) => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  tryPlay(loopV);

  // ---------- Геометрия object-fit: cover ----------
  function focusOf(el) {
    const parts = getComputedStyle(el).objectPosition.split(" ");
    const pct = (v) => (v && v.endsWith("%") ? parseFloat(v) / 100 : 0.5);
    return [pct(parts[0]), pct(parts[1])];
  }
  // Прямоугольник кадра видео в координатах вьюпорта с учётом CSS-transform (scale, tx, ty)
  function contentRect(video, tf = { s: 1, tx: 0, ty: 0 }) {
    const ew = stage.offsetWidth, eh = stage.offsetHeight;
    const vw = video.videoWidth || video.naturalWidth || 1344, vh = video.videoHeight || video.naturalHeight || 768;
    const k = Math.max(ew / vw, eh / vh);
    const dw = vw * k, dh = vh * k;
    const [fx, fy] = focusOf(video);
    const x0 = (ew - dw) * fx, y0 = (eh - dh) * fy;
    const map = (x, y) => [
      (x - ew / 2) * tf.s + ew / 2 + tf.tx - STAGE_INSET,
      (y - eh / 2) * tf.s + eh / 2 + tf.ty - STAGE_INSET,
    ];
    const [x, y] = map(x0, y0);
    return { x, y, w: dw * tf.s, h: dh * tf.s };
  }

  function placeSphereHit() {
    const r = contentRect(loopV);
    const d = SPHERE.r * 2 * r.w;
    Object.assign(sphereHit.style, {
      width: d + "px", height: d + "px",
      left: r.x + SPHERE.x * r.w - d / 2 + "px",
      top: r.y + SPHERE.y * r.h - d / 2 + "px",
    });
  }

  // ---------- Уход сферы по касательной (CSS transform на <video>) ----------
  let drift = { s: 1, tx: 0, ty: 0 };
  function driftAt(t, dur) {
    const p = Math.min(1, Math.max(0, (t - DRIFT_START) / Math.max(0.01, dur - DRIFT_START)));
    const e = 1 - Math.pow(1 - p, 2.2); // замедление к концу
    return {
      s: 1 + DRIFT.scale * e,
      tx: DRIFT.x * stage.offsetWidth * e,
      ty: DRIFT.y * stage.offsetHeight * e,
    };
  }
  function applyDrift(tf) {
    drift = tf;
    throwV.style.transform = still.style.transform = `translate3d(${tf.tx}px, ${tf.ty}px, 0) scale(${tf.s})`;
  }
  let driftRaf = 0;
  function driftLoop() {
    applyDrift(driftAt(throwV.currentTime, throwV.duration || 4.25));
    if (state === "throwing") driftRaf = requestAnimationFrame(driftLoop);
  }

  // ---------- Ожидание кадра петли ----------
  function waitLoopTo(target) {
    return new Promise((res) => {
      const limit = performance.now() + (MAX_WAIT + 0.5) * 1000;
      const rvfc = "requestVideoFrameCallback" in loopV;
      const tick = (_n, meta) => {
        const t = meta && meta.mediaTime != null ? meta.mediaTime : loopV.currentTime;
        if (t >= target - 0.5 / 24 || loopV.paused || performance.now() > limit) return res();
        rvfc ? loopV.requestVideoFrameCallback(tick) : requestAnimationFrame(() => tick());
      };
      tick();
    });
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function seekThrow(t) {
    return new Promise((res) => {
      if (Math.abs(throwV.currentTime - t) < 0.001 && throwV.readyState >= 2) return res();
      const done = () => { throwV.removeEventListener("seeked", done); res(); };
      throwV.addEventListener("seeked", done);
      throwV.currentTime = t;
      setTimeout(done, 600);
    });
  }

  // ---------- Бросок ----------
  async function startThrow() {
    if (state !== "hero") return; // повторные клики игнорируются
    setState("throwing");
    gsap.to(hero, { autoAlpha: 0, duration: 0.3, ease: "power1.out" });

    if (reduceMQ.matches) return reducedFinal();

    await loadThrow();
    if (state !== "throwing") return;
    if (loopV.paused) tryPlay(loopV);

    const wait = GRIP_T - loopV.currentTime;
    if (!loopV.paused && wait >= 0 && wait <= MAX_WAIT) {
      // Доигрываем петлю до 3,75 с и включаем бросок поверх неё с первого кадра
      await seekThrow(0);
      await waitLoopTo(GRIP_T);
      tryPlay(throwV);
      gsap.fromTo(throwV, { opacity: 0 }, { opacity: 1, duration: XFADE, ease: "none", onComplete: () => loopV.pause() });
    } else {
      // Далеко от 3,75 с: быстрый кроссфейд к кадру стыка (= первый кадр броска), затем бросок
      await seekThrow(0);
      await new Promise((r) => gsap.fromTo(throwV, { opacity: 0 }, { opacity: 1, duration: XFADE, ease: "none", onComplete: r }));
      loopV.pause();
      tryPlay(throwV);
    }
    cancelAnimationFrame(driftRaf);
    driftRaf = requestAnimationFrame(driftLoop);
  }

  throwV.addEventListener("ended", () => { if (state === "throwing") impact(); });

  // ---------- Удар ----------
  async function impact() {
    setState("impact");
    finalSrc = throwV;
    cancelAnimationFrame(driftRaf);
    applyDrift(driftAt(99, throwV.duration || 4.25)); // ровно финальное положение
    await sleep(80); // стоп-кадр

    const glass = buildGlass();
    const tl = gsap.timeline();
    // вспышка: тёплая белая на 1–2 кадра, затем гаснет за 0,15 с
    tl.set(flash, { opacity: 0.92 }, 0)
      .to(flash, { opacity: 0, duration: 0.15, ease: "power1.out" }, 0.045);
    // тряска 0,3 с, 6–10 px, с затуханием
    const keys = [];
    const steps = 9;
    for (let i = 1; i <= steps; i++) {
      const a = 10 * Math.pow(1 - i / (steps + 1), 1.4);
      keys.push({ x: (Math.random() * 2 - 1) * a, y: (Math.random() * 2 - 1) * a, duration: 0.3 / (steps + 1) });
    }
    keys.push({ x: 0, y: 0, duration: 0.3 / (steps + 1) });
    tl.to(stage, { keyframes: keys, ease: "none" }, 0);
    // трещины от центра к краям за ~0,26 с
    const prog = { p: 0 };
    tl.to(prog, { p: 1, duration: 0.26, ease: "power2.out", onUpdate: () => drawGlass(glass, prog.p) }, 0);
    // затемнение 0,4 с
    tl.to(dim, { opacity: 1, duration: 0.4, ease: "power1.inOut" }, 0.12);
    tl.add(showFinal, 0.4);
  }

  function showFinal() {
    finalEl.hidden = false;
    const items = finalEl.querySelectorAll(".final__title, .final__sub, .menu li, .final__back, .final__foot");
    gsap.fromTo(items, { autoAlpha: 0, y: 18 }, {
      autoAlpha: 1, y: 0, duration: 0.5, ease: "power2.out", stagger: 0.04,
      onComplete: () => { setState("final"); $("#back").focus({ preventScroll: true }); },
    });
    gsap.set(finalEl, { autoAlpha: 1 });
  }

  // prefers-reduced-motion: без броска и тряски — плавный переход сразу к финалу
  async function reducedFinal() {
    if (!still.complete) await new Promise((r) => { still.onload = still.onerror = r; });
    finalSrc = still;
    applyDrift(driftAt(99, 4.25));
    await new Promise((r) => gsap.to(still, { opacity: 1, duration: 0.6, ease: "power1.inOut", onComplete: r }));
    loopV.pause();
    setState("impact");
    const glass = buildGlass();
    drawGlass(glass, 1);
    gsap.fromTo([canvas, shardsCanvas], { opacity: 0 }, { opacity: 1, duration: 0.5 });
    gsap.to(dim, { opacity: 1, duration: 0.5 });
    showFinal();
  }

  // ---------- Назад ----------
  function goBack() {
    if (state !== "final") return;
    setState("back");
    loopV.currentTime = 0;
    tryPlay(loopV);
    const tl = gsap.timeline({
      onComplete: () => {
        finalEl.hidden = true;
        throwV.pause();
        throwV.currentTime = 0;
        applyDrift({ s: 1, tx: 0, ty: 0 });
        clearGlass();
        gsap.set([canvas, shardsCanvas], { opacity: 1 });
        setState("hero");
      },
    });
    tl.to(finalEl, { autoAlpha: 0, duration: 0.4, ease: "power1.inOut" }, 0)
      .to([canvas, dim], { opacity: 0, duration: 0.4, ease: "power1.inOut" }, 0)
      .to([throwV, still, shardsCanvas], { opacity: 0, duration: 0.4, ease: "power1.inOut" }, 0.15)
      .to(hero, { autoAlpha: 1, duration: 0.5, ease: "power1.out" }, 0.4);
  }

  // ---------- Стекло: генерация ----------
  const rnd = (a, b) => a + Math.random() * (b - a);
  let dpr = 1, cw = 0, ch = 0, lastGlass = null;

  function sizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth;
    ch = window.innerHeight;
    for (const c of [canvas, shardsCanvas]) {
      c.width = Math.round(cw * dpr);
      c.height = Math.round(ch * dpr);
      c.style.width = cw + "px";
      c.style.height = ch + "px";
    }
  }

  function pointAtDist(ray, R) {
    for (let i = 1; i < ray.length; i++) {
      const a = ray[i - 1], b = ray[i];
      if (b.d >= R) {
        const t = (R - a.d) / Math.max(1e-6, b.d - a.d);
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, d: R };
      }
    }
    return ray[ray.length - 1];
  }
  function sliceRay(ray, R0, R1) {
    const out = [pointAtDist(ray, R0)];
    for (const p of ray) if (p.d > R0 && p.d < R1) out.push(p);
    out.push(pointAtDist(ray, R1));
    return out;
  }

  function buildGlass() {
    sizeCanvas();
    const W = cw, H = ch;
    // точка удара — чуть правее центра; на узком экране — на сфере
    const narrow = W < 760 || W / H < 0.8;
    const P = { x: W * (narrow ? 0.6 : IMPACT.x), y: H * (narrow ? 0.38 : IMPACT.y) };
    const far = Math.hypot(Math.max(P.x, W - P.x), Math.max(P.y, H - P.y));
    const unit = Math.min(W, H) / 900;

    // главные лучи
    const n = 8 + Math.floor(Math.random() * 7); // 8–14
    const base = Math.random() * Math.PI * 2;
    const rays = [];
    for (let i = 0; i < n; i++) {
      let a = base + (i / n) * Math.PI * 2 + rnd(-0.32, 0.32) * (Math.PI * 2 / n);
      const ray = [{ x: P.x, y: P.y, d: 0 }];
      let x = P.x, y = P.y, d = 0;
      while (d < far * 1.6) {
        const step = rnd(24, 70) * (1 + d / (360 * unit + 1)) * unit + 6;
        a += rnd(-0.16, 0.16);
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        d = Math.hypot(x - P.x, y - P.y);
        ray.push({ x, y, d });
      }
      rays.push({ a: Math.atan2(ray[ray.length - 1].y - P.y, ray[ray.length - 1].x - P.x), pts: ray });
    }
    rays.sort((r1, r2) => r1.a - r2.a);
    const R = rays.map((r) => r.pts);

    // кольцевые трещины у центра
    const rings = [rnd(16, 26), rnd(55, 80), rnd(120, 165), rnd(220, 300)].map((r) => r * Math.max(unit, 0.55));
    const radii = [0, ...rings, far * 1.6];

    // ветки — короткие боковые трещины от лучей
    const branches = [];
    R.forEach((ray) => {
      ray.forEach((p, i) => {
        if (i < 2 || i >= ray.length - 1 || Math.random() > 0.22) return;
        const dir = Math.atan2(ray[i + 1].y - p.y, ray[i + 1].x - p.x) + (Math.random() < 0.5 ? -1 : 1) * rnd(0.4, 0.9);
        const len = rnd(30, 110) * unit + 10;
        const m = { x: p.x + Math.cos(dir) * len * 0.5 + rnd(-6, 6), y: p.y + Math.sin(dir) * len * 0.5 + rnd(-6, 6) };
        const e = { x: p.x + Math.cos(dir) * len, y: p.y + Math.sin(dir) * len };
        branches.push({ pts: [p, m, e], d: p.d });
      });
    });

    // кольцевые сегменты между соседними лучами (слегка изогнуты, часть пропущена)
    const ringSegs = [];
    rings.forEach((Rr, j) => {
      for (let k = 0; k < n; k++) {
        if (j >= 2 && Math.random() < 0.25) continue;
        const a = pointAtDist(R[k], Rr), b = pointAtDist(R[(k + 1) % n], Rr);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const bend = rnd(-0.12, 0.08);
        ringSegs.push({ a, b, c: { x: mx + (mx - P.x) * bend, y: my + (my - P.y) * bend }, d: Rr });
      }
    });

    // осколки: клин между соседними лучами × слой между кольцами
    const shards = [];
    for (let k = 0; k < n; k++) {
      const r1 = R[k], r2 = R[(k + 1) % n];
      for (let j = 0; j < radii.length - 1; j++) {
        const A = sliceRay(r1, radii[j], radii[j + 1]);
        const B = sliceRay(r2, radii[j], radii[j + 1]).reverse();
        const poly = j === 0 ? [P, ...A.slice(1), ...B.slice(0, -1)] : [...A, ...B];
        const ang = Math.atan2(poly[Math.floor(poly.length / 2)].y - P.y, poly[Math.floor(poly.length / 2)].x - P.x) + rnd(-1, 1);
        const off = rnd(2, 4);
        shards.push({
          poly,
          dx: Math.cos(ang) * off,
          dy: Math.sin(ang) * off,
          zoom: 1 + rnd(-0.006, 0.012),
          tint: rnd(-0.07, 0.06),
          d: radii[j],
        });
      }
    }

    const glass = { P, far, R, rings, ringSegs, branches, shards, unit, layer: null };
    glass.layer = renderShards(glass);
    lastGlass = glass;
    return glass;
  }

  // Осколки рендерим один раз во внеэкранный холст
  function renderShards(g) {
    const layer = document.createElement("canvas");
    layer.width = canvas.width;
    layer.height = canvas.height;
    const c = layer.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = contentRect(finalSrc, drift);
    const src = finalSrc;
    for (const s of g.shards) {
      c.save();
      c.beginPath();
      s.poly.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.closePath();
      c.clip();
      // смещённое и чуть по-другому увеличенное изображение под куском — «преломление»
      const cx = g.P.x, cy = g.P.y;
      const w = r.w * s.zoom, h = r.h * s.zoom;
      const x = cx + (r.x - cx) * s.zoom + s.dx, y = cy + (r.y - cy) * s.zoom + s.dy;
      try { c.drawImage(src, x, y, w, h); } catch (e) { /* кадр недоступен — только кромки */ }
      if (s.tint > 0) { c.fillStyle = `rgba(255, 238, 214, ${s.tint})`; c.fill(); }
      else { c.fillStyle = `rgba(20, 8, 2, ${-s.tint})`; c.fill(); }
      // блик на кромке
      c.lineJoin = "round";
      c.strokeStyle = "rgba(255, 244, 224, 0.32)";
      c.lineWidth = 2.2;
      c.stroke();
      c.restore();
    }
    return layer;
  }

  function strokePoly(pts, maxD) {
    let started = false;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.d != null && p.d > maxD) {
        if (i > 0) {
          const q = pts[i - 1];
          const t = (maxD - q.d) / Math.max(1e-6, p.d - q.d);
          ctx.lineTo(q.x + (p.x - q.x) * t, q.y + (p.y - q.y) * t);
        }
        break;
      }
      started ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      started = true;
    }
  }

  function crackPaths(g, rad, width, ox, oy, color) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // лучи: у центра толще, к краям тоньше
    const split = g.far * 0.28;
    ctx.lineWidth = width * 1.35;
    ctx.beginPath();
    g.R.forEach((ray) => strokePoly(ray, Math.min(rad, split)));
    ctx.stroke();
    if (rad > split) {
      ctx.lineWidth = width * 0.8;
      ctx.beginPath();
      g.R.forEach((ray) => {
        const part = ray.filter((p) => p.d >= split - 80);
        strokePoly(part, rad);
      });
      ctx.stroke();
    }
    ctx.lineWidth = width * 0.75;
    ctx.beginPath();
    g.ringSegs.forEach((s) => {
      if (s.d > rad) return;
      ctx.moveTo(s.a.x, s.a.y);
      ctx.quadraticCurveTo(s.c.x, s.c.y, s.b.x, s.b.y);
    });
    g.branches.forEach((b) => {
      if (b.d > rad) return;
      ctx.moveTo(b.pts[0].x, b.pts[0].y);
      ctx.quadraticCurveTo(b.pts[1].x, b.pts[1].y, b.pts[2].x, b.pts[2].y);
    });
    ctx.stroke();
    ctx.restore();
  }

  function drawGlass(g, p) {
    const rad = Math.max(1, g.far * 1.05 * p);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // осколки (под затемнением) раскрываются кругом от точки удара
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, shardsCanvas.width, shardsCanvas.height);
    sctx.save();
    sctx.beginPath();
    sctx.arc(g.P.x * dpr, g.P.y * dpr, rad * dpr, 0, Math.PI * 2);
    sctx.clip();
    sctx.drawImage(g.layer, 0, 0);
    sctx.restore();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // хроматическая кайма
    ctx.globalCompositeOperation = "lighter";
    crackPaths(g, rad, 1.3, -0.9, -0.3, "rgba(255, 70, 40, 0.30)");
    crackPaths(g, rad, 1.3, 0.9, 0.3, "rgba(70, 150, 255, 0.26)");
    ctx.globalCompositeOperation = "source-over";
    // тёплое свечение + основная золотисто-белая линия
    ctx.shadowColor = "rgba(255, 196, 120, 0.85)";
    ctx.shadowBlur = 6;
    crackPaths(g, rad, 1.25, 0, 0, "rgba(255, 246, 228, 0.95)");
    ctx.shadowBlur = 0;
    // мелкая «крошка» в точке удара
    const core = Math.min(rad, 14 * Math.max(g.unit, 0.6));
    const grd = ctx.createRadialGradient(g.P.x, g.P.y, 0, g.P.x, g.P.y, core * 2.2);
    grd.addColorStop(0, "rgba(255, 248, 232, 0.85)");
    grd.addColorStop(1, "rgba(255, 248, 232, 0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(g.P.x, g.P.y, core * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function clearGlass() {
    lastGlass = null;
    for (const [c, cv] of [[ctx, canvas], [sctx, shardsCanvas]]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);
    }
  }

  // ---------- События ----------
  document.querySelectorAll("[data-throw]").forEach((el) => el.addEventListener("click", startThrow));
  $("#back").addEventListener("click", goBack);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") goBack(); });
  // ссылки-заглушки: без переходов
  document.querySelectorAll('a[href="#"]').forEach((a) => a.addEventListener("click", (e) => e.preventDefault()));

  let resizeT = 0;
  window.addEventListener("resize", () => {
    placeSphereHit();
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if ((state === "final" || state === "impact") && lastGlass) {
        applyDrift(driftAt(99, throwV.duration || 4.25));
        drawGlass(buildGlass(), 1);
      }
    }, 120);
  });
  loopV.addEventListener("loadedmetadata", placeSphereHit);
  placeSphereHit();
  sizeCanvas();
})();
