/* «Родное» — одноэкранный концепт.
   Статичный кадр → клик → рука поднимается и бросает сферу → свет сферы заливает экран →
   чёрный экран, прорастают белые трещины → чёрные осколки осыпаются вниз → финальное меню. */
(() => {
  "use strict";

  // ---------- Константы ----------
  const GRIP_T = 3.75;          // с: кадр петли, где рука держит сферу (= первый кадр throw-edit)
  const XFADE = 0.2;            // с: кроссфейд между роликами (~5 кадров)
  const RISE_RATE = 2.6;        // пиковое ускорение подъёма руки: старт с 1× → разгон → снова 1× к моменту хватки
  const DRIFT_START = 2.5;      // с в throw-edit: начало slow motion
  const DRIFT = { scale: 0.15, x: 0.06, y: -0.025 };   // уход сферы по касательной
  const SPHERE = { x: 0.6875, y: 0.33, r: 0.115 };      // зона клика по сфере (доли кадра, статичный кадр)
  const HAND = { x: 0.5, y: 0.8, w: 0.3, h: 0.42 };     // зона клика по руке
  const IMPACT = { x: 0.57, y: 0.46 };                  // точка удара, доли экрана
  const DIVE_ZOOM = 7;          // во сколько раз камера приближается к сфере при погружении
  const STAGE_INSET = 14;       // px: запас сцены под тряску (см. .stage в CSS)

  // Тайминги удара, с
  const T = {
    freeze: 0.06,   // стоп-кадр
    dive: 1.3,      // камера погружается в сферу (максимальное приближение)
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
  const snowCanvas = $("#snow");
  const bloom = $("#bloom");
  const flash = $("#flash");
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
  // Приближение в z раз вокруг точки экрана P поверх текущего transform:
  // X → P + z·(c + s·(X − c) + t − P), где c — центр <video>
  function zoomAbout(tf, z, P) {
    const cx = stage.offsetWidth / 2 - STAGE_INSET, cy = stage.offsetHeight / 2 - STAGE_INSET;
    return { s: tf.s * z, tx: z * (cx + tf.tx - P.x) + P.x - cx, ty: z * (cy + tf.ty - P.y) + P.y - cy };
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
    setState("throwing"); // текст, затемнение слева, зерно и подсветка гаснут сразу (CSS по состоянию)
    if (reduceMQ.matches) return reducedFinal();

    loadThrow();
    await Promise.all([whenReady(loopV), throwReady, seekThrow(0)]);
    if (state !== "throwing") return;
    // статичный кадр оживает: рука поднимается к сфере и берёт её (0 → 3,75 с)
    if (loopV.currentTime > GRIP_T - 0.1) loopV.currentTime = 0;
    loopV.playbackRate = 1;
    tryPlay(loopV);
    // рука трогается с места с обычной скоростью, разгоняется и к хватке снова идёт 1× —
    // без скачка в начале и без шва со стартом броска
    const ramp = setInterval(() => {
      const k = Math.min(1, Math.max(0, loopV.currentTime / GRIP_T));
      loopV.playbackRate = 1 + (RISE_RATE - 1) * Math.pow(Math.sin(Math.PI * k), 1.2);
    }, 60);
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
    // 0. камера погружается в сферу: максимальное приближение к точке удара,
    //    кадр разгорается и расплывается к пику
    const base = driftAt(99, throwDur());
    // приближение экспоненциальное (z = ZOOM^p): полёт внутрь ощущается ровным и ускоряется к концу
    const dive = { p: 0 };
    tl.to(dive, {
      p: 1, duration: T.dive, ease: "power1.in",
      onUpdate: () => {
        const q = dive.p * dive.p;
        applyDrift(zoomAbout(base, Math.pow(DIVE_ZOOM, dive.p), P));
        throwV.style.filter = `blur(${(9 * q).toFixed(2)}px) brightness(${(1 + 0.9 * q).toFixed(3)}) saturate(${(1 + 0.35 * q).toFixed(3)})`;
      },
    }, 0);
    // 1. на пике погружения свет сферы разливается из точки удара на весь экран + тряска
    const t1 = T.dive * 0.78;
    tl.fromTo(bloom, { opacity: 0, scale: 0.35 }, { opacity: 1, scale: 3.4, duration: T.bloom, ease: "power2.in" }, t1)
      .fromTo(flash, { opacity: 0 }, { opacity: 1, duration: T.bloom * 0.7, ease: "power1.in" }, t1 + T.bloom * 0.45)
      .to(stage, { keyframes: shakeKeys(12, 0.42), ease: "none" }, t1 + 0.02);
    // 2. белый → чёрный
    const tBlack = t1 + T.bloom + T.white;
    tl.to(fxs, { black: 1, duration: T.toBlack, ease: "power1.in", onUpdate: render }, tBlack)
      .set([bloom, flash], { opacity: 0 }, tBlack + T.toBlack)
      // финальная страница ложится под чёрный экран — осколки откроют её
      .add(() => {
        finalEl.hidden = false;
        gsap.set(finalEl, { autoAlpha: 1 });
        gsap.set(finalItems(), { autoAlpha: 0, y: 18 });
        startSnow();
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
      onComplete: () => { setState("final"); $("#back").focus({ preventScroll: true }); preloadScenes(); },
    });
  }

  // prefers-reduced-motion: без броска, вспышки, тряски и осколков — плавный переход к финалу
  async function reducedFinal() {
    if (!still.complete) await new Promise((r) => { still.onload = still.onerror = r; });
    applyDrift(driftAt(99, 4.25));
    setState("impact");
    finalEl.hidden = false;
    gsap.fromTo(finalEl, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8, ease: "power1.inOut" });
    gsap.set(finalItems(), { autoAlpha: 1, y: 0 });
    gsap.delayedCall(0.8, () => { setState("final"); preloadScenes(); });
  }

  // ---------- Назад: снова статичный кадр ----------
  function goBack() {
    if (state !== "final") return;
    setState("back");
    loopV.pause();
    loopV.playbackRate = 1;
    loopV.currentTime = 0;
    // под финальным экраном сразу возвращаем статичный кадр — при угасании виден сразу он
    throwV.pause();
    throwV.currentTime = 0;
    gsap.set([throwV, still], { opacity: 0 });
    throwV.style.filter = "";
    applyDrift({ s: 1, tx: 0, ty: 0 });
    clearFx();
    gsap.to(finalEl, {
      autoAlpha: 0, duration: 0.6, ease: "power1.inOut",
      onComplete: () => { finalEl.hidden = true; stopSnow(); setState("hero"); },
    });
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
    if (!net || !net.edges) return;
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
    revealFinal(0.35);
    gsap.fromTo(stage, { x: 0, y: 0 }, { keyframes: shakeKeys(5, 0.22, 6), ease: "none" });
    flyShards(n, "fall");
  }

  // Общий движок полёта осколков на #fx. Режимы:
  //  "fall"  — удар сферы: чёрные куски осыпаются вниз под гравитацией;
  //  "burst" — разбитый экран зрителя: куски кадра летят на зрителя и в стороны, вращаются в 3D, гаснут.
  const BURST_T = 0.95;         // с: полёт осколков в режиме "burst"
  function flyShards(n, mode, onDone) {
    const { W, H } = n;
    const g = (mode === "burst" ? 2400 : 3300) * Math.max(0.75, H / 900);
    const start = performance.now();
    net = n;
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
        if (mode === "burst") { if (drawBurstShard(s, tt, g)) alive++; continue; }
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
      if (mode === "burst") alive += drawSplinters(n, t, g);
      ctx.globalAlpha = 1;
      if (alive && t < 3) requestAnimationFrame(frame);
      else { clearFx(); if (onDone) onDone(); }
    };
    if (mode === "burst") frame(performance.now()); // первый кадр — сразу, без мигания
    else requestAnimationFrame(frame);
  }

  // ---------- Режим "burst": разбитый экран зрителя ----------
  // Экран раскалывается от центра на 25–40 острых кусков (на телефоне 15–18): лучи с изломами
  // и неровные «кольца». Трещины — ломаные с мелкими ответвлениями и зоной дробления в точке удара;
  // они рисуются прямо на снимке кадра, поэтому каждый кусок несёт свои трещины.
  const CRACK_INK = "rgba(36, 46, 68, .8)";      // тёмная линия трещины на белом кадре
  const GLASS_EDGE = "rgba(196, 232, 226, .95)";  // торец стекла: зеленоватый, как у настоящего
  // детерминированный шум по координатам: общий край двух соседних кусков ломается одинаково
  function hash2(x, y) {
    let h = (Math.round(x * 4) * 374761393 + Math.round(y * 4) * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  // ломаная вместо прямой — мелкие зигзаги, как у трещины в стекле
  function jag(a, b) {
    const flip = a.x > b.x || (a.x === b.x && a.y > b.y);
    const p = flip ? b : a, q = flip ? a : b;
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const n = Math.max(1, Math.round(len / 16));
    const nx = -(q.y - p.y) / len, ny = (q.x - p.x) / len;
    const amp = Math.min(6, len * 0.07);
    const pts = [p];
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const j = (hash2(p.x * 0.73 + q.x * 0.31 + i * 17.3, p.y * 0.59 + q.y * 0.43 - i * 9.1) - 0.5) * 2 * amp;
      pts.push({ x: p.x + (q.x - p.x) * t + nx * j, y: p.y + (q.y - p.y) * t + ny * j });
    }
    pts.push(q);
    return flip ? pts.reverse() : pts;
  }
  function jagPoly(verts) {
    const out = [];
    for (let i = 0; i < verts.length; i++) {
      const seg = jag(verts[i], verts[(i + 1) % verts.length]);
      for (let k = 0; k < seg.length - 1; k++) out.push(seg[k]);
    }
    return out;
  }
  const strokeLine = (g, pts) => { g.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y); };

  // слой трещин (прозрачный холст): главные трещины, ответвления, дробление в точке удара
  function buildCrackLayer(W, H, P, edges, unit) {
    const c = document.createElement("canvas");
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = "round"; g.lineJoin = "round";
    // зона дробления: тёмное пятно, частые короткие трещины и два мелких кольца
    const rc = 38 * unit;
    const gr = g.createRadialGradient(P.x, P.y, 0, P.x, P.y, rc * 1.4);
    gr.addColorStop(0, "rgba(30, 38, 58, .55)"); gr.addColorStop(0.35, "rgba(60, 70, 92, .22)"); gr.addColorStop(1, "rgba(60, 70, 92, 0)");
    g.fillStyle = gr; g.fillRect(P.x - rc * 1.5, P.y - rc * 1.5, rc * 3, rc * 3);
    const sec = [];
    for (let i = 0; i < 26; i++) {
      const a = rnd(0, Math.PI * 2), r0 = rnd(0, rc * 0.3), r1 = rnd(rc * 0.35, rc * 1.15);
      sec.push(jag({ x: P.x + Math.cos(a) * r0, y: P.y + Math.sin(a) * r0 }, { x: P.x + Math.cos(a + rnd(-0.2, 0.2)) * r1, y: P.y + Math.sin(a + rnd(-0.2, 0.2)) * r1 }));
    }
    for (const rr of [rc * 0.45, rc * 0.85]) {
      const k = 9, a0 = rnd(0, 6.28);
      const ring = Array.from({ length: k }, (_, i) => ({ x: P.x + Math.cos(a0 + (i / k) * 6.283) * rr * rnd(0.85, 1.15), y: P.y + Math.sin(a0 + (i / k) * 6.283) * rr * rnd(0.85, 1.15) }));
      for (let i = 0; i < k; i++) if (Math.random() < 0.75) sec.push(jag(ring[i], ring[(i + 1) % k]));
    }
    // ответвления от главных трещин: короткие, тонкие, кусков не делят
    for (const pts of edges) {
      if (Math.random() < 0.45) continue;
      const i = 1 + Math.floor(Math.random() * Math.max(1, pts.length - 2));
      const o = pts[Math.min(i, pts.length - 1)], q = pts[Math.max(0, i - 1)];
      const dir = Math.atan2(o.y - q.y, o.x - q.x) + (Math.random() < 0.5 ? -1 : 1) * rnd(0.45, 1.1);
      const len = rnd(14, 60) * unit;
      sec.push(jag(o, { x: o.x + Math.cos(dir) * len, y: o.y + Math.sin(dir) * len }));
    }
    // светлая кромка (свет на сколе) + тёмная линия; главные толще ответвлений
    for (const [list, wl, wd, al] of [[edges, 2.6, 1.25, 0.95], [sec, 1.6, 0.7, 0.6]]) {
      g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = wl;
      g.beginPath(); for (const pts of list) { g.save(); strokeLine(g, pts.map((p) => ({ x: p.x + 0.8, y: p.y + 0.8 }))); g.restore(); } g.stroke();
      g.strokeStyle = CRACK_INK; g.lineWidth = wd; g.globalAlpha = al;
      g.beginPath(); for (const pts of list) strokeLine(g, pts); g.stroke();
      g.globalAlpha = 1;
    }
    return c;
  }

  function buildShatter(W, H, P, shot) {
    const narrow = W < 760 || W / H < 0.8;
    const unit = Math.max(0.6, Math.min(W, H) / 900);
    const far = Math.hypot(Math.max(P.x, W - P.x), Math.max(P.y, H - P.y));
    const rays = narrow ? 5 + Math.round(Math.random()) : 8 + Math.floor(Math.random() * 3); // 5–6 / 8–10
    const radii = (narrow ? [0.2, 0.5] : [0.13, 0.32, 0.58]).map((k) => k * far * rnd(0.85, 1.15));
    radii.push(far * 1.7);                                    // внешнее кольцо — за краями экрана
    const base = rnd(0, Math.PI * 2);
    const ang = Array.from({ length: rays }, (_, i) => base + (i / rays) * Math.PI * 2 + rnd(-0.3, 0.3) * (Math.PI * 2 / rays));
    // точка луча i на кольце j: радиус и угол с разбросом — лучи ломаются, кольца неровные
    const pt = ang.map((a) => radii.map((r, j) => {
      const aa = a + (j < radii.length - 1 ? rnd(-0.11, 0.11) : 0);
      const rr = r * (j < radii.length - 1 ? rnd(0.82, 1.18) : 1);
      return { x: P.x + Math.cos(aa) * rr, y: P.y + Math.sin(aa) * rr };
    }));
    const verts = [];
    for (let i = 0; i < rays; i++) {
      const A = pt[i], B = pt[(i + 1) % rays];
      verts.push([P, A[0], B[0]]);                            // острые треугольники у центра
      for (let j = 0; j < radii.length - 1; j++) verts.push([A[j], A[j + 1], B[j + 1], B[j]]);
    }
    // главные трещины = края кусков (каждый край один раз), ломаные
    const seen = new Set(), edges = [];
    for (const v of verts) for (let i = 0; i < v.length; i++) {
      const a = v[i], b = v[(i + 1) % v.length];
      const k = [a, b].map((p) => Math.round(p.x) + ":" + Math.round(p.y)).sort().join("|");
      if (!seen.has(k)) { seen.add(k); edges.push(jag(a, b)); }
    }
    // снимок кадра + трещины на нём: куски несут свои трещины
    const crack = buildCrackLayer(W, H, P, edges, unit);
    const glassShot = document.createElement("canvas");
    glassShot.width = crack.width; glassShot.height = crack.height;
    const gs = glassShot.getContext("2d");
    gs.drawImage(shot, 0, 0, glassShot.width, glassShot.height);
    gs.drawImage(crack, 0, 0);

    const shards = [];
    for (const v of verts) {
      // ломаный контур, обрезанный по экрану: за краями рисовать нечего
      const poly = clip(clip(clip(clip(jagPoly(v), -1, 0, 0), 1, 0, W), 0, -1, 0), 0, 1, H);
      if (poly.length < 3) continue;
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (const p of poly) { minx = Math.min(minx, p.x); miny = Math.min(miny, p.y); maxx = Math.max(maxx, p.x); maxy = Math.max(maxy, p.y); }
      const bw = maxx - minx, bh = maxy - miny;
      if (bw < 2 || bh < 2) continue;
      // кусок кадра рендерим один раз в свой маленький холст: изображение + торец стекла
      const img = document.createElement("canvas");
      img.width = Math.ceil(bw * dpr) + 4; img.height = Math.ceil(bh * dpr) + 4;
      const g = img.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, (-minx + 2 / dpr) * dpr, (-miny + 2 / dpr) * dpr);
      g.beginPath();
      poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.save(); g.clip();
      g.drawImage(glassShot, 0, 0, W, H);
      g.lineJoin = "round";
      g.strokeStyle = GLASS_EDGE; g.lineWidth = 4.5; g.stroke();                       // толщина стекла на торце
      g.strokeStyle = "rgba(255, 255, 255, .9)"; g.lineWidth = 1.6; g.stroke();         // блик на кромке
      g.restore();
      g.strokeStyle = CRACK_INK; g.lineWidth = 0.9; g.stroke();                          // сама линия скола
      const cx = poly.reduce((a, p) => a + p.x, 0) / poly.length;
      const cy = poly.reduce((a, p) => a + p.y, 0) / poly.length;
      const dist = Math.hypot(cx - P.x, cy - P.y);
      const dir = Math.atan2(cy - P.y, cx - P.x) + rnd(-0.25, 0.25);
      // отражение и блик — градиенты создаются один раз; в кадре меняется только их прозрачность
      const refl = rnd(0, Math.PI * 2), L = Math.max(bw, bh) * 0.7;
      const ux = Math.cos(refl) * L, uy = Math.sin(refl) * L;
      const dark = ctx.createLinearGradient(-ux, -uy, ux, uy);
      dark.addColorStop(0, "rgba(22, 30, 48, .78)");
      dark.addColorStop(0.55, "rgba(70, 86, 112, .36)");
      dark.addColorStop(1, "rgba(150, 170, 196, .12)");
      const shineG = ctx.createLinearGradient(-uy, ux, uy, -ux);
      shineG.addColorStop(0.35, "rgba(255,255,255,0)");
      shineG.addColorStop(0.5, "rgba(255,255,255,.7)");
      shineG.addColorStop(0.65, "rgba(255,255,255,0)");
      const rel = poly.map((p) => ({ x: p.x - cx, y: p.y - cy }));
      const path = new Path2D();
      rel.forEach((q, i) => (i ? path.lineTo(q.x, q.y) : path.moveTo(q.x, q.y)));
      path.closePath();
      shards.push({
        img, ox: minx - cx - 2 / dpr, oy: miny - cy - 2 / dpr, iw: img.width / dpr, ih: img.height / dpr,
        rel, path, dark, shineG,
        cx, cy, rad: Math.max(bw, bh), bw, bh,
        dx: Math.cos(dir), dy: Math.sin(dir),
        v: rnd(260, 620) * (0.45 + dist / far),               // в стороны: дальние от центра быстрее
        vz: rnd(0.8, 1.8),                                    // на зрителя: рост масштаба
        wz: rnd(-4, 4), wx: rnd(-7, 7), wy: rnd(-7, 7),       // вращение в 3D
        refl,                                                 // направление отражения на грани
        delay: (dist / far) * 0.05 + rnd(0, 0.03),
      });
    }
    // стеклянная крошка: мелкие осколки из зоны удара, разлетаются быстрее крупных и поблёскивают
    const splinters = Array.from({ length: narrow ? 40 : 70 }, () => {
      const a = rnd(0, Math.PI * 2), r0 = rnd(0, 46 * unit), sz = rnd(1.5, 5.5) * Math.max(0.8, unit);
      return {
        x: P.x + Math.cos(a) * r0, y: P.y + Math.sin(a) * r0,
        dx: Math.cos(a + rnd(-0.4, 0.4)), dy: Math.sin(a + rnd(-0.4, 0.4)),
        v: rnd(500, 1500) * Math.max(0.7, unit), vz: rnd(0.5, 2.5),
        tri: [{ x: rnd(-1, 1) * sz, y: -sz }, { x: sz, y: rnd(-0.5, 1) * sz }, { x: -sz * rnd(0.4, 1), y: sz * rnd(0.3, 1) }],
        w: rnd(-14, 14), tw: rnd(10, 26), life: rnd(0.45, 0.85), dark: Math.random() < 0.3,
      };
    });
    return { W, H, P, shards, splinters, crack, shot, far, mode: "burst" };
  }

  // один осколок в полёте; false — улетел/погас
  function drawBurstShard(s, tt, g) {
    const p = tt / BURST_T;
    if (p >= 1) return false;
    const sc = 1 + s.vz * (tt * 0.8 + tt * tt * 1.3);          // растёт: летит на зрителя (до ~4×)
    const spread = s.v * tt * (0.55 + 0.45 * sc);
    const x = s.cx + s.dx * spread;
    const y = s.cy + s.dy * spread + 0.5 * g * tt * tt;
    const ax = s.wx * tt, ay = s.wy * tt;
    const kx = Math.cos(ay), ky = Math.cos(ax);                // 3D-поворот вокруг осей X и Y
    const a = p < 0.5 ? 1 : 1 - Math.pow((p - 0.5) / 0.5, 1.6);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.rotate(s.wz * tt);
    ctx.scale(sc * (Math.abs(kx) < 0.04 ? 0.04 : kx), sc * (Math.abs(ky) < 0.04 ? 0.04 : ky));
    ctx.drawImage(s.img, s.ox, s.oy, s.iw, s.ih);
    // грань, повёрнутая от экрана, отражает тёмное окружение (градиент), а под определённым углом
    // ловит короткий блик — сила обоих зависит от поворота
    const tilt = 1 - Math.abs(kx * ky);
    const shine = Math.pow(Math.abs(Math.sin(ax * 0.9 + ay * 0.7 + s.refl)), 6);
    if (a * tilt > 0.05) { ctx.globalAlpha = a * Math.min(1, tilt); ctx.fillStyle = s.dark; ctx.fill(s.path); }
    if (a * shine > 0.05) { ctx.globalAlpha = a * shine; ctx.fillStyle = s.shineG; ctx.fill(s.path); }
    ctx.restore();
    return true;
  }

  // крошка: маленькие треугольники, быстро летят на зрителя и мерцают
  function drawSplinters(n, t, g) {
    let alive = 0;
    for (const s of n.splinters) {
      if (t >= s.life) continue;
      alive++;
      const p = t / s.life;
      const sc = 1 + s.vz * t * 2;
      const x = s.x + s.dx * s.v * t, y = s.y + s.dy * s.v * t + 0.5 * g * t * t;
      // матрица задаётся сразу (без save/restore на каждую крупинку): поворот, масштаб, «кувырок»
      const r = s.w * t, c = Math.cos(r), sn = Math.sin(r), sy = sc * Math.cos(s.w * t * 0.7);
      ctx.setTransform(dpr * c * sc, dpr * sn * sc, -dpr * sn * sy, dpr * c * sy, dpr * x, dpr * y);
      ctx.globalAlpha = (1 - p * p) * (0.55 + 0.45 * Math.abs(Math.sin(s.tw * t)));
      ctx.fillStyle = s.dark ? "rgba(96, 110, 134, .95)" : "rgba(236, 242, 248, .95)";
      ctx.beginPath();
      ctx.moveTo(s.tri[0].x, s.tri[0].y); ctx.lineTo(s.tri[1].x, s.tri[1].y); ctx.lineTo(s.tri[2].x, s.tri[2].y);
      ctx.fill();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    return alive;
  }

  // трещины мгновенно расходятся от центра по всему экрану (p: 0 → 1 за ~0,15 с)
  function drawBurstCracks(n, p) {
    const { W, H, P, far } = n;
    const r = Math.max(1, far * 1.05 * p);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, fx.width, fx.height);
    ctx.drawImage(n.shot, 0, 0, fx.width, fx.height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(P.x * dpr, P.y * dpr, r * dpr, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(n.crack, 0, 0, fx.width, fx.height);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // подготовка заранее (тяжёлая часть: трещины и куски) — пока на экране ещё держится тот же кадр
  function prepareShatter(shot) {
    sizeFx();
    const W = fx.clientWidth, H = fx.clientHeight;
    return buildShatter(W, H, { x: W / 2, y: H / 2 }, shot);
  }
  // запуск: трещины (0,15 с) → осколки и крошка летят (≈0,95 с)
  function shatterScreen(prepared, onDone) {
    const n = prepared;
    net = n;
    const k = { p: 0 };
    drawBurstCracks(n, 0);
    gsap.to(k, {
      p: 1, duration: 0.15, ease: "power2.out",
      onUpdate: () => { if (net === n) drawBurstCracks(n, k.p); },
      onComplete: () => { if (net === n) flyShards(n, "burst", onDone); },
    });
    return n;
  }

  // ---------- Декор: мелкие сферы и огоньки в пустых местах ----------
  // Точки раскладываются выборкой Пуассона (равномерно, без сетки и без скоплений)
  // в свободных зонах: в обход текста, кнопок, главной сферы и руки.
  function rectOf(el, pad) {
    const r = el.getBoundingClientRect();
    return r.width ? { x0: r.left - pad, y0: r.top - pad, x1: r.right + pad, y1: r.bottom + pad } : null;
  }
  function poisson(W, H, minD, blocked, tries = 30) {
    const cell = minD / Math.SQRT2;
    const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    const grid = new Array(gw * gh).fill(null);
    const pts = [], active = [];
    const fits = (p) => {
      if (p.x < 22 || p.y < 22 || p.x > W - 22 || p.y > H - 22 || blocked(p)) return false;
      const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell);
      for (let y = Math.max(0, gy - 2); y <= Math.min(gh - 1, gy + 2); y++)
        for (let x = Math.max(0, gx - 2); x <= Math.min(gw - 1, gx + 2); x++) {
          const q = grid[y * gw + x];
          if (q && Math.hypot(q.x - p.x, q.y - p.y) < minD) return false;
        }
      return true;
    };
    const add = (p) => { pts.push(p); active.push(p); grid[Math.floor(p.y / cell) * gw + Math.floor(p.x / cell)] = p; };
    for (let i = 0; i < 200 && !pts.length; i++) { const p = { x: rnd(0, W), y: rnd(0, H) }; if (fits(p)) add(p); }
    while (active.length) {
      const i = Math.floor(Math.random() * active.length), a = active[i];
      let ok = false;
      for (let k = 0; k < tries; k++) {
        const ang = rnd(0, Math.PI * 2), d = rnd(minD, minD * 2);
        const p = { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d };
        if (fits(p)) { add(p); ok = true; break; }
      }
      if (!ok) active.splice(i, 1);
      // дыры, до которых не дотянулась волна (зоны разделены текстом) — засеваем заново
      if (!active.length) {
        for (let n = 0; n < 400; n++) { const p = { x: rnd(0, W), y: rnd(0, H) }; if (fits(p)) { add(p); break; } }
      }
    }
    return pts;
  }
  function buildDecor(layer, blockers) {
    const W = window.innerWidth, H = window.innerHeight;
    const narrow = W < 760;
    const minD = narrow ? 58 : Math.max(70, Math.min(120, Math.sqrt((W * H) / 150)));
    const rects = blockers.rects.filter(Boolean), circles = blockers.circles || [];
    const blocked = (p) =>
      rects.some((r) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1) ||
      circles.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < c.r);
    // два прохода: сначала равномерно расставляем сферы, затем огоньки в промежутках между ними
    const orbs = poisson(W, H, minD * 1.4, blocked).map((p) => ({ ...p, orb: true }));
    const sparks = poisson(W, H, minD * 0.85, (p) => blocked(p) || orbs.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < minD * 0.6));
    const pts = [...orbs, ...sparks];
    layer.innerHTML = pts.map((p) => {
      const orb = !!p.orb;
      // размер: больше маленьких, редкие крупнее; глубина — крупные ярче
      const s = orb ? Math.round(5 + Math.pow(Math.random(), 2.2) * (narrow ? 16 : 24)) : Math.round(rnd(3, 7));
      const o = orb ? Math.min(0.95, 0.45 + s / 40) : rnd(0.45, 0.9);
      const blur = orb && s < 9 ? "filter:blur(.6px);" : "";
      return `<span class="decor__item ${orb ? "decor__orb" : "decor__spark"}" style="left:${(p.x - s / 2).toFixed(1)}px;top:${(p.y - s / 2).toFixed(1)}px;` +
        `width:${s}px;height:${s}px;--s:${s}px;opacity:${o.toFixed(2)};--o:${o.toFixed(2)};${blur}` +
        `--dur:${rnd(orb ? 8 : 3.5, orb ? 14 : 7).toFixed(1)}s;--delay:${(-rnd(0, 10)).toFixed(1)}s;` +
        `--dx:${rnd(-5, 5).toFixed(1)}px;--dy:${rnd(-11, -4).toFixed(1)}px"></span>`;
    }).join("");
  }
  function layoutDecor() {
    const r = contentRect(loopV);
    const sx = r.x + SPHERE.x * r.w, sy = r.y + SPHERE.y * r.h, sr = SPHERE.r * r.w;
    const hw = HAND.w * r.w, hh = HAND.h * r.h, hx = r.x + HAND.x * r.w, hy = r.y + HAND.y * r.h;
    buildDecor($("#decorHero"), {
      rects: [rectOf($(".nav__logo"), 18), rectOf($(".nav__links"), 18), rectOf($(".nav .btn"), 18),
        rectOf($(".hero__title"), 26), rectOf($(".hero__sub"), 22), rectOf($(".hero__actions"), 22),
        // рука и предплечье: от ладони вниз к краю кадра
        { x0: hx - hw * 0.62, y0: hy - hh * 0.78, x1: hx + hw * 0.8, y1: window.innerHeight + 10 },
        { x0: hx - hw * 1.15, y0: hy + hh * 0.05, x1: hx + hw * 0.2, y1: window.innerHeight + 10 }],
      circles: [{ x: sx, y: sy, r: sr * 1.75 }],
    });
  }

  // ---------- Снегопад на финальном экране ----------
  // Мягкие хлопья трёх планов: дальние мелкие и медленные, ближние крупнее, размытые и быстрее.
  const sctx = snowCanvas.getContext("2d");
  let flakes = [], snowRaf = 0, snowLast = 0, sdpr = 1;
  const flakeSprite = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.35, "rgba(250,248,255,.75)");
    gr.addColorStop(1, "rgba(240,244,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  })();
  function sizeSnow() {
    sdpr = Math.min(window.devicePixelRatio || 1, 2);
    snowCanvas.width = Math.round(snowCanvas.clientWidth * sdpr);
    snowCanvas.height = Math.round(snowCanvas.clientHeight * sdpr);
  }
  function makeFlake(W, H, anywhere) {
    const z = Math.random();                 // 0 — далеко, 1 — близко
    const r = 1 + z * z * 5.5;               // радиус свечения, px
    return {
      x: rnd(-20, W + 20), y: anywhere ? rnd(-20, H) : rnd(-60, -10),
      r, z,
      vy: 18 + z * 46 + rnd(-4, 4),          // px/с
      sway: rnd(8, 26) * (0.4 + z), ph: rnd(0, Math.PI * 2), fq: rnd(0.25, 0.7),
      a: 0.35 + z * 0.5,
    };
  }
  function startSnow() {
    if (reduceMQ.matches) return;
    sizeSnow();
    const W = snowCanvas.clientWidth, H = snowCanvas.clientHeight;
    const n = Math.round(Math.min(260, (W * H) / 7000));
    flakes = Array.from({ length: n }, () => makeFlake(W, H, true));
    cancelAnimationFrame(snowRaf);
    snowLast = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - snowLast) / 1000);
      snowLast = now;
      const W2 = snowCanvas.clientWidth, H2 = snowCanvas.clientHeight;
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
      sctx.setTransform(sdpr, 0, 0, sdpr, 0, 0);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.vy * dt;
        f.ph += f.fq * dt * Math.PI * 2 * 0.25;
        const x = f.x + Math.sin(f.ph) * f.sway;
        if (f.y - f.r * 2 > H2) { flakes[i] = makeFlake(W2, H2, false); continue; }
        sctx.globalAlpha = f.a;
        const d = f.r * 2;
        sctx.drawImage(flakeSprite, x - d, f.y - d, d * 2, d * 2);
      }
      sctx.globalAlpha = 1;
      snowRaf = requestAnimationFrame(step);
    };
    snowRaf = requestAnimationFrame(step);
  }
  function stopSnow() {
    cancelAnimationFrame(snowRaf);
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
  }

  // ---------- Звук сцен (Web Audio) ----------
  // Видео сцен звучат через Web Audio: у каждого свой GainNode → общий master (вкл/выкл).
  // Так громкость плавно уходит и входит везде, включая iOS, где el.volume из кода не меняется.
  // Остальные видео сайта остаются muted и в граф не попадают.
  const SOUND_KEY = "rodnoe:sound";
  const GLASS_SOUND_URL = null;   // звук стекла: положите файл в assets/ и впишите путь, напр. "assets/glass.mp3"
  const GLASS_SYNTH = true;       // пока файла нет — короткий синтезированный звон (false — тишина)
  const sound = (() => {
    let on = true;
    try { on = localStorage.getItem(SOUND_KEY) !== "off"; } catch (e) { /* хранилище недоступно */ }
    let ac = null, master = null, noiseBuf = null, glassBuf = null, glassBytes = null;
    const gains = new Map();      // <video> → GainNode (MediaElementSource — один раз на элемент)
    const fallback = new Set();   // видео без Web Audio: громкость через el.volume / el.muted

    function unlock() {           // вызывать в обработчике клика
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ac = new AC();
        master = ac.createGain();
        master.gain.value = on ? 1 : 0;
        master.connect(ac.destination);
      }
      if (ac.state === "suspended") ac.resume().catch(() => {});
      if (glassBytes && !glassBuf) {
        const bytes = glassBytes; glassBytes = null;
        ac.decodeAudioData(bytes, (b) => (glassBuf = b), () => {});
      }
      return ac;
    }
    function ramp(param, to, dur) {
      const t = ac.currentTime;
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
      param.linearRampToValueAtTime(to, t + Math.max(0.02, dur));
    }
    const sameOrigin = (el) => {
      try { return new URL(el.currentSrc || el.src, location.href).origin === location.origin; } catch (e) { return false; }
    };
    function mediaVolume(el, to, dur = 0) {
      if (ac && !gains.has(el) && !fallback.has(el)) {
        if (sameOrigin(el)) {
          try {
            const src = ac.createMediaElementSource(el);
            const g = ac.createGain();
            g.gain.value = 0;
            src.connect(g);
            g.connect(master);
            gains.set(el, g);
          } catch (e) { fallback.add(el); }
        } else fallback.add(el);
      }
      const g = gains.get(el);
      if (g) { el.muted = false; ramp(g.gain, to, dur); return; }
      fallback.add(el);
      el.muted = !on;
      gsap.to(el, { volume: to, duration: dur, overwrite: true });
    }
    function getNoiseBuf() {
      if (!noiseBuf) {
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return noiseBuf;
    }
    // белый шум «телевизора»: fade(to, dur) и stop(dur); узлы отключаются после остановки
    function noise(level, dur) {
      if (!ac) return { fade() {}, stop() {} };
      const src = ac.createBufferSource();
      src.buffer = getNoiseBuf();
      src.loop = true;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 9500;
      const g = ac.createGain();
      g.gain.value = 0;
      src.connect(lp); lp.connect(g); g.connect(master);
      src.start();
      ramp(g.gain, level, dur);
      let stopped = false;
      src.onended = () => { src.disconnect(); lp.disconnect(); g.disconnect(); };
      return {
        // smooth = true: затухание по экспоненте (на слух равномерное), а не по прямой
        fade(to, d, smooth) {
          if (stopped) return;
          if (!smooth) return ramp(g.gain, to, d);
          const t = ac.currentTime;
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(g.gain.value, t);
          g.gain.setTargetAtTime(to, t, d / 4.5);
        },
        stop(d = 0.05) {
          if (stopped) return;
          stopped = true;
          ramp(g.gain, 0, d);
          src.stop(ac.currentTime + d + 0.03);
        },
      };
    }
    function oneShot(node, startAt, stopAt) {
      node.start(startAt);
      node.stop(stopAt);
      node.onended = () => node.disconnect();
    }
    function glass() {
      if (!ac) return;
      const t = ac.currentTime;
      if (glassBuf) {
        const b = ac.createBufferSource();
        b.buffer = glassBuf;
        b.connect(master);
        oneShot(b, t, t + glassBuf.duration + 0.05);
        return;
      }
      if (!GLASS_SYNTH) return;
      // синтез: хлёсткий удар высокого шума + несколько звенящих осколков с быстрым затуханием
      const n = ac.createBufferSource();
      n.buffer = getNoiseBuf();
      const hp = ac.createBiquadFilter();
      hp.type = "highpass"; hp.frequency.value = 2200;
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.7, t + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      n.connect(hp); hp.connect(ng); ng.connect(master);
      n.onended = () => { n.disconnect(); hp.disconnect(); ng.disconnect(); };
      n.start(t, rnd(0, 1.5)); n.stop(t + 0.36);
      for (let i = 0; i < 9; i++) {
        const o = ac.createOscillator();
        const og = ac.createGain();
        const t0 = t + rnd(0, 0.32), len = rnd(0.12, 0.45);
        o.type = "sine";
        o.frequency.value = rnd(2600, 7800);
        og.gain.setValueAtTime(0.0001, t0);
        og.gain.exponentialRampToValueAtTime(rnd(0.03, 0.09), t0 + 0.003);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
        o.connect(og); og.connect(master);
        o.onended = () => { o.disconnect(); og.disconnect(); };
        o.start(t0); o.stop(t0 + len + 0.02);
      }
    }
    function preloadGlass() {
      if (!GLASS_SOUND_URL || glassBytes || glassBuf) return;
      fetch(GLASS_SOUND_URL).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => {
        if (!b) return;
        if (ac) ac.decodeAudioData(b, (buf) => (glassBuf = buf), () => {});
        else glassBytes = b;        // декодируем при первом клике (AudioContext создаётся по жесту)
      }).catch(() => {});
    }
    function setOn(v) {
      on = v;
      try { localStorage.setItem(SOUND_KEY, v ? "on" : "off"); } catch (e) { /* не страшно */ }
      if (ac) ramp(master.gain, v ? 1 : 0, 0.25);
      fallback.forEach((el) => (el.muted = !v));
    }
    return { get on() { return on; }, unlock, mediaVolume, noise, glass, preloadGlass, setOn };
  })();

  // ---------- Белый шум (аналоговый «снег») на canvas ----------
  // Монохромные зёрна ~2 css-px, горизонтальные полосы яркости ползут вниз (вертикальная прокрутка),
  // обновление 30 раз/с. density: 1 — сплошной шум, 0 — пиксели исчезли (за ним проявляется кадр).
  const noiseCanvas = $("#noise");
  const nctx = noiseCanvas.getContext("2d");
  const tv = { density: 1, raf: 0, img: null, u32: null, w: 0, h: 0, seed: 0x9e3779b9, t0: 0, last: 0 };
  function drawTv(t) {
    const { w, h, u32 } = tv;
    let x32 = tv.seed;
    const dens = tv.density * 255;
    const band = (((t * 0.34) % 1.35) - 0.2) * h;            // светлая полоса сверху вниз
    const dark = (((t * 0.34 + 0.55) % 1.35) - 0.2) * h;     // и тёмная следом
    for (let y = 0; y < h; y++) {
      const yy = y / h;
      let m = 0.8 + 0.12 * Math.sin((yy * 4 + t * 0.9) * 6.2832) + 0.05 * Math.sin((yy * 31 - t * 3) * 6.2832);
      const b1 = (y - band) / (h * 0.055), b2 = (y - dark) / (h * 0.035);
      m += 0.32 * Math.exp(-b1 * b1) - 0.28 * Math.exp(-b2 * b2);
      const row = y * w;
      for (let x = 0; x < w; x++) {
        x32 ^= x32 << 13; x32 ^= x32 >>> 17; x32 ^= x32 << 5;
        let v = ((x32 >>> 24) * m) | 0;
        if (v > 255) v = 255; else if (v < 0) v = 0;
        const a = ((x32 >>> 8) & 255) < dens ? 0xff000000 : 0;
        u32[row + x] = (a | (v << 16) | (v << 8) | v) >>> 0;
      }
    }
    tv.seed = x32;
    nctx.putImageData(tv.img, 0, 0);
  }
  function startTvNoise() {
    stopTvNoise();
    const W = noiseCanvas.clientWidth || window.innerWidth, H = noiseCanvas.clientHeight || window.innerHeight;
    tv.w = Math.max(120, Math.min(720, Math.round(W / 2)));
    tv.h = Math.max(120, Math.round(tv.w * H / W));
    noiseCanvas.width = tv.w;
    noiseCanvas.height = tv.h;
    tv.img = nctx.createImageData(tv.w, tv.h);
    tv.u32 = new Uint32Array(tv.img.data.buffer);
    tv.density = 1;
    tv.t0 = tv.last = performance.now();
    drawTv(0);                                            // первый кадр сразу — без пустого кадра
    const step = (now) => {
      tv.raf = requestAnimationFrame(step);
      if (now - tv.last < 1000 / 30 - 2) return;
      tv.last = now;
      drawTv((now - tv.t0) / 1000);
    };
    tv.raf = requestAnimationFrame(step);
  }
  function stopTvNoise() {
    cancelAnimationFrame(tv.raf);
    tv.raf = 0;
    tv.img = tv.u32 = null;                               // буфер кадра отпускаем
    nctx.clearRect(0, 0, noiseCanvas.width, noiseCanvas.height);
  }

  // ---------- Сцены пунктов финального меню ----------
  // Шаблон сцены: { preload(), start(), fadeOut(dur), reset() }.
  //  preload — когда показано финальное меню (ролики начинают грузиться заранее);
  //  start   — вызывается прямо в обработчике клика (звук и автозапуск разрешены жестом);
  //  в конце сцена ставит setState("scene-ready") — появляется «← Назад»;
  //  fadeOut — плавно гасит звук при выходе; reset — всё останавливает и сбрасывает к началу.
  // Новая сцена: scenes.gift = { ... } — пункт меню с data-scene="gift" подхватит её сам.
  const sceneEl = $("#scene");
  const sceneStage = $("#sceneStage");
  const sceneBack = $("#sceneBack");
  const soundBtn = $("#soundToggle");
  const scenes = {};
  let activeScene = null, sceneOpener = null;
  const canWebmAV = throwV.canPlayType('video/webm; codecs="vp9, opus"') === "probably";
  const sceneSrc = (name) => `assets/${name}.${canWebmAV ? "webm" : "mp4"}`;
  function sceneVideo(cls, name, loop) {
    const v = document.createElement("video");
    v.className = "scene__video " + cls;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.setAttribute("aria-hidden", "true");
    v.preload = "auto";
    v.loop = !!loop;
    v.src = sceneSrc(name);
    sceneStage.insertBefore(v, noiseCanvas);          // все видео под шумом
    v.load();
    return v;
  }
  function preloadScenes() {
    for (const k in scenes) scenes[k].preload();
    sound.preloadGlass();
  }
  function hideFinalContent() {
    gsap.to(finalItems(), { autoAlpha: 0, duration: 0.3, ease: "power1.out", overwrite: true });
    gsap.to(snowCanvas, { opacity: 0, duration: 0.3, ease: "power1.out", overwrite: true, onComplete: stopSnow });
  }
  function showFinalContent() {
    startSnow();
    gsap.fromTo(snowCanvas, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power1.out", overwrite: true });
    gsap.to(finalItems(), { autoAlpha: 1, y: 0, duration: 0.5, delay: 0.15, ease: "power2.out", stagger: 0.04, overwrite: true });
  }
  function openScene(btn) {
    const name = btn.dataset.scene;
    const sc = scenes[name];
    if (!sc || state !== "final") return;            // нет сцены или сцена уже идёт — игнор
    activeScene = name;
    sceneOpener = btn;
    body.dataset.scene = name;
    setState("scene");
    sound.unlock();
    updateSoundBtn();
    sceneEl.hidden = false;
    gsap.set(sceneEl, { autoAlpha: 1 });
    // слой главного экрана полностью закрыт непрозрачным финалом — на время сцены не рисуем его
    // (иначе браузер каждый кадр пересчитывает фильтр погружения на скрытом ролике броска)
    stage.style.visibility = "hidden";
    hideFinalContent();
    sc.start();
  }
  function closeScene() {
    if (state !== "scene-ready") return;
    const sc = scenes[activeScene];
    setState("scene-out");
    sc.fadeOut(0.5);
    showFinalContent();
    gsap.to(sceneEl, {
      autoAlpha: 0, duration: 0.6, ease: "power1.inOut",
      onComplete: () => {
        sc.reset();
        sceneEl.hidden = true;
        stage.style.visibility = "";
        delete body.dataset.scene;
        activeScene = null;
        setState("final");
        if (sceneOpener) sceneOpener.focus({ preventScroll: true });
      },
    });
  }
  function updateSoundBtn() {
    soundBtn.setAttribute("aria-pressed", String(sound.on));
    soundBtn.setAttribute("aria-label", sound.on ? "Выключить звук" : "Включить звук");
  }

  // ---- «Создать сферу»: НЛО стреляет в камеру → экран зрителя разбивается → белый шум → город ----
  const NOISE_HOLD = 2.0;   // с: сколько держится белый шум от удара
  const NOISE_FADE = 2.2;   // с: шум постепенно редеет, бледнеет и проявляет город
  const UFO_X = 0.37;       // где по ширине кадра НЛО и его ствол (доля кадра)
  scenes.create = (() => {
    let ufoV = null, cityV = null, run = 0, tl = null, tvSound = null, cityLive = false, prepared = null;
    const WHITE_FROM = 6.0;   // с: с этого момента кадр ролика ровный белый до конца (0,7 с)
    function preload() {
      if (ufoV) return;
      cityV = sceneVideo("scene__video--city", "city-loop", true);
      ufoV = sceneVideo("scene__video--ufo", "ufo-attack", false);
      ufoV.addEventListener("ended", onUfoEnd);
      ufoV.addEventListener("timeupdate", onUfoTime);
    }
    function start() {
      preload();
      const my = ++run;
      cityLive = false;
      prepared = null;
      [ufoV, cityV].forEach((v) => { gsap.killTweensOf(v); gsap.set(v, { opacity: 0 }); v.style.objectPosition = ""; v.currentTime = 0; });
      gsap.set(noiseCanvas, { opacity: 0 });
      sound.mediaVolume(ufoV, 1);
      sound.mediaVolume(cityV, 0);
      if (reduceMQ.matches) {
        // без осколков и тряски: мягкий переход сразу к городу
        cityLive = true;
        tryPlay(cityV);
        sound.mediaVolume(cityV, 1, 1.2);
        tl = gsap.timeline()
          .to(cityV, { opacity: 1, duration: 1, ease: "power1.inOut" }, 0.2)
          .add(() => { if (run === my) setState("scene-ready"); }, 1.2);
        return;
      }
      // город «разблокируем» жестом: play → pause (без звука и невидимо), позже он стартует под шумом
      const pc = cityV.play();
      if (pc && pc.then) pc.then(() => { if (!cityLive) cityV.pause(); }).catch(() => {});
      tryPlay(ufoV);
      // НЛО проявляется поверх финального экрана: тот же кадр и то же кадрирование, меню в это время гаснет
      tl = gsap.timeline().to(ufoV, { opacity: 1, duration: 0.35, ease: "power1.inOut" }, 0.12);
      // узкий экран: в кадре только окно — к прилёту НЛО камера плавно панорамирует на него
      const pan = panTarget(ufoV);
      if (pan) tl.to(ufoV, { objectPosition: pan, duration: 1.9, ease: "power2.inOut" }, 1.0);
    }
    // фокус, при котором НЛО (UFO_X) в кадре; null — если он и так виден
    function panTarget(v) {
      const W = window.innerWidth, H = window.innerHeight;
      const vis = Math.min(1, (W / H) / ((v.videoWidth || 1344) / (v.videoHeight || 768)));   // видимая доля ширины кадра
      if (vis > 0.97) return null;
      const [fx0, fy0] = focusOf(v);
      const left = fx0 * (1 - vis), right = left + vis;
      if (UFO_X - 0.09 > left && UFO_X + 0.09 < right) return null;
      const f = Math.min(1, Math.max(0, (UFO_X - vis / 2) / (1 - vis)));
      return `${(f * 100).toFixed(1)}% ${(fy0 * 100).toFixed(1)}%`;
    }
    // пока держится белый кадр, заранее готовим разбитое стекло — в момент удара без заминки
    function onUfoTime() {
      if (prepared || state !== "scene" || activeScene !== "create" || ufoV.currentTime < WHITE_FROM + 0.05) return;
      prepared = prepareShatter(snapshotCover(ufoV));
    }
    function onUfoEnd() {
      if (state !== "scene" || activeScene !== "create") return;
      const my = run;
      // куски последнего белого кадра полетят на зрителя (готовы заранее; если нет — готовим сейчас)
      const shatter = prepared || prepareShatter(snapshotCover(ufoV));
      prepared = null;
      // за осколками сразу белый шум (картинка и звук), НЛО убираем в тот же кадр
      startTvNoise();
      gsap.set(noiseCanvas, { opacity: 1 });
      tvSound = sound.noise(0.22, 0.03);
      sound.glass();
      shatterScreen(shatter);
      gsap.set(ufoV, { opacity: 0 });
      sound.mediaVolume(ufoV, 0, 0.05);
      gsap.fromTo([sceneStage, fx], { x: 0, y: 0 }, { keyframes: shakeKeys(10, 0.2, 6), ease: "none" });
      tl = gsap.timeline()
        // город уже играет под шумом (тихо), чтобы к проявлению кадры шли без рывка
        .add(() => { cityLive = true; cityV.currentTime = 0; tryPlay(cityV); gsap.set(cityV, { opacity: 1 }); }, NOISE_HOLD - 0.5)
        .add(() => { if (tvSound) tvSound.fade(0, NOISE_FADE, true); sound.mediaVolume(cityV, 1, NOISE_FADE * 0.8); }, NOISE_HOLD)
        // шум редеет постепенно (S-кривая) и одновременно бледнеет — без резкого исчезновения
        .fromTo(tv, { density: 1 }, { density: 0.12, duration: NOISE_FADE, ease: "sine.inOut" }, NOISE_HOLD)
        .fromTo(noiseCanvas, { opacity: 1 }, { opacity: 0, duration: NOISE_FADE * 0.7, ease: "sine.inOut" }, NOISE_HOLD + NOISE_FADE * 0.3)
        .add(() => {
          if (run !== my) return;
          stopTvNoise();
          gsap.set(noiseCanvas, { opacity: 0 });
          if (tvSound) { tvSound.stop(0.05); tvSound = null; }
          setState("scene-ready");
          sceneBack.focus({ preventScroll: true });
        }, NOISE_HOLD + NOISE_FADE);
    }
    function fadeOut(d) {
      if (!ufoV) return;
      sound.mediaVolume(ufoV, 0, d);
      sound.mediaVolume(cityV, 0, d);
      if (tvSound) tvSound.fade(0, d);
    }
    function reset() {
      run++;
      prepared = null;
      if (tl) { tl.kill(); tl = null; }
      stopTvNoise();
      gsap.set(noiseCanvas, { opacity: 0 });
      if (tvSound) { tvSound.stop(0.05); tvSound = null; }
      cityLive = false;
      if (net && net.mode === "burst") clearFx();
      gsap.killTweensOf([sceneStage, fx]);
      gsap.set([sceneStage, fx], { x: 0, y: 0 });
      [ufoV, cityV].forEach((v) => {
        if (!v) return;
        v.pause();
        gsap.killTweensOf(v);
        gsap.set(v, { opacity: 0 });
        v.style.objectPosition = "";                // панорама — обратно к кадрированию финала
        sound.mediaVolume(v, 0, 0.05);
        try { v.currentTime = 0; } catch (e) { /* ещё не загружено */ }
      });
    }
    return { preload, start, fadeOut, reset };
  })();

  // снимок текущего кадра видео так, как он виден на экране (object-fit: cover + object-position)
  function snapshotCover(el) {
    const W = fx.clientWidth || window.innerWidth, H = fx.clientHeight || window.innerHeight;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const c = document.createElement("canvas");
    c.width = Math.round(W * d);
    c.height = Math.round(H * d);
    const g = c.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = "#EEF2F8";                       // запасной белый, если кадр недоступен
    g.fillRect(0, 0, W, H);
    const vw = el.videoWidth || 1344, vh = el.videoHeight || 768, k = Math.max(W / vw, H / vh);
    const [px, py] = focusOf(el);
    try { g.drawImage(el, (W - vw * k) * px, (H - vh * k) * py, vw * k, vh * k); } catch (e) { /* tainted */ }
    return c;
  }

  // ---------- События ----------
  document.querySelectorAll("[data-throw]").forEach((el) => el.addEventListener("click", startThrow));
  $("#back").addEventListener("click", goBack);
  document.querySelectorAll("[data-scene]").forEach((el) => el.addEventListener("click", () => openScene(el)));
  sceneBack.addEventListener("click", closeScene);
  soundBtn.addEventListener("click", () => { sound.setOn(!sound.on); updateSoundBtn(); });
  updateSoundBtn();
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (state === "scene-ready") closeScene();
    else goBack();
  });
  document.querySelectorAll('a[href="#"]').forEach((a) => a.addEventListener("click", (e) => e.preventDefault()));

  let decorT = 0;
  window.addEventListener("resize", () => {
    placeHits();
    if (net) { sizeFx(); render(); }
    if (!finalEl.hidden && !reduceMQ.matches) sizeSnow();
    clearTimeout(decorT);
    decorT = setTimeout(layoutDecor, 150);
  });
  loopV.addEventListener("loadedmetadata", () => { placeHits(); layoutDecor(); });
  placeHits();
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(layoutDecor);
})();
