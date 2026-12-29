/* «Родное» — одноэкранный концепт.
   Статичный кадр → клик → рука поднимается и бросает сферу → свет сферы заливает экран →
   чёрный экран, прорастают белые трещины → чёрные осколки осыпаются вниз → финальное меню. */
(() => {
  "use strict";

  // ---------- Константы ----------
  const GRIP_T = 3.75;          // с: кадр петли, где рука держит сферу (= первый кадр throw-edit)
  const XFADE = 0.2;            // с: кроссфейд между роликами (~5 кадров)
  const RISE_RATE = 2.6;        // пиковое ускорение подъёма руки: старт с 1× → разгон → снова 1× к моменту хватки
  const DRIFT_START = 2.1;      // с в throw-edit: сфера выпущена из руки
  const DRIFT = { scale: 0.15, x: 0.06, y: -0.025 };   // уход сферы по касательной
  const SPHERE = { x: 0.6875, y: 0.33, r: 0.115 };      // зона клика по сфере (доли кадра, статичный кадр)
  const HAND = { x: 0.5, y: 0.8, w: 0.3, h: 0.42 };     // зона клика по руке
  const IMPACT = { x: 0.57, y: 0.46 };                  // точка удара, доли экрана
  const DIVE_ZOOM = 7;          // во сколько раз камера приближается к сфере при погружении
  const DIVE_LEAD = 0.62;       // с: погружение начинается за столько до конца броска — сфера ещё летит
  const STAGE_INSET = 14;       // px: запас сцены под тряску (см. .stage в CSS)

  // Тайминги удара, с
  const T = {
    freeze: 0.06,   // стоп-кадр
    dive: 0.72,     // камера погружается в сферу (максимальное приближение)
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

  // ---------- Запуск видео ----------
  // На телефоне ролик может не грузиться заранее (мобильная сеть), а запуск не из нажатия браузер вправе запретить.
  // Поэтому первое же нажатие «разблокирует» каждый ролик: беззвучный play → pause, заодно начинается загрузка.
  const clips = new Set([loopV, throwV]);
  const priming = new Map();     // ролик → его muted до разблокировки
  const primed = new WeakSet();
  const blocked = new Map();     // запуск запретили → muted, который вернём по следующему нажатию
  function endPrime(v) {
    if (!priming.has(v)) return false;
    v.muted = priming.get(v);
    priming.delete(v);
    return true;
  }
  function tryPlay(v) {
    endPrime(v);                 // ролик понадобился по-настоящему — разблокировка его уже не остановит
    primed.add(v);
    const p = v.play();
    if (p && p.catch) p.catch((e) => {
      if (e.name !== "NotAllowedError") return;
      blocked.set(v, v.muted);
      v.muted = true;            // без звука запуск обычно разрешён; звук вернёт следующее нажатие
      const q = v.play();
      if (q && q.catch) q.catch(() => {});
    });
  }
  document.addEventListener("click", () => {
    blocked.forEach((muted, v) => {
      v.muted = muted;
      if (v.paused && !v.ended && +getComputedStyle(v).opacity > 0) tryPlay(v);
    });
    blocked.clear();
    clips.forEach((v) => {
      if (primed.has(v) || !v.paused || !v.currentSrc) return;
      primed.add(v);
      priming.set(v, v.muted);
      v.muted = true;
      const p = v.play();
      if (p && p.then) p.then(() => { if (endPrime(v)) { v.pause(); v.currentTime = 0; } }, () => endPrime(v));
    });
  }, true);
  // ролик застрял (не загрузился, не запустился) — через STALL секунд сцена идёт дальше без него
  const STALL = 7;
  function onStall(v, alive, cb) {
    let t = v.currentTime, still = 0;
    const id = setInterval(() => {
      if (!alive()) return clearInterval(id);
      if (document.hidden || v.currentTime !== t) { t = v.currentTime; still = 0; return; }
      if ((still += 0.5) >= STALL) { clearInterval(id); cb(); }
    }, 500);
  }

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
  // Тяжёлые ролики раздаёт GitHub Pages (адрес пишет в <html data-media> сборка), чтобы не тратить трафик хостинга. Сначала проба:
  // успел прийти файл на 64 КБ — берём оттуда. Нет связи, ошибка или загрузка встала — тот же ролик берём со своего сайта
  const FAR = document.documentElement.dataset.media || "";
  let far = false;
  const farReady = !FAR ? Promise.resolve() : new Promise((done) => {
    const stop = new AbortController(), t = setTimeout(() => { stop.abort(); done(); }, 3000);
    fetch(FAR + "probe.bin", { signal: stop.signal }).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (b && !stop.signal.aborted) far = b.byteLength >= 65536; }).catch(() => {}).then(() => { clearTimeout(t); done(); });
  });
  function setVideo(v, near) {                       // near — адрес ролика на своём сайте
    if (!far) { v.src = near; v.load(); return; }
    let back = false;
    const home = () => {
      if (back) return;
      back = true; far = false;                      // и остальные ролики дальше берём у себя
      const go = !v.paused, t = v.currentTime;
      v.src = near; v.load();
      if (t) v.currentTime = t;
      if (go) tryPlay(v);
    };
    v.crossOrigin = "anonymous";                     // иначе звук ролика и сфера с ним не смогли бы работать
    v.addEventListener("error", home);
    v.src = FAR + near.split("/").pop();
    v.load();
    setTimeout(() => { if (v.readyState === 0 && v.networkState === 2) home(); }, 7000);      // за 7 с не пришло даже начало
  }
  let throwReady = null;
  function loadThrow() {
    if (!throwReady) {
      throwReady = farReady.then(() => { setVideo(throwV, canWebm ? "assets/throw-edit.webm" : "assets/throw-edit.mp4"); return whenReady(throwV); });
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
    // кнопки уходят за руку: маска с её контуром лежит ровно по кадру (сами маска и условия — в styles.css)
    document.querySelectorAll(".hero__actions").forEach((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width) return;
      el.style.setProperty("--mask-size", `${r.w}px ${r.h}px`);
      el.style.setProperty("--mask-pos", `${r.x - b.left}px ${r.y - b.top}px`);
    });
  }

  // ---------- Уход сферы по касательной (CSS transform на <video>) ----------
  function driftAt(t, dur) {
    const p = Math.min(1, Math.max(0, (t - DRIFT_START) / Math.max(0.01, dur - DRIFT_START)));
    const e = p * p;                    // с ускорением: сфера летит на зрителя всё быстрее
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
  const throwDur = () => throwV.duration || 3.25;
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

  // ---------- Что уже видели ----------
  // Большие сцены показываем один раз: throw — бросок сферы, create — НЛО, город и полёт, sphere — сборка (потом
  // идёт быстрее), home — ролик домой. Дальше на их месте короткие переходы; «Показать сцены заново» сбрасывает.
  const seen = (() => {
    const KEY = "rodnoe-seen";
    let d = {};
    try { d = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { /* хранилище закрыто — помним до перезагрузки */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* то же */ } $("#replay").hidden = !Object.keys(d).length; };
    save();
    return { has: (k) => !!d[k], add(k) { if (!d[k]) { d[k] = 1; save(); } }, clear() { d = {}; save(); } };
  })();

  // ---------- Бросок ----------
  async function startThrow() {
    if (state !== "hero") return; // повторные клики игнорируются
    setState("throwing"); // текст, затемнение слева, зерно и подсветка гаснут сразу (CSS по состоянию)
    setTimeout(() => showHero("main"), 400);        // экран поздравления показываем один раз
    if (reduceMQ.matches || seen.has("throw")) return reducedFinal();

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
    onStall(throwV, () => state === "throwing", impact);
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
      p: 1, duration: T.dive, ease: "power2.in",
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
      onComplete: () => { setState("final"); seen.add("throw"); $("#back").focus({ preventScroll: true }); preloadScenes(); },
    });
  }

  // prefers-reduced-motion: без броска, вспышки, тряски и осколков — плавный переход к финалу
  async function reducedFinal() {
    if (!still.complete) await new Promise((r) => { still.onload = still.onerror = r; });
    applyDrift(driftAt(99, 4.25));
    setState("impact");
    finalEl.hidden = false;
    const D = reduceMQ.matches ? 0.8 : 0.55;
    body.dataset.grain = "off";
    if (!reduceMQ.matches && !flakes.length) startSnow();
    gsap.fromTo(finalEl, { autoAlpha: 0 }, { autoAlpha: 1, duration: D, ease: "power1.inOut" });
    gsap.set(finalItems(), { autoAlpha: 1, y: 0 });
    gsap.delayedCall(D, () => { setState("final"); seen.add("throw"); preloadScenes(); });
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
    flyShards(n);
  }

  // Удар сферы: чёрные куски осыпаются вниз под гравитацией.
  function flyShards(n) {
    const { W, H } = n;
    const g = 3300 * Math.max(0.75, H / 900);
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
      ctx.globalAlpha = 1;
      if (alive && t < 3) requestAnimationFrame(frame);
      else clearFx();
    };
    requestAnimationFrame(frame);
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
        ...[[".hero__title", 26], [".hero__sub", 22], [".hero__actions", 22]].map(([q, p]) => rectOf($(".hero__copy:not([hidden]) " + q), p)),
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
  const GLASS = { crack: "assets/glass-crack.mp3", smash: "assets/glass-smash.mp3" };      // звуки стекла: трещины и разлёт
  const sound = (() => {
    let on = true;
    try { on = localStorage.getItem(SOUND_KEY) !== "off"; } catch (e) { /* хранилище недоступно */ }
    let ac = null, master = null, noiseBuf = null;
    let late = null;
    const glassBuf = {}, glassBytes = {};      // crack, smash: { buf, from } — from: где в файле начинается удар
    const gains = new Map();      // <video> → GainNode (MediaElementSource — один раз на элемент)
    const fallback = new Set();   // видео без Web Audio: громкость через el.volume / el.muted

    function unlock() {           // вызывать в обработчике клика
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC({ latencyHint: "balanced" }); } catch (e) { ac = new AC(); }      // запас звука чуть больше обычного: на слабом устройстве не трещит
        master = ac.createGain();
        master.gain.value = on ? 1 : 0;
        master.connect(ac.destination);
      }
      if (ac.state === "suspended") ac.resume().catch(() => {});
      for (const k in glassBytes) { decodeGlass(k, glassBytes[k]); delete glassBytes[k]; }
      return ac;
    }
    function ramp(param, to, dur) {
      const t = ac.currentTime;
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
      param.linearRampToValueAtTime(to, t + Math.max(0.02, dur));
    }
    const sameOrigin = (el) => {
      if (el.crossOrigin === "anonymous") return true;      // GitHub Pages разрешает брать звук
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
      gsap.to(el, { volume: to, duration: dur, overwrite: "auto" });
    }
    function getNoiseBuf() {
      if (!noiseBuf) {
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return noiseBuf;
    }
    // Белый шум «телевизора». Вся громкость расписана заранее по часам звука, поэтому шум кончается сам и вовремя,
    // даже если страница подтормаживает: at — начало, hold — когда начинает стихать, end — полная тишина (с от вызова),
    // dips — проскоки картинки [{ at, end }], в них шум проваливается. fade и stop — если со сцены ушли раньше.
    function noise(level, at, hold, end, dips = []) {
      if (!ac) return { fade() {}, stop() {} };
      const src = ac.createBufferSource(), lp = ac.createBiquadFilter(), env = ac.createGain(), out = ac.createGain(), t0 = ac.currentTime;
      src.buffer = getNoiseBuf();
      src.loop = true;
      lp.type = "lowpass";
      lp.frequency.value = 9500;
      src.connect(lp); lp.connect(env); env.connect(out); out.connect(master);
      const vol = (t) => level * Math.min(1, (t - at) / 0.25) * Math.pow(1 - Math.min(1, Math.max(0, (t - hold) / (end - hold))), 2.2) * (dips.some((d) => t >= d.at && t < d.end) ? 0.3 : 1);
      env.gain.setValueAtTime(0, t0);
      for (let t = at; t < end; t += 0.025) env.gain.linearRampToValueAtTime(vol(t), t0 + t);
      env.gain.linearRampToValueAtTime(0, t0 + end);
      src.start(t0 + at);
      src.stop(t0 + end + 0.03);
      src.onended = () => [src, lp, env, out].forEach((n) => n.disconnect());
      return {
        fade(to, d) { ramp(out.gain, to, d); },
        stop(d = 0.05) { ramp(out.gain, 0, d); try { src.stop(ac.currentTime + d + 0.03); } catch (e) { /* уже */ } },
      };
    }
    function decodeGlass(k, bytes) {
      ac.decodeAudioData(bytes, (buf) => {
        const d = buf.getChannelData(0);
        let top = 0, i = 0;
        for (const x of d) top = Math.max(top, Math.abs(x));
        while (i < d.length && Math.abs(d[i]) < top * 0.1) i++;
        glassBuf[k] = { buf, from: Math.max(0, i / buf.sampleRate - 0.002) };      // тишину в начале файла пропускаем: удар точно в кадр
        if (late && late.kind === k && ac.currentTime - late.t < 0.7) { const l = late; late = null; glass(k, 0, l.vol); }
      }, () => {});
    }
    // kind — crack (пошли трещины) или smash (стекло разлетелось); at — через сколько секунд. Возвращает остановку.
    function glass(kind, at = 0, vol = 0.9) {
      const g = ac && glassBuf[kind];
      if (!g) { if (ac) late = { kind, vol, t: ac.currentTime }; return () => {}; }      // первый удар по льду: звук ещё открывается — сыграет сразу, как будет готов
      const b = ac.createBufferSource(), v = ac.createGain();
      b.buffer = g.buf; v.gain.value = vol;
      b.connect(v); v.connect(master);
      b.onended = () => { b.disconnect(); v.disconnect(); };
      b.start(ac.currentTime + at, g.from);
      return () => { try { b.stop(); } catch (e) { /* уже */ } };
    }
    function preloadGlass() {
      for (const k in GLASS) {
        if (glassBytes[k] || glassBuf[k]) continue;
        fetch(GLASS[k]).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => {
          if (!b) return;
          if (ac) decodeGlass(k, b); else glassBytes[k] = b;        // декодируем при первом клике (AudioContext создаётся по жесту)
        }).catch(() => {});
      }
    }
    function setOn(v) {
      on = v;
      try { localStorage.setItem(SOUND_KEY, v ? "on" : "off"); } catch (e) { /* не страшно */ }
      if (ac) ramp(master.gain, v ? 1 : 0, 0.25);
      fallback.forEach((el) => (el.muted = !v));
    }
    return { get on() { return on; }, unlock, mediaVolume, noise, glass, preloadGlass, setOn };
  })();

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
    v.poster = `assets/${name}.webp`;                 // первый кадр ролика: иначе, пока он грузится, Android рисует серую заглушку
    sceneStage.insertBefore(v, $("#noise"));          // все видео под стеклом и шумом
    setVideo(v, sceneSrc(name));
    clips.add(v);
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
    if (!sceneOpener) return goHome();               // пришли прямо с главного экрана — туда и возвращаемся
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
  // На своём адресе (Netlify) вход настоящий: ник и пароль проверяет сервер, полка видна на всех устройствах (cloud.js).
  // Там, где сервера нет (предпросмотр на claude.ai, папка без функций), вход условный: ники и отпечатки паролей лежат
  // в localStorage и только разводят полки в одном браузере. Есть ли сервер, говорит метка data-server у <html>, её ставит сборка.
  const SERVER = document.documentElement.hasAttribute("data-server");
  const account = (() => {
    const KEY = "rodnoe-account";
    let d = { nick: "", users: {}, cloud: false };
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
      get cloud() { return SERVER && !!d.nick && d.cloud; },
      set(nick) { d.nick = nick; d.cloud = true; save(); },
      clean: (v) => v.trim().replace(/^(https?:\/\/)?t\.me\//i, "").replace(/^@/, "").toLowerCase(),
      // true — вошли; false — ник есть, пароль другой. renew — задать новый пароль
      async enter(nick, pass, renew) {
        const u = Object.hasOwn(d.users, nick) ? d.users[nick] : null;
        if (u && !renew) { const p = await print(pass, u.salt); if (p && u.hash && p !== u.hash) return false; }
        else { const salt = hex(crypto.getRandomValues(new Uint8Array(12))); d.users[nick] = { salt, hash: await print(pass, salt) }; }
        d.nick = nick; d.cloud = false; save();
        return true;
      },
      leave() { d.nick = ""; d.cloud = false; save(); },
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
    const keep = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* не умеет */ } };
    return {
      list: () => tx("readonly", (st) => st.getAll()).then((all) => all.filter((v) => (v.owner || "") === account.nick)),
      // просим браузер не выбрасывать полку, когда ему не хватает места
      put: (v) => (keep(), tx("readwrite", (st) => st.put({ ...v, at: Date.now(), owner: account.nick }, v.id))).then((r) => { cloudSoon(); return r; }),
      // сферы, собранные без входа, переходят к вошедшему
      adopt: () => tx("readwrite", (st) => {
        st.getAll().onsuccess = (e) => e.target.result.forEach((v) => { if (!v.owner) st.put({ ...v, owner: account.nick }, v.id); });
      }),
      // записанная открытка (card) остаётся в браузере, всё остальное уходит на сервер
      patch(id, f) { const own = Object.keys(f).every((k) => k === "card" || k === "cardTall"); return this.write(id, own ? f : { ...f, at: Date.now() }).then(() => { if (!own) cloudSoon(); }); },
      async del(id) {
        const v = await tx("readonly", (st) => st.get(id)).catch(() => null);
        await tx("readwrite", (st) => st.delete(id));
        if (cloud && cloud.on) cloud.removed(id);
        else if (v && v.shared && SERVER) loadCloud().then((m) => m.call("DELETE", "spheres/" + id)).catch(() => {});      // дарили без входа: ссылка и файлы исчезают вместе со сферой
      },
      // для cloud.js: записать как есть; add — создать, если такой ещё нет
      write: (id, f, add) => tx("readwrite", (st) => { st.get(id).onsuccess = (e) => { const v = e.target.result; if (v || add) st.put({ owner: account.nick, ...v, ...f }, id); }; }),
      erase: (id) => tx("readwrite", (st) => st.delete(id)),
      mine() { return this.list(); },
      has: (id) => tx("readonly", (st) => st.count(id)).then((n) => n > 0),
    };
  })();
  function showMineLinks(on) { document.querySelectorAll(".nav__mine").forEach((el) => { el.hidden = !on; }); }
  const updateMineLinks = () => sphereStore.list().then((l) => showMineLinks(l.length > 0)).catch(() => showMineLinks(false));
  updateMineLinks();

  // ---------- полка на сервере ----------
  let cloudMod = null, cloud = null;
  const cloudSoon = () => { if (cloud) cloud.soon(); };
  const loadCloud = () => (cloudMod ||= import("./cloud.js").catch((e) => { cloudMod = null; throw e; })).then((m) => {
    if (!cloud) cloud = m.createCloud({
      store: sphereStore, onState: () => cloudState(),
      onChange: () => { updateMineLinks(); if (scenes.create.refreshShelf) scenes.create.refreshShelf(); },
      onLost: () => { account.leave(); showNick(); updateMineLinks(); },
    });
    return m;
  });
  const cloudState = () => { const el = $("#loginState"); el.textContent = cloud && account.cloud ? cloud.text : ""; el.hidden = !el.textContent; };
  const markCloud = () => { body.dataset.cloud = !SERVER ? "" : account.cloud ? "in" : "site"; };      // какие слова о хранении показывать (styles.css)
  markCloud();
  if (account.cloud) setTimeout(() => loadCloud().then(() => cloud.start(account.nick)).catch(() => {}), 1200);      // не мешаем первому экрану

  // ---------- копия полки файлом ----------
  let backupMod = null, backup = null;
  function openBackup() {
    if (!backupMod) backupMod = import("./backup.js").catch((e) => { backupMod = null; throw e; });
    backupMod.then((m) => {
      if (!backup) backup = m.createBackup({
        store: sphereStore, fill: (v) => (v.far ? loadCloud().then(() => cloud.fill(v)) : v),
        onAdded: () => { updateMineLinks(); scenes.create.refreshShelf(); cloudSoon(); },
      });
      backup.open();
    }).catch(() => {});
  }

  // «Мои сферы» с главного экрана
  // галерея дизайнов: с главного экрана — собрать такую, из конструктора и с полки — примерить на свою
  let designsMod = null, designs = null, nextColor = null, nextForm = null;
  function openDesigns(opts) {
    if (!designsMod) designsMod = import("./designs.js").catch((e) => { designsMod = null; throw e; });
    designsMod.then((m) => { if (!designs) designs = m.createDesigns({ reduced: reduceMQ.matches }); designs.open(opts); }).catch(() => { if (opts.closed) opts.closed(); });
  }
  // пришли по ссылке-подарку
  const forgetLink = () => { if (location.hash.startsWith("#gift-")) history.replaceState(null, "", location.pathname + location.search); };
  async function openGiftLink() {
    if (!location.hash.startsWith("#gift-") || state !== "hero") return;
    activeScene = "create"; sceneOpener = null;
    body.dataset.scene = "create";
    setState("scene");
    updateSoundBtn();
    sceneEl.hidden = false;
    gsap.set(sceneEl, { autoAlpha: 1 });
    sceneEl.classList.add("is-dark");                  // до сферы — темнота
    stage.style.visibility = "hidden";
    try {
      const far = /^#gift-s([\w-]{22})$/.exec(location.hash);      // s — подарок лежит на сервере, иначе весь он в самой ссылке
      const d = far ? await (await import("./cloud.js")).openGift(far[1], (p) => scenes.create.giftProgress(p)) : await (await import("./link.js")).unpack(location.hash);
      scenes.create.openReveal({ ...d, link: location.hash }, false);
    } catch (e) {
      const net = e.code === "offline";
      if (!net) forgetLink();
      setState("scene-ready"); goHome();
      notice("Подарок не открылся", net ? "Нет связи. Проверь интернет и открой ссылку ещё раз." : "Ссылка неполная, или сферу уже убрали с полки. Попроси прислать её ещё раз.");
    }
  }
  function openMine(e, screen = "openShelf") {
    if (e) e.preventDefault();
    if (state !== "hero") return;
    setTimeout(() => showHero("main"), 600);
    activeScene = "create";
    sceneOpener = null;
    body.dataset.scene = "create";
    setState("scene");
    sound.unlock();
    updateSoundBtn();
    sceneEl.hidden = false;
    gsap.fromTo(sceneEl, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: "power1.inOut", onComplete: () => { if (activeScene) stage.style.visibility = "hidden"; } });
    scenes.create[screen]();
  }
  // главный экран сразу (под белой вспышкой): без угасания финала
  // главный экран: main — обычный, thanks — поздравление после сохранения сферы
  function showHero(kind) {
    if ($("#heroThanks").hidden === (kind !== "thanks")) return;
    $("#heroMain").hidden = kind === "thanks";
    $("#heroThanks").hidden = kind !== "thanks";
    placeHits();
    layoutDecor();
  }
  // Поздравление оживает: слова мягко опускаются сверху вниз, огоньки вплывают в кадр от ближнего края.
  const thanksLines = () => { const t = $("#heroThanks"); return [...t.querySelectorAll(".w"), ...t.querySelectorAll(".btn")]; };
  function hideThanks() {
    document.querySelectorAll("#heroThanks .hero__title, #heroThanks .hero__sub").forEach((el) => {
      if (el.querySelector(".w")) return;
      el.replaceChildren(...el.textContent.trim().split(/ +/).flatMap((w, i) => { const s = document.createElement("span"); s.className = "w"; s.textContent = w; return i ? [" ", s] : [s]; }));
    });
    gsap.killTweensOf(thanksLines());
    gsap.set(thanksLines(), { autoAlpha: 0, y: reduceMQ.matches ? 0 : -26 });
    gsap.set("#decorHero", { autoAlpha: 0 });
  }
  function playThanks() {
    const t = $("#heroThanks"), q = (s) => t.querySelectorAll(s), soft = { autoAlpha: 1, y: 0, ease: "power3.out" };
    gsap.timeline()
      .to(q(".hero__title .w"), { ...soft, duration: 1.3, stagger: 0.16 }, 0.1)
      .to(q(".hero__sub .w"), { ...soft, duration: 1.1, stagger: 0.045 }, 0.65)
      .to(q(".btn"), { ...soft, duration: 1, stagger: 0.14, clearProps: "transform" }, 1.75);
    gsap.set("#decorHero", { autoAlpha: 1 });
    const W = window.innerWidth, H = window.innerHeight;
    if (!reduceMQ.matches && Element.prototype.animate) document.querySelectorAll("#decorHero .decor__item").forEach((el) => {
      const x = el.offsetLeft / W - 0.5, y = el.offsetTop / H - 0.5, big = el.classList.contains("decor__orb");
      const far = big ? 0.55 : 0.3, dx = Math.sign(x || 1) * far * W * (0.35 + Math.abs(x)), dy = (0.18 + 0.4 * Math.max(0, y)) * H;
      el.animate([{ translate: `${dx}px ${dy}px`, scale: 0.4, opacity: 0 }, { opacity: 1, offset: 0.45 }, { translate: "0 0", scale: 1 }],
        { duration: rnd(2600, 4200), delay: rnd(0, 1300), easing: "cubic-bezier(.16, .8, .24, 1)", fill: "backwards" });
    });
  }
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
  // thanks — сферу поставили на полку: дома ждёт поздравление
  function homeFromSphere(thanks) {
    if (state !== "scene-ready" || !activeScene) return;
    const sc = scenes[activeScene], hf = $("#homeFlash"), white = hf.querySelector(".home-flash__white");
    const film = !reduceMQ.matches && !seen.has("home") && homeV && homeV.readyState >= 2;      // ролик не загрузился — просто через белый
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
      showHero(thanks === true ? "thanks" : "main");
      if (thanks === true) hideThanks();
      if (film) seen.add("home");
    };
    const finish = (dur) => {
      if (over) return;
      over = true;
      homing = null;
      cancelAnimationFrame(raf);
      clearTimeout(guard);
      swap();
      gsap.set(white, { opacity: film ? 0 : 1 });
      if (thanks === true) playThanks();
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
      sc.flyHome(0.75);
      sc.fadeOut(0.8);
      gsap.to(white, { opacity: 1, duration: 0.45, delay: 0.4, ease: "power1.in", onComplete: () => finish(0.8) });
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
    forgetLink();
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
  const NOISE_HOLD = 3.2;   // с от первой трещины: паутина, разлёт стекла и белый шум
  const CRACK_AT = 0.5;     // с после того, как белый залил экран: пошли трещины
  const NOISE_FADE = 2.0;   // с: шум постепенно редеет, бледнеет и проявляет город
  const UFO_X = 0.37;       // где по ширине кадра НЛО и его ствол (доля кадра)
  const GUN = { x: 0.42, y: 0.56 };   // куда пришёл выстрел: у ствола НЛО (доли кадра ролика)
  // Продолжение: на городе текст и «Собрать сферу» → город доигрывает круг → fly-to-pulsar → debris-loop (петля).
  // Длительности — по кадрам видео (24 к/с): следующий ролик включается ровно там, где был бы следующий кадр.
  const CITY_DUR = 78 / 24;           // 3,25 с
  const FLY_DUR = 121 / 24;           // 5,04 с (звук в MP4 на 47 мс длиннее — ориентируемся на видео)
  const createCopy = $("#createCopy");
  const createGo = $("#createGo");
  scenes.create = (() => {
    let ufoV = null, cityV = null, run = 0, tl = null, tvSound = null, broke = -1, cityLive = false, glass = null, prepared = false;   // glass — разбитый экран и телевизор (shatter.js)
    let flyV = null, debrisV = null, phase = "city";
    let builderMod = null, builder = null;      // конструктор сферы (sphere.js, Three.js) — грузится во время полёта
    const PAN_FROM = 1.0, PAN_TO = 2.6;      // с: когда камера на телефоне поворачивается к НЛО
    const WHITE_FROM = 6.0;   // с: с этого момента кадр ролика ровный белый до конца (0,7 с)
    function preload() {
      if (ufoV) return;
      cityV = sceneVideo("scene__video--city", "city-loop", true);
      ufoV = sceneVideo("scene__video--ufo", "ufo-attack", false);
      ufoV.addEventListener("ended", onUfoEnd);
      ufoV.addEventListener("timeupdate", onUfoTime);
      // разбитый экран — заранее, пока открыто меню; без WebGL2 город просто проявится из белого
      import("./shatter.js").then((m) => { glass = m.createShatter($("#noise")); }).catch(() => { glass = null; });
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
        video: debrisV, reduced: reduceMQ.matches, store: sphereStore,
        initial: () => { const l = { color: nextColor || "amber", form: nextForm || "sphere" }; nextColor = nextForm = null; return l; },
        onGallery: (current, pick, closed) => openDesigns({ current: current.color, form: current.form, pick, closed, text: "Нажми на сферу, чтобы примерить её на своё поздравление" }),
        fast: () => seen.has("sphere"), onReady: () => seen.add("sphere"),
        onSaved: updateMineLinks,
        onHome: homeFromSphere,
        // открыт ролик — космос замолкает, закрыли — возвращается (в «Твоя сфера» он и так молчит)
        onFilm: (on, mode) => { sound.mediaVolume(debrisV, on || mode === "view" ? 0 : 1, on ? 0.25 : 0.6); },
        onNew: newFromMine,
        audioContext: () => sound.unlock(),
        soundOn: () => sound.on,
        onGift: (id) => openGift(id, id),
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
    // tab — "mine" | "got"; back — куда вернёт «Назад», если не на главный экран
    let shelfBack = null;
    function openShelf(tab, back) {
      if (typeof tab !== "string") tab = undefined;
      shelfBack = back || null;
      const my = ++run;
      phase = "shelf";
      origin = openShelf;
      if (!shelfMod) shelfMod = import("./shelf.js").catch((e) => { shelfMod = null; throw e; });
      Promise.all([shelfMod, sphereStore.list().catch(() => [])]).then(([m, list]) => {
        if (run !== my || phase !== "shelf") return;
        if (!shelf) shelf = m.createShelf({ reduced: reduceMQ.matches, onOpen: openSaved, onNew: newSphere, onBackup: openBackup, onGift: (d) => { shelf.fade(); openGift(d.id, "shelf"); }, onDelete: dropSphere, guest: () => !(SERVER ? account.cloud : account.nick), onLogin: () => { openLogin(true); loginNext = refreshShelf; } });
        shelf.show(list, tab);
        cloudSoon();
        gsap.delayedCall(0.55, () => {                       // стеллаж закрыл экран — убираем то, что было под ним
          if (run !== my || phase !== "shelf") return;
          if (builder) builder.reset();
          stopVideos();
        });
      }).catch(() => { if (run === my && phase === "shelf") goHome(); });
      setState("scene-ready");
    }
    async function dropSphere(d) {
      try { await sphereStore.del(d.id); } catch (e) { return false; }
      updateMineLinks();
      return true;
    }
    // сервер прислал сферы с другого устройства, пока открыта полка
    function refreshShelf() {
      const my = run;
      if (phase === "shelf" && shelf) sphereStore.list().then((l) => { if (run === my && phase === "shelf") shelf.show(l); }).catch(() => {});
    }
    function stopVideos() {
      [cityV, ufoV, flyV, debrisV].forEach((v) => { if (!v) return; v.pause(); gsap.killTweensOf(v); gsap.set(v, { opacity: 0 }); sound.mediaVolume(v, 0, 0.2); });
    }
    // «Подарить сферу»: записка и ссылка
    let giftMod = null, gift = null;
    // «Подарить» у сферы и на экране поздравления: записка сразу с этой сферой. giftFrom — куда вернёт «Назад»:
    // id сферы или "home"
    let giftFrom = null;
    const openGiftNew = () => openGift("new", "home");
    async function leaveGift() {
      if (giftFrom === "home") return goHome();
      const d = (await sphereStore.list().catch(() => [])).find((v) => v.id === giftFrom);
      if (phase !== "gift") return;
      gift.fade();
      if (d) openSaved(d); else openShelf();
    }
    function openGift(pick, from = null) {
      giftFrom = from;
      const my = ++run;
      phase = "gift";
      origin = openGift;
      if (!giftMod) giftMod = import("./gift.js").catch((e) => { giftMod = null; throw e; });
      const shown = Promise.all([giftMod, sphereStore.list().catch(() => [])]).then(([m, list]) => {
        if (run !== my || phase !== "gift") return;
        if (!gift) gift = m.createGift({ reduced: reduceMQ.matches, onNew: newSphere, onLook: (d) => openReveal(d, true), share: () => (SERVER ? shareGift : null), server: SERVER });
        gift.show(list.filter((v) => !(v.got || v.from || v.letter)), pick);      // дарим то, что собрали сами
        gsap.delayedCall(0.55, () => {
          if (run !== my || phase !== "gift") return;
          if (builder) builder.reset();
          stopVideos();
        });
      }).catch(() => { if (run === my && phase === "gift") closeScene(); });
      setState("scene-ready");
      return shown;
    }
    // ---- подарок по ссылке: сфера во льду (reveal.js). preview — смотрит сам даритель ----
    // ссылка на подарок с фото, видео и голосом: они приедут с сервера
    async function shareGift(d, from, letter, onProgress) { await loadCloud(); return cloud.gift(d.id, from, letter, onProgress); }
    let revealMod = null, reveal = null, gifted = null;
    function ensureReveal(r) { if (!reveal) reveal = r.createReveal({ reduced: reduceMQ.matches, onHit: iceHit, onKept: keepGift, onShelf: () => { const id = gifted.kept; forgetLink(); reveal.hide(); openShelf("got", id && (() => openKept(id))); }, onDelete: dropGift, onAnswer: answerGift, onClose: closePreview }); }
    function openReveal(data, preview) {
      const my = ++run;
      phase = "reveal";
      gifted = { ...data, preview };
      sound.preloadGlass();
      if (!revealMod) revealMod = import("./reveal.js").catch((e) => { revealMod = null; throw e; });
      preloadNext();
      Promise.all([loadBuilder(), revealMod]).then(async ([m, r]) => {
        if (run !== my) return;
        const b = ensureBuilder(m);
        ensureReveal(r);
        await b.showSaved(preview ? data : { ...data, mediaBlob: null }, reveal.struck);
        if (run !== my) return;
        if (preview && gift) gift.fade();
        reveal.show(b, data, preview ? "preview" : "new", data.files && data.files.then((f) => { if (run !== my) return; Object.assign(gifted, f); return b.attach(f); }, () => { if (run === my && !gifted.lost) { gifted.lost = true; reveal.lost(data.has); } }));
        setState("scene-ready");
      }).catch(() => { if (run === my) { if (preview) closePreview(); else { setState("scene-ready"); goHome(); } } });
    }
    function iceHit(n, last) {
      sound.unlock();
      sound.glass("crack", 0, last ? 0.9 : 0.8);
      if (last) sound.glass("smash", 0.05, 1);
      if (n === 1) { debrisV.currentTime = 0; tryPlay(debrisV); sound.mediaVolume(debrisV, 0.35, 1.5); }      // тихий эмбиент
      if (last) sound.mediaVolume(debrisV, 1, 1.5);
    }
    // Подарок сам встаёт на полку «Мне подарили». Номер сферы — из ссылки: та же ссылка во второй раз копию не создаст.
    // Возвращает true, если это подарок самого вошедшего: себе на полку его не ставим
    async function keepGift() {
      const g = gifted;
      if (g.own) return true;
      if (g.files) Object.assign(g, await g.files);          // фото и голос могли ещё не доехать; не доехали совсем — неполный подарок на полку не ставим
      let id = "g" + (await linkPrint(g.link));
      const list = await sphereStore.list();
      if (!list.some((v) => v.id === id)) {
        if (await sphereStore.has(id)) id += Date.now().toString(36).slice(-5);      // открыта под другим ником в этом же браузере
        const { name, many = "", text, color, form, figure, from, letter, bg = "none", mediaKind = null, mediaBlob = null, voiceBlob = null, musicBlob = null, musicName = "", musicV = "" } = g;
        await sphereStore.put({ id, createdAt: Date.now(), got: "1", name, many, text, color, form, figure, from, letter, bg, mediaKind, mediaBlob, voiceBlob, musicBlob, musicName, musicV, card: null });
      }
      g.kept = id;
      updateMineLinks();
      return false;
    }
    async function linkPrint(link) {
      try { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(link)))].slice(0, 10).map((x) => x.toString(16).padStart(2, "0")).join(""); }
      catch (e) { let h = 5381; for (const c of link) h = (Math.imul(h, 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(16).padStart(8, "0") + link.length.toString(16); }
    }
    // подарок, который уже на полке: без льда, с запиской и кнопками. back — "shelf" | "home"
    function openGot(data, back) {
      const my = ++run;
      phase = "reveal";
      gifted = { ...data, kept: data.id, back };
      preloadNext();
      stopVideos();
      debrisV.currentTime = 0;
      tryPlay(debrisV);
      sound.mediaVolume(debrisV, 0);
      if (!revealMod) revealMod = import("./reveal.js").catch((e) => { revealMod = null; throw e; });
      return Promise.all([loadBuilder(), revealMod, data.far ? loadCloud().then(() => cloud.fill(data)).catch(() => data) : data]).then(async ([m, r, full]) => {
        if (run !== my) return;
        const b = ensureBuilder(m);
        ensureReveal(r);
        await b.showSaved(full, reveal.struck, true);
        if (run !== my) return;
        reveal.show(b, full, "kept");
        setState("scene-ready");
      }).catch(() => { if (run === my) openShelf("got"); });
    }
    const openKept = (id) => sphereStore.list().catch(() => []).then((l) => { const d = l.find((v) => v.id === id); if (d) openGot(d, "home"); else goHome(); });
    async function dropGift() {
      await sphereStore.del(gifted.kept).catch(() => {});
      updateMineLinks();
      reveal.hide();
      openShelf("got");
    }
    // «Собрать сферу в ответ»: сначала предлагаем войти, потом сразу конструктор, без НЛО и полёта
    function answerGift() {
      const go = () => {
        forgetLink();
        reveal.hide();
        origin = "home";
        intoBuilder(0.6);
        setState("scene-ready");
      };
      if (account.nick && (account.cloud || !SERVER)) return go();
      openLogin(true);
      $("#loginT").textContent = "Почти готово";
      $("#loginText").textContent = "Войди, и твои сферы вместе с этим подарком сохранятся на полке. Можно и без входа: тогда они останутся только в этом браузере.";
      $("#loginClose").textContent = "Без входа";
      loginNext = go;
    }
    function closePreview() { if (reveal) reveal.hide(); openGift(null, giftFrom).then(() => { if (phase === "gift") gift.openLink(); }); }
    function newSphere() {
      if (phase !== "shelf" && phase !== "gift") return;
      (phase === "gift" ? gift : shelf).fade();
      intoBuilder(0);
    }
    // «Создать сферу» не в первый раз: без НЛО и полёта, сразу в конструктор
    function startShort() {
      preload();
      origin = sceneOpener ? "menu" : "home";
      intoBuilder(0.6);
      setState("scene-ready");
    }
    function intoBuilder(fade) {
      preloadNext();
      const my = ++run;
      loadBuilder().catch(() => {});
      debrisV.currentTime = 0;
      gsap.fromTo(debrisV, { opacity: fade ? 0 : 1 }, { opacity: 1, duration: fade, ease: "power1.inOut" });
      tryPlay(debrisV);
      sound.mediaVolume(debrisV, 1, 0.6);
      if (builder) builder.reset();
      phase = "debris";
      startBuilder(my);
    }
    function openSaved(data) {
      if (shelfMod && (data.got || data.from || data.letter)) return openGot(data, "shelf");
      preloadNext();
      const my = ++run;
      phase = "mine";
      stopVideos();
      debrisV.currentTime = 0;
      tryPlay(debrisV);
      sound.mediaVolume(debrisV, 0);
      return Promise.all([loadBuilder(), data.far ? loadCloud().then(() => cloud.fill(data)).catch(() => data) : data]).then(([m, full]) => { if (run === my) return ensureBuilder(m).showSaved(full); }).catch(() => { if (run === my) openShelf(); });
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
    const holdLeave = () => phase === "debris" && !!builder && builder.holdLeave();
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
      warmBuilder();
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
        if (glass) glass.stop();
        if (tvSound) { tvSound.stop(0.05); tvSound = null; }
        gsap.killTweensOf(sceneStage);
        gsap.set(sceneStage, { x: 0, y: 0 });
        prepared = false;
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
    const animating = () => activeScene === "create" && ((state === "scene" && !["shelf", "gift", "mine", "reveal"].includes(phase)) || (phase === "debris" && !!builder && builder.busy));
    // «← Назад»: на шаг назад — шаг конструктора, с первого шага к городу, с города — в меню
    function back() {
      if (state !== "scene-ready") return false;
      if (phase === "shelf" && shelfBack) { const f = shelfBack; shelfBack = null; if (shelf) shelf.fade(); f(); return true; }
      if (phase === "shelf") { if (sceneOpener) return false; goHome(); return true; }     // откуда пришли: меню или главный экран
      if (phase === "gift") {
        if (gift && gift.closeLink()) return true;           // ссылка → записка → откуда пришли
        if (!giftFrom) return false;
        leaveGift();
        return true;
      }
      if (phase === "mine") { openShelf(); return true; }
      if (phase === "reveal") { if (gifted.preview) closePreview(); else if (gifted.back === "shelf") { reveal.hide(); openShelf("got"); } else goHome(); return true; }
      if (phase === "debris") {
        if (builder && builder.step > 1) { builder.back(); return true; }
        if (origin === "menu") return false;
        if (origin === "home") { goHome(); return true; }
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
      if (seen.has("create")) return startShort();
      preload();
      const my = ++run;
      cityLive = false;
      prepared = false;
      phase = "city";
      cityV.loop = true;
      [ufoV, cityV].forEach((v) => { gsap.killTweensOf(v); gsap.set(v, { opacity: 0 }); v.style.objectPosition = ""; v.currentTime = 0; });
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
      onStall(ufoV, () => run === my && broke !== my && state === "scene" && !ufoV.ended, () => { ufoV.pause(); onUfoEnd(); });
      // НЛО проявляется поверх финального экрана: тот же кадр и то же кадрирование, меню в это время гаснет
      tl = gsap.timeline().to(ufoV, { opacity: 1, duration: 0.35, ease: "power1.inOut" }, 0.12);
      // узкий экран: в кадре только окно — к прилёту НЛО камера плавно панорамирует на него
      framePan(my);
    }
    // Поворот камеры идёт по времени самого ролика и двигает готовый слой (transform), поэтому плавен и тогда, когда
    // телефон занят: раньше он шёл по своим часам, отставал, и к выстрелу камера прыгала.
    let ufoPan = null, ufoMove = null;      // ufoPan — куда смотрит камера в конце; ufoMove — сама анимация
    function framePan(my) {
      if (ufoMove) { ufoMove.cancel(); ufoMove = null; }
      ufoPan = null;
      ["width", "left", "right", "maxWidth"].forEach((k) => { ufoV.style[k] = ""; });
      const pan = panTarget(ufoV);
      if (!pan) return;
      const box = ufoV.getBoundingClientRect(), vw = ufoV.videoWidth || 1344, vh = ufoV.videoHeight || 768, k = Math.max(box.width / vw, box.height / vh), extra = vw * k - box.width;
      const from = focusOf(ufoV), to = [parseFloat(pan) / 100, from[1]], shift = (f) => `translate3d(${(-extra * f).toFixed(1)}px, 0, 0)`;
      Object.assign(ufoV.style, { width: `${vw * k}px`, maxWidth: "none", right: "auto", objectPosition: `50% ${from[1] * 100}%` });
      ufoMove = ufoV.animate([{ transform: shift(from[0]) }, { transform: shift(to[0]) }], { duration: 1500, easing: "cubic-bezier(.45, .05, .3, 1)", fill: "both" });
      ufoMove.pause();
      ufoPan = to;
      // свет НЛО появляется на 1,2-й секунде ролика, вблизи оно к 3-й: к этому времени камера уже на нём
      const wait = () => {
        if (run !== my || !ufoMove) return;
        const t = ufoV.currentTime;
        if (t < PAN_FROM && !ufoV.ended) return requestAnimationFrame(wait);
        ufoMove.playbackRate = Math.min(4, Math.max(1, 1500 / Math.max(300, (PAN_TO - t) * 1000)));
        ufoMove.play();
      };
      wait();
    }
    const ufoFocus = () => ufoPan || focusOf(ufoV);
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
      if (prepared || broke === run || state !== "scene" || activeScene !== "create" || ufoV.currentTime < WHITE_FROM + 0.05) return;
      if (!glass) return;
      glass.prepare(ufoV, ufoFocus(), shotPoint(ufoV));
      prepared = true;
      const my = run, wait = () => {                        // ролик ещё белый, а стекло уже трескается
        if (run !== my || !prepared) return;
        if (ufoV.currentTime >= WHITE_FROM + CRACK_AT) { ufoV.pause(); onUfoEnd(); } else requestAnimationFrame(wait);
      };
      wait();
    }
    // точка удара на экране: ствол НЛО с учётом кадрирования (cover + object-position, в т.ч. панорамы)
    function shotPoint(v) {
      const W = fx.clientWidth || window.innerWidth, H = fx.clientHeight || window.innerHeight;
      const vw = v.videoWidth || 1344, vh = v.videoHeight || 768, k = Math.max(W / vw, H / vh);
      const [px, py] = v === ufoV ? ufoFocus() : focusOf(v);
      const x = (W - vw * k) * px + GUN.x * vw * k, y = (H - vh * k) * py + GUN.y * vh * k;
      // у самого края трещинам некуда расходиться — держим точку в средней части экрана
      return { x: Math.min(W * 0.82, Math.max(W * 0.18, x)), y: Math.min(H * 0.8, Math.max(H * 0.2, y)) };
    }
    function onUfoEnd() {
      // один раз за показ: пауза ролика сама шлёт timeupdate, и сцена запускалась дважды — второй шум оставался навсегда
      if (state !== "scene" || activeScene !== "create" || broke === run) return;
      const my = broke = run;
      const ready = () => {
        if (run !== my) return;
        setState("scene-ready");
        showCopy();
        sceneBack.focus({ preventScroll: true });
      };
      // город играет заранее (под шумом, тихо), чтобы к проявлению кадры шли без рывка
      const cityOn = () => { cityLive = true; cityV.currentTime = 0; tryPlay(cityV); preloadNext(); };
      sound.mediaVolume(ufoV, 0, 0.05);
      if (!glass) {                                         // без WebGL2: город проявляется из белого
        cityOn();
        sound.mediaVolume(cityV, 1, 1);
        tl = gsap.timeline().set(cityV, { opacity: 1 }).to(ufoV, { opacity: 0, duration: 1.1, ease: "power1.inOut" }).add(ready);
        return;
      }
      if (!prepared) glass.prepare(ufoV, ufoFocus(), shotPoint(ufoV));
      prepared = false;
      const hits = glass.start(cityV, focusOf(cityV), NOISE_HOLD, NOISE_FADE);
      // звук — по тем же часам, что и картинка: трещины, разлёт (BURST в shatter.js), шум; тишина чуть раньше, чем город проявится целиком
      const parts = [sound.glass("crack"), sound.glass("smash", 1.0)], tv = sound.noise(0.22, 0.95, NOISE_HOLD - 0.2, NOISE_HOLD + NOISE_FADE * 0.85, hits);
      tvSound = { fade: tv.fade, stop(d) { parts.forEach((f) => f()); tv.stop(d); } };
      gsap.set(ufoV, { opacity: 0 });
      [[0, 7, 0.16], [0.34, 5, 0.12], [0.59, 6, 0.14], [1.0, 13, 0.34]].forEach(([at, amp, dur]) => gsap.fromTo(sceneStage, { x: 0, y: 0 }, { keyframes: shakeKeys(amp, dur, 6), ease: "none", delay: at, immediateRender: false }));
      tl = gsap.timeline()
        .add(() => { cityOn(); gsap.set(cityV, { opacity: 1 }); }, 1.4)                                                  // раньше первых проскоков: в полосах уже живой город
        // сигнал ловится сам (shatter.js); звук города приходит вместе с ним
        .add(() => { sound.mediaVolume(cityV, 1, NOISE_FADE * 0.8); }, NOISE_HOLD)
        .add(() => {
          if (run !== my) return;
          glass.stop();                                     // последний кадр на холсте = кадр города под ним
          tvSound = null;                                   // шум уже кончился сам
          ready();
        }, NOISE_HOLD + NOISE_FADE);
    }

    // «Собрать сферу»: текст уходит, город доигрывает свой круг, на его первом кадре — полёт к пульсару
    // конструктор готовим, пока читают текст над городом: к концу полёта окно должно появиться сразу
    function warmBuilder() {
      const my = run;
      gsap.delayedCall(1, () => { if (run === my && debrisV) loadBuilder().then((m) => { if (run === my) ensureBuilder(m); }).catch(() => {}); });
    }
    function toPulsar() {
      if (state !== "scene-ready" || activeScene !== "create" || phase !== "city") return;
      const my = run;
      phase = "fly";
      setState("scene");                          // «Назад» прячется, повторные клики игнорируются
      gsap.to(createCopy, { autoAlpha: 0, duration: 0.4, ease: "power1.inOut", onComplete: () => { if (run === my) createCopy.hidden = true; } });
      preloadNext();
      loadBuilder().then((m) => { if (run === my) ensureBuilder(m); }).catch(() => {});
      [flyV, debrisV].forEach((v) => { gsap.set(v, { opacity: 0 }); if (v.currentTime) v.currentTime = 0; });
      cityV.loop = false;
      atVideoEnd(cityV, CITY_DUR, my, () => {
        handOff(cityV, flyV, 0.06);
        // окно конструктора появляется, пока камера долетает, — к смене роликов оно уже на месте
        atVideoEnd(flyV, FLY_DUR - 1.1, my, () => {
          phase = "debris";
          setState("scene-ready");
          seen.add("create");
          startBuilder(my);
        });
        atVideoEnd(flyV, FLY_DUR, my, () => handOff(flyV, debrisV, 0.3));
      });
    }
    // cb — ровно в момент, когда закончился бы последний кадр ролика (по времени кадра, не по таймеру сцены)
    function atVideoEnd(v, dur, my, cb) {
      let done = false;
      const fire = () => { if (done || run !== my) return; done = true; v.removeEventListener("ended", fire); cb(); };
      v.addEventListener("ended", fire);          // запасной путь
      onStall(v, () => !done && run === my, fire);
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
      prepared = false;
      if (tl) { tl.kill(); tl = null; }
      if (glass) glass.stop();
      if (tvSound) { tvSound.stop(0.05); tvSound = null; }
      cityLive = false;
      phase = "city";
      origin = null;
      if (shelf) shelf.hide();
      if (gift) gift.hide();
      if (reveal) reveal.hide();
      sceneEl.classList.remove("is-dark");
      if (builder) builder.reset();
      gsap.killTweensOf([createCopy, ...createCopy.children]);
      gsap.set(createCopy, { autoAlpha: 0 });
      createCopy.hidden = true;
      if (cityV) cityV.loop = true;
      gsap.killTweensOf(sceneStage);
      gsap.set(sceneStage, { x: 0, y: 0 });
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
    return { giftProgress: (p) => { if (reveal) reveal.progress(p); }, refreshShelf, preload, start, fadeOut, reset, toPulsar, skip, back, animating, placeCopy, openShelf, openGift, openGiftNew, openReveal, startShort, flyHome, holdLeave };
  })();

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
  // у готовой, но не добавленной сферы первый раз только переспрашиваем (кнопка «Вернуться домой»)
  $("#sceneHome").addEventListener("click", () => { const sc = scenes[activeScene]; if (!(sc && sc.holdLeave && sc.holdLeave())) goHome(); });
  // ---------- окно входа ----------
  const login = $("#login"), nickIn = $("#loginNick"), passIn = $("#loginPass"), loginErr = $("#loginErr"), forgot = $("#loginForgot");
  let loginNext = null;                              // что сделать, когда окно закроется (из подарка — перейти к сборке)
  let renew = false, fresh = false, entering = false, removing = false;
  const loginError = (t) => { loginErr.textContent = t; loginErr.hidden = !t; };
  function showNick() { markCloud(); cloudState(); $("#navLogin").textContent = account.nick ? "@" + account.nick : "Войти"; }
  function openLogin(force) {
    if (state !== "hero" && force !== true) return;
    $("#loginGo").hidden = false;
    $("#loginClose").textContent = "Закрыть";
    loginNext = null;
    const on = SERVER ? account.cloud : !!account.nick;
    renew = fresh = false;
    loginCode("");
    $("#loginCodeRow").hidden = true;
    nickIn.readOnly = false;
    loginError("");
    forgot.hidden = true;
    passIn.value = "";
    $("#loginPassL").textContent = "Пароль";
    $("#loginT").textContent = on ? "@" + account.nick : "Твоя полка";
    $("#loginHint").textContent = SERVER ? "Пароль от 6 знаков. Придумай новый, не от Telegram." : "Вход условный и работает только в этом браузере. Придумай простой пароль, не от Telegram.";
    $("#loginText").textContent = SERVER ? (on ? "Полка открывается на любом устройстве: войди там под этим же ником." : "Войди, и сферы будут храниться на твоей полке и откроются на любом устройстве. Те, что уже есть в этом браузере, перейдут на неё сами.")
      : on ? "Новые сферы сохраняются на этой полке. Если выйти, они никуда не денутся: войди снова под тем же ником."
      : "Введи ник, и сферы будут храниться под ним. Если ник новый, для него появится новая полка.";
    $("#loginFields").hidden = on;
    $("#loginRemove").hidden = !account.cloud;
    removing = false;
    nickIn.parentElement.hidden = false;
    $("#loginGo").textContent = on ? "Выйти" : "Войти";
    cloudState();
    login.showModal();
  }
  // показать код восстановления; пусто — спрятать
  function loginCode(code) {
    $("#loginNew").hidden = !code;
    $("#loginNewCode").textContent = code;
  }
  function loginDone() {
    passIn.value = $("#loginCode").value = "";
    showNick();
    updateMineLinks();
  }
  const SAID = { wait: "Слишком много попыток. Подожди 10 минут.", pass: "Пароль нужен от 6 знаков.", taken: "Этот ник только что заняли. Придумай другой.", offline: "Нет связи с сервером. Проверь интернет.", new: "Такого ника нет." };
  const takenSay = (nick) => `Ник @${nick} уже занят, и пароль к нему другой. Если это твоя полка, проверь пароль. Если ты здесь впервые, придумай другой ник.`;
  // вход через сервер: renew — по коду восстановления, fresh — человек подтвердил, что заводит новую полку
  async function enterCloud(nick) {
    const m = await loadCloud();
    if ((renew || fresh) && passIn.value.length < 6) { loginError(SAID.pass); return false; }
    let r;
    try { r = await m.call("POST", renew ? "recover" : fresh ? "register" : "login", { nick, pass: await m.secret(nick, passIn.value), code: $("#loginCode").value }); }
    catch (e) {
      if (e.code === "new" && !renew) {
        fresh = true;
        loginError("");
        $("#loginText").textContent = `Полки @${nick} ещё нет. Завести новую? Если ошибка в нике, просто исправь его.`;
        $("#loginGo").textContent = "Создать полку";
        return false;
      }
      loginError(e.code === "wrong" ? (renew ? "Код не подошёл." : takenSay(nick)) : SAID[e.code] || "Войти не получилось. Попробуй ещё раз.");
      if (e.code === "wrong" && !renew) forgot.hidden = false;
      return false;
    }
    account.set(r.nick);
    await sphereStore.adopt().catch(() => {});
    cloud.start(r.nick);
    loginDone();
    if (!r.code) return true;
    $("#loginT").textContent = "@" + r.nick;
    $("#loginText").textContent = "Готово. Запиши код восстановления: он понадобится, если забудешь пароль. Больше мы его не покажем.";
    $("#loginFields").hidden = forgot.hidden = $("#loginRemove").hidden = true;
    loginError("");
    loginCode(r.code);
    $("#loginGo").textContent = "Код записан";
    return false;
  }
  async function leaveCloud() {
    const m = await loadCloud();
    await cloud.sync();                                      // последнее, что не успело уйти
    try { await m.call("POST", "logout"); } catch (e) { loginError("Нет связи с сервером, поэтому выйти сейчас не получится."); return false; }
    cloud.stop();
    await cloud.forget().catch(() => {});
    account.leave();
    return true;
  }
  // удалить аккаунт: сначала предупреждение и пароль, потом — всё с сервера
  $("#loginRemove").addEventListener("click", () => {
    removing = true;
    loginError("");
    $("#loginT").textContent = "Удалить аккаунт?";
    $("#loginText").textContent = "С сервера исчезнут все сферы, фото, видео и голос, а отправленные ссылки перестанут открываться. Вернуть это будет нельзя. В этом браузере останутся только те сферы, что уже загружены сюда. Если сферы дороги, сначала сделай копию полки.";
    $("#loginRemove").hidden = $("#loginState").hidden = true;
    $("#loginFields").hidden = false;
    nickIn.parentElement.hidden = $("#loginCodeRow").hidden = true;
    $("#loginHint").textContent = "";
    $("#loginPassL").textContent = "Пароль";
    $("#loginGo").textContent = "Удалить навсегда";
    passIn.value = "";
    passIn.focus();
  });
  async function removeAccount() {
    if (!passIn.value) { loginError("Введи пароль, чтобы подтвердить."); passIn.focus(); return; }
    const m = await loadCloud();
    try { await m.call("POST", "remove", { pass: await m.secret(account.nick, passIn.value) }); }
    catch (e) { loginError(e.code === "wrong" ? "Пароль не подошёл." : SAID[e.code] || "Удалить не получилось. Попробуй ещё раз."); return; }
    await cloud.release().catch(() => {});
    cloud.stop();
    account.leave();
    loginDone();
    notice("Аккаунт удалён", "На сервере больше ничего не осталось.");
  }
  // короткое сообщение в том же окне
  function notice(title, text) {
    if (login.open) login.close();
    openLogin(true);
    $("#loginT").textContent = title;
    $("#loginText").textContent = text;
    $("#loginFields").hidden = $("#loginGo").hidden = $("#loginState").hidden = $("#loginRemove").hidden = true;
  }
  $("#loginNewCopy").addEventListener("click", async (e) => { try { await navigator.clipboard.writeText($("#loginNewCode").textContent); e.target.textContent = "Скопировано"; } catch (x) { e.target.textContent = "Не вышло, перепиши"; } });
  $("#navLogin").addEventListener("click", openLogin);
  $("#loginClose").addEventListener("click", () => login.close());
  login.addEventListener("close", () => { const f = loginNext; loginNext = null; if (f) f(); });
  login.addEventListener("click", (e) => { if (e.target === login) login.close(); });      // нажатие мимо окна
  login.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });
  forgot.addEventListener("click", () => {
    renew = true;
    forgot.hidden = true;
    loginError("");
    $("#loginPassL").textContent = "Новый пароль";
    passIn.value = "";
    if (SERVER) { $("#loginCodeRow").hidden = false; $("#loginGo").textContent = "Сменить пароль"; $("#loginCode").focus(); } else passIn.focus();
  });
  nickIn.addEventListener("input", () => { renew = fresh = false; forgot.hidden = $("#loginCodeRow").hidden = true; loginError(""); $("#loginPassL").textContent = "Пароль"; $("#loginGo").textContent = "Войти"; });
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (entering) return;
    if (!$("#loginNew").hidden) { login.close(); return; }
    if (removing) {
      entering = true;
      try { await removeAccount(); } catch (x) { loginError("Удалить не получилось. Попробуй ещё раз."); } finally { entering = false; }
      return;
    }
    if (account.cloud) {
      entering = true;
      try { if (!await leaveCloud()) return; } catch (x) { loginError("Выйти не получилось. Попробуй ещё раз."); return; }
      finally { entering = false; }
    } else if (account.nick && !SERVER) account.leave();
    else {
      const nick = account.clean(nickIn.value);
      if (!/^[a-z0-9_]{3,32}$/.test(nick)) { loginError("Ник пишется латиницей, цифрами и «_», от 3 знаков."); nickIn.focus(); return; }
      if (!passIn.value) { loginError("Придумай пароль, подойдёт любой."); passIn.focus(); return; }
      entering = true;
      try {
        if (SERVER) { if (await enterCloud(nick)) login.close(); return; }
        if (!await account.enter(nick, passIn.value, renew)) { loginError(takenSay(nick)); forgot.hidden = false; passIn.focus(); return; }
        await sphereStore.adopt().catch(() => {});
      } catch (x) { loginError("Войти не получилось. Попробуй ещё раз."); return; }
      finally { entering = false; }
    }
    loginDone();
    login.close();
  });
  showNick();

  // ---------- после сохранения сферы ----------
  $("#thanksGift").addEventListener("click", (e) => openMine(e, "openGiftNew"));
  $("#thanksShelf").addEventListener("click", (e) => openMine(e));
  $(".nav__logo").addEventListener("click", (e) => { e.preventDefault(); if (state === "hero") showHero("main"); });
  $("#replay").addEventListener("click", () => { seen.clear(); goBack(); });

  // ---------- «О нас» ----------
  // страницы поверх главного экрана или меню: «О нас», «Об авторе»
  const under = [$("#hero"), $("#sphereHit"), $("#handHit"), $("#final")];
  let paper = null, paperFrom = null;                       // открытая страница и ссылка, с которой её открыли
  function openPaper(el, e) {
    e.preventDefault();
    if (!["hero", "final"].includes(state) || paper === el) return;
    const swap = paper;                                      // с одной страницы на другую: «Назад» вернёт на главный экран
    if (!swap) paperFrom = e.currentTarget;
    paper = el;
    el.hidden = false;
    el.scrollTop = 0;
    under.forEach((x) => { x.inert = true; });
    gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: reduceMQ.matches ? 0 : 0.45, ease: "power1.inOut", overwrite: true, onComplete: () => { if (swap && paper === el) { swap.hidden = true; gsap.set(swap, { autoAlpha: 0 }); } } });
    gsap.delayedCall(0.05, () => el.querySelector(".about__close").focus({ preventScroll: true }));      // пока страница невидима, фокус не ставится
  }
  function closePaper() {
    if (!paper) return;
    const el = paper;
    paper = null;
    under.forEach((x) => { x.inert = false; });
    gsap.to(el, { autoAlpha: 0, duration: reduceMQ.matches ? 0 : 0.35, ease: "power1.inOut", overwrite: true, onComplete: () => { el.hidden = true; } });
    if (paperFrom) paperFrom.focus({ preventScroll: true });
  }
  [["about", $("#about")], ["author", $("#author")]].forEach(([k, el]) => {
    document.querySelectorAll(`[data-${k}]`).forEach((a) => a.addEventListener("click", (e) => openPaper(el, e)));
    el.querySelector(".about__close").addEventListener("click", closePaper);
  });
  $("#aboutGo").addEventListener("click", () => { closePaper(); startThrow(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && paper) { e.stopImmediatePropagation(); closePaper(); } });

  // ---------- «Об авторе» ----------
  // Ссылки автора. Пока строка пустая, кнопка видна, но не нажимается
  const AUTHOR = { channel: "https://t.me/Izbushka_Design", support: "https://pay.cloudtips.ru/p/113ff4e0" };
  [["#authorChannel", AUTHOR.channel], ["#authorSupport", AUTHOR.support]].forEach(([id, url]) => {
    const a = $(id);
    if (url) a.href = url; else { a.setAttribute("aria-disabled", "true"); a.textContent = "Ссылка скоро появится"; }
  });
  $("#authorShare").addEventListener("click", async () => {
    const note = $("#authorNote"), url = location.origin + location.pathname, text = "Посмотри, какая красота: здесь можно собрать сферу с тёплыми словами для близкого человека";
    if (window.self !== window.top) { note.textContent = "Это предпросмотр сайта. Поделиться можно будет, когда он переедет на свой адрес."; return; }
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ title: "Родное", text, url }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); note.textContent = "Ссылка скопирована. Отправь её тем, кому хочешь тепла"; }
    catch (e) { note.textContent = `Скопируй адрес: ${url}`; }
  });

  $("#navDesigns").addEventListener("click", (e) => {
    e.preventDefault();
    if (state !== "hero") return;
    openDesigns({ text: "Нажми на сферу, чтобы собрать такую", pick: (id, form) => { nextColor = id; nextForm = form; if (seen.has("create")) openMine(null, "startShort"); else startThrow(); } });
  });
  $("#navMine").addEventListener("click", (e) => openMine(e));
  $("#navMineM").addEventListener("click", (e) => openMine(e));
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
    if (state === "scene-ready") { const sc = scenes[activeScene]; if (!(sc.holdLeave && sc.holdLeave())) closeScene(); }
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
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { layoutDecor(); placeHits(); });
  openGiftLink();
  window.addEventListener("hashchange", openGiftLink);
})();
