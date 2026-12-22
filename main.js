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
  const DIVE_LEAD = 1.1;        // с: погружение начинается за столько до конца броска — сфера ещё летит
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
    if (state !== "throwing") return;
    // камера начинает погружаться, пока сфера ещё летит на зрителя
    if (throwV.duration && throwV.currentTime >= throwV.duration - DIVE_LEAD) return impact();
    driftRaf = requestAnimationFrame(driftLoop);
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
    if (state !== "throwing") return;     // бросок пропустили («Пропустить анимацию») — не продолжаем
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
  let impactTl = null;
  let net = null, joltXY = [0, 0];

  async function impact() {
    setState("impact");
    cancelAnimationFrame(driftRaf);
    sizeFx();
    const W = fx.clientWidth, H = fx.clientHeight;
    const narrow = W < 760 || W / H < 0.8;
    const P = { x: W * (narrow ? 0.6 : IMPACT.x), y: H * (narrow ? 0.4 : IMPACT.y) };
    net = buildNetwork(W, H, P);
    bloom.style.setProperty("--fx", P.x + "px");
    bloom.style.setProperty("--fy", P.y + "px");
    fxs.black = 0; fxs.grow = 0; fxs.jolt = 1;

    // бросок ещё идёт (погружение начинается в полёте) — стоп-кадра нет
    const flying = !throwV.ended && !throwV.paused;
    const tl = impactTl = gsap.timeline({ delay: flying ? 0 : T.freeze });
    // 0. камера погружается в сферу: максимальное приближение к точке удара,
    //    кадр разгорается и расплывается к пику; уход сферы по касательной продолжается под зумом
    // приближение экспоненциальное (z = ZOOM^p): полёт внутрь ощущается ровным и ускоряется к концу
    const dive = { p: 0 };
    tl.to(dive, {
      p: 1, duration: T.dive, ease: "power1.in",
      onUpdate: () => {
        const q = dive.p * dive.p;
        applyDrift(zoomAbout(driftAt(throwV.currentTime, throwDur()), Math.pow(DIVE_ZOOM, dive.p), P));
        throwV.style.filter = `blur(${(9 * q).toFixed(2)}px) brightness(${(1 + 0.9 * q).toFixed(3)}) saturate(${(1 + 0.35 * q).toFixed(3)})`;
      },
    }, 0);
    // 1. на пике погружения свет сферы разливается из точки удара на весь экран + тряска
    const t1 = T.dive * 0.78;
    // зерно лежит на ролике до самой вспышки и гаснет вместе с ней
    tl.add(() => (body.dataset.grain = "off"), t1 - 0.15);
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
      onComplete: () => { finalEl.hidden = true; stopSnow(); delete body.dataset.grain; setState("hero"); },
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

  // ВРЕМЕННО («Пропустить анимацию»): бросок и удар — сразу к финальному меню
  function skipToFinal() {
    if (state !== "throwing" && state !== "impact") return;
    if (impactTl) { impactTl.kill(); impactTl = null; }
    setState("impact");                              // бросок и удар больше не продолжатся (проверки по состоянию)
    cancelAnimationFrame(driftRaf);
    loopV.pause(); throwV.pause();
    gsap.killTweensOf([bloom, flash, stage, fxs]);
    gsap.set([bloom, flash], { opacity: 0 });
    gsap.set(stage, { x: 0, y: 0 });
    net = null;
    clearFx();
    throwV.style.filter = "";
    body.dataset.grain = "off";
    finalEl.hidden = false;
    gsap.set(finalEl, { autoAlpha: 1 });
    gsap.killTweensOf(finalItems());
    gsap.set(finalItems(), { autoAlpha: 0, y: 18 });
    if (!flakes.length) startSnow();
    revealFinal(0);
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
      n.blurLeft = n.blurBudget;
      for (const s of n.shards) {
        const tt = Math.max(0, t - s.delay);
        if (mode === "burst") { if (drawBurstShard(s, tt, g, n)) alive++; continue; }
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
      if (mode === "burst") { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); alive += drawSplinters(n, t, g); }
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
      // кусок кадра рендерим один раз в свой маленький холст (с полем M): изображение, радужная кайма
      // и блик у кромки. Торец стекла рисуется поверх в кадре контуром (s.path) — поэтому картинка
      // при повороте может чуть «преломиться», сдвинувшись внутри своего контура.
      const M = 4;
      // кромки скола — все стороны контура, кроме лежащих на краю экрана (там стекло не ломалось)
      const onEdge = (a, b) => (a.x < 0.5 && b.x < 0.5) || (a.x > W - 0.5 && b.x > W - 0.5) || (a.y < 0.5 && b.y < 0.5) || (a.y > H - 0.5 && b.y > H - 0.5);
      const edgePath = (g, dx, dy) => {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          if (onEdge(a, b)) continue;
          g.moveTo(a.x + dx, a.y + dy); g.lineTo(b.x + dx, b.y + dy);
        }
      };
      const img = document.createElement("canvas");
      img.width = Math.ceil((bw + M * 2) * dpr); img.height = Math.ceil((bh + M * 2) * dpr);
      const g = img.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, (-minx + M) * dpr, (-miny + M) * dpr);
      g.beginPath();
      poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.lineJoin = "round";
      g.save(); g.clip();
      g.drawImage(glassShot, 0, 0, W, H);
      g.beginPath(); edgePath(g, 0, 0); g.lineCap = "round";
      // хроматическая аберрация: тонкая радужная кайма — красная и синяя расходятся на 1–2 px;
      // перекрытие двух полос уходит под торец
      g.lineWidth = 7.5;
      g.translate(1.3, 0.7); g.strokeStyle = "rgba(255, 90, 110, .7)"; g.stroke();
      g.translate(-2.6, -1.4); g.strokeStyle = "rgba(70, 170, 255, .7)"; g.stroke();
      g.translate(1.3, 0.7);
      g.strokeStyle = "rgba(255, 255, 255, .85)"; g.lineWidth = 6.5; g.globalAlpha = 0.35; g.stroke();   // светлая полоса внутри кромки
      g.restore();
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
      const edge = new Path2D();
      edgePath(edge, -cx, -cy);
      shards.push({
        img, ox: minx - cx - M, oy: miny - cy - M, iw: img.width / dpr, ih: img.height / dpr,
        area: (bw + M * 2) * (bh + M * 2),
        rel, path, edge, dark, shineG,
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
    // размытие движения: у быстрых и крупных (близких) кусков 1–2 полупрозрачные копии по следу
    const blur = narrow ? 1 : 2;
    // бюджет копий размытия на кадр — в долях площади экрана (на телефоне меньше)
    const blurBudget = W * H * (narrow ? 0.25 : 0.5);
    return { W, H, P, shards, splinters, crack, shot, far, blur, blurBudget, blurLeft: 0, mode: "burst" };
  }

  // положение осколка в момент tt: позиция, поворот, масштаб с 3D-сжатием, прозрачность
  function burstPose(s, tt, g, o) {
    const p = tt / BURST_T;
    const sc = 1 + s.vz * (tt * 0.8 + tt * tt * 1.3);          // растёт: летит на зрителя (до ~4×)
    const spread = s.v * tt * (0.55 + 0.45 * sc);
    o.x = s.cx + s.dx * spread;
    o.y = s.cy + s.dy * spread + 0.5 * g * tt * tt;
    o.ax = s.wx * tt; o.ay = s.wy * tt;
    o.kx = Math.cos(o.ay); o.ky = Math.cos(o.ax);              // 3D-поворот вокруг осей X и Y
    o.r = s.wz * tt; o.sc = sc;
    o.a = p < 0.5 ? 1 : 1 - Math.pow((p - 0.5) / 0.5, 1.6);
    return o;
  }
  const poseA = {}, poseB = {};
  const BLUR_DT = 1 / 90;       // с: шаг копий размытия по следу
  function placeShard(o) {
    const c = Math.cos(o.r), sn = Math.sin(o.r);
    const sx = o.sc * (Math.abs(o.kx) < 0.04 ? 0.04 : o.kx), sy = o.sc * (Math.abs(o.ky) < 0.04 ? 0.04 : o.ky);
    ctx.setTransform(dpr * c * sx, dpr * sn * sx, -dpr * sn * sy, dpr * c * sy, dpr * o.x, dpr * o.y);
  }

  // один осколок в полёте; false — улетел/погас
  function drawBurstShard(s, tt, g, n) {
    if (tt / BURST_T >= 1) return false;
    const o = burstPose(s, tt, g, poseA);
    // размытие движения: смещение за кадр на экране, с учётом роста (близкие куски «смазаны» сильнее).
    // Копии дорогие по заливке — их общая площадь на кадр ограничена бюджетом
    if (n.blur && tt > BLUR_DT * 2) {
      const q = burstPose(s, tt - BLUR_DT, g, poseB);
      const move = Math.hypot(o.x - q.x, o.y - q.y) + (o.sc - q.sc) * s.rad * 0.5;
      const area = s.area * o.sc * o.sc * Math.max(0.05, Math.abs(o.kx * o.ky));
      const copies = Math.min(n.blur, Math.floor(n.blurLeft / area));
      if (move > 9 && copies > 0) {
        n.blurLeft -= area * copies;
        const k = Math.min(1, (move - 9) / 18);
        for (let i = copies; i >= 1; i--) {
          burstPose(s, tt - BLUR_DT * i * 1.6, g, poseB);
          placeShard(poseB);
          ctx.globalAlpha = o.a * k * (i === 1 ? 0.34 : 0.18);
          ctx.drawImage(s.img, s.ox, s.oy, s.iw, s.ih);
        }
      }
    }
    placeShard(o);
    ctx.globalAlpha = o.a;
    // преломление: при повороте картинка чуть сдвигается внутри контура (до ~2 px), торец — на месте
    const rx = Math.sin(o.ay) * 2, ry = Math.sin(o.ax) * 2;
    ctx.drawImage(s.img, s.ox + rx, s.oy + ry, s.iw, s.ih);
    // торец стекла по контуру (закрывает сдвиг картинки); проявляется, пока куски расходятся
    ctx.globalAlpha = o.a * Math.min(1, tt / 0.1);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = GLASS_EDGE; ctx.lineWidth = 3.6; ctx.stroke(s.edge);
    ctx.strokeStyle = CRACK_INK; ctx.lineWidth = 0.8; ctx.stroke(s.edge);
    ctx.globalAlpha = o.a;
    // грань, повёрнутая от экрана, отражает тёмное окружение (градиент), а под определённым углом
    // ловит короткий блик — сила обоих зависит от поворота
    const tilt = 1 - Math.abs(o.kx * o.ky);
    const shine = Math.pow(Math.abs(Math.sin(o.ax * 0.9 + o.ay * 0.7 + s.refl)), 6);
    if (o.a * tilt > 0.05) { ctx.globalAlpha = o.a * Math.min(1, tilt); ctx.fillStyle = s.dark; ctx.fill(s.path); }
    if (o.a * shine > 0.05) { ctx.globalAlpha = o.a * shine; ctx.fillStyle = s.shineG; ctx.fill(s.path); }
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

  // подготовка заранее (тяжёлая часть: трещины и куски) — пока на экране ещё держится тот же кадр.
  // P — точка удара на экране (по умолчанию центр)
  function prepareShatter(shot, P) {
    sizeFx();
    const W = fx.clientWidth, H = fx.clientHeight;
    return buildShatter(W, H, P || { x: W / 2, y: H / 2 }, shot);
  }
  // запуск: трещины расходятся (CRACK_T) → экран держится треснувшим (CRACK_HOLD) → куски летят (≈0,95 с)
  const CRACK_T = 0.15, CRACK_HOLD = 0.12;
  function shatterScreen(prepared, onDone) {
    const n = prepared;
    net = n;
    const k = { p: 0 };
    drawBurstCracks(n, 0);
    gsap.timeline()
      .to(k, { p: 1, duration: CRACK_T, ease: "power2.out", onUpdate: () => { if (net === n) drawBurstCracks(n, k.p); } })
      .add(() => { if (net === n) flyShards(n, "burst", onDone); }, CRACK_T + CRACK_HOLD);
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
      rects: [rectOf($(".nav__logo"), 18), rectOf($(".nav__links"), 80), rectOf($("#navMineM"), 18), rectOf($("#navLogin"), 18),      // 80 — запас: «Мои сферы» появляются позже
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
    flakes = [];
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
    const sources = new Map();    // <video> → MediaElementSourceNode
    const taps = new Map();       // <video> → MediaStreamAudioDestinationNode (запись открытки)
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
            sources.set(el, src);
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
    // burstAt — через сколько секунд после трещины куски разлетаются (звон синхронен с полётом)
    function glass(burstAt = 0) {
      if (!ac) return;
      const t0c = ac.currentTime;
      const t = t0c + burstAt;
      if (glassBuf) {
        const b = ac.createBufferSource();
        b.buffer = glassBuf;
        b.connect(master);
        oneShot(b, t0c, t0c + glassBuf.duration + 0.05);
        return;
      }
      if (!GLASS_SYNTH) return;
      // синтез. Трещина: короткий сухой щелчок в момент удара
      const c = ac.createBufferSource();
      c.buffer = getNoiseBuf();
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = 0.8;
      const cg = ac.createGain();
      cg.gain.setValueAtTime(0.0001, t0c);
      cg.gain.exponentialRampToValueAtTime(0.9, t0c + 0.002);
      cg.gain.exponentialRampToValueAtTime(0.0001, t0c + 0.09);
      c.connect(bp); bp.connect(cg); cg.connect(master);
      c.onended = () => { c.disconnect(); bp.disconnect(); cg.disconnect(); };
      c.start(t0c, rnd(0, 1.5)); c.stop(t0c + 0.12);
      // разлёт: хлёсткий удар высокого шума + несколько звенящих осколков с быстрым затуханием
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
    // поток звука видео для записи (видеооткрытка): берётся до общей громкости — не зависит от кнопки звука
    function tap(el) {
      const src = sources.get(el);
      if (!ac || !src || !ac.createMediaStreamDestination) return null;
      if (!taps.has(el)) { const d = ac.createMediaStreamDestination(); src.connect(d); taps.set(el, d); }
      return taps.get(el).stream;
    }
    function setOn(v) {
      on = v;
      try { localStorage.setItem(SOUND_KEY, v ? "on" : "off"); } catch (e) { /* не страшно */ }
      if (ac) ramp(master.gain, v ? 1 : 0, 0.25);
      fallback.forEach((el) => (el.muted = !v));
    }
    return { get on() { return on; }, unlock, mediaVolume, noise, glass, preloadGlass, setOn, tap };
  })();

  // ---------- Белый шум (аналоговый «снег») на canvas ----------
  // Монохромные зёрна ~2 css-px, горизонтальные полосы яркости ползут вниз (вертикальная прокрутка),
  // лёгкое мерцание яркости, обновление 30 раз/с. Строки развёртки и виньетка — слой .scene__crt.
  // «Ловля сигнала» (tv.sig, см. signalScript): сквозь шум на 1–3 кадра проскакивают полосы
  // с кадром города (там пиксели прозрачны — под шумом играет видео), строки рвутся по горизонтали,
  // картинка изредка прыгает по вертикали, бывают короткие чёрные вспышки; в шуме проступает
  // бледный монохромный «призрак» кадра. В конце полос всё больше — и шум уходит.
  const noiseCanvas = $("#noise");
  const crt = $("#crt");
  const noiseLayers = [noiseCanvas, crt];
  const nctx = noiseCanvas.getContext("2d");
  const TV_FPS = 30;
  // Шум берётся из заранее посчитанных таблиц: одна случайная последовательность, умноженная на
  // TV_LV уровней яркости. Строка кадра — копия куска таблицы со случайного места (быстро, без
  // попиксельного расчёта); повтор на глаз незаметен.
  const TV_TL = 1 << 14, TV_LV = 33, TV_MMAX = 1.6;
  let tvBase = null, tvTables = null;
  function warmTv() {
    if (tvTables) return;
    tvBase = new Uint8Array(TV_TL);
    for (let i = 0; i < TV_TL; i++) tvBase[i] = (Math.random() * 256) | 0;
    tvTables = [];
    for (let l = 0; l < TV_LV; l++) {
      const m = (l / (TV_LV - 1)) * TV_MMAX, t = new Uint32Array(TV_TL);
      for (let i = 0; i < TV_TL; i++) { const v = Math.min(255, (tvBase[i] * m) | 0); t[i] = (0xff000000 | (v << 16) | (v << 8) | v) >>> 0; }
      tvTables.push(t);
    }
  }
  const tv = { raf: 0, img: null, u32: null, w: 0, h: 0, seed: 0x9e3779b9, t0: 0, last: 0,
    sig: null, src: null, gc: null, gctx: null, lum: null, gw: 0, gh: 0, clear: null, shift: null };

  // сценарий ловли сигнала (секунды от начала шума): from — когда сигнал начинает пробиваться, len — сколько
  function signalScript(from, len, light) {
    const catches = [];
    const n = 3 + Math.floor(Math.random() * 3);                 // 3–5 проскоков
    for (let i = 0; i < n; i++) {
      const k = n > 1 ? i / (n - 1) : 1;                          // ближе к концу — больше полос и дольше
      const at = from + len * (0.05 + 0.7 * Math.pow((i + rnd(0.15, 0.85)) / n, 0.9));
      const frames = Math.min(3, 1 + Math.round(k * 2 + rnd(-0.3, 0.3)));
      const bands = Array.from({ length: 1 + Math.round(k * 2.2 + rnd(0, 0.8)) }, () => ({
        y: rnd(0.02, 0.92), h: (0.04 + 0.16 * k) * rnd(0.6, 1.25),
      }));
      catches.push({ at, end: at + frames / TV_FPS + 0.004, bands });
    }
    const blacks = Array.from({ length: 1 + Math.round(Math.random()) }, () => {   // 1–2 чёрные вспышки
      const at = from + len * rnd(0.12, 0.62);
      return { at, end: at + (1 + Math.round(Math.random())) / TV_FPS + 0.004 };
    });
    const jumps = Array.from({ length: 2 + Math.round(Math.random()) }, () => {    // редкие скачки по вертикали
      const at = from - 0.3 + (len * 0.8 + 0.3) * Math.random();
      return { at, end: at + (1 + Math.round(Math.random())) / TV_FPS + 0.004, dy: (Math.random() < 0.5 ? -1 : 1) * rnd(0.06, 0.28) };
    });
    return { from, len, lock: from + len * 0.8, end: from + len, catches, blacks, jumps, ghost: light ? 0 : 0.3 };
  }
  const within = (list, t) => list.find((e) => t >= e.at && t < e.end);

  // бледный монохромный кадр источника (город) в разрешении ¼ — «призрак» сигнала в шуме
  function sampleGhost() {
    const v = tv.src;
    if (!v || v.readyState < 2) return false;
    const { gw, gh } = tv;
    const vw = v.videoWidth || 1, vh = v.videoHeight || 1, k = Math.max(gw / vw, gh / vh);
    const [px, py] = focusOf(v);
    try {
      tv.gctx.drawImage(v, (gw - vw * k) * px, (gh - vh * k) * py, vw * k, vh * k);
      const d = tv.gctx.getImageData(0, 0, gw, gh).data;
      for (let i = 0, j = 0; i < tv.lum.length; i++, j += 4) tv.lum[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
      return true;
    } catch (e) { return false; }
  }

  function drawTv(t) {
    const { w, h, u32, clear, shift, sig } = tv;
    let x32 = tv.seed;
    const rand = () => { x32 ^= x32 << 13; x32 ^= x32 >>> 17; x32 ^= x32 << 5; return (x32 >>> 0) / 4294967296; };
    // --- состояние сигнала в этот кадр
    let gs = 0, jump = 0, black = false, lockL = 0, cat = null;
    if (sig) {
      const p = Math.min(1, Math.max(0, (t - sig.from) / sig.len));
      gs = sig.ghost * p * p * (3 - 2 * p);
      const j = within(sig.jumps, t); if (j) jump = Math.round(j.dy * h);
      black = !!within(sig.blacks, t);
      cat = black ? null : within(sig.catches, t);
      if (t >= sig.lock) lockL = Math.min(1, (t - sig.lock) / (sig.end - sig.lock));
    }
    const ghost = gs > 0.01 && !black && sampleGhost();
    // --- какие строки «поймали» кадр (прозрачны) и сдвиги строк (срывы синхронизации)
    clear.fill(0);
    shift.fill(0);
    if (cat) for (const b of cat.bands) {
      const y0 = Math.round((b.y * h + jump) % h), y1 = y0 + Math.max(2, Math.round(b.h * h));
      const dx = Math.round(rnd(-0.06, 0.06) * w);             // полоса сорвана вбок целиком
      for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) { clear[y] = 1; shift[y] = dx + Math.round(rand() * 3); }
    }
    if (lockL > 0) {
      // захват сигнала: полосы ширятся и сливаются, пока шум не уйдёт совсем
      const blk = Math.max(3, Math.round(h * 0.035)), ph = Math.floor(t * TV_FPS);
      for (let y = 0; y < h; y++) {
        const r = hash2(Math.floor((y + jump) / blk) * 7.1, ph * 3.3);
        if (r < lockL * 1.15) { clear[y] = 1; if (!shift[y] && r > lockL * 0.8) shift[y] = Math.round((rand() - 0.5) * w * 0.08); }
      }
    }
    if (sig && t > sig.from - 0.4 && !black) {
      // срывы синхронизации: 1–2 пачки соседних строк уезжают вбок на кадр
      const k = rand() < 0.55 ? 1 + (rand() < 0.4 ? 1 : 0) : 0;
      for (let i = 0; i < k; i++) {
        const y0 = Math.floor(rand() * h), hh = 1 + Math.floor(rand() * h * 0.05), dx = Math.round((rand() - 0.5) * w * 0.12);
        for (let y = y0; y < Math.min(h, y0 + hh); y++) shift[y] += dx;
      }
    }
    // --- мерцание общей яркости и ползущие полосы
    const flick = (black ? 0.07 : 1) * (0.94 + 0.07 * rand() + 0.025 * Math.sin(t * 43.98));
    const band = (((t * 0.34) % 1.35) - 0.2) * h;            // светлая полоса сверху вниз
    const dark = (((t * 0.34 + 0.55) % 1.35) - 0.2) * h;     // и тёмная следом
    const { gw, gh, lum } = tv;
    const gn = 1 - gs * 0.85;
    for (let y = 0; y < h; y++) {
      const yj = (y + jump + h) % h, yy = yj / h;
      let m = 0.8 + 0.12 * Math.sin((yy * 4 + t * 0.9) * 6.2832) + 0.05 * Math.sin((yy * 31 - t * 3) * 6.2832);
      const b1 = (yj - band) / (h * 0.055), b2 = (yj - dark) / (h * 0.035);
      m = (m + 0.32 * Math.exp(-b1 * b1) - 0.28 * Math.exp(-b2 * b2)) * flick;
      const row = y * w, dx = shift[y];
      const gRow = ghost ? Math.min(gh - 1, (yj * gh / h) | 0) * gw : 0;
      if (clear[y]) {
        // строка с кадром: прозрачна; там, куда её сорвало вбок, остаётся шум; кромка полосы чуть светлее
        const edge = (y > 0 && !clear[y - 1]) || (y < h - 1 && !clear[y + 1]);
        for (let x = 0; x < w; x++) {
          const xs = x - dx;
          if (xs >= 0 && xs < w && !edge) { u32[row + x] = 0; continue; }
          const r = rand();
          let v = ((r * 255) * m * (edge ? 1.25 : 1)) | 0; if (v > 255) v = 255;
          u32[row + x] = (edge ? 0x9a000000 : 0xff000000) | (v << 16) | (v << 8) | v;
        }
        continue;
      }
      const off = (rand() * (TV_TL - w)) | 0;
      if (!ghost) {
        const l = Math.round((m < 0 ? 0 : m > TV_MMAX ? TV_MMAX : m) / TV_MMAX * (TV_LV - 1));
        u32.set(tvTables[l].subarray(off, off + w), row);
        continue;
      }
      // с «призраком» кадра — попиксельно (только на десктопе и только пока ловится сигнал)
      const gk = gs * 1.25;
      for (let x = 0; x < w; x++) {
        let xs = x - dx; xs = xs < 0 ? xs + w : xs >= w ? xs - w : xs;
        let v = ((tvBase[off + x] * gn + lum[gRow + ((xs * gw / w) | 0)] * gk) * m) | 0;
        if (v > 255) v = 255; else if (v < 0) v = 0;
        u32[row + x] = (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
      }
    }
    tv.seed = x32;
    nctx.putImageData(tv.img, 0, 0);
  }
  // sig — сценарий ловли сигнала (signalScript), src — видео, которое «ловится» (необязательно)
  function startTvNoise(sig, src) {
    stopTvNoise();
    warmTv();
    const W = noiseCanvas.clientWidth || window.innerWidth, H = noiseCanvas.clientHeight || window.innerHeight;
    tv.w = Math.max(120, Math.min(720, Math.round(W / 2)));
    tv.h = Math.max(120, Math.round(tv.w * H / W));
    noiseCanvas.width = tv.w;
    noiseCanvas.height = tv.h;
    tv.img = nctx.createImageData(tv.w, tv.h);
    tv.u32 = new Uint32Array(tv.img.data.buffer);
    tv.clear = new Uint8Array(tv.h);
    tv.shift = new Int16Array(tv.h);
    tv.sig = sig || null;
    tv.src = src || null;
    tv.gw = tv.w >> 1; tv.gh = tv.h >> 1;
    tv.lum = new Uint8Array(tv.gw * tv.gh);
    if (!tv.gc) {
      tv.gc = document.createElement("canvas");
      tv.gctx = tv.gc.getContext("2d", { willReadFrequently: true });
    }
    tv.gc.width = tv.gw; tv.gc.height = tv.gh;
    tv.t0 = tv.last = performance.now();
    drawTv(0);                                            // первый кадр сразу — без пустого кадра
    const step = (now) => {
      tv.raf = requestAnimationFrame(step);
      if (now - tv.last < 1000 / TV_FPS - 2) return;
      tv.last = now;
      drawTv((now - tv.t0) / 1000);
    };
    tv.raf = requestAnimationFrame(step);
  }
  function stopTvNoise() {
    cancelAnimationFrame(tv.raf);
    tv.raf = 0;
    tv.img = tv.u32 = tv.lum = tv.clear = tv.shift = null;   // буферы кадра отпускаем
    tv.sig = tv.src = null;
    nctx.clearRect(0, 0, noiseCanvas.width, noiseCanvas.height);
  }

  // ---------- Сцены пунктов финального меню ----------
  // Шаблон сцены: { preload(), start(), fadeOut(dur), reset() }.
  //  preload — когда показано финальное меню (ролики начинают грузиться заранее);
  //  start   — вызывается прямо в обработчике клика (звук и автозапуск разрешены жестом);
  //  в конце сцена ставит setState("scene-ready") — появляется «← Назад»;
  //  fadeOut — плавно гасит звук при выходе; reset — всё останавливает и сбрасывает к началу.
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
    // «Мои сферы» (стеллаж) и «Подарить сферу» (конверт) — экраны внутри сцены сферы
    const inner = { mine: "openShelf", gift: "openGift" }[name];
    const sc = inner ? scenes.create : scenes[name];
    if (!sc || state !== "final") return;            // нет сцены или сцена уже идёт — игнор
    activeScene = inner ? "create" : name;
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
    if (inner) sc[inner](); else sc.start();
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
  // ---------- Условный вход ----------
  // Сервера нет: ники и отпечатки паролей лежат в localStorage. Это не защита, а способ развести полки на одном устройстве.
  const account = (() => {
    const KEY = "rodnoe-account";
    let d = { nick: "", users: {} };
    try { d = { ...d, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) { /* хранилище закрыто — вход до перезагрузки */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* то же */ } };
    const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
    async function print(pass, salt) {
      if (!window.crypto || !crypto.subtle) return "";      // страница открыта не по https — пароль не проверяем
      const enc = new TextEncoder(), key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
      return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, key, 256));
    }
    return {
      get nick() { return d.nick; },
      clean: (v) => v.trim().replace(/^(https?:\/\/)?t\.me\//i, "").replace(/^@/, "").toLowerCase(),
      // true — вошли; false — ник есть, пароль другой. renew — задать новый пароль
      async enter(nick, pass, renew) {
        const u = Object.hasOwn(d.users, nick) ? d.users[nick] : null;
        if (u && !renew) { const p = await print(pass, u.salt); if (p && u.hash && p !== u.hash) return false; }
        else { const salt = hex(crypto.getRandomValues(new Uint8Array(12))); d.users[nick] = { salt, hash: await print(pass, salt) }; }
        d.nick = nick; save();
        return true;
      },
      leave() { d.nick = ""; save(); },
    };
  })();

  // ---------- Сферы в браузере (IndexedDB) ----------
  // { id, owner — ник или нет (без входа), name, text, color, mediaKind, mediaBlob, card: { blob, name, type, bg } | null, createdAt }
  const sphereStore = (() => {
    const DB = "rodnoe", ST = "sphere", OLD = "current";     // OLD — ключ единственной сферы до появления стеллажа
    let dbp = null;
    const run = (db, mode, fn) => new Promise((res, rej) => {
      const t = db.transaction(ST, mode);
      const req = fn(t.objectStore(ST));
      t.oncomplete = () => res(req && req.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
    // прежняя сфера получает свой номер и остаётся на полке
    const migrate = (db) => run(db, "readwrite", (st) => {
      st.get(OLD).onsuccess = (e) => {
        const v = e.target.result;
        if (!v) return;
        const createdAt = v.createdAt || 1;
        st.put({ ...v, createdAt, id: "first" + createdAt.toString(36) }, "first" + createdAt.toString(36));
        st.delete(OLD);
      };
    });
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error("no indexedDB"));
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ST);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }).then((db) => migrate(db).then(() => db)).catch((e) => { dbp = null; throw e; }));
    const tx = async (mode, fn) => run(await open(), mode, fn);
    return {
      list: () => tx("readonly", (st) => st.getAll()).then((all) => all.filter((v) => (v.owner || "") === account.nick)),
      put: (v) => tx("readwrite", (st) => st.put({ ...v, owner: account.nick }, v.id)),
      // сферы, собранные без входа, переходят к вошедшему
      adopt: () => tx("readwrite", (st) => {
        st.getAll().onsuccess = (e) => e.target.result.forEach((v) => { if (!v.owner) st.put({ ...v, owner: account.nick }, v.id); });
      }),
      patch: (id, f) => tx("readwrite", (st) => { st.get(id).onsuccess = (e) => { if (e.target.result) st.put({ ...e.target.result, ...f }, id); }; }),
      del: (id) => tx("readwrite", (st) => st.delete(id)),
    };
  })();
  function showMineLinks(on) { document.querySelectorAll(".nav__mine").forEach((el) => { el.hidden = !on; }); }
  const updateMineLinks = () => sphereStore.list().then((l) => showMineLinks(l.length > 0)).catch(() => showMineLinks(false));
  updateMineLinks();

  // «Мои сферы» с главного экрана
  function openMine(e) {
    if (e) e.preventDefault();
    if (state !== "hero") return;
    activeScene = "create";
    sceneOpener = null;
    body.dataset.scene = "create";
    setState("scene");
    sound.unlock();
    updateSoundBtn();
    sceneEl.hidden = false;
    gsap.fromTo(sceneEl, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: "power1.inOut", onComplete: () => { if (activeScene) stage.style.visibility = "hidden"; } });
    scenes.create.openShelf();
  }
  // главный экран сразу (под белой вспышкой): без угасания финала
  function resetHeroNow() {
    loopV.pause(); loopV.playbackRate = 1; loopV.currentTime = 0;
    throwV.pause(); throwV.currentTime = 0;
    gsap.set([throwV, still], { opacity: 0 });
    throwV.style.filter = "";
    applyDrift({ s: 1, tx: 0, ty: 0 });
    clearFx();
    gsap.killTweensOf(finalEl);
    finalEl.hidden = true;
    gsap.set(finalEl, { autoAlpha: 0 });
    gsap.set(finalItems(), { autoAlpha: 1, y: 0 });
    stopSnow();
    gsap.set(snowCanvas, { opacity: 1 });
    delete body.dataset.grain;
    setState("hero");
  }
  // «Вернуться домой»: сфера улетает в пульсар, камера летит следом (ролик), всё уходит в белый,
  // из белого — главный экран. Начало ролика — кадр петли обломков, конец — первый кадр главного экрана.
  const HOME_WHITE_T = 3.12;     // с: экран в ролике полностью белый — под ним меняем сцену
  let homeV = null, homing = null;
  function preloadHome() {
    if (homeV) return;
    homeV = sceneVideo("home-flash__video", "home-from-pulsar", false);
    $("#homeFlash").prepend(homeV);
    sound.mediaVolume(homeV, 0);
  }
  function homeFromSphere() {
    if (state !== "scene-ready" || !activeScene) return;
    const sc = scenes[activeScene], hf = $("#homeFlash"), white = hf.querySelector(".home-flash__white");
    const film = !reduceMQ.matches && homeV && homeV.readyState >= 2;      // ролик не загрузился — просто через белый
    let swapped = false, over = false, raf = 0, guard = 0;
    setState("scene-out");
    hf.classList.add("is-on");
    gsap.killTweensOf([homeV, white]);
    const swap = () => {                               // под белым: сцены больше нет, на её месте главный экран
      if (swapped) return;
      swapped = true;
      hf.classList.add("is-home");
      sc.reset();
      sceneEl.hidden = true;
      gsap.set(sceneEl, { autoAlpha: 0 });
      stage.style.visibility = "";
      delete body.dataset.scene;
      activeScene = null;
      resetHeroNow();
    };
    const finish = (dur) => {
      if (over) return;
      over = true;
      homing = null;
      cancelAnimationFrame(raf);
      clearTimeout(guard);
      swap();
      gsap.set(white, { opacity: film ? 0 : 1 });
      if (homeV) sound.mediaVolume(homeV, 0, dur);
      gsap.to(film ? homeV : white, {
        opacity: 0, duration: dur, ease: "power1.inOut",
        onComplete: () => {
          hf.classList.remove("is-on", "is-home");
          if (homeV) { homeV.pause(); homeV.currentTime = 0; }
        },
      });
    };
    homing = { skip: () => finish(0.2) };
    if (!film) {
      sc.fadeOut(0.6);
      gsap.to(white, { opacity: 1, duration: 0.6, ease: "power1.in", onComplete: () => finish(0.9) });
      return;
    }
    sc.flyHome(0.95);
    sc.fadeOut(1.2);
    homeV.currentTime = 0;
    homeV.onended = () => finish(0.45);
    tryPlay(homeV);                                    // сразу по нажатию: первые полсекунды ролика — тот же спокойный вид
    sound.mediaVolume(homeV, 1, 0.8);
    gsap.to(homeV, { opacity: 1, duration: 0.45, delay: 0.55, ease: "power1.inOut" });
    const watch = () => {
      if (!swapped && homeV.currentTime >= HOME_WHITE_T) {
        gsap.fromTo(white, { opacity: 1 }, { opacity: 0, duration: 0.3, ease: "power1.in" });
        swap();
      }
      raf = requestAnimationFrame(watch);
    };
    raf = requestAnimationFrame(watch);
    guard = setTimeout(() => finish(0.45), 9000);      // ролик застрял — домой всё равно
  }

  function goHome() {
    if (!activeScene || state === "scene-out") return;
    const sc = scenes[activeScene];
    setState("scene-out");
    sc.fadeOut(0.4);
    showFinalContent();
    gsap.to(sceneEl, {
      autoAlpha: 0, duration: 0.45, ease: "power1.inOut",
      onComplete: () => {
        sc.reset();
        sceneEl.hidden = true;
        stage.style.visibility = "";
        delete body.dataset.scene;
        activeScene = null;
        setState("final");
        goBack();                                    // финал → главный экран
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
  const GUN = { x: 0.42, y: 0.56 };   // куда пришёл выстрел: у ствола НЛО (доли кадра ролика)
  // Продолжение: на городе текст и «Собрать сферу» → город доигрывает круг → fly-to-pulsar → debris-loop (петля).
  // Длительности — по кадрам видео (24 к/с): следующий ролик включается ровно там, где был бы следующий кадр.
  const CITY_DUR = 78 / 24;           // 3,25 с
  const FLY_DUR = 121 / 24;           // 5,04 с (звук в MP4 на 47 мс длиннее — ориентируемся на видео)
  const createCopy = $("#createCopy");
  const createGo = $("#createGo");
  scenes.create = (() => {
    let ufoV = null, cityV = null, run = 0, tl = null, tvSound = null, cityLive = false, prepared = null;
    let flyV = null, debrisV = null, phase = "city";
    let builderMod = null, builder = null;      // конструктор сферы (sphere.js, Three.js) — грузится во время полёта
    const WHITE_FROM = 6.0;   // с: с этого момента кадр ролика ровный белый до конца (0,7 с)
    function preload() {
      if (ufoV) return;
      cityV = sceneVideo("scene__video--city", "city-loop", true);
      ufoV = sceneVideo("scene__video--ufo", "ufo-attack", false);
      ufoV.addEventListener("ended", onUfoEnd);
      ufoV.addEventListener("timeupdate", onUfoTime);
      setTimeout(warmTv, 400);                    // таблицы шума — заранее, пока открыто меню
    }
    // полёт к пульсару и петля обломков: грузятся, пока показан город
    function preloadNext() {
      if (flyV) return;
      flyV = sceneVideo("scene__video--fly", "fly-to-pulsar", false);
      debrisV = sceneVideo("scene__video--debris", "debris-loop", true);
      sound.mediaVolume(flyV, 0);
      sound.mediaVolume(debrisV, 0);
      preloadHome();
    }
    function loadBuilder() {
      if (!builderMod) builderMod = import("./sphere.js").catch((e) => { builderMod = null; throw e; });
      return builderMod;
    }
    // конструктор сферы поверх петли обломков
    function ensureBuilder(m) {
      if (!builder) builder = m.createBuilder({
        video: debrisV, reduced: reduceMQ.matches, audio: () => sound.tap(debrisV), store: sphereStore,
        onSaved: updateMineLinks,
        onHome: homeFromSphere,
        onNew: newFromMine,
        onDeleted: () => { updateMineLinks(); openShelf(); },
      });
      return builder;
    }
    function startBuilder(my) {
      loadBuilder().then((m) => {
        if (run !== my || phase !== "debris") return;
        ensureBuilder(m).start();
      }).catch(() => { /* без 3D-модуля остаётся живой фон */ });
    }
    // сохранённая сфера на тёмном фоне главного экрана. Петля обломков нужна как фон
    // и звук для открытки — она играет невидимо и беззвучно.
    // «Мои сферы»: стеллаж; под ним уже ничего не играет
    let shelfMod = null, shelf = null, origin = null;            // origin — экран, куда вернёт «Назад» из конструктора
    function openShelf() {
      const my = ++run;
      phase = "shelf";
      origin = openShelf;
      if (!shelfMod) shelfMod = import("./shelf.js").catch((e) => { shelfMod = null; throw e; });
      Promise.all([shelfMod, sphereStore.list().catch(() => [])]).then(([m, list]) => {
        if (run !== my || phase !== "shelf") return;
        if (!shelf) shelf = m.createShelf({ reduced: reduceMQ.matches, onOpen: openSaved, onNew: newSphere });
        shelf.show(list);
        gsap.delayedCall(0.55, () => {                       // стеллаж закрыл экран — убираем то, что было под ним
          if (run !== my || phase !== "shelf") return;
          if (builder) builder.reset();
          stopVideos();
        });
      }).catch(() => { if (run === my && phase === "shelf") goHome(); });
      setState("scene-ready");
    }
    function stopVideos() {
      [cityV, ufoV, flyV, debrisV].forEach((v) => { if (!v) return; v.pause(); gsap.killTweensOf(v); gsap.set(v, { opacity: 0 }); sound.mediaVolume(v, 0, 0.2); });
    }
    // «Подарить сферу»: письмо; открытка при нужде записывается здесь же, под листом
    let giftMod = null, gift = null;
    function openGift() {
      const my = ++run;
      phase = "gift";
      origin = openGift;
      if (!giftMod) giftMod = import("./gift.js").catch((e) => { giftMod = null; throw e; });
      Promise.all([giftMod, sphereStore.list().catch(() => [])]).then(([m, list]) => {
        if (run !== my || phase !== "gift") return;
        if (!gift) gift = m.createGift({ reduced: reduceMQ.matches, prepare: giftCard, onNew: newSphere });
        gift.show(list);
        gsap.delayedCall(0.55, () => {
          if (run !== my || phase !== "gift") return;
          if (builder) builder.reset();
          stopVideos();
        });
      }).catch(() => { if (run === my && phase === "gift") closeScene(); });
      setState("scene-ready");
    }
    async function giftCard(data, onProgress) {
      const my = ++run, gone = () => { if (run !== my) throw new Error("cancelled"); };
      preloadNext();
      debrisV.currentTime = 0;
      tryPlay(debrisV);
      sound.mediaVolume(debrisV, 0);
      const m = await loadBuilder();
      gone();
      const b = ensureBuilder(m), el = $("#builder");
      el.inert = true;                                      // сфера готовится под письмом
      try {
        await b.showSaved(data);
        await document.fonts.ready;
        await new Promise((r) => setTimeout(r, 500));       // текст, фото и огонь на месте
        gone();
        return await b.record(onProgress);
      } finally {
        el.inert = false;
        if (run === my) { b.reset(); debrisV.pause(); }
      }
    }
    function newSphere() {
      if (phase !== "shelf" && phase !== "gift") return;
      const from = phase === "gift" ? gift : shelf;
      preloadNext();
      const my = ++run;
      loadBuilder().catch(() => {});
      debrisV.currentTime = 0;
      gsap.set(debrisV, { opacity: 1 });
      tryPlay(debrisV);
      sound.mediaVolume(debrisV, 1, 0.6);
      if (builder) builder.reset();
      phase = "debris";
      from.fade();
      startBuilder(my);
    }
    function openSaved(data) {
      preloadNext();
      const my = ++run;
      phase = "mine";
      stopVideos();
      debrisV.currentTime = 0;
      tryPlay(debrisV);
      sound.mediaVolume(debrisV, 0);
      return loadBuilder().then((m) => { if (run === my) return ensureBuilder(m).showSaved(data); }).catch(() => { if (run === my) openShelf(); });
    }
    // «Создать новую»: сразу в конструктор — на живом фоне петли обломков
    function newFromMine() {
      if (phase !== "mine") return;
      const my = ++run;
      builder.reset();
      gsap.to(debrisV, { opacity: 1, duration: 0.6 });
      sound.mediaVolume(debrisV, 1, 0.6);
      phase = "debris";
      startBuilder(my);
    }
    const flyHome = (d) => builder.flyHome(d);
    // текст поверх города: по вертикали ровно посередине между верхом экрана и пульсаром
    // (отступ сверху до заголовка = отступ от кнопки до пульсара)
    function placeCopy() {
      if (createCopy.hidden) return;
      const W = window.innerWidth, H = window.innerHeight;
      const vw = (cityV && cityV.videoWidth) || 1344, vh = (cityV && cityV.videoHeight) || 768, k = Math.max(W / vw, H / vh);
      const pulsarY = (H - vh * k) / 2 + 0.79 * vh * k;
      const top = Math.max(76, (pulsarY - createCopy.offsetHeight) / 2);
      createCopy.style.top = top.toFixed(1) + "px";
    }
    function showCopy() {
      createCopy.hidden = false;
      placeCopy();
      gsap.set(createCopy, { autoAlpha: 1 });
      gsap.fromTo(createCopy.children, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: "power2.out", stagger: 0.09 });
    }
    // ВРЕМЕННО («Пропустить анимацию»): сразу к следующему шагу сцены
    function skip() {
      if (activeScene !== "create") return;
      if (phase === "city" && state === "scene") {            // НЛО, разбитый экран, шум → город с текстом
        run++;
        if (tl) { tl.kill(); tl = null; }
        stopTvNoise();
        gsap.set(noiseLayers, { opacity: 0 });
        if (tvSound) { tvSound.stop(0.05); tvSound = null; }
        if (net && net.mode === "burst") clearFx();
        gsap.killTweensOf([sceneStage, fx]);
        gsap.set([sceneStage, fx], { x: 0, y: 0 });
        prepared = null;
        ufoV.pause();
        gsap.killTweensOf(ufoV);
        gsap.set(ufoV, { opacity: 0 });
        sound.mediaVolume(ufoV, 0, 0.05);
        cityLive = true;
        cityV.loop = true;
        cityV.currentTime = 0;
        tryPlay(cityV);
        gsap.set(cityV, { opacity: 1 });
        sound.mediaVolume(cityV, 1, 0.3);
        preloadNext();
        setState("scene-ready");
        showCopy();
      } else if (phase === "fly") {                          // город доигрывает / полёт → петля обломков
        const my = ++run;
        gsap.killTweensOf(createCopy);
        gsap.set(createCopy, { autoAlpha: 0 });
        createCopy.hidden = true;
        [cityV, flyV].forEach((v) => { v.pause(); gsap.set(v, { opacity: 0 }); sound.mediaVolume(v, 0, 0.1); });
        debrisV.currentTime = 0;
        gsap.set(debrisV, { opacity: 1 });
        tryPlay(debrisV);
        sound.mediaVolume(debrisV, 1, 0.3);
        phase = "debris";
        setState("scene-ready");
        startBuilder(my);
      } else if (phase === "debris" && builder) builder.skip();
    }
    // анимация, которую можно пропустить
    const animating = () => activeScene === "create" && ((state === "scene" && !["shelf", "gift", "mine"].includes(phase)) || (phase === "debris" && !!builder && builder.busy));
    // «← Назад»: на шаг назад — шаг конструктора, с первого шага к городу, с города — в меню
    function back() {
      if (state !== "scene-ready") return false;
      if (phase === "shelf") { if (sceneOpener) return false; goHome(); return true; }     // откуда пришли: меню или главный экран
      if (phase === "gift") return !!gift && gift.closeDone();       // «письмо готово» → письмо → меню
      if (phase === "mine") { openShelf(); return true; }
      if (phase === "debris") {
        if (builder && builder.step > 1) { builder.back(); return true; }
        if (origin) { origin(); return true; }
        const my = ++run;
        if (builder) builder.reset();
        [debrisV, flyV].forEach((v) => { v.pause(); gsap.set(v, { opacity: 0 }); sound.mediaVolume(v, 0, 0.2); try { v.currentTime = 0; } catch (e) { /* */ } });
        phase = "city";
        cityV.loop = true;
        cityV.currentTime = 0;
        tryPlay(cityV);
        gsap.fromTo(cityV, { opacity: 0 }, { opacity: 1, duration: 0.5 });
        sound.mediaVolume(cityV, 1, 0.4);
        if (run === my) showCopy();
        return true;
      }
      return false;                                         // город — выход в меню (как раньше)
    }
    function start() {
      preload();
      const my = ++run;
      cityLive = false;
      prepared = null;
      phase = "city";
      cityV.loop = true;
      [ufoV, cityV].forEach((v) => { gsap.killTweensOf(v); gsap.set(v, { opacity: 0 }); v.style.objectPosition = ""; v.currentTime = 0; });
      gsap.set(noiseLayers, { opacity: 0 });
      sound.mediaVolume(ufoV, 1);
      sound.mediaVolume(cityV, 0);
      if (reduceMQ.matches) {
        // без осколков и тряски: мягкий переход сразу к городу
        cityLive = true;
        tryPlay(cityV);
        preloadNext();
        sound.mediaVolume(cityV, 1, 1.2);
        tl = gsap.timeline()
          .to(cityV, { opacity: 1, duration: 1, ease: "power1.inOut" }, 0.2)
          .add(() => { if (run === my) { setState("scene-ready"); showCopy(); } }, 1.2);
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
      prepared = prepareShatter(snapshotCover(ufoV), shotPoint(ufoV));
    }
    // точка удара на экране: ствол НЛО с учётом кадрирования (cover + object-position, в т.ч. панорамы)
    function shotPoint(v) {
      const W = fx.clientWidth || window.innerWidth, H = fx.clientHeight || window.innerHeight;
      const vw = v.videoWidth || 1344, vh = v.videoHeight || 768, k = Math.max(W / vw, H / vh);
      const [px, py] = focusOf(v);
      const x = (W - vw * k) * px + GUN.x * vw * k, y = (H - vh * k) * py + GUN.y * vh * k;
      // у самого края трещинам некуда расходиться — держим точку в средней части экрана
      return { x: Math.min(W * 0.82, Math.max(W * 0.18, x)), y: Math.min(H * 0.8, Math.max(H * 0.2, y)) };
    }
    function onUfoEnd() {
      if (state !== "scene" || activeScene !== "create") return;
      const my = run;
      // куски последнего белого кадра полетят на зрителя (готовы заранее; если нет — готовим сейчас)
      const shatter = prepared || prepareShatter(snapshotCover(ufoV), shotPoint(ufoV));
      prepared = null;
      // за осколками сразу белый шум (картинка и звук), НЛО убираем в тот же кадр
      // шум с ловлей сигнала города (на телефоне — без «призрака» кадра в шуме)
      startTvNoise(signalScript(NOISE_HOLD, NOISE_FADE, window.innerWidth < 760), cityV);
      gsap.set(noiseCanvas, { opacity: 1 });
      tvSound = sound.noise(0.22, 0.03);
      sound.glass(CRACK_T + CRACK_HOLD);
      shatterScreen(shatter);
      gsap.set(ufoV, { opacity: 0 });
      sound.mediaVolume(ufoV, 0, 0.05);
      gsap.fromTo([sceneStage, fx], { x: 0, y: 0 }, { keyframes: shakeKeys(10, 0.2, 6), ease: "none" });
      tl = gsap.timeline()
        // кинескоп (строки и виньетка) проявляется, когда осколки улетели — в полёте он не виден
        .to(crt, { opacity: 1, duration: 0.3, ease: "power1.out" }, CRACK_T + CRACK_HOLD + BURST_T)
        // город уже играет под шумом (тихо), чтобы к проявлению кадры шли без рывка
        .add(() => { cityLive = true; cityV.currentTime = 0; tryPlay(cityV); gsap.set(cityV, { opacity: 1 }); preloadNext(); }, NOISE_HOLD - 0.5)
        .add(() => { if (tvSound) tvSound.fade(0, NOISE_FADE, true); sound.mediaVolume(cityV, 1, NOISE_FADE * 0.8); }, NOISE_HOLD)
        // сигнал ловится сам (сценарий в drawTv); в конце, пока полосы сливаются, шум и кинескоп бледнеют
        .fromTo(noiseLayers, { opacity: 1 }, { opacity: 0, duration: NOISE_FADE * 0.3, ease: "sine.in" }, NOISE_HOLD + NOISE_FADE * 0.72)
        .add(() => {
          if (run !== my) return;
          stopTvNoise();
          gsap.set(noiseLayers, { opacity: 0 });
          if (tvSound) { tvSound.stop(0.05); tvSound = null; }
          setState("scene-ready");
          showCopy();
          sceneBack.focus({ preventScroll: true });
        }, NOISE_HOLD + NOISE_FADE);
    }

    // «Собрать сферу»: текст уходит, город доигрывает свой круг, на его первом кадре — полёт к пульсару
    function toPulsar() {
      if (state !== "scene-ready" || activeScene !== "create" || phase !== "city") return;
      const my = run;
      phase = "fly";
      setState("scene");                          // «Назад» прячется, повторные клики игнорируются
      gsap.to(createCopy, { autoAlpha: 0, duration: 0.4, ease: "power1.inOut", onComplete: () => { if (run === my) createCopy.hidden = true; } });
      preloadNext();
      loadBuilder().catch(() => {});
      [flyV, debrisV].forEach((v) => { gsap.set(v, { opacity: 0 }); if (v.currentTime) v.currentTime = 0; });
      cityV.loop = false;
      atVideoEnd(cityV, CITY_DUR, my, () => {
        handOff(cityV, flyV, 0.06);
        atVideoEnd(flyV, FLY_DUR, my, () => {
          handOff(flyV, debrisV, 0.3);
          phase = "debris";
          setState("scene-ready");
          startBuilder(my);
        });
      });
    }
    // cb — ровно в момент, когда закончился бы последний кадр ролика (по времени кадра, не по таймеру сцены)
    function atVideoEnd(v, dur, my, cb) {
      let done = false;
      const fire = () => { if (done || run !== my) return; done = true; v.removeEventListener("ended", fire); cb(); };
      v.addEventListener("ended", fire);          // запасной путь
      const last = dur - 1.5 / 24;
      if ("requestVideoFrameCallback" in v) {
        const tick = (_now, meta) => {
          if (done || run !== my) return;
          if (meta.mediaTime >= last) setTimeout(fire, Math.max(0, (dur - meta.mediaTime) * 1000 / (v.playbackRate || 1) - 8));
          else v.requestVideoFrameCallback(tick);
        };
        v.requestVideoFrameCallback(tick);
      } else {
        const tick = () => {
          if (done || run !== my) return;
          if (v.currentTime >= dur - 0.5 / 24) fire(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    }
    // следующий ролик (стоит на своём первом кадре, он же — следующий кадр предыдущего) встаёт сверху и играет;
    // звук передаётся плавно за xf секунд
    function handOff(from, to, xf) {
      gsap.set(to, { opacity: 1 });
      tryPlay(to);
      sound.mediaVolume(to, 1, xf);
      sound.mediaVolume(from, 0, xf);
      const hide = () => { from.pause(); gsap.set(from, { opacity: 0 }); };
      if ("requestVideoFrameCallback" in to) to.requestVideoFrameCallback(hide); else setTimeout(hide, 80);
    }

    function fadeOut(d) {
      if (!ufoV) return;
      [ufoV, cityV, flyV, debrisV].forEach((v) => v && sound.mediaVolume(v, 0, d));
      if (tvSound) tvSound.fade(0, d);
    }
    function reset() {
      run++;
      prepared = null;
      if (tl) { tl.kill(); tl = null; }
      stopTvNoise();
      gsap.set(noiseLayers, { opacity: 0 });
      if (tvSound) { tvSound.stop(0.05); tvSound = null; }
      cityLive = false;
      phase = "city";
      origin = null;
      if (shelf) shelf.hide();
      if (gift) gift.hide();
      if (builder) builder.reset();
      gsap.killTweensOf([createCopy, ...createCopy.children]);
      gsap.set(createCopy, { autoAlpha: 0 });
      createCopy.hidden = true;
      if (cityV) cityV.loop = true;
      if (net && net.mode === "burst") clearFx();
      gsap.killTweensOf([sceneStage, fx]);
      gsap.set([sceneStage, fx], { x: 0, y: 0 });
      [ufoV, cityV, flyV, debrisV].forEach((v) => {
        if (!v) return;
        v.pause();
        gsap.killTweensOf(v);
        gsap.set(v, { opacity: 0 });
        v.style.objectPosition = "";                // панорама — обратно к кадрированию финала
        sound.mediaVolume(v, 0, 0.05);
        try { v.currentTime = 0; } catch (e) { /* ещё не загружено */ }
      });
    }
    return { preload, start, fadeOut, reset, toPulsar, skip, back, animating, placeCopy, openShelf, openGift, flyHome };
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
  sceneBack.addEventListener("click", () => {
    const sc = scenes[activeScene];
    if (sc && sc.back && sc.back()) return;            // шаг назад внутри сцены
    closeScene();
  });
  // домик: из любой точки сцены — на главный экран
  $("#sceneHome").addEventListener("click", goHome);
  // ---------- окно входа ----------
  const login = $("#login"), nickIn = $("#loginNick"), passIn = $("#loginPass"), loginErr = $("#loginErr"), forgot = $("#loginForgot");
  let renew = false, entering = false;
  const loginError = (t) => { loginErr.textContent = t; loginErr.hidden = !t; };
  function showNick() { $("#navLogin").textContent = account.nick ? "@" + account.nick : "Войти"; }
  function openLogin() {
    if (state !== "hero") return;
    const on = !!account.nick;
    renew = false;
    loginError("");
    forgot.hidden = true;
    passIn.value = "";
    $("#loginPassL").textContent = "Пароль";
    $("#loginT").textContent = on ? "@" + account.nick : "Твоя полка";
    $("#loginText").textContent = on ? "Новые сферы сохраняются на этой полке. Если выйти, они никуда не денутся: войди снова под тем же ником."
      : "Введи ник, и сферы будут храниться под ним. Если ник новый, для него появится новая полка.";
    $("#loginFields").hidden = on;
    $("#loginGo").textContent = on ? "Выйти" : "Войти";
    login.showModal();
  }
  $("#navLogin").addEventListener("click", openLogin);
  $("#loginClose").addEventListener("click", () => login.close());
  login.addEventListener("click", (e) => { if (e.target === login) login.close(); });      // нажатие мимо окна
  login.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });
  forgot.addEventListener("click", () => {
    renew = true;
    forgot.hidden = true;
    loginError("");
    $("#loginPassL").textContent = "Новый пароль";
    passIn.value = "";
    passIn.focus();
  });
  nickIn.addEventListener("input", () => { renew = false; forgot.hidden = true; loginError(""); $("#loginPassL").textContent = "Пароль"; });
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (entering) return;
    if (account.nick) account.leave();
    else {
      const nick = account.clean(nickIn.value);
      if (!/^[a-z0-9_]{3,32}$/.test(nick)) { loginError("Ник пишется латиницей, цифрами и «_», от 3 знаков."); nickIn.focus(); return; }
      if (!passIn.value) { loginError("Придумай пароль, подойдёт любой."); passIn.focus(); return; }
      entering = true;
      try {
        if (!await account.enter(nick, passIn.value, renew)) { loginError("Для этого ника пароль другой."); forgot.hidden = false; passIn.focus(); return; }
        await sphereStore.adopt().catch(() => {});
      } catch (x) { loginError("Войти не получилось. Попробуй ещё раз."); return; }
      finally { entering = false; }
    }
    passIn.value = "";
    showNick();
    updateMineLinks();
    login.close();
  });
  showNick();

  // ---------- «О нас» ----------
  const about = $("#about"), under = [$("#hero"), $("#sphereHit"), $("#handHit")];
  let aboutFrom = null;
  function openAbout(e) {
    e.preventDefault();
    if (state !== "hero" || !about.hidden) return;
    aboutFrom = e.currentTarget;
    about.hidden = false;
    about.scrollTop = 0;
    under.forEach((el) => { el.inert = true; });
    gsap.fromTo(about, { autoAlpha: 0 }, { autoAlpha: 1, duration: reduceMQ.matches ? 0 : 0.45, ease: "power1.inOut", overwrite: true });
    gsap.delayedCall(0.05, () => $("#aboutClose").focus({ preventScroll: true }));      // пока страница невидима, фокус не ставится
  }
  function closeAbout() {
    if (about.hidden) return;
    under.forEach((el) => { el.inert = false; });
    gsap.to(about, { autoAlpha: 0, duration: reduceMQ.matches ? 0 : 0.35, ease: "power1.inOut", overwrite: true, onComplete: () => { about.hidden = true; } });
    if (aboutFrom) aboutFrom.focus({ preventScroll: true });
  }
  document.querySelectorAll("[data-about]").forEach((el) => el.addEventListener("click", openAbout));
  $("#aboutClose").addEventListener("click", closeAbout);
  $("#aboutGo").addEventListener("click", () => { closeAbout(); startThrow(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAbout(); });

  $("#navMine").addEventListener("click", openMine);
  $("#navMineM").addEventListener("click", openMine);
  // «Пропустить анимацию» — только для проверки: страница, открытая с ?dev
  const dev = new URLSearchParams(location.search).has("dev");
  const skipBtn = $("#skipAnim");
  skipBtn.addEventListener("click", () => {
    if (state === "throwing" || state === "impact") return skipToFinal();
    if (homing) return homing.skip();
    const sc = scenes[activeScene];
    if (sc && sc.skip) sc.skip();
  });
  if (dev) setInterval(() => {
    const sc = scenes[activeScene];
    const on = (state === "throwing" || state === "impact") || !!homing || !!(sc && sc.animating && sc.animating());
    if (skipBtn.hidden === on) skipBtn.hidden = !on;
  }, 150);
  createGo.addEventListener("click", () => scenes.create.toPulsar());
  soundBtn.addEventListener("click", () => { sound.setOn(!sound.on); updateSoundBtn(); });
  updateSoundBtn();
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (e.target && e.target.closest && e.target.closest("input, textarea")) return;   // печатают в форме — не закрываем
    if (state === "scene-ready") closeScene();
    else goBack();
  });
  document.querySelectorAll('a[href="#"]').forEach((a) => a.addEventListener("click", (e) => e.preventDefault()));

  let decorT = 0;
  window.addEventListener("resize", () => {
    placeHits();
    scenes.create.placeCopy();
    if (net) { sizeFx(); render(); }
    if (!finalEl.hidden && !reduceMQ.matches) sizeSnow();
    clearTimeout(decorT);
    decorT = setTimeout(layoutDecor, 150);
  });
  loopV.addEventListener("loadedmetadata", () => { placeHits(); layoutDecor(); });
  placeHits();
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(layoutDecor);
})();
