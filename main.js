/* «Родное» — одноэкранный концепт.
   Статичный кадр → клик → рука поднимается и бросает сферу → свет сферы заливает экран →
   чёрный экран, прорастают белые трещины → чёрные осколки осыпаются вниз → финальное меню. */
(() => {
  "use strict";

  // ---------- Константы ----------
  const GRIP_T = 3.75;          // с: кадр петли, где рука держит сферу (= первый кадр throw-edit)
  const XFADE = 0.2;            // с: кроссфейд между роликами (~5 кадров)
  const RISE_RATE = 2.4;        // во сколько раз быстрее рука поднимается в начале; к 3,75 с скорость плавно сходит к 1×
  const DRIFT_START = 2.5;      // с в throw-edit: начало slow motion
  const DRIFT = { scale: 0.15, x: 0.06, y: -0.025 };   // уход сферы по касательной
  const SPHERE = { x: 0.6875, y: 0.33, r: 0.115 };      // зона клика по сфере (доли кадра, статичный кадр)
  const HAND = { x: 0.5, y: 0.8, w: 0.3, h: 0.42 };     // зона клика по руке
  const IMPACT = { x: 0.57, y: 0.46 };                  // точка удара, доли экрана
  const STAGE_INSET = 14;       // px: запас сцены под тряску (см. .stage в CSS)

  // Тайминги удара, с
  const T = {
    freeze: 0.06,   // стоп-кадр
    bloom: 0.24,    // свет сферы разливается на весь экран
    white: 0.12,    // держим белый
    toBlack: 0.38,  // белый → чёрный
    pause: 0.18,    // тишина на чёрном
    grow: 1.45,     // трещины прорастают
    edge: 0.12,     // рост одного отрезка
    hold: 0.4,      // готовая сетка висит
    fps: 12,        // трещины растут «на двойках», как в рисованной анимации
  };

  const $ = (s) => document.querySelector(s);
  const body = document.body;
  const stage = $("#stage");
  const loopV = $("#loop");
  const throwV = $("#throw");
  const still = $("#still");
  const hero = $("#hero");
  const finalEl = $("#final");
  const dim = $("#dim");
  const bloom = $("#bloom");
  const flash = $("#flash");
  const glow = $("#sphereGlow");
  const sphereHit = $("#sphereHit");
  const handHit = $("#handHit");
  const fx = $("#fx");
  const ctx = fx.getContext("2d");

  const reduceMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  let state = "hero";
  const setState = (s) => { state = s; body.dataset.state = s; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tryPlay = (v) => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };

  // ---------- Видео: загрузка (без автозапуска — до клика статичный кадр) ----------
  const canWebm = !!throwV.canPlayType('video/webm; codecs="vp9"');
  function whenReady(v) {
    return new Promise((res) => {
      if (v.readyState >= 3) return res();
      const ok = () => { v.removeEventListener("canplay", ok); v.removeEventListener("canplaythrough", ok); res(); };
      v.addEventListener("canplay", ok);
      v.addEventListener("canplaythrough", ok);
      setTimeout(res, 8000);
    });
  }
  let throwReady = null;
  function loadThrow() {
    if (!throwReady) {
      throwV.src = canWebm ? "assets/throw-edit.webm" : "assets/throw-edit.mp4";
      throwV.load();
      throwReady = whenReady(throwV);
    }
    return throwReady;
  }
  // бросок предзагружаем после петли, чтобы по клику всё было готово
  whenReady(loopV).then(loadThrow);
  setTimeout(loadThrow, 2500);

  // ---------- Геометрия object-fit: cover ----------
  function focusOf(el) {
    const parts = getComputedStyle(el).objectPosition.split(" ");
    const pct = (v) => (v && v.endsWith("%") ? parseFloat(v) / 100 : 0.5);
    return [pct(parts[0]), pct(parts[1])];
  }
  // прямоугольник кадра в координатах вьюпорта
  function contentRect(el) {
    const ew = stage.offsetWidth, eh = stage.offsetHeight;
    const vw = el.videoWidth || el.naturalWidth || 1344, vh = el.videoHeight || el.naturalHeight || 768;
    const k = Math.max(ew / vw, eh / vh);
    const dw = vw * k, dh = vh * k;
    const [fx_, fy_] = focusOf(el);
    return { x: (ew - dw) * fx_ - STAGE_INSET, y: (eh - dh) * fy_ - STAGE_INSET, w: dw, h: dh };
  }
  function placeHits() {
    const r = contentRect(loopV);
    const d = SPHERE.r * 2 * r.w;
    const sx = r.x + SPHERE.x * r.w, sy = r.y + SPHERE.y * r.h;
    Object.assign(sphereHit.style, { width: d + "px", height: d + "px", left: sx - d / 2 + "px", top: sy - d / 2 + "px" });
    const g = d * 1.9;
    Object.assign(glow.style, { width: g + "px", height: g + "px", left: sx - g / 2 + "px", top: sy - g / 2 + "px" });
    const hw = HAND.w * r.w, hh = HAND.h * r.h;
    Object.assign(handHit.style, {
      width: hw + "px", height: hh + "px",
      left: r.x + HAND.x * r.w - hw / 2 + "px", top: r.y + HAND.y * r.h - hh / 2 + "px",
    });
  }

  // ---------- Уход сферы по касательной (CSS transform на <video>) ----------
  function driftAt(t, dur) {
    const p = Math.min(1, Math.max(0, (t - DRIFT_START) / Math.max(0.01, dur - DRIFT_START)));
    const e = 1 - Math.pow(1 - p, 2.2); // с замедлением к концу
    return { s: 1 + DRIFT.scale * e, tx: DRIFT.x * stage.offsetWidth * e, ty: DRIFT.y * stage.offsetHeight * e };
  }
  function applyDrift(tf) {
    throwV.style.transform = still.style.transform = `translate3d(${tf.tx}px, ${tf.ty}px, 0) scale(${tf.s})`;
  }
  const throwDur = () => throwV.duration || 4.25;
  let driftRaf = 0;
  function driftLoop() {
    applyDrift(driftAt(throwV.currentTime, throwDur()));
    if (state === "throwing") driftRaf = requestAnimationFrame(driftLoop);
  }

  // ---------- Ожидание кадра петли ----------
  function waitLoopTo(target) {
    return new Promise((res) => {
      const limit = performance.now() + (Math.max(0, target - loopV.currentTime) + 2) * 1000;
      const rvfc = "requestVideoFrameCallback" in loopV;
      const tick = (_n, meta) => {
        const t = meta && meta.mediaTime != null ? meta.mediaTime : loopV.currentTime;
        if (t >= target - 0.5 / 24 || loopV.ended || performance.now() > limit) return res();
        rvfc ? loopV.requestVideoFrameCallback(tick) : requestAnimationFrame(() => tick());
      };
      tick();
    });
  }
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
    gsap.to([hero, glow], { autoAlpha: 0, duration: 0.3, ease: "power1.out" });
    if (reduceMQ.matches) return reducedFinal();

    loadThrow();
    await Promise.all([whenReady(loopV), throwReady, seekThrow(0)]);
    if (state !== "throwing") return;
    // статичный кадр оживает: рука поднимается к сфере и берёт её (0 → 3,75 с)
    if (loopV.currentTime > GRIP_T - 0.1) loopV.currentTime = 0;
    loopV.playbackRate = RISE_RATE;
    tryPlay(loopV);
    // скорость плавно сходит к 1× к моменту хватки, чтобы стык с броском был незаметен
    const ramp = setInterval(() => {
      const k = Math.max(0, 1 - loopV.currentTime / GRIP_T);
      loopV.playbackRate = 1 + (RISE_RATE - 1) * Math.pow(k, 1.3);
    }, 80);
    await waitLoopTo(GRIP_T);
    clearInterval(ramp);
    loopV.playbackRate = 1;
    // на 3,75 с поверх петли включается бросок с его первого кадра
    tryPlay(throwV);
    gsap.fromTo(throwV, { opacity: 0 }, { opacity: 1, duration: XFADE, ease: "none", onComplete: () => loopV.pause() });
    cancelAnimationFrame(driftRaf);
    driftRaf = requestAnimationFrame(driftLoop);
  }
  throwV.addEventListener("ended", () => { if (state === "throwing") impact(); });

  // ---------- Тряска ----------
  function shakeKeys(amp, dur, steps = 10) {
    const keys = [];
    for (let i = 1; i <= steps; i++) {
      const a = amp * Math.pow(1 - i / (steps + 1), 1.4);
      keys.push({ x: (Math.random() * 2 - 1) * a, y: (Math.random() * 2 - 1) * a, duration: dur / (steps + 1) });
    }
    keys.push({ x: 0, y: 0, duration: dur / (steps + 1) });
    return keys;
  }

  // ---------- Удар ----------
  const fxs = { black: 0, grow: 0, jolt: 0 };
  let net = null, joltXY = [0, 0];

  async function impact() {
    setState("impact");
    cancelAnimationFrame(driftRaf);
    applyDrift(driftAt(99, throwDur()));
    sizeFx();
    const W = fx.clientWidth, H = fx.clientHeight;
    const narrow = W < 760 || W / H < 0.8;
    const P = { x: W * (narrow ? 0.6 : IMPACT.x), y: H * (narrow ? 0.4 : IMPACT.y) };
    net = buildNetwork(W, H, P);
    bloom.style.setProperty("--fx", P.x + "px");
    bloom.style.setProperty("--fy", P.y + "px");
    fxs.black = 0; fxs.grow = 0; fxs.jolt = 1;

    const tl = gsap.timeline({ delay: T.freeze });
    // 1. свет сферы разливается из точки удара на весь экран + тряска
    tl.fromTo(bloom, { opacity: 0, scale: 0.35 }, { opacity: 1, scale: 3.4, duration: T.bloom, ease: "power2.in" }, 0)
      .fromTo(flash, { opacity: 0 }, { opacity: 1, duration: T.bloom * 0.7, ease: "power1.in" }, T.bloom * 0.45)
      .to(stage, { keyframes: shakeKeys(12, 0.42), ease: "none" }, 0.02);
    // 2. белый → чёрный
    const tBlack = T.bloom + T.white;
    tl.to(fxs, { black: 1, duration: T.toBlack, ease: "power1.in", onUpdate: render }, tBlack)
      .set([bloom, flash], { opacity: 0 }, tBlack + T.toBlack)
      // финальная страница ложится под чёрный экран — осколки откроют её
      .add(() => {
        gsap.set(dim, { opacity: 1 });
        finalEl.hidden = false;
        gsap.set(finalEl, { autoAlpha: 1 });
        gsap.set(finalItems(), { autoAlpha: 0, y: 18 });
      }, tBlack + T.toBlack);
    // 3. трещины прорастают сами
    const tCrack = tBlack + T.toBlack + T.pause;
    tl.to(fxs, { grow: net.total, duration: net.total, ease: "none", onUpdate: render }, tCrack);
    // 4. стекло «щёлкает»: толчок
    const tDone = tCrack + net.total;
    tl.to(fxs, { jolt: 0, duration: 0.2, ease: "none", onStart: () => (fxs.jolt = 1), onUpdate: render }, tDone + 0.05);
    // 5. осколки падают, открывая страницу
    tl.add(() => fall(net), tDone + T.hold);
  }

  const finalItems = () => finalEl.querySelectorAll(".final__title, .final__sub, .menu li, .final__back, .final__foot");
  function revealFinal(delay = 0) {
    gsap.to(finalItems(), {
      autoAlpha: 1, y: 0, duration: 0.6, ease: "power2.out", stagger: 0.05, delay,
      onComplete: () => { setState("final"); $("#back").focus({ preventScroll: true }); },
    });
  }

  // prefers-reduced-motion: без броска, вспышки, тряски и осколков — плавный переход к финалу
  async function reducedFinal() {
    if (!still.complete) await new Promise((r) => { still.onload = still.onerror = r; });
    applyDrift(driftAt(99, 4.25));
    setState("impact");
    gsap.to(still, { opacity: 1, duration: 0.6, ease: "power1.inOut" });
    gsap.to(dim, { opacity: 1, duration: 0.6 });
    finalEl.hidden = false;
    gsap.set(finalEl, { autoAlpha: 1 });
    gsap.set(finalItems(), { autoAlpha: 0, y: 0 });
    gsap.to(finalItems(), { autoAlpha: 1, duration: 0.5, delay: 0.4, onComplete: () => setState("final") });
  }

  // ---------- Назад: снова статичный кадр ----------
  function goBack() {
    if (state !== "final") return;
    setState("back");
    loopV.pause();
    loopV.playbackRate = 1;
    loopV.currentTime = 0;
    gsap.timeline({
      onComplete: () => {
        finalEl.hidden = true;
        throwV.pause();
        throwV.currentTime = 0;
        applyDrift({ s: 1, tx: 0, ty: 0 });
        clearFx();
        setState("hero");
      },
    })
      .to(finalEl, { autoAlpha: 0, duration: 0.4, ease: "power1.inOut" }, 0)
      .to(dim, { opacity: 0, duration: 0.5, ease: "power1.inOut" }, 0)
      .to([throwV, still], { opacity: 0, duration: 0.5, ease: "power1.inOut" }, 0.1)
      .to([hero, glow], { autoAlpha: 1, duration: 0.5, ease: "power1.out" }, 0.45);
  }

  // ---------- Сетка трещин: диаграмма Вороного ----------
  let dpr = 1;
  function sizeFx() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    fx.width = Math.round(fx.clientWidth * dpr);
    fx.height = Math.round(fx.clientHeight * dpr);
  }
  function clearFx() {
    net = null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, fx.width, fx.height);
  }

  // оставить часть многоугольника, где a·x + b·y ≤ c
  function clip(poly, a, b, c) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const fp = a * p.x + b * p.y - c, fq = a * q.x + b * q.y - c;
      if (fp <= 0) out.push(p);
      if ((fp <= 0) !== (fq <= 0)) {
        const t = fp / (fp - fq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
    return out;
  }

  function buildNetwork(W, H, P) {
    // точки — по сетке с сильным разбросом: ячейки разного размера, как на референсе
    const s = Math.max(110, Math.min(190, Math.min(W, H) / 4.3));
    const pts = [];
    for (let y = -s * 0.5; y < H + s; y += s * 0.86) {
      for (let x = -s * 0.5; x < W + s; x += s) {
        pts.push({ x: x + rnd(-0.42, 0.42) * s + ((Math.round(y / s) % 2) * s) / 2, y: y + rnd(-0.38, 0.38) * s });
      }
    }
    const M = 4, rect = [{ x: -M, y: -M }, { x: W + M, y: -M }, { x: W + M, y: H + M }, { x: -M, y: H + M }];
    const cells = pts.map((pi, i) => {
      let poly = rect;
      for (let j = 0; j < pts.length && poly.length; j++) {
        if (j === i) continue;
        const pj = pts[j];
        const dx = pj.x - pi.x, dy = pj.y - pi.y;
        if (dx * dx + dy * dy > 9 * s * s) continue;
        poly = clip(poly, dx, dy, (pj.x * pj.x + pj.y * pj.y - pi.x * pi.x - pi.y * pi.y) / 2);
      }
      return poly;
    }).filter((p) => p.length >= 3);

    // вершины сетки: время появления = расстояние от точки удара + разброс
    const maxD = Math.hypot(Math.max(P.x, W - P.x), Math.max(P.y, H - P.y));
    const vt = new Map();
    const key = (p) => Math.round(p.x / 2) + ":" + Math.round(p.y / 2);
    const timeOf = (p) => {
      const k = key(p);
      if (!vt.has(k)) {
        const d = Math.hypot(p.x - P.x, p.y - P.y) / maxD;
        vt.set(k, Math.max(0, Math.pow(d, 0.85) * (T.grow - T.edge) + rnd(-0.16, 0.16) * T.grow * (0.3 + d)));
      }
      return vt.get(k);
    };
    const onBorder = (a, b) =>
      (Math.abs(a.x + M) < 0.5 && Math.abs(b.x + M) < 0.5) || (Math.abs(a.x - W - M) < 0.5 && Math.abs(b.x - W - M) < 0.5) ||
      (Math.abs(a.y + M) < 0.5 && Math.abs(b.y + M) < 0.5) || (Math.abs(a.y - H - M) < 0.5 && Math.abs(b.y - H - M) < 0.5);

    const seen = new Set();
    const edges = [];
    for (const poly of cells) {
      for (let i = 0; i < poly.length; i++) {
        let a = poly[i], b = poly[(i + 1) % poly.length];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 1 || onBorder(a, b)) continue;
        const ka = key(a), kb = key(b);
        const k = ka < kb ? ka + "|" + kb : kb + "|" + ka;
        if (seen.has(k)) continue;
        seen.add(k);
        let ta = timeOf(a), tb = timeOf(b);
        if (tb < ta) { [a, b] = [b, a]; [ta, tb] = [tb, ta]; }
        edges.push({ a, b, t0: ta, dur: Math.max(T.edge * 0.6, Math.min(T.edge * 1.6, tb - ta)) });
      }
    }
    const total = Math.max(...edges.map((e) => e.t0 + e.dur)) + 0.02;

    // осколки = ячейки; часть ячеек делим хордой — куски получаются острее
    const shards = [];
    for (const poly of cells) {
      const parts = [];
      if (poly.length >= 5 && Math.random() < 0.55) {
        const i = Math.floor(Math.random() * poly.length);
        const j = (i + 2 + Math.floor(Math.random() * (poly.length - 3))) % poly.length;
        const A = [], B = [];
        for (let k = i; ; k = (k + 1) % poly.length) { A.push(poly[k]); if (k === j) break; }
        for (let k = j; ; k = (k + 1) % poly.length) { B.push(poly[k]); if (k === i) break; }
        parts.push(A, B);
      } else parts.push(poly);
      for (const part of parts) {
        const cx = part.reduce((s_, p) => s_ + p.x, 0) / part.length;
        const cy = part.reduce((s_, p) => s_ + p.y, 0) / part.length;
        const rel = part.map((p) => ({ x: p.x - cx, y: p.y - cy }));
        const rad = Math.max(...rel.map((p) => Math.hypot(p.x, p.y)));
        const flips = rad < s * 0.42 ? Math.random() < 0.35 : Math.random() < 0.06;
        shards.push({
          rel, cx, cy, rad,
          vx: rnd(-50, 50) + (cx - P.x) * 0.12,
          vy: rnd(-140, 30),
          rot: 0, w: rnd(-2.6, 2.6),
          flip: flips ? rnd(0, 0.6) : 0, wf: flips ? rnd(5, 11) * (Math.random() < 0.5 ? -1 : 1) : 0,
          delay: rnd(0, 0.07) + (cy / H) * 0.04,
        });
      }
    }
    return { W, H, P, edges, total, shards };
  }

  // ---------- Рисование ----------
  function render() {
    if (!net) return;
    const { W, H } = net;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, fx.width, fx.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = `rgba(0, 0, 0, ${fxs.black})`;
    ctx.fillRect(0, 0, W, H);
    if (fxs.grow <= 0) return;

    // толчок при щелчке стекла — смещение всей сетки
    if (fxs.jolt > 0 && fxs.jolt < 1) {
      const a = 7 * fxs.jolt;
      joltXY = [(Math.random() * 2 - 1) * a, (Math.random() * 2 - 1) * a];
    } else joltXY = [0, 0];

    // время квантуется до 12 кадров/с — рост «рывками», как на референсе
    const t = Math.floor(fxs.grow * T.fps) / T.fps;
    ctx.save();
    ctx.translate(joltXY[0], joltXY[1]);
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = W < 760 ? 1.7 : 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (const e of net.edges) {
      if (t < e.t0) continue;
      const k = Math.min(1, (t - e.t0) / e.dur);
      // отрезок появляется «куском»: сразу на треть, потом дорастает
      const kk = Math.min(1, 0.34 + k * 0.66);
      ctx.moveTo(e.a.x, e.a.y);
      ctx.lineTo(e.a.x + (e.b.x - e.a.x) * kk, e.a.y + (e.b.y - e.a.y) * kk);
    }
    ctx.stroke();
    ctx.restore();
  }

  function fall(n) {
    const { W, H } = n;
    const g = 3300 * Math.max(0.75, H / 900);
    const start = performance.now();
    revealFinal(0.35);
    gsap.fromTo(stage, { x: 0, y: 0 }, { keyframes: shakeKeys(5, 0.22, 6), ease: "none" });
    const peach = [245, 176, 140];
    const frame = (now) => {
      if (net !== n) return;
      const t = (now - start) / 1000;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, fx.width, fx.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      let alive = 0;
      for (const s of n.shards) {
        const tt = Math.max(0, t - s.delay);
        const x = s.cx + s.vx * tt;
        const y = s.cy + s.vy * tt + 0.5 * g * tt * tt;
        if (y - s.rad > H) continue;
        alive++;
        const rot = s.w * tt;
        const phi = s.flip + s.wf * tt;
        const sy = s.wf ? Math.cos(phi) : 1;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.scale(1, sy);
        ctx.beginPath();
        s.rel.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        if (sy < 0) {
          // кувыркающийся кусок показывает светлую изнанку
          const k = 0.3 + 0.55 * Math.min(1, -sy);
          ctx.fillStyle = `rgb(${peach.map((c) => Math.round(c * k)).join(",")})`;
        } else ctx.fillStyle = "#000";
        ctx.fill();
        // тонкая щель между ещё не разошедшимися кусками
        if (tt < 0.12) { ctx.strokeStyle = "rgba(0,0,0,1)"; ctx.lineWidth = 0.6; ctx.stroke(); }
        ctx.restore();
      }
      if (alive && t < 3) requestAnimationFrame(frame);
      else clearFx();
    };
    requestAnimationFrame(frame);
  }

  // ---------- События ----------
  document.querySelectorAll("[data-throw]").forEach((el) => el.addEventListener("click", startThrow));
  $("#back").addEventListener("click", goBack);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") goBack(); });
  document.querySelectorAll('a[href="#"]').forEach((a) => a.addEventListener("click", (e) => e.preventDefault()));

  window.addEventListener("resize", () => { placeHits(); if (net) { sizeFx(); render(); } });
  loopV.addEventListener("loadedmetadata", placeHits);
  placeHits();
})();
