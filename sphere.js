// «Родное» — конструктор сферы (сцена «Создать сферу», шаги 1–3 и готовая сфера).
// Форма слева (на телефоне — снизу), над пульсаром — 3D-сфера на Three.js. Камера неподвижна.
//  шаг 1 «Кому эта сфера?»      → «Далее»: огоньки с поля поднимаются, из темноты по краям и от обломков
//                                  слева и справа тянутся осколки и кристаллы — рваная полусфера над пульсаром;
//  шаг 2 «Что ты хочешь сказать?» → «Далее»: остальные осколки долетают, сфера смыкается — целая, холодная
//                                  голубоватая стеклянная, текст внутри едва различим;
//  шаг 3 «Добавь воспоминание»  → «Зажечь сферу» / «Пропустить»: пульсар вспыхивает, луч бьёт в сферу,
//                                  она становится тёплой янтарной и загорается изнутри — готовая сфера.
// «Назад» на шагах 2 и 3 возвращает сферу в состояние того шага; введённое сохраняется.
// Конструктор сам ничего не отправляет: имя, текст и файл живут в памяти страницы, на полку их кладёт store.
import * as THREE from "./vendor/three.module.min.js";
import { glowBlend, makeShell, makeParts, makeTwin, setStyle, makeSnow, makeFigure, makeGlow, COLORS, colorOf, tintMatrix, styleOf } from "./crystal.js";
import { SHAPES, FORMS, shapeOf, surface, table } from "./shapes.js";
import { fillWalls, wallOf, createWall, createWallView } from "./walls.js";
import { createMusicField, openMusic } from "./music.js";
import { createYou } from "./you.js";
import { FIGURES, figureOf } from "./figures.js";
import { ACTS } from "./acts.js";
import { isFresh, revNow, revReady } from "./version.js";
import { makeIce } from "./ice.js";
import { createVoiceField, openVoice, level as loud, play as playVoice, openTrack, playTrack } from "./voice.js";
import { createNight } from "./night.js";
import { createFilm, hang, direct, planFilm, playMusic } from "./film.js";
import { saveFile } from "./save.js";

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const rnd = (a, b) => a + Math.random() * (b - a);
const V3 = THREE.Vector3;

// --- кадр петли обломков (доли кадра 1344×768) ---
const PULSAR = { x: 0.505, y: 0.79 };
// обломки и кристаллы на горизонте в ролике — отсюда «тянутся» осколки
const DEBRIS_SPOTS = [{ x: 0.366, y: 0.74 }, { x: 0.40, y: 0.74 }, { x: 0.634, y: 0.73 }, { x: 0.677, y: 0.71 }, { x: 0.70, y: 0.735 }];

const RIM_COLD = new THREE.Color("#6f97ff");
const RIM_WARM = new THREE.Color("#ffbf6a");
const SEAM_COLD = new THREE.Color("#8fd0ff");
const SEAM_WARM = new THREE.Color("#ffc46e");

const GIFT_HAND = false;          // рука под сферой в подарке во льду: выключена, ждёт новой картинки (assets/hand-up.webp)
const TH = 0.055;                 // толщина стенки осколка (радиус сферы — 1)
// видеооткрытка: размер кадра и кадров в секунду (постановка — film.js, запись — record.js)
const portrait = () => window.innerHeight > window.innerWidth;
const WIDE = { w: 1280, h: 720, fps: 30 }, TALL = { w: 720, h: 1280, fps: 30 };      // ролик для компьютера и для телефона
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const fileSafe = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").slice(0, 40).trim();
const LIMIT_PHOTO = 15 * 1024 * 1024;
const LIMIT_VIDEO_S = 60;

const isNarrow = () => window.innerWidth < 760 || window.innerWidth / window.innerHeight < 0.8;

// store — хранилище сферы в браузере (IndexedDB, см. main.js): list / put / patch / del.
// fast() — сборку уже видели; onReady — сфера зажжена впервые; onSaved — сферу поставили на полку (на главном экране появляются «Мои сферы»); onHome — «Вернуться домой»;
// onNew — «Создать новую» из «Твоя сфера»; onDeleted — сфера удалена; onFilm(on, mode) — открыт или закрыт просмотр ролика; onGift(id) — «Подарить» из «Твоя сфера»;
// audioContext() — общий AudioContext страницы (голос и музыка ролика); soundOn() — включён ли звук на сайте.
export function createBuilder({ video, reduced, store, fast, initial, onGallery, onReady, onSaved, onHome, onNew, onDeleted, onFilm, onGift, audioContext, soundOn }) {
  // ---------- DOM ----------
  const root = $("#builder");
  const canvas = $("#builderGl");
  const panel = $("#builderForm");
  const steps = [...panel.querySelectorAll(".builder__step")];
  const dots = [...panel.querySelectorAll("[data-dot]")];
  const nameIn = $("#bName"), textIn = $("#bText"), countEl = $("#bCount");
  const fileIn = $("#bFile"), preview = $("#bPreview"), errEl = $("#bError");
  ["#bWalls", "#mWalls"].forEach((q) => fillWalls($(q)));
  ["#bOrbs", "#mOrbs"].forEach((q) => fillColors($(q)));
  ["#bForms1", "#bForms", "#mForms"].forEach((q) => fillTiles($(q), "form", FORMS.map(([id, f]) => ({ id, name: f.name, icon: f.icon }))));
  ["#bFigs", "#mFigs"].forEach((q) => fillTiles($(q), "figure", FIGURES));
  root.querySelectorAll(".look").forEach(lookTabs);
  const bgInputs = [...root.querySelectorAll("[data-card-bg]")], colorInputs = [...root.querySelectorAll("[data-color]")], galleryBtns = [...root.querySelectorAll("[data-gallery]")];
  const formInputs = [...root.querySelectorAll("[data-form]")], figInputs = [...root.querySelectorAll("[data-figure]")];
  const backBtn = $("#bBack"), skipBtn = $("#bSkip"), nextBtn = $("#bNext");
  const nav = $("#bNav"), done = $("#bDone"), cardBtn = $("#bCard"), shareBtn = $("#bShare"), homeBtn = $("#bHome"), addBtn = $("#bAdd"), readyErr = $("#bReadyErr");
  // «Твоя сфера»
  const mine = $("#bMine"), mineFor = $("#bMineFor"), mineCard = $("#bMineCard"), mineShare = $("#bMineShare");
  const mineNew = $("#bMineNew"), mineDel = $("#bMineDel"), mineErr = $("#bMineErr"), mineGift = $("#bMineGift");
  const you = createYou({ box: $("#bYou"), input: nameIn, id: "youB" });      // «для тебя» или «для вас»
  let savedId = null;             // запись в хранилище у сферы, открытой с полки; у новой её ещё нет
  let mode = "build";               // build — конструктор; view — сохранённая сфера на тёмном фоне главного экрана

  const lite = isNarrow();        // телефон: меньше осколков, стекло без преломления
  let step = 1, media = null, mediaJob = 0, running = false;
  // голос: voice — открытая запись, speak — она сейчас звучит (огонь дышит в такт)
  let voice = null, speak = null;
  const voiceField = createVoiceField({ context: audioContext, onChange: (v) => { voice = v; cards = {}; card = null; markVoice(); updateNext(); }, onBusy: (on) => { talking = on; if (on) draft.drop(); updateNext(); }, onAsk: () => draft.keep() });
  // в предпросмотре на claude.ai страница перезагружается, когда разрешают микрофон: набранное ждёт в черновике 10 минут
  const DRAFT = "rodnoe-draft";
  const draft = {
    keep() { try { sessionStorage.setItem(DRAFT, JSON.stringify({ t: Date.now(), name: nameIn.value, text: textIn.value, form, color })); } catch (e) { /* хранилище закрыто */ } },
    drop() { try { sessionStorage.removeItem(DRAFT); } catch (e) { /* то же */ } },
    take() { try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || "null"); this.drop(); return d && Date.now() - d.t < 6e5 ? d : null; } catch (e) { return null; } },
  };
  let talking = false;
  let music = null;               // остановка музыки ролика
  let track = null;               // своя музыка человека; null — играет наша
  const musicField = createMusicField({
    boxes: [$("#bMusic"), $("#mMusic")], context: audioContext,
    sample: () => {
      const ac = audioContext(), P = planFilm({ fig: true, act: "ram" });
      let s = null, off = false;
      const oc = new OfflineAudioContext(2, 15 * ac.sampleRate, ac.sampleRate);
      playMusic(oc, [oc.destination], P);
      oc.startRendering().then((b) => { if (off) return; s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(); }).catch(() => {});
      return () => { off = true; if (s) { try { s.stop(); } catch (e) { /* уже */ } s.disconnect(); } };
    },
    onPlay: (on) => { if (on) hushVoice(); hush(on); },
    onChange(t) {
      track = t; cards = {}; pickCard();
      if (store && savedId) store.patch(savedId, { musicBlob: t ? t.blob : null, musicName: t ? t.name : "", musicV: t ? t.v : "", card: null, cardTall: null }).catch(() => {});
    },
  });
  // «Послушать, как заговорит»: сфера поворачивается фигуркой, и та светится в такт записанному голосу — как в ролике
  const sayBtns = [...root.querySelectorAll("[data-say]")];
  function sayStop() { if (!speak || !speak.demo) return; const s = speak; speak = null; s.stop(); }
  function say() {
    if (speak && speak.demo) return sayStop();
    const ac = audioContext();
    if (!voice || !ac || rec || busy) return;
    musicField.hush(); hushVoice(); hush(true);
    const fig = !!figureOf(figure).src;
    if (gl) face = { p: fig ? ram : textPlane, t: performance.now() + (voice.dur + 1.6) * 1000 };
    const me = { t0: performance.now() + 900, demo: true, stop() { clearTimeout(this.timer); this.end(); hush(false); sayBtns.forEach((b) => { b.textContent = SAY; }); if (face) face.t = 0; } };
    me.end = playVoice(voice, ac, [ac.destination], null, 0.9);
    me.timer = setTimeout(() => { if (speak === me) sayStop(); }, (voice.dur + 1.2) * 1000);
    speak = me;
    sayBtns.forEach((b) => { b.textContent = "Остановить"; });
  }
  const SAY = "Послушать, как заговорит";
  sayBtns.forEach((b) => b.addEventListener("click", say));
  // голос появился или пропал: слова на вкладке «Фигурка» и значок звука на выбранной
  function markVoice() { root.classList.toggle("has-voice", !!voice); }
  function hushVoice() { if (music) { music(); music = null; } if (speak) { const s = speak; speak = null; s.stop(); } }
  // Звук ролика — музыка, голос и звук видео — сводится заранее в одну дорожку. На лету его играли бы сотни генераторов,
  // и на слабом устройстве, занятом картинкой, звук трещал. С готовой дорожкой работают и пауза, и перемотка.
  let mixed = null;               // последняя дорожка: открыли ролик снова — второй раз не сводим
  async function mixFilm(plan, rate, audible = true, len = plan.len) {
    const key = [voice, track, media && media.sound, JSON.stringify([plan.len, plan.voiceAt, plan.ducks]), rate, audible, len];
    if (mixed && mixed.key.every((x, i) => x === key[i])) return mixed.buffer;
    if (!window.OfflineAudioContext) return null;
    const oc = new OfflineAudioContext(2, Math.ceil(len * rate), rate), M = plan.media;
    if (audible) playMusic(oc, [oc.destination], plan, track);
    if (audible && M && media.sound) playTrack(media.sound, oc, [oc.destination], M.open, M.close);
    if (voice && plan.voiceAt) playVoice(voice, oc, [oc.destination], null, plan.voiceAt);
    const buffer = await oc.startRendering();
    mixed = { key, buffer };
    return buffer;
  }
  function filmSound(at) {                          // играть дорожку с места at
    filmMute();
    const ac = audioContext();
    if (!rec || !rec.sound || !ac || at >= rec.sound.duration) return;
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = rec.sound; s.connect(g); g.connect(rec.mix || ac.destination);
    if (at > 0.05) { g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.linearRampToValueAtTime(1, ac.currentTime + 0.06); }
    s.start(0, at);
    rec.src = { s, g };
  }
  function filmMute() { if (!rec || !rec.src) return; const { s, g } = rec.src; rec.src = null; try { s.stop(); } catch (e) { /* уже */ } g.disconnect(); }
  const openVideo = async (file) => { const m = await loadVideo(file), ac = audioContext(); m.sound = ac ? await openTrack(m.blob, ac) : null; return m; };
  // расписание ролика: зависит от того, что внутри сферы (film.js)
  const cardPlan = () => planFilm({ tall: CARD === TALL, fig: !!figureOf(figure).src, media: media && media.kind, dur: media && media.kind === "video" ? media.el.duration : 0, chars: textIn.value.trim().length + nameIn.value.trim().length, voice: voice ? voice.dur : 0, act: figure, sound: !!(media && media.sound), asp: media ? (media.kind === "video" ? (media.el.videoWidth || 16) / (media.el.videoHeight || 9) : media.bitmap.width / media.bitmap.height) : 1.78 });

  // ---------- Three.js ----------
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: lite, alpha: lite, powerPreference: "high-performance" });
  } catch (e) { renderer = null; }
  const gl = !!renderer;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const world = new THREE.Group();        // сфера и всё, что к ней летит
  const ball = new THREE.Group();         // вращается в готовом состоянии
  const body = new THREE.Group();         // стекло, осколки и снег; у плоских форм поворачивается ещё немного (см. turn)
  ball.add(body);
  world.add(ball);
  scene.add(world);
  let bgTex = null, backdrop = null, glow = null;      // backdrop — фон под сферой; glow — свечение (на телефоне без него)
  const S = { W: 1, H: 1, cx: 0, cy: 0, r: 100, px: 0, py: 0 };    // экран: центр и радиус сферы, пульсар

  if (gl) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    if (!lite) {
      // фон — та же петля обломков, что и под холстом
      glow = makeGlow(renderer, 4);
      bgTex = new THREE.VideoTexture(video);
      bgTex.colorSpace = THREE.SRGBColorSpace;
      backdrop = bgTex;
    }
    scene.environment = makeEnv(renderer);
    scene.add(new THREE.AmbientLight("#141c44", 0.35));
    const fromPulsar = new THREE.DirectionalLight("#86a8ff", 0.45);   // снизу-спереди, как свет пульсара
    fromPulsar.position.set(0, -1.4, 1);
    const back = new THREE.DirectionalLight("#3d5fe0", 0.8);         // контровой — подсветка контуров
    back.position.set(0.3, 0.6, -1);
    scene.add(fromPulsar, back);
  }

  // ---------- осколки сферы ----------
  const frags = [];
  const crystals = [];
  let form = "sphere", figure = figureOf().id;
  let shell = null, shell2 = null, parts2 = null, parts = null, snow = null, rings = null, ram = null;      // ram — сторона с фигуркой
  let bowlSet = [], restSet = [];
  const cg = new THREE.OctahedronGeometry(0.11, 0);
  cg.scale(0.75, 1.9, 0.75);
  if (gl) {
    snow = makeSnow(lite ? 80 : 190);
    body.add(snow);
    makeBody();
  }
  // осколки, кристалл и детали выбранной формы (shapes.js)
  function makeBody() {
    for (const f of [...frags, ...crystals]) { body.remove(f.mesh); if (!f.crystal) f.mesh.geometry.dispose(); f.mesh.material.dispose(); }
    if (shell2) body.remove(shell2);
    if (parts2) body.remove(parts2);
    if (shell) { body.remove(shell); shell.geometry.dispose(); shell.material.dispose(); }
    if (parts) { body.remove(parts); parts.geometry.dispose(); parts.material.dispose(); }
    frags.length = crystals.length = 0;
    const pieces = shellFragments(lite ? 34 : 72, lite ? 2 : 3, TH, form);
    for (const pc of pieces) {
      const dm = debrisMaterial();
      const m = new THREE.Mesh(pc.geo, dm);
      m.renderOrder = 1;
      body.add(m);
      const f = { mesh: m, dm, home: pc.home, p: 0, vis: 1, start: new V3(), ctrl: new V3(), q0: randomQuat(), s0: rnd(0.35, 0.7), rs: randoms() };
      frags.push(f);
    }
    shell = makeShell(pieces, lite, form);
    parts = makeParts(form, shell);
    shell2 = makeTwin(shell); parts2 = parts && makeTwin(parts);      // вторые половины: ролик раскалывает стекло
    body.add(shell, shell2);
    if (parts) { parts.visible = false; body.add(parts, parts2); }
    snow.userData.reach = table(form);
    // рваная полусфера: нижняя «чаша» с неровным краем
    const edge = (f) => f.home.y + 0.28 * Math.sin(f.home.x * 7.1 + f.home.z * 4.3) * Math.cos(f.home.z * 5.7);
    bowlSet = frags.filter((f) => edge(f) < 0.12);
    restSet = frags.filter((f) => !bowlSet.includes(f));
    // кристаллы: прилетают от обломков в кадре и ложатся на чашу
    for (let i = 0; i < (lite ? 4 : 9); i++) {
      const m = new THREE.Mesh(cg, debrisMaterial(true));
      m.renderOrder = 1;
      body.add(m);
      const host = bowlSet[Math.floor(Math.random() * bowlSet.length)];
      const home = host.home.clone().multiplyScalar(1.06);
      crystals.push({ mesh: m, home, p: 0, vis: 1, start: new V3(), ctrl: new V3(), q0: randomQuat(), s0: 0.5, crystal: true, hq: randomQuat(), rs: randoms() });
    }
  }
  const bowl = () => [...bowlSet, ...crystals];

  // ---------- звёздная пыль: огоньки с поля на горизонте ----------
  const DUST = lite ? 150 : 420;
  const dust = { p: 0, glow: 0, warm: 0, start: new Float32Array(DUST * 3), end: new Float32Array(DUST * 3), delay: new Float32Array(DUST), rs: [], pts: null };
  for (let i = 0; i < DUST; i++) {
    const v = new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(Math.cbrt(Math.random()) * 0.88);
    dust.rest = dust.rest || new Float32Array(DUST * 3);
    dust.rest.set([v.x, v.y, v.z], i * 3);
    dust.rs.push({ x: rnd(0.04, 0.96), y: rnd(0.01, 0.16), z: rnd(-3, 1.2) });
  }
  // огоньки держатся внутри выбранной формы
  function placeDust() {
    const T = table(form);
    for (let i = 0; i < DUST * 3; i += 3) {
      const [x, y, z] = dust.rest.subarray(i, i + 3), k = T ? T.reach(x, y, z) : 1;
      dust.end.set([x * k, y * k, z * k], i);
    }
  }
  placeDust();
  if (gl) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
    const seed = new Float32Array(DUST);
    for (let i = 0; i < DUST; i++) { seed[i] = Math.random(); dust.delay[i] = Math.random() * 0.45; }
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uWarm: { value: 0 }, uScale: { value: 1 }, uCol: { value: new THREE.Color(1, 0.78, 0.42) } },
      vertexShader: `
        attribute float aSeed; uniform float uTime; uniform float uScale; varying float vTw;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vTw = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 40.0);
          gl_PointSize = uScale * (1.6 + aSeed * 2.6) * (6.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uAlpha; uniform float uWarm; uniform vec3 uCol; varying float vTw;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d); a *= a;
          vec3 c = mix(vec3(0.62, 0.74, 1.0), uCol, uWarm);
          gl_FragColor = vec4(c * a * vTw * uAlpha, a * vTw * uAlpha);
        }`,
    });
    dust.pts = new THREE.Points(g, glowBlend(mat));
    dust.pts.frustumCulled = false;
    dust.pts.renderOrder = 5;
    world.add(dust.pts);
  }

  // ---------- стекло, свечение, текст, воспоминание ----------
  const glass = { k: 0, warm: 0 };
  let halo = null, textPlane = null, mediaPlane = null, op = { text: 0, side: 0 };   // op — видимость текста и остальных сторон
  let textCanvas = null, textTex = null, mediaTex = null, textBase = null, textLights = null, lightsT = 0;
  if (gl) {
    rings = makeRings();
    ball.add(rings);
    halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, "rgba(255,255,255,.9)"], [0.35, "rgba(255,255,255,.35)"], [1, "rgba(255,255,255,0)"]]), color: RIM_COLD.clone(), transparent: true, opacity: 0, depthWrite: false }));
    glowBlend(halo.material);
    halo.scale.setScalar(3.6);
    halo.position.z = -1.2;
    halo.renderOrder = 0;
    world.add(halo);
    // стороны по кругу: имя и слова → фигурка → фото или видео (если есть)
    textCanvas = document.createElement("canvas");
    textCanvas.width = textCanvas.height = 1024;
    textTex = new THREE.CanvasTexture(textCanvas);
    textTex.colorSpace = THREE.SRGBColorSpace;
    textTex.anisotropy = 4;
    textPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: textTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false }));
    textPlane.renderOrder = 4;
    ball.add(textPlane);
    mediaPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 1.58), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false, alphaMap: radialTex([[0, "#fff"], [0.72, "#fff"], [0.98, "#000"]]) }));
    mediaPlane.renderOrder = 4;
    mediaPlane.visible = false;
    ball.add(mediaPlane);
    ram = makeFigure();
    ram.userData.show(figureOf(figure).src, ACTS[figure]);
    ball.add(ram);
  }

  // стороны делят круг поровну; turn.k — на сколько плоская форма поворачивается сверх этого: при трёх сторонах
  // шаг 120°, а сердцу или леденцу нужно повернуться на 180°, чтобы снова встать к зрителю лицом
  const turn = { k: 0 };
  let sides = 1;
  function placeSides(instant) {
    const SH = SHAPES[form], list = [textPlane, figureOf(figure).src && ram, media && mediaPlane].filter(Boolean);
    sides = list.length;
    [textPlane, mediaPlane, ram].forEach((p) => { p.userData.on = list.includes(p); p.scale.setScalar(SH.side); });
    list.forEach((p, i) => {
      const a = (-Math.PI * 2 * i) / sides, z = 0.36 * SH.side;
      p.userData.a = a; p.rotation.y = a; p.position.set(Math.sin(a) * z, SH.mid, Math.cos(a) * z);
    });
    const k = SH.flat && sides === 3 ? 0.5 : 0;
    gsap.killTweensOf(turn);
    if (instant) turn.k = k; else gsap.to(turn, { k, duration: 0.7, ease: "sine.inOut" });
  }
  if (gl) placeSides(true);
  // насколько сторона повёрнута к зрителю: 0 — боком, 1 — лицом
  const facing = (p) => (!p.userData.on ? 0 : smooth((Math.cos(spin + p.userData.a) * Math.cos(tilt) - 0.5) / 0.35));

  // ---------- вспышка пульсара и луч ----------
  let flash = null, beam = null;
  if (gl) {
    flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, "rgba(255,255,255,1)"], [0.18, "rgba(200,220,255,.8)"], [0.5, "rgba(120,150,255,.25)"], [1, "rgba(80,100,255,0)"]]), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    glowBlend(flash.material);
    flash.renderOrder = 6;
    world.add(flash);
    const bg = new THREE.PlaneGeometry(1, 1);
    bg.translate(0, 0.5, 0);
    beam = new THREE.Mesh(bg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, 
      uniforms: { uGrow: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color("#cfe0ff") }, uWarm: { value: new THREE.Color("#ffd08a") } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uGrow; uniform float uAlpha; uniform vec3 uColor; uniform vec3 uWarm; varying vec2 vUv;
        void main() {
          float x = abs(vUv.x - 0.5) * 2.0;
          float core = exp(-x * x * 40.0), soft = exp(-x * x * 5.0) * 0.45;
          float head = smoothstep(uGrow + 0.02, uGrow - 0.12, vUv.y);
          float a = (core + soft) * head * uAlpha;
          gl_FragColor = vec4(mix(uColor, uWarm, vUv.y) * a, a);
        }`,
    }));
    glowBlend(beam.material);
    beam.renderOrder = 6;
    beam.visible = false;
    world.add(beam);
  }

  // ---------- геометрия экрана ----------
  function frameToScreen(fx, fy) {
    const vw = video.videoWidth || 1344, vh = video.videoHeight || 768;
    const k = Math.max(S.W / vw, S.H / vh);
    return { x: (S.W - vw * k) * 0.5 + fx * vw * k, y: (S.H - vh * k) * 0.5 + fy * vh * k };
  }
  const ray = new V3();
  function screenToWorld(x, y, z) {
    ray.set((x / S.W) * 2 - 1, -(y / S.H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    const t = (z - camera.position.z) / ray.z;
    return camera.position.clone().addScaledVector(ray, t);
  }
  // сфера стоит в начале координат, по экрану её двигает сдвиг кадра; slip — сколько ещё осталось доехать, px
  function aim() { camera.setViewOffset(S.W, S.H, S.W / 2 - S.cx, S.H / 2 - S.cy - S.slip, S.W, S.H); camera.updateProjectionMatrix(); }
  function layout(glide) {
    const was = S.cy + (S.slip || 0), size = S.W + "x" + S.H;
    gsap.killTweensOf(S);
    S.slip = 0;
    S.W = window.innerWidth; S.H = window.innerHeight;
    const pul = frameToScreen(PULSAR.x, PULSAR.y);
    S.px = pul.x; S.py = pul.y;
    const pr = (mode === "view" ? mine : panel).getBoundingClientRect();
    if (mode === "view" && !onHit) {
      // «Твоя сфера»: ровно посередине свободного места, кольца целиком в кадре
      const narrow = isNarrow(), left = narrow ? 0 : pr.right, right = S.W, top = narrow ? 66 : 0, bottom = narrow ? pr.top : S.H;
      S.cx = (left + right) / 2; S.cy = (top + bottom) / 2;
      S.r = Math.max(60, Math.min((right - left) / 2 / 1.42, (bottom - top) / 2 / (narrow ? 1.2 : 1.45), 330));
    } else if (mode === "view") {
      // подарок во льду — справа от текста, посередине высоты; на телефоне сверху по центру
      const narrow = isNarrow(), left = narrow ? 0 : Math.max(S.W * 0.44, 420), low = SHAPES[form].low || 1;
      S.cx = (left + S.W) / 2;
      S.r = Math.max(70, Math.min((S.W - left) / 2 / 1.42, S.H * (narrow ? 0.18 : 0.3), 330)) * (low > 1.2 ? 0.88 : 1);
      S.cy = narrow ? 74 + S.r * 1.25 : S.H / 2;
    } else if (isNarrow()) {
      // на шагах — под формой, готовая — над настройками; размер один и тот же, чтобы по дороге не менялся
      const low = S.H <= 700, top = UNDER, bottom = Math.max(top + 150, low ? S.H * 0.39 : S.H * 0.42 - 10), form3 = low ? 385 : 451;      // form3 — высота формы третьего шага
      S.r = Math.max(50, Math.min(S.W * 0.29, (bottom - top) * 0.33, (S.H - top - form3) * 0.36));
      S.cx = S.W / 2;
      S.cy = step === 4 ? (top + bottom) / 2 : Math.min((top + panel.offsetHeight + S.H) / 2, S.H - S.r * 1.12);
    } else {
      S.r = Math.max(90, Math.min(S.H * 0.22, 250, (S.py - 90) / 2.7));
      S.cy = S.py - S.r * 1.55;
      S.cx = Math.max(S.W / 2, pr.right + 28 + S.r * 1.45);
      if (S.cx + S.r * 1.2 > S.W) S.cx = S.W / 2;
    }
    S.r *= SHAPES[form].fit || 1;
    S.cx -= S.r * (SHAPES[form].shift || 0);
    S.cy += S.r * (SHAPES[form].drop || 0);
    S.cy -= S.r * 0.5 * Math.max(0, (SHAPES[form].low || 1) - 1.1);      // форма с палочкой ниже шара — поднимаем
    if (!gl) return;
    if (size !== S.W + "x" + S.H) renderer.setSize(S.W, S.H, false);
    if (bgTex) coverTexture(bgTex, video, S.W / S.H);
    if (mode === "view") viewBackdrop();
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.sqrt(1 + Math.pow(S.H / (2 * S.r * t), 2));
    camera.position.set(0, 0, d);
    S.d = d;
    camera.aspect = S.W / S.H;
    aim();
    camera.updateMatrixWorld();
    placeStarts();
    // вспышка и луч — от пульсара на горизонте
    const P = screenToWorld(S.px, S.py, 0);
    flash.position.copy(P);
    const to = new V3(0, -0.2, 0).sub(P);
    beam.position.copy(P);
    beam.scale.set(0.34, to.length(), 1);
    beam.rotation.z = Math.atan2(to.y, to.x) - Math.PI / 2;
    dust.pts.material.uniforms.uScale.value = Math.min(2, S.r / 120) * Math.min(renderer.getPixelRatio(), 2);
    if (glide === true && !reduced && Math.abs(was - S.cy) > 1) { S.slip = was - S.cy; aim(); gsap.to(S, { slip: 0, duration: 0.65, ease: "power2.inOut", onUpdate: aim }); }
  }
  // откуда летит каждый осколок: из темноты по краям экрана или от обломков в кадре
  // (случайные параметры заданы один раз — при смене размера окна траектории не «прыгают»)
  function placeStarts() {
    const spots = DEBRIS_SPOTS.map((s) => frameToScreen(s.x, s.y));
    [...frags, ...crystals].forEach((f, i) => {
      const r = f.rs;
      let x, y;
      if (f.crystal || i % 5 < 2) {
        const sp = spots[i % spots.length];
        x = sp.x + r.a * 14; y = sp.y + r.b * 8;
      } else {
        x = S.W * (i % 2 ? 1.02 + r.c * 0.1 : -0.02 - r.c * 0.1); y = S.H * (0.12 + r.d * 0.68);
      }
      f.start.copy(screenToWorld(x, y, r.z));
      f.ctrl.copy(f.start).add(f.home).multiplyScalar(0.5).add(new V3(r.a * 0.6, 0.5 + r.c * 0.9, r.b * 0.8));
    });
    // огоньки: с поля у горизонта (под пульсаром) — в сферу
    for (let i = 0; i < DUST; i++) {
      const r = dust.rs[i];
      const s = screenToWorld(r.x * S.W, S.py + r.y * S.H, r.z);
      dust.start.set([s.x, s.y, s.z], i * 3);
    }
  }

  // ---------- цвет сферы ----------
  // rimC, seamC — ореол и кольца в выбранном цвете; переход плавный
  let color = "amber", tintTw = null;
  const rimC = RIM_WARM.clone(), seamC = SEAM_WARM.clone();
  function setColor(id, instant) {
    color = colorOf(id);
    colorInputs.forEach((i) => { i.checked = i.value === color; });
    if (!gl) return;
    if (tintTw) tintTw.kill();
    const cur = shell.material.uniforms.uTint.value, a = cur.clone().elements.slice(), b = tintMatrix(color).elements;
    const su = shell.material.uniforms, y0 = [...su.uStyle.value.toArray(), ...su.uMore.value.toArray(), ...su.uDeep.value.toArray()], y1 = styleOf(color);
    const sn = snow.material.uniforms.uCol.value, s0 = sn.toArray(), s1 = COLORS[color].snow, st = { k: 0 };
    const apply = () => {
      for (let i = 0; i < 9; i++) cur.elements[i] = a[i] + (b[i] - a[i]) * st.k;
      setStyle(shell, y0.map((v, i) => v + (y1[i] - v) * st.k));
      sn.set(...s0.map((v, i) => v + (s1[i] - v) * st.k));
      rimC.copy(RIM_WARM).applyMatrix3(cur); seamC.copy(SEAM_WARM).applyMatrix3(cur);
      dust.pts.material.uniforms.uCol.value.setRGB(1, 0.78, 0.42).applyMatrix3(cur);
      beam.material.uniforms.uWarm.value.set("#ffd08a").applyMatrix3(cur);
    };
    if (instant) { st.k = 1; apply(); } else tintTw = gsap.to(st, { k: 1, duration: 0.9, ease: "sine.inOut", onUpdate: apply });
  }

  // ---------- форма и фигурка ----------
  function setForm(id) {
    id = shapeOf(id);
    formInputs.forEach((i) => { i.checked = i.value === id; });
    // на телефоне формы стоят лентой — выбранная должна быть видна
    requestAnimationFrame(() => formInputs.forEach((i) => {
      if (!i.checked) return;
      const l = i.parentElement, box = l.parentElement, a = l.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (b.width && (a.left < b.left || a.right > b.right)) box.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
    }));
    if (id === form) return;
    form = id;
    if (!gl) return;
    if (tintTw) tintTw.kill();
    makeBody();
    placeDust();
    placeSides(true);
    setColor(color, true);
    if (tuneLv) shell.material.uniforms.uSteps.value = steps3();
    [...frags, ...crystals].forEach((f) => { f.p = level >= 2 || (level === 1 && !restSet.includes(f)) ? 1 : 0; f.vis = level >= 2 ? 0 : 1; });
    if (running) layout();                       // заодно перерисует фон «Твоя сфера»
    if (level === 3) gsap.fromTo(shell.material.uniforms.uFlash, { value: 2.4 }, { value: 0, duration: 1, ease: "power2.out" });
  }
  // движение фигурки в окне: начинается, когда она повернулась к зрителю, и повторяется, пока на неё смотрят
  const act = { t0: 0 };
  function actTime(now, seen) {
    const a = ACTS[figure];
    if (!a || voice || reduced || level !== 3) { act.t0 = 0; return -1; }
    if (seen < 0.05) act.t0 = 0;
    else if (seen > 0.6 && (!act.t0 || now - act.t0 > (a.dur + 4) * 1000)) act.t0 = now;
    const t = act.t0 ? (now - act.t0) / 1000 : -1;
    return t < a.dur ? t : -1;
  }
  function setFigure(id) {
    figure = figureOf(id).id;
    figInputs.forEach((i) => { i.checked = i.value === figure; });
    if (!gl) return;
    ram.userData.show(figureOf(figure).src, ACTS[figure]);
    act.t0 = 0;
    placeSides(!running);
  }

  // ---------- уровни сферы: 0 — пусто, 1 — рваная полусфера, 2 — целая холодная, 3 — зажжённая ----------
  let level = 0;
  function setLevel(to, instant) {
    if (!gl) { level = to; return Promise.resolve(); }
    const from = level;
    level = to;
    // reduced motion: осколки не летают — проявляются и гаснут на своих местах
    const fast = instant;
    const flyIn = (list, delay0) => list.forEach((f) => {
      gsap.killTweensOf(f, "p,vis");
      if (fast) { f.p = 1; f.vis = 1; return; }
      if (reduced) { f.p = 1; gsap.fromTo(f, { vis: 0 }, { vis: 1, duration: 0.9, ease: "sine.inOut" }); return; }
      gsap.to(f, { p: 1, duration: rnd(1.5, 2.3), delay: delay0 + rnd(0, 0.55), ease: "power3.inOut" });
    });
    const flyOut = (list) => list.forEach((f) => {
      gsap.killTweensOf(f, "p,vis");
      if (fast) { f.p = 0; f.vis = 1; return; }
      if (reduced) { gsap.to(f, { vis: 0, duration: 0.6, ease: "sine.inOut", onComplete: () => { f.p = 0; f.vis = 1; } }); return; }
      f.vis = 1;
      gsap.to(f, { p: 0, duration: rnd(1.0, 1.5), delay: rnd(0, 0.3), ease: "power2.in" });
    });
    const tw = (target, vars) => { gsap.killTweensOf(target, Object.keys(vars).join(",")); return fast ? gsap.set(target, vars) : gsap.to(target, { ...vars, duration: vars.duration || 0.9, ease: vars.ease || "sine.inOut" }); };
    let wait = 0;
    if (to >= 1 && from < 1) {
      flyIn(bowl(), 0);
      tw(dust, { p: 1, duration: reduced ? 1.2 : 2.6, ease: "power2.inOut" });
      wait = reduced ? 1.0 : 2.9;
    }
    if (to >= 2 && from < 2) {
      setText(false);
      flyIn(restSet, 0);
      // сфера смыкается: осколки срастаются в целое стекло, внутри едва различим текст
      const t0 = fast ? 0 : reduced ? 0.9 : 2.6;
      gsap.delayedCall(fast ? 0 : t0, () => {
        if (level < 2) return;
        // сфера смыкается: осколки становятся гранями кристалла, швы между ними вспыхивают светом
        tw([...frags, ...crystals], { vis: 0, duration: 0.6 });
        if (!fast) gsap.fromTo(shell.material.uniforms.uFlash, { value: 2.6 }, { value: 0, duration: 1.2, ease: "power2.out" });
        tw(glass, { k: 1, duration: 1.1 });
        tw(op, { text: 0.07, duration: 1.4 });
      });
      wait = t0 + 1.2;
    }
    if (to < 2 && from >= 2) {
      // обратно на шаг 2: стекло снова распадается на осколки, верхние улетают
      tw([...frags, ...crystals], { vis: 1, duration: 0.4 });
      tw(glass, { k: 0, duration: 0.5 });
      tw(op, { text: 0, duration: 0.4 });
      if (fast) flyOut(restSet); else gsap.delayedCall(0.45, () => { if (level < 2) flyOut(restSet); });
      wait = reduced ? 1.1 : 1.9;
    }
    if (to < 1 && from >= 1) {
      flyOut(bowl());
      tw(dust, { p: 0, duration: reduced ? 0.6 : 1.4, ease: "power2.in" });
      wait = reduced ? 0.7 : 1.7;
    }
    if (to === 3) wait = ignite(fast || reduced);
    if (to === 2 && from === 3) {
      setText(false);
      tw(glass, { warm: 0, duration: 0.9 });
      tw(dust, { warm: 0, glow: 0, duration: 0.9 });
      tw(op, { text: 0.07, duration: 0.6 });
      tw(op, { side: 0, duration: 0.5 });
      wait = 1.0;
    }
    return new Promise((res) => gsap.delayedCall(fast ? 0.05 : wait, res));
  }

  // зажечь: пульсар вспыхивает, луч бьёт в сферу, холодное стекло становится тёплым янтарным
  function ignite(fast) {
    setText(true);
    setMediaSide();
    const tl = gsap.timeline();
    if (!fast) {
      flash.visible = beam.visible = true;
      tl.fromTo(flash.material, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: "power2.out" }, 0)
        .fromTo(flash.scale, { x: 0.3, y: 0.3 }, { x: 2.6, y: 2.6, duration: 0.5, ease: "power2.out" }, 0)
        .to(flash.material, { opacity: 0, duration: 0.9, ease: "power1.in" }, 0.35)
        .fromTo(beam.material.uniforms.uAlpha, { value: 0 }, { value: 1.2, duration: 0.12 }, 0.12)
        .fromTo(beam.material.uniforms.uGrow, { value: 0 }, { value: 1.05, duration: 0.38, ease: "power2.in" }, 0.12)
        .to(beam.material.uniforms.uAlpha, { value: 0, duration: 0.9, ease: "power1.in" }, 0.9)
        .add(() => { flash.visible = beam.visible = false; }, 1.9);
    }
    const at = fast ? 0 : 0.45, d = fast ? 1.2 : 1.7;
    tl.to(glass, { warm: 1, duration: d, ease: "sine.inOut" }, at)
      .to(dust, { warm: 1, glow: 1, duration: d }, at)
      .to(op, { text: 1, duration: d * 0.8, ease: "power1.in" }, at + d * 0.3)
      .to(op, { side: 1, duration: d * 0.8 }, at + d * 0.3);
    return (fast ? 1.2 : 2.4);
  }

  // ---------- текст внутри сферы ----------
  async function setText(warm) {
    if (!gl) return;
    try { await Promise.all([document.fonts.load('600 120px "Cormorant Garamond"', "Aя")]); } catch (e) { /* шрифт по умолчанию */ }
    if (warm) {
      if (!textBase) { textBase = document.createElement("canvas"); textBase.width = textBase.height = textCanvas.width; }
      textLights = drawText(textBase, nameIn.value.trim(), textIn.value.trim(), true);
      drawLights(textCanvas, textBase, textLights, performance.now() / 1000);
    } else {
      textLights = null;
      drawText(textCanvas, nameIn.value.trim(), textIn.value.trim(), false);
    }
    textTex.needsUpdate = true;
  }

  // ---------- воспоминание: фото или видео ----------
  function setMediaSide() {
    if (!gl) return;
    if (mediaTex) { mediaTex.dispose(); mediaTex = null; }
    placeSides(true);
    mediaPlane.visible = false;
    if (!media) return;
    if (media.kind === "image") {
      const c = document.createElement("canvas");
      c.width = c.height = 1024;
      drawCover(c.getContext("2d"), media.bitmap, 1024, 1024);
      mediaTex = new THREE.CanvasTexture(c);
    } else {
      mediaTex = new THREE.VideoTexture(media.el);
      coverTexture(mediaTex, media.el, 1);
      tryPlay(media.el);
    }
    mediaTex.colorSpace = THREE.SRGBColorSpace;
    mediaPlane.material.map = mediaTex;
    mediaPlane.material.needsUpdate = true;
    mediaPlane.visible = true;
  }

  // ---------- кадр ----------
  let paused = false;             // поверх открыта галерея дизайнов
  let raf = 0, last = 0, spin = 0, tilt = 0, vel = 0.12, drag = null, readyT = 0, face = null;      // face — сторона, к которой сейчас поворачиваемся
  const tmpQ = new THREE.Quaternion(), qI = new THREE.Quaternion(), tmpV = new V3(), tmpC = new THREE.Color(), tmpR = new THREE.Color();
  function placeFrag(f) {
    const e = f.p;
    const u = 1 - e;
    tmpV.copy(f.start).multiplyScalar(u * u).addScaledVector(f.ctrl, 2 * u * e).addScaledVector(f.home, e * e);
    f.mesh.position.copy(tmpV);
    tmpQ.copy(f.q0).slerp(f.crystal ? f.hq : qI, e);
    f.mesh.quaternion.copy(tmpQ);
    f.mesh.scale.setScalar(f.s0 + (1 - f.s0) * e);
    // осколок проявляется из темноты в начале пути
    const a = Math.min(1, e / 0.12) * f.vis;
    f.mesh.visible = a > 0.004;
    f.mesh.material.opacity = a;
    f.mesh.material.transparent = a < 0.999;
    f.mesh.material.depthWrite = a > 0.999;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (paused || (rec && rec.off)) return;       // при записи по кадрам время ведёт она
    if (rec && rec.show && rec.hold != null && rec.t0 && !(rec.dirty > 0 && rec.dirty--)) { last = now; return; }      // ролик на паузе: рисуем только после перемотки
    paint(now);
  }
  function paint(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const t = now / 1000;
    // ролик: чем сейчас распоряжается постановка; warm — насколько сфера зажжена в этом кадре
    const rt = !rec || !rec.t0 ? 0 : rec.hold != null ? rec.hold : (now - rec.t0) / 1000, D = rec ? direct(rt, rec.plan, rec.near) : null, warm = D ? D.warm : glass.warm;
    for (const f of frags) placeFrag(f);
    for (const f of crystals) placeFrag(f);
    // огоньки
    const pos = dust.pts.geometry.attributes.position;
    for (let i = 0; i < DUST; i++) {
      const e0 = reduced ? 1 : Math.min(1, Math.max(0, (dust.p - dust.delay[i]) / (1 - 0.45)));   // reduced motion: без подъёма
      const e = e0 * e0 * (3 - 2 * e0);
      const lift = Math.sin(e * Math.PI) * 0.9;
      const k = i * 3;
      const wob = 0.025 * Math.sin(t * 0.7 + i);
      pos.array[k] = dust.start[k] + (dust.end[k] - dust.start[k]) * e + wob;
      pos.array[k + 1] = dust.start[k + 1] + (dust.end[k + 1] - dust.start[k + 1]) * e + lift;
      pos.array[k + 2] = dust.start[k + 2] + (dust.end[k + 2] - dust.start[k + 2]) * e;
    }
    pos.needsUpdate = true;
    const du = dust.pts.material.uniforms;
    du.uTime.value = t;
    du.uAlpha.value = Math.min(1, dust.p * 3) * (0.55 + 0.45 * dust.glow) * (1 - 0.35 * glass.k * (1 - dust.glow)) * (1 - 0.6 * warm);
    du.uWarm.value = dust.warm;
    // огоньки на буквах мигают (обновление текстуры ~15 раз в секунду, только когда текст виден)
    if (textLights && textLights.length && textPlane.material.opacity > 0.03 && now - lightsT > 66) {
      lightsT = now;
      drawLights(textCanvas, textBase, textLights, t);
      textTex.needsUpdate = true;
    }
    // орбитальные кольца
    // у радужной сферы кольца и ореол переливаются
    const rb = shell.material.uniforms.uStyle.value.x;
    if (rb > 0) { tmpR.setHSL((t * 0.06) % 1, 0.9, 0.66); rimC.lerp(tmpR, rb); seamC.lerp(tmpR, rb); }
    tmpC.copy(SEAM_COLD).lerp(seamC, warm);
    for (const r of rings.children) {
      const u = r.material.uniforms;
      u.uK.value = glass.k; u.uTime.value = t; u.uColor.value.copy(tmpC);
    }
    rings.visible = glass.k > 0.002;
    rings.scale.setScalar(0.86 + 0.14 * glass.k);
    rings.children[0].rotation.z = t * 0.11;
    rings.children[1].rotation.z = -t * 0.07;
    // настоящее свечение даёт glow; ореол — для сборки и для телефона
    halo.material.opacity = Math.max(dust.p * 0.18, glass.k * 0.22) * (lite ? 1 : 0.55) * (1 - warm) + warm * (lite ? 0.6 : 0);
    halo.material.color.copy(RIM_COLD).lerp(rimC, warm);
    // запись открытки: полный оборот (сначала текст, потом воспоминание), в конце — яркая вспышка
    let fl = 0;
    if (D) {
      spin = rec.spin0 + D.spin; tilt = D.tilt; fl = Math.min(1, D.boost * 0.7);
      shell.material.uniforms.uFlash.value = D.flash;
      rec.onProgress(Math.min(1, rt / rec.len));
    }
    halo.scale.setScalar(3.6 * (1 + fl * 0.7));
    // готовая сфера медленно вращается; её можно крутить мышью или пальцем
    if (rec) { /* вращение задаёт запись */ }
    else if (level === 3 && glass.warm > 0.98) {
      readyT += dt;
      if (!drag) {
        vel += (0.16 - vel) * Math.min(1, dt * 2.2);     // после броска быстро успокаивается к медленному вращению
        spin += vel * dt;
        if (face && now > face.t) face = null;
        if (face) { const T = Math.PI * 2, d = -face.p.userData.a - spin; spin += (d - Math.round(d / T) * T) * Math.min(1, dt * 3.5) - vel * dt; }
        tilt += (0 - tilt) * Math.min(1, dt * 1.5);
      }
    }
    else if (!drag) {
      // вне готового состояния сфера плавно разворачивается лицом (текстом) к зрителю
      const front = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
      spin += (front - spin) * Math.min(1, dt * 2.5);
      tilt += (0 - tilt) * Math.min(1, dt * 2.5);
    }
    ball.rotation.set(tilt, spin, 0);
    body.rotation.y = spin * turn.k;
    // хрусталь, снег и стороны
    const fT = facing(textPlane), fM = facing(mediaPlane), fR = ram.material.uniforms.uMap.value ? facing(ram) : 0;
    const said = rec ? (rec.t0 && voice && rec.plan.voiceAt ? rt - rec.plan.voiceAt : -1) : speak ? (now - speak.t0) / 1000 : -1, talk = said >= 0 ? loud(voice, said) : 0;      // огонь вспыхивает в такт словам
    const lull = said < 0 ? 0 : Math.max(0, Math.min(1, said / 0.4, (voice.dur + 0.3 - said) / 0.4));
    const calm = (D ? D.text : 1) * Math.max(fT * smooth(op.text * 1.4), fM * 0.5 * op.side, fR * 0.95 * op.side);
    const su = shell.material.uniforms;
    su.uTime.value = t; su.uK.value = glass.k; su.uWarm.value = warm; su.uCalm.value = calm; su.uBoost.value = (D ? D.boost : fl * 1.5) + talk * 0.75;
    shell.visible = glass.k > 0.002;
    if (D) { shell.visible = D.body; su.uGap.value = D.gap; su.uSeam.value = D.seam; su.uCut.value = D.cut; su.uWave.value = D.wave; su.uWaveK.value = D.waveK; snow.visible = D.body && warm > 0.01 && D.gap < 0.02; rings.visible = D.body && D.gap < 0.5 && !D.toy; }
    else if (su.uCut.value > -8 || su.uWaveK.value) { su.uGap.value = su.uWaveK.value = 0; su.uCut.value = -9; }
    shell2.visible = shell.visible && su.uCut.value > -8;
    if (parts) { parts.visible = shell.visible; parts2.visible = shell2.visible; }
    if (ice) ice.step(dt, t);
    textPlane.material.opacity = op.text * fT * (D ? D.text : 1);
    mediaPlane.material.opacity = op.side * fM * (D ? D.text : 1);
    ram.material.uniforms.uK.value = op.side * fR * (D ? D.text : 1); ram.material.uniforms.uTime.value = t; ram.material.uniforms.uTalk.value = talk; ram.material.uniforms.uLull.value = lull;
    ram.material.uniforms.uT.value = D ? (rec.plan.act && rt >= rec.plan.actAt && rt < rec.plan.actAt + ACTS[rec.plan.act].dur ? rt - rec.plan.actAt : -1) : actTime(now, op.side * fR);
    ram.visible = op.side * fR > 0.002;
    snow.visible = warm > 0.01 && glass.k > 0.01 && (!D || (D.body && D.gap < 0.02));
    if (snow.visible) {
      const nu = snow.material.uniforms;
      nu.uK.value = warm * glass.k; nu.uTime.value = t; nu.uCalm.value = Math.max(fT, fR, fM) * op.text;
      snow.userData.step(dt, t, reduced || rec ? 0 : Math.max(-1.6, Math.min(1.6, vel - 0.16)));
    }
    // до готовности сфера чуть покачивается
    world.position.y = level === 3 ? 0 : 0.025 * Math.sin(t * 0.9);
    // в конце ролика предмет качается на нити вместе с ней
    if (D) { world.rotation.z = D.sway; world.position.x = 6 * Math.sin(D.sway); world.position.y += 6 * (1 - Math.cos(D.sway)); rec.film.world.position.copy(world.position); rec.film.world.rotation.z = D.sway; }
    else if (world.rotation.z) world.rotation.z = world.position.x = 0;
    if (away.k > 0) {                             // «Вернуться домой»: сфера улетает в пульсар
      tmpP.copy(flash.position);
      world.position.set(tmpP.x * away.k, tmpP.y * away.k + 0.5 * Math.sin(Math.PI * away.k), tmpP.z * away.k);
      world.scale.setScalar(Math.max(0.001, 1 - away.k));
    }
    snow.material.uniforms.uScale.value = snowScale(renderer.getPixelRatio() * S.H, camera);
    if (!(rec && rec.show)) { if (viewWall) { spillOn(viewWall, 0.8 + 0.6 * talk, warm); viewWall.update(renderer, t); } else if (night) night.update(renderer, t, warm, rimC); }
    if (rec && (rec.show || (rec.t0 && rec.odd++ % (rec.off ? 15 : 3)))) { /* экран закрыт роликом; при записи силы нужны ему — экран обновляем реже */ }
    else if (glow) glow.render(scene, camera, backdrop, 1 + fl * 1.6);
    else { scene.background = backdrop; renderer.render(scene, camera); scene.background = null; }
    if (!rec) tuneQuality(dt);
    if (rec) {
      // второй холст 1280×720: свой фон (та же петля обломков, кадрирование 16:9) и своё окружение
      if (!rec.t0 && rec.bg.isVideoTexture) rec.bg.needsUpdate = true;      // прогрев: сразу загрузить текущий кадр фона во второй холст
      const env = scene.environment;
      scene.environment = null;                    // окружение нужно только осколкам, а их уже нет
      // камера, свет и обстановка этого кадра
      const SH = SHAPES[form], cam = rec.camera, film = rec.film, lamp = D.warm * (0.9 + 0.9 * D.boost + 0.9 * talk);
      const aimX = (SH.shift || 0) * Math.cos(body.rotation.y + spin) * (1 - D.push), aimY = (SH.drop || 0) * (1 - D.push) + (SH.mid || 0) * D.push;
      film.camera(cam, D, rec.dist, tmpP.set(aimX, aimY, 0), rec.half);
      snow.material.uniforms.uScale.value = snowScale(CARD.h * (rec.px || 1), cam);
      film.step(D, rt, rimC, (0.72 * SH.side * D.zoom) / rec.half / 2);
      const px = -Math.sin(D.yaw) * 0.055, py = Math.sin(D.pitch) * 0.05, zoom = 1.13 + 0.10 * (Math.min(D.zoom, 3) - 1);      // фон дальше сферы и движется меньше неё
      if (rec.wall) { const u = rec.wall.u; spillOn(rec.wall, lamp, 1); u.zoom.value = zoom; u.pan.value.set(px * rec.panK, py); u.fall.value = D.snow; rec.wall.update(rec.renderer, t); }
      else if (rec.night) { const u = rec.night.u; tmpP.set(0, 0, 0).project(cam); rec.night.layout(CARD.w, CARD.h, { x: (tmpP.x + 1) * CARD.w / 2, y: (1 - tmpP.y) * CARD.h / 2, r: Math.max(30, rec.rr * Math.min(D.zoom, 3)) }, 1); u.power.value = 1 + 1.6 * lamp; u.fall.value = D.snow; u.pan.value.set(px * 3, -py * 3); rec.night.update(rec.renderer, t, D.warm, rimC); }
      tmpP.set(0, -(SH.low || 1.02) - 0.03, 0).project(cam);
      halo.visible = false;                        // в открытке свечение настоящее и на телефоне
      film.front.visible = film.world.visible = true;
      if (!rec.t0) { film.warm(); shell2.visible = true; if (parts2) parts2.visible = true; }
      rec.glow.render(scene, cam, rec.bg, 0.9 + D.boost * 1.1, { floor: (tmpP.y + 1) / 2, shine: rec.shine * Math.min(1, D.base * 1.4) * (1 - D.push), ex: rec.t0 ? D.ex : 0, vignette: 0.55, base: D.base, fires: D.fires });
      film.front.visible = film.world.visible = false;
      halo.visible = true;
      scene.environment = env;
      // прогрев: пара кадров, пока фон-видео загрузится во второй холст, — потом запись (без чёрного кадра)
      if (rec.off) { /* кадры отсчитывает renderCard */ }
      else if (rec.show) { if (rec.once && rec.t0 && rt >= rec.len) $("#film").close(); else if (!rec.t0 || rt >= rec.len) { if (rec.t0 || (++rec.warm >= 2 && rec.sound !== undefined)) { rec.t0 = now; rec.prev = 0; filmSound(0); filmCtl.hidden = false; filmLoad.hidden = true; } } else tuneFilm(now); }      // по кругу
      else if (!rec.t0) { if (++rec.warm >= 3 && video.readyState >= 2 && rec.sound !== undefined) { rec.t0 = now; rec.recorder.start(250); if (rec.mix) filmSound(0); } }
      else if (rt >= rec.len + 0.25 && !rec.stopping) stopRec();   // небольшой запас: запуск записи занимает доли секунды
    }
  }

  // свет сферы на обстановке: k — сила, w — насколько зажжена
  function spillOn(wall, k, w) { wall.u.spill.value.set(rimC.r, rimC.g, rimC.b).multiplyScalar(k * w); }
  const snowScale = (h, cam) => h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
  // ролик на слабом устройстве: сначала огонь проще, потом холст меньше
  function tuneFilm(now) {
    const dt = rec.prev ? now - rec.prev : 0;
    rec.prev = now;
    if (!dt || dt > 400 || rec.hold != null) return;
    rec.lagT = (rec.lagT || 0) + dt;
    if ((rec.lagN = (rec.lagN || 0) + 1) < 24) return;
    const avg = rec.lagT / rec.lagN;
    rec.lagT = rec.lagN = 0;
    if (avg < 27 || (rec.lite || 0) >= 4) return;
    rec.lite = (rec.lite || 0) + 1;
    const steps = shell.material.uniforms.uSteps;
    steps.value = Math.max(9, steps.value - 5);
    rec.px = [1, 1, 0.8, 0.64, 0.5][rec.lite];
    rec.renderer.setPixelRatio(rec.px); rec.film.scale(rec.px);
  }
  // не успеваем за экраном — делаем огонь проще, потом картинку чуть менее чёткой
  let slowT = 0, slowN = 0, tuneLv = 0;
  const steps3 = () => (lite ? [18, 14, 11, 9] : [28, 20, 15, 12])[tuneLv];
  function tuneQuality(dt) {
    if (!shell.visible || document.hidden) { slowT = slowN = 0; return; }
    slowT += dt;
    if (++slowN < 45) return;
    const avg = slowT / slowN;
    slowT = slowN = 0;
    if (avg < 0.026 || tuneLv >= 3) return;
    tuneLv++;
    shell.material.uniforms.uSteps.value = steps3();
    if (tuneLv === 3 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); layout(); }
  }

  // ---------- видеооткрытка: запись по кадрам (record.js) или MediaRecorder, 1280×720 ----------
  // формат ролика: на телефоне сразу вертикальный, на компьютере горизонтальный; переключатель — рядом с «Посмотреть ролик»
  let CARD = portrait() ? TALL : WIDE;
  const fmtInputs = [...document.querySelectorAll("[data-fmt]")];
  function setFormat(tall) {
    CARD = tall ? TALL : WIDE;
    fmtInputs.forEach((i) => { i.checked = (i.value === "tall") === tall; });
    pickCard();
  }
  let rec = null, card = null;          // card — готовый файл { blob, name, type, bg } для выбранного фона
  // фон открытки — из галереи (walls.js); записанные открытки помним по фону и цвету
  let cardBg = "none", cards = {}, wallImgs = {};
  const cardKey = () => `${cardBg} ${color} ${form} ${figure}${CARD === TALL ? " tall" : ""}`;
  function setCardBg(kind) {
    cardBg = wallOf(kind).id;
    pickCard();
    bgInputs.forEach((i) => { i.checked = i.value === cardBg; });
    if (mode === "view" && running) viewBackdrop(true);
    else if (wallOf(cardBg).src) loadWall().catch(() => {});
  }
  function pickCard() {
    if (step === 4 && !rec) showError("");          // сферу поменяли — прежнее замечание уже не про неё
    card = cards[cardKey()] || null;            // такая уже записана — отдаётся без новой записи
    [shareBtn, mineShare].forEach((b) => b.classList.toggle("is-ready", !!card));
  }
  fmtInputs.forEach((i) => i.addEventListener("change", () => { if (i.checked && !rec) setFormat(i.value === "tall"); }));
  setFormat(CARD === TALL);
  const wallView = createWallView({ tall: () => CARD === TALL, onPick(id) { const i = bgInputs.find((x) => x.value === id); if (i && !i.checked) { i.checked = true; i.dispatchEvent(new Event("change")); } } });
  root.querySelectorAll("[data-wall-zoom]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (!rec) wallView(b.dataset.wallZoom); }));
  bgInputs.forEach((i) => i.addEventListener("change", () => { if (!i.checked || rec) return; setCardBg(i.value); if (store && savedId) store.patch(savedId, { bg: cardBg }).catch(() => {}); }));
  function pickColor(id) {
    if (rec) return;
    setColor(id);
    pickCard();
    if (store && savedId) store.patch(savedId, { color }).catch(() => {});
  }
  colorInputs.forEach((i) => i.addEventListener("change", () => { if (i.checked) pickColor(i.value); }));
  function pickForm(id) {
    if (rec || busy) return;
    setForm(id);
    pickCard();
    if (store && savedId) store.patch(savedId, { form }).catch(() => {});
  }
  function pickFigure(id) {
    if (rec || busy) return;
    setFigure(id);
    if (gl && figureOf(figure).src) face = { p: ram, t: performance.now() + 5000 };      // сразу показываем, что выбрали
    pickCard();
    if (store && savedId) store.patch(savedId, { figure }).catch(() => {});
  }
  formInputs.forEach((i) => i.addEventListener("change", () => { if (i.checked) pickForm(i.value); }));
  figInputs.forEach((i) => i.addEventListener("change", () => { if (i.checked) pickFigure(i.value); }));
  galleryBtns.forEach((b) => b.addEventListener("click", () => {
    if (rec || !onGallery) return;
    paused = true;
    onGallery({ color, form }, (c, f) => { pickForm(f); pickColor(c); }, () => { paused = false; last = 0; });
  }));
  // картинка выбранного фона; для чёрного и космоса — null
  function loadWall(film) {      // film — для ролика: у вертикального может быть своя картинка
    const w = wallOf(cardBg);
    if (!w.src) return Promise.resolve(null);
    const src = film && CARD === TALL && w.tallSrc ? w.tallSrc : w.src;
    if (!wallImgs[src]) {
      const im = new Image();
      im.src = src;
      wallImgs[src] = im.decode().then(() => im).catch(() => {
        delete wallImgs[src];
        throw Object.assign(new Error("bg"), { userText: "Фон не загрузился. Попробуй ещё раз или выбери другой." });
      });
    }
    return wallImgs[src];
  }
  // { bg — цвет или текстура, wall — живая картинка (её надо рисовать каждый кадр) }
  function cardBackground(img) {
    const w = wallOf(cardBg);
    if (img) {
      const wall = createWall(w, img, { still: reduced, tall: CARD === TALL }), T = wall.texture;
      coverTexture(T, wall, CARD.w / CARD.h, wall.at);
      wall.u.cen.value.set(T.offset.x + T.repeat.x / 2, T.offset.y + T.repeat.y / 2);
      return { bg: wall.texture, wall };
    }
    if (w.id === "none") { const night = createNight({ still: reduced }); return { bg: night.texture, night }; }      // темнота с мерцающими снежинками
    if (w.color) {
      const wall = createWall(w, null, { still: reduced, tall: CARD === TALL });
      coverTexture(wall.texture, wall, CARD.w / CARD.h);
      return { bg: wall.texture, wall };
    }
    const t = new THREE.VideoTexture(video);
    t.colorSpace = THREE.SRGBColorSpace;
    coverTexture(t, video, CARD.w / CARD.h);
    return { bg: t };
  }
  function recorderType() {
    if (!window.MediaRecorder) return null;
    // MP4 с H.264 (открывается везде, включая QuickTime и мессенджеры); иначе WebM;
    // MP4 с другим кодеком (VP9) — только если больше ничего нет
    const types = ['video/mp4;codecs="avc1.42E01E,mp4a.40.2"', 'video/mp4;codecs="avc1.4D401F,mp4a.40.2"', "video/mp4;codecs=avc1",
      "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    return types.find((t) => MediaRecorder.isTypeSupported(t)) || null;
  }
  // верх предмета: туда в конце ролика крепится нить
  function topOf() {
    const was = ball.rotation.clone(), things = parts ? [shell, parts] : [shell], ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    ball.rotation.set(0, 0, 0); world.updateMatrixWorld(true);
    let y = -9;
    // над серединой: у барашка выше всего голова, а висеть он должен за спину
    for (const [dx, dz] of [[0.004, 0.003], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]]) { ray.set(tmpP.set(dx, world.position.y + 4, dz).clone(), down); const h = ray.intersectObjects(things, true)[0]; if (h) y = Math.max(y, h.point.y); }
    if (y < -8) y = new THREE.Box3().setFromObject(shell).max.y;
    ball.rotation.copy(was); world.updateMatrixWorld(true);
    return y - world.position.y;
  }
  // сцена открытки 1280×720 или 720×1280 на своём холсте: для записи и для просмотра
  function cardStage(cv, img, still) {
    cv.width = CARD.w; cv.height = CARD.h;
    let r2;
    try { r2 = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false }); } catch (e) { return null; }
    r2.setPixelRatio(1);
    r2.setSize(CARD.w, CARD.h, false);
    r2.outputColorSpace = THREE.SRGBColorSpace;
    r2.toneMapping = THREE.NoToneMapping;
    const cam = new THREE.PerspectiveCamera(camera.fov, CARD.w / CARD.h, 0.1, 4000), space = cardBg === "space";
    const tall = CARD === TALL, rr = (tall ? 226 : space ? 215 : 240) * ((SHAPES[form].low || 1) > 1.2 ? 0.9 : 1) * (SHAPES[form].fit || 1), t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const dist = Math.sqrt(1 + Math.pow(CARD.h / (2 * rr * t), 2));
    cam.setViewOffset(CARD.w, CARD.h, 0, space ? (tall ? 190 : 68) : 0, CARD.w, CARD.h);      // в космосе — над пульсаром
    cam.updateProjectionMatrix();
    const { bg, wall, night } = cardBackground(img), g2 = makeGlow(r2, lite ? 0 : 4), plan = hang(cardPlan(), space ? (2 * (tall ? 190 : 68)) / CARD.h : 0), film = createFilm({ top: topOf(), name: nameIn.value.trim(), many: you.value, lite, plan, colors: COLORS[color].mist, media, still, asp: CARD.w / CARD.h, snow: !wallOf(cardBg).plain });
    const half = CARD.h / 2 / rr, halfW = half * CARD.w / CARD.h, near = tall ? halfW / (0.64 * SHAPES[form].side) : half / (0.80 * SHAPES[form].side);      // near — чтобы сторона заняла весь экран
    {
      const g = document.createElement("canvas").getContext("2d"), W = textCanvas.width, side = SHAPES[form].side, L = layoutText(g, W, nameIn.value.trim(), textIn.value.trim());
      const top = L.names.length ? L.names[0][1] - L.ns * 0.75 : L.y0, low = L.y0 + (L.names.length ? L.ns * 0.2 + 40 : 0) + L.lh * L.lines.length, ext = Math.max(W / 2 - top, low - W / 2) / W * 1.8 * side;
      const fit = (e, h) => Math.max(1, h / (e * 1.07 + (0.36 * side * h) / dist));
      plan.nearText = tall ? Math.min(fit(ext, half), fit(0.76 * side, halfW)) : fit(ext, half); plan.nearFig = fit(0.76 * side, tall ? halfW : half);      // слова чуть ближе к камере, чем середина сферы
    }
    scene.add(film.front, film.world);
    // оборот начинается с лицевой стороны (текст к зрителю)
    spin = Math.round(spin / (Math.PI * 2)) * Math.PI * 2; drag = null;
    return { t0: 0, warm: 0, odd: 0, plan, near, half, len: plan.len, renderer: r2, camera: cam, bg, wall, night, film, dist, rr, panK: wall ? wall.texture.repeat.x : 1, shine: space ? 0 : img ? 0.20 : 0.55, glow: g2, spin0: spin,
      dispose() { g2.dispose(); film.dispose(); if (night) night.dispose(); else if (wall) wall.dispose(); else if (bg.dispose) bg.dispose(); r2.dispose(); } };
  }
  let making = null;
  function makePostcard(onProgress, img) {
    if (card) return Promise.resolve(card);
    if (rec) return rec.promise;
    if (!making) making = renderCard(onProgress, img).finally(() => { making = null; });
    return making;
  }
  const keepCard = (blob, ext, kind, key, look) => {
    card = { blob, name: `Сфера для ${fileSafe(nameIn.value.trim()) || "тебя"}.${ext}`, type: blob.type, bg: kind, rev: revNow(), ...look };
    cards[key] = card;
    if (store && savedId && !bare) store.patch(savedId, CARD === TALL ? { cardTall: card } : { card }).catch(() => {});     // «скачать открытку снова» — без новой записи
    return card;
  };
  const cancelled = () => Object.assign(new Error("cancelled"), {});
  // запись по кадрам (record.js): ролик рисуется по своему времени, а не по часам
  async function renderCard(onProgress, img) {
    const plan = cardPlan(), bitrate = Math.round(Math.min(9e6, (32e6 * 8) / plan.len)), kind = cardBg, key = cardKey(), look = { color, form, figure };
    const R = gl ? await import("./record.js").catch(() => null) : null;
    const kit = R && await R.prepare({ w: CARD.w, h: CARD.h, bitrate, video: media && media.kind === "video" ? media.blob : null });
    if (!running || rec) throw cancelled();
    const st = kit && cardStage(document.createElement("canvas"), img, kit.reader && kit.reader.still);
    if (!st) return recordLive(onProgress, img);
    let done, fail;
    const mine = rec = Object.assign(st, { off: true, onProgress() {}, promise: new Promise((r, f) => { done = r; fail = f; }), cancelled: false }), map = mediaPlane.material.map;
    mine.promise.catch(() => {});
    let blob = null, failed = false;
    try {
      onProgress(0);
      if (st.film.video) { const v = mediaPlane.material.map = st.film.video; v.repeat.copy(map.repeat); v.offset.copy(map.offset); }      // в сфере — те же кадры, что и во весь экран
      const [sound] = await Promise.all([mixFilm(plan, 48000), st.film.loaded]);
      const v0 = performance.now(), M = plan.media;
      if (!mine.cancelled) { paint(v0); paint(v0 + 1); }             // прогрев
      mine.t0 = v0; last = v0;
      const steps = shell.material.uniforms.uSteps;
      blob = await R.render({
        kit, canvas: st.renderer.domElement, fps: CARD.fps, len: plan.len, bitrate, sound, from: M ? M.open : 0, dur: M ? M.heal + 0.3 - M.open : 0,
        paint: (t) => paint(v0 + t * 1000), show: (c) => st.film.show(c), stopped: () => mine.cancelled, onProgress,
        onSlow() { if (steps.value > 11) steps.value = Math.max(11, steps.value - 4); },      // слабая видеокарта: огонь чуть проще, зато быстрее
      });
    } catch (e) { failed = !mine.cancelled; }
    mediaPlane.material.map = map;
    shell.material.uniforms.uSteps.value = steps3(); shell.material.uniforms.uFlash.value = 0;
    st.dispose(); hushVoice();
    rec = null; last = 0;
    if (blob && !mine.cancelled) { const c = keepCard(blob, "mp4", kind, key, look); done(c); return c; }
    if (failed && running) { const c = await recordLive(onProgress, img); done(c); return c; }
    fail(cancelled());
    throw cancelled();
  }
  // запись по-старому, в реальном времени: где нет WebCodecs
  function recordLive(onProgress, img) {
    const type = recorderType();
    if (!gl || !type) return Promise.reject(Object.assign(new Error("rec"), { userText: "Этот браузер не умеет записывать видео. Но ролик можно посмотреть: нажми на сферу." }));
    const st = cardStage(document.createElement("canvas"), img);
    if (!st) return Promise.reject(Object.assign(new Error("rec"), { userText: "Не получилось начать запись." }));
    const cv = st.renderer.domElement, kind = cardBg, key = cardKey(), look = { color, form, figure };
    // видео холста + музыка и голос одной дорожкой; звука космоса в открытке нет, как и в просмотре
    const tracks = [...cv.captureStream(30).getVideoTracks()], ac = audioContext();
    if (ac && ac.createMediaStreamDestination) {
      st.mix = ac.createMediaStreamDestination();
      tracks.push(...st.mix.stream.getAudioTracks());
    }
    let mr;
    try { mr = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: Math.min(9e6, (24e6 * 8) / st.len), audioBitsPerSecond: 160000 }); }
    catch (e) { st.dispose(); return Promise.reject(Object.assign(new Error("rec"), { userText: "Не получилось начать запись." })); }
    const chunks = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    mr.onstop = () => {
      tracks.forEach((tr) => { if (tr.kind === "video") tr.stop(); });
      filmMute();
      st.dispose();
      hushVoice();
      const stopped = !rec || rec.cancelled, away = rec && rec.away;
      rec = null;
      if (stopped) return reject(Object.assign(new Error("cancelled"), away ? { userText: "Запись прервалась: страница была свёрнута. Запусти ещё раз и не уходи с неё, пока идёт запись." } : {}));
      const mime = (mr.mimeType || type).split(";")[0];
      const ext = mime.includes("mp4") ? "mp4" : "webm";
      resolve(keepCard(new Blob(chunks, { type: mime }), ext, kind, key, look));
    };
    const mine = rec = Object.assign(st, { recorder: mr, onProgress, promise, cancelled: false, sound: undefined });
    mixFilm(st.plan, ac ? ac.sampleRate : 48000).catch(() => null).then((b) => { mine.sound = b; });
    onProgress(0);
    return promise;
  }
  // свёрнутая страница не рисует кадры — ролик вышел бы испорченным
  document.addEventListener("visibilitychange", () => { if (document.hidden && rec && !rec.show && !rec.off && !rec.stopping) { rec.away = true; stopRec(true); } });
  function stopRec(cancel) {
    if (!rec) return;
    if (rec.show) { filmMute(); hushVoice(); rec.dispose(); rec = null; shell.material.uniforms.uFlash.value = 0; shell.material.uniforms.uSteps.value = steps3(); return; }
    if (cancel) rec.cancelled = true;
    if (rec.off) return;                         // запись по кадрам остановится сама на ближайшем кадре
    if (rec.stopping) return;                    // остановка уже идёт — ждём onstop
    rec.stopping = true;
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    else { rec.dispose(); rec = null; }
  }

  // ---------- просмотр ролика ----------
  // Нажатие на сферу: открытка играет сразу, без записи, — тот же кадр, оборот и вспышка, по кругу.
  const film = $("#film"), filmCtl = $("#filmCtl"), filmPlay = $("#filmPlay"), filmSeek = $("#filmSeek"), filmTime = $("#filmTime"), filmLoad = $("#filmLoad"), filmGet = $("#filmGet");
  let filmJob = 0;
  // подарок по ссылке: камера влетает в зажжённую сферу, внутри темно, и ролик идёт с начала, один раз.
  // Обещание — ролик закончился или его закрыли
  async function playGift() {
    if (!gl) return;
    const id = savedId, z = camera.position.z, dive = { k: 0 };
    canvas.style.transformOrigin = `${S.cx}px ${S.cy}px`;
    gsap.fromTo(shell.material.uniforms.uFlash, { value: 0 }, { value: 2.2, duration: 1.1, ease: "power2.in" });
    await gsap.to(dive, { k: 1, duration: 1.15, ease: "power3.in", onUpdate() {
      if (!running) return;
      camera.position.z = z + (1.12 - z) * dive.k; camera.updateMatrixWorld();
      gsap.set(canvas, { scale: 1 + 0.9 * dive.k, opacity: 1 - Math.max(0, (dive.k - 0.55) / 0.45) });
    } });
    const back = () => { gsap.set(canvas, { scale: 1 }); shell.material.uniforms.uFlash.value = 0; if (running) layout(); };
    if (!running || savedId !== id || mode !== "view") { gsap.set(canvas, { scale: 1, opacity: 1 }); return; }
    back();
    film.classList.add("is-gift");
    await new Promise((done) => {
      film.addEventListener("close", done, { once: true });
      openFilm({ once: true });
      if (!film.open) { film.removeEventListener("close", done); done(); }
    });
    film.classList.remove("is-gift");
    gsap.to(canvas, { opacity: 1, duration: 0.9, ease: "power1.inOut" });
  }
  async function openFilm({ once = false } = {}) {
    if (!gl || rec || busy || level !== 3 || film.open) return;
    const job = ++filmJob;
    if (once) setFormat(portrait());             // получатель смотрит в том положении, в каком держит телефон
    film.classList.toggle("is-tall", CARD === TALL);
    filmGet.hidden = !!onHit;                    // подарок ещё не свой: скачать его можно со своей полки
    musicField.hush(); sayStop();
    film.showModal();
    hush(true);
    filmLoad.hidden = false; filmLoad.textContent = "Открываем…"; filmCtl.hidden = true;
    let img = null;
    try { img = await loadWall(true); } catch (e) { if (job === filmJob) { if (once) return film.close(); filmLoad.textContent = e.userText || "Ролик не открылся"; } return; }
    if (job !== filmJob || !film.open || rec) return;
    // холст каждый раз новый: у прежнего рисовальщик уже освобождён
    const cv = document.createElement("canvas"), st = cardStage(cv, img);
    if (!st && once) return film.close();
    if (!st) { filmLoad.textContent = "Ролик не открылся"; return; }
    $("#filmBox").replaceChildren(cv);
    const show = rec = Object.assign(st, { show: true, once, hold: null, sound: undefined, onProgress: drawSeek });
    filmFace(); drawSeek(0);
    const ac = audioContext();
    mixFilm(st.plan, ac ? ac.sampleRate : 48000, soundOn()).catch(() => null).then((b) => { show.sound = b; });
  }
  // пауза и перемотка
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  let seeking = false;
  function drawSeek(p) {
    if (!rec || !rec.show) return;
    if (!seeking) filmSeek.value = Math.round(p * 1000);
    filmSeek.style.setProperty("--p", filmSeek.value / 10 + "%");
    const t = `${clock((filmSeek.value / 1000) * rec.len)} / ${clock(rec.len)}`;
    if (filmTime.textContent !== t) { filmTime.textContent = t; filmSeek.setAttribute("aria-valuetext", t); }
  }
  function filmFace() { const on = !!rec && rec.hold != null; film.classList.toggle("is-paused", on); filmPlay.setAttribute("aria-label", on ? "Продолжить" : "Пауза"); }
  function filmPause(on) {
    if (!rec || !rec.show || !rec.t0 || on === (rec.hold != null)) return;
    const now = performance.now();
    if (on) { rec.hold = Math.min(rec.len - 0.05, (now - rec.t0) / 1000); filmMute(); }
    else { rec.t0 = now - rec.hold * 1000; rec.prev = 0; const at = rec.hold; rec.hold = null; filmSound(at); }
    rec.film.hold(on);
    filmFace();
  }
  function filmGo(t) {
    if (!rec || !rec.show || !rec.t0) return;
    t = Math.max(0, Math.min(rec.len - 0.05, t));
    if (rec.hold != null) rec.hold = t; else { rec.t0 = performance.now() - t * 1000; rec.prev = 0; if (!seeking) filmSound(t); }
    rec.film.jump(); rec.dirty = 20;                 // после прыжка видео догоняет кадр не сразу
    if (rec.hold != null) drawSeek(t / rec.len);
  }
  const filmNow = () => (rec.hold != null ? rec.hold : (performance.now() - rec.t0) / 1000);
  filmPlay.addEventListener("click", () => filmPause(!!rec && rec.hold == null));
  $("#filmBox").addEventListener("click", () => filmPause(!!rec && rec.hold == null));
  filmSeek.addEventListener("input", () => { if (!rec || !rec.show) return; if (!seeking) { seeking = true; filmMute(); } filmGo((filmSeek.value / 1000) * rec.len); });
  filmSeek.addEventListener("change", () => { if (!seeking) return; seeking = false; if (rec && rec.show && rec.hold == null) filmSound(filmNow()); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) filmPause(true); });
  // пока открыт ролик, звук сцены молчит: слышен только сам ролик
  let hushed = false;
  function hush(on) { if (on === hushed) return; hushed = on; if (onFilm) onFilm(on, mode); }
  function endFilm() { filmJob++; seeking = false; hush(false); if (!rec || !rec.show) return; stopRec(); $("#filmBox").replaceChildren(); vel = 0.12; }
  film.addEventListener("close", endFilm);
  film.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return e.stopPropagation();
    if (!rec || !rec.show || !rec.t0) return;
    if (e.key === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); filmPause(rec.hold == null); }
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && e.target !== filmSeek) { e.preventDefault(); filmGo(filmNow() + (e.key === "ArrowLeft" ? -5 : 5)); }
  });
  film.addEventListener("click", (e) => { if (e.target === film) film.close(); });          // нажатие мимо ролика
  $("#filmClose").addEventListener("click", () => film.close());
  filmGet.addEventListener("click", () => { endFilm(); film.close(); (mode === "view" ? mineCard : cardBtn).click(); });
  [$("#bFilm"), $("#mFilm")].forEach((b) => b.addEventListener("click", () => openFilm()));

  // ---------- вращение мышью / пальцем ----------
  let tap = null;                  // короткое нажатие без движения — открыть ролик
  canvas.addEventListener("pointerdown", (e) => {
    if (level !== 3) return;
    if (Math.hypot(e.clientX - S.cx, e.clientY - S.cy) > S.r * 1.35) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now() }; face = null;
    tap = { x: e.clientX, y: e.clientY, t: performance.now() };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) { canvas.style.cursor = level === 3 && !onHit && Math.hypot(e.clientX - S.cx, e.clientY - S.cy) < S.r ? "pointer" : ""; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now();
    const k = 2.4 / Math.max(80, S.r * 2);
    spin += dx * k;
    tilt = Math.max(-0.7, Math.min(0.7, tilt + dy * k));
    vel = (dx * k) / Math.max(0.008, (now - drag.t) / 1000);
    drag = { x: e.clientX, y: e.clientY, t: now };
  });
  const endDrag = () => { if (drag) { drag = null; vel = Math.max(-1.2, Math.min(1.2, vel)); } };
  canvas.addEventListener("pointerup", (e) => {
    endDrag();
    if (tap && performance.now() - tap.t < 400 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8) openFilm();
    tap = null;
  });
  canvas.addEventListener("pointercancel", endDrag);

  // ---------- форма ----------
  const valid = () => (step === 1 ? !!nameIn.value.trim() : step === 2 ? !!textIn.value.trim() : !!media || !!voice);
  // Телефон. Первый шаг: сферы ещё нет, окно посередине. Второй и третий: окно сверху, сфера собирается под ним — клавиатура
  // закроет её, а не то, что человек пишет. Готовая сфера поднимается наверх, а настройки встают внизу, под пальцем
  const UNDER = 62;                                        // под кнопками «Назад» и «Звук»
  let seat = null, still = 0;                              // где сейчас верх окна; still — до этого времени оно едет после смены шага
  function place(glide) {
    if (!isNarrow()) { panel.style.setProperty("--lift", "0px"); seat = null; return; }
    const base = panel.offsetTop, at = step === 1 ? Math.max(66, (window.innerHeight - panel.offsetHeight) / 2) : step < 4 ? UNDER : base;
    const put = (y) => { panel.style.setProperty("--lift", y - base + "px"); void panel.offsetHeight; };
    panel.style.transition = "none";
    put(glide && seat !== null ? seat : at);
    panel.style.transition = "";
    put(at);
    seat = at;
  }
  // окно выросло (длинное имя, превью, ошибка): его верх остаётся на месте, сфера уступает
  if (window.ResizeObserver) new ResizeObserver(() => { if (performance.now() > still && running && mode === "build" && step < 4 && isNarrow() && panel.offsetHeight) { place(); if (step > 1) layout(level > 0); } }).observe(panel);
  function showStep(n, focus = true) {
    step = n;
    steps.forEach((el) => { el.hidden = +el.dataset.step !== Math.min(n, 3); });
    dots.forEach((d) => {
      const k = +d.dataset.dot;
      d.classList.toggle("is-done", k < n);
      d.classList.toggle("is-current", k === n);
    });
    const ready = n === 4;
    nav.hidden = ready;
    panel.classList.toggle("is-ready", ready);      // сфера готова: заголовок шага, поле загрузки и превью не нужны
    done.hidden = !ready;
    backBtn.hidden = n < 2 || ready;
    skipBtn.hidden = n !== 3;
    nextBtn.textContent = n === 3 ? "Зажечь сферу" : "Далее";
    fileIn.disabled = ready;
    if (ready) {
      cardBtn.disabled = false;
      shareBtn.hidden = !(isNarrow() && navigator.canShare);      // на телефоне с Web Share — «Отправить»
      shareBtn.disabled = false;
      setCardLabels();
    }
    panel.classList.toggle("is-lone", n === 1);
    still = performance.now() + 800;
    place(running && !ready);
    if (running && isNarrow() && n > 1) layout(level > 0);
    if (running && isNarrow() && ready) gsap.fromTo(panel, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, delay: 0.7, ease: "power1.out" });
    updateNext();
    if (focus && !ready) {
      const el = n === 1 ? nameIn : n === 2 ? textIn : fileIn;
      setTimeout(() => el.focus({ preventScroll: true }), 50);
    }
  }
  let busy = false;
  function updateNext() { nextBtn.disabled = busy || talking || !valid(); addBtn.disabled = busy; backBtn.disabled = skipBtn.disabled = busy || talking; }
  nameIn.addEventListener("input", updateNext);
  textIn.addEventListener("input", () => { countEl.textContent = `${textIn.value.length} / 300`; updateNext(); });
  panel.addEventListener("submit", (e) => { e.preventDefault(); go(+1); });
  backBtn.addEventListener("click", () => go(-1));
  skipBtn.addEventListener("click", () => { clearMedia(); voiceField.reset(); voice = null; markVoice(); go(+1, true); });

  async function go(dir, skipMedia) {
    voiceField.quiet();
    if (busy || !running || rec) return;
    if (dir < 0) { cards = {}; card = null; }                    // ушли с готовой сферы — открытку соберём заново
    if (dir > 0 && !skipMedia && !valid()) return;
    const next = step + dir;
    if (next < 1 || next > 4) return;
    busy = true;
    updateNext();
    showStep(next);
    if (fast && fast()) gsap.globalTimeline.timeScale(1.8);      // сборку уже видели — быстрее
    if (next === 4 && isNarrow() && gl && !reduced) await new Promise((r) => setTimeout(r, 650));      // сначала поднялась, потом зажглась
    await setLevel(next - 1);
    gsap.globalTimeline.timeScale(1);
    busy = false;
    if (running && next === 4 && onReady) onReady();
    if (running && next === 4) meetFigure();
    if (running) updateNext();
  }
  // «Поставить на полку»: сфера встаёт на полку «Мои сферы», дальше — домой через пульсар
  // сфера готова: знакомим с фигуркой. Есть голос — сразу её вкладка; нет — сфера сама поворачивается к ней, а вкладка мерцает
  function meetFigure() {
    if (voice) figTab().click();
    const at = step;
    setTimeout(() => { if (running && step === at && step === 4 && mode === "build" && gl && !rec && !drag && !face && !busy && figureOf(figure).src) face = { p: ram, t: performance.now() + 5200 }; }, voice ? 300 : 2600);
  }
  const figTab = () => $("#bTab3");
  // Есть ли на полке точно такая же сфера: те же слова, вид, фон и те же самые файлы. Отличается хоть что-то — сфера другая
  async function twin() {
    const list = await store.list().catch(() => []);
    const same = async (blob, b, far) => {
      if (!blob || !(b || far)) return !blob && !b && !far;
      if (!b) return blob.size === far.size;             // файл на сервере: сверяем размер
      if (blob.size !== b.size) return false;
      for (let i = 0; i < b.size; i += 4194304) {
        const [x, y] = await Promise.all([blob, b].map(async (z) => new Uint8Array(await z.slice(i, i + 4194304).arrayBuffer())));
        for (let j = 0; j < x.length; j++) if (x[j] !== y[j]) return false;
      }
      return true;
    };
    const name = nameIn.value.trim(), text = textIn.value.trim();
    for (const v of list) {
      if (v.got || v.from || v.letter || v.name !== name || (v.many || "") !== you.value || v.text !== text || colorOf(v.color) !== color || shapeOf(v.form) !== form || figureOf(v.figure).id !== figure || wallOf(v.bg).id !== cardBg) continue;
      const far = v.far || {};
      if (await same(media && media.blob, v.mediaBlob, far.media) && await same(voice && voice.blob, v.voiceBlob, far.voice) && await same(track && track.blob, v.musicBlob, far.music)) return true;
    }
    return false;
  }
  // имя и поздравление готовой сферы: и только что собранной, и с полки
  const words = $("#words"), wName = $("#wordsName"), wText = $("#wordsText"), wErr = $("#wordsErr");
  const wYou = createYou({ box: $("#wordsYou"), input: wName, id: "youW" });
  const wordBtns = [...root.querySelectorAll("[data-words]")];
  wordBtns.forEach((b) => b.addEventListener("click", () => {
    if (rec || busy || step !== 4) return;
    sayStop();
    wName.value = nameIn.value; wText.value = textIn.value; wErr.hidden = true;
    wYou.set(!!you.value);
    $("#wordsHint").textContent = mode === "view" ? "Ролик соберётся заново с новыми словами. По уже отправленной ссылке останутся прежние: чтобы подарить новые, сделай новую ссылку." : "До 300 знаков.";
    words.showModal();
  }));
  $("#wordsClose").addEventListener("click", () => words.close());
  words.addEventListener("click", (e) => { if (e.target === words) words.close(); });
  words.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });
  $("#wordsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = wName.value.trim(), text = wText.value.trim();
    if (!name || !text) { wErr.textContent = name ? "Напиши хотя бы пару слов." : "Напиши имя."; wErr.hidden = false; (name ? wText : wName).focus(); return; }
    words.close();
    const m = wYou.value;
    if (name === nameIn.value.trim() && text === textIn.value.trim() && m === you.value) return;
    nameIn.value = name; you.set(!!m); textIn.value = text; countEl.textContent = `${text.length} / 300`;
    mineFor.textContent = `Для: ${name}`;
    cards = {}; pickCard();
    showError("");
    setText(true);
    if (gl) face = { p: textPlane, t: performance.now() + 4000 };
    if (store && savedId) store.patch(savedId, { name, text, many: m, card: null, cardTall: null }).catch(() => {});
  });
  let adding = false;
  async function addToShelf() {
    if (step !== 4 || mode !== "build" || rec || busy || adding) return;
    adding = true;
    showError("");
    if (await twin()) { adding = false; showError("Точно такая сфера уже стоит на твоей полке. Измени в ней что угодно, и её можно будет сохранить отдельно."); return; }
    const createdAt = Date.now(), id = createdAt.toString(36) + Math.random().toString(36).slice(2, 7);
    try {
      await store.put({
        id, createdAt, color, form, figure, bg: cardBg,
        name: nameIn.value.trim(), many: you.value, text: textIn.value.trim(),
        mediaKind: media ? media.kind : null, mediaBlob: media ? media.blob : null, voiceBlob: voice ? voice.blob : null,
        musicBlob: track ? track.blob : null, musicName: track ? track.name : "", musicV: track ? track.v : "",
        ...(CARD === TALL ? { card: null, cardTall: card } : { card, cardTall: null }),      // если открытку уже записали; иначе запишется с полки
      });
    } catch (e) { showError("Не получилось сохранить: в браузере нет места или он закрыт для записи. Скачай открытку."); return; }
    finally { adding = false; }
    if (!running) return;
    addBtn.disabled = true;                      // сфера уже улетает домой: второе нажатие её не удвоит
    if (onSaved) onSaved();
    onHome(true);
  }
  addBtn.addEventListener("click", addToShelf);
  // выход без сохранения — в два нажатия; true — ещё не выходим, ждём подтверждения
  let leaveT = 0;
  function holdLeave() {
    if (!running || mode !== "build" || step !== 4 || homeBtn.classList.contains("is-confirm")) return false;
    homeBtn.classList.add("is-confirm");
    homeBtn.textContent = "Не сохранять?";
    clearTimeout(leaveT);
    leaveT = setTimeout(resetLeave, 4000);
    return true;
  }
  function resetLeave() { clearTimeout(leaveT); homeBtn.classList.remove("is-confirm"); homeBtn.textContent = "Вернуться домой"; }

  // файл: тип, размер, длительность, превью
  fileIn.addEventListener("change", async () => {
    const file = fileIn.files && fileIn.files[0];
    fileIn.value = "";
    if (!file) return;
    const job = ++mediaJob;
    showError("");
    const kind = fileKind(file);
    if (!kind) return showError("Нужен JPG, PNG, WebP или HEIC либо видео MP4, MOV или WebM.");
    if (kind === "image" && file.size > LIMIT_PHOTO) return showError("Фото больше 15 МБ.");
    try {
      const m = kind === "image" ? await loadImage(file) : await openVideo(file);
      if (job !== mediaJob) { releaseMedia(m); return; }
      clearMedia();
      media = m;
      preview.replaceChildren(m.kind === "image" ? Object.assign(new Image(), { src: m.url, alt: "" }) : m.el);
      if (m.kind === "video") tryPlay(m.el);
      preview.hidden = false;
    } catch (err) {
      if (job === mediaJob) showError(err && err.userText ? err.userText : "Не получилось открыть файл.");
    }
    updateNext();
  });
  function showError(t) { const el = mode === "view" ? mineErr : step === 4 ? readyErr : errEl; el.textContent = t; el.hidden = !t; }

  // «Скачать открытку» / «Отправить»: сначала запись (с прогрессом), потом файл
  function setCardLabels(p) {
    const recNow = p != null;
    const [cb, sb] = mode === "view" ? [mineCard, mineShare] : [cardBtn, shareBtn];
    cb.textContent = recNow ? `Запись ${Math.round(p * 100)} % · отменить` : "Скачать открытку";      // во время записи та же кнопка её прерывает
    cb.style.setProperty("--p", recNow ? (p * 100).toFixed(1) + "%" : "0%");
    cb.classList.toggle("is-recording", recNow);
    sb.textContent = "Отправить";
    cb.disabled = false; sb.disabled = recNow;
    [...bgInputs, ...colorInputs, ...formInputs, ...figInputs, ...fmtInputs, ...galleryBtns, ...sayBtns, ...wordBtns].forEach((i) => { i.disabled = recNow; });
    musicField.lock(recNow);
    homeBtn.disabled = addBtn.disabled = mineNew.disabled = mineDel.disabled = mineGift.disabled = recNow;
  }
  async function ensureCard() {
    showError("");
    if (card) return card;
    setCardLabels(0);
    try {
      const img = await loadWall(true);
      if (!running) return null;
      return await makePostcard((p) => setCardLabels(p), img);
    }
    catch (e) { if (e && e.userText) showError(e.userText); return null; }
    finally { if (running) setCardLabels(); }
  }
  async function download(c) {
    try { await saveFile(c); } catch (e) { showError(e.userText || "Не получилось сохранить файл."); }
  }
  cardBtn.addEventListener("click", async () => {
    if (rec) return stopRec(true);
    if (step !== 4) return;
    const c = await ensureCard();
    if (c && running) download(c);
  });
  async function shareCard(btn) {
    if (rec) return;
    if (!card) {
      await ensureCard();
      if (card && running) btn.classList.add("is-ready");
      return;
    }
    btn.classList.remove("is-ready");
    const file = new File([card.blob], card.name, { type: card.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: card.name }); }
      catch (e) { if (!e || e.name !== "AbortError") download(card); }
    } else download(card);
  }
  mineShare.addEventListener("click", () => shareCard(mineShare));
  // «Скачать ролик» в подарке: та же открытка, ход записи показывает сам подарок
  async function saveCard(onProgress) {
    if (rec) { stopRec(true); return false; }
    if (busy || level !== 3) return false;
    const c = card || await makePostcard(onProgress, await loadWall(true));
    if (c && running) await download(c);
    return true;
  }
  mineCard.addEventListener("click", async () => {
    if (rec) return stopRec(true);
    if (mode !== "view") return;
    const c = await ensureCard();
    if (c && running) download(c);
  });
  homeBtn.addEventListener("click", () => { if (step === 4 && !rec && onHome && !holdLeave()) onHome(); });
  mineGift.addEventListener("click", () => { if (mode === "view" && savedId && !rec && onGift) onGift(savedId); });
  mineNew.addEventListener("click", () => { if (mode === "view" && !rec && onNew) onNew(); });
  // удаление — в два нажатия (в артефакте confirm() недоступен)
  let delT = 0;
  mineDel.addEventListener("click", async () => {
    if (mode !== "view" || rec) return;
    if (!mineDel.classList.contains("is-confirm")) {
      mineDel.classList.add("is-confirm");
      mineDel.textContent = "Точно удалить?";
      clearTimeout(delT);
      delT = setTimeout(resetDel, 4000);
      return;
    }
    resetDel();
    try { if (store) await store.del(savedId); } catch (e) { /* уже нет */ }
    if (onDeleted) onDeleted();
  });
  function resetDel() { clearTimeout(delT); mineDel.classList.remove("is-confirm"); mineDel.textContent = "Удалить сферу"; }
  shareBtn.addEventListener("click", async () => {
    if (step !== 4 || rec) return;
    if (!card) {
      // запись занимает время — после неё браузер требует новое нажатие, поэтому «Отправить» нажимают ещё раз
      await ensureCard();
      if (card && running) shareBtn.classList.add("is-ready");
      return;
    }
    shareBtn.classList.remove("is-ready");
    const file = new File([card.blob], card.name, { type: card.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: card.name }); }
      catch (e) { if (!e || e.name !== "AbortError") download(card); }    // не отменили, а запретили — сохраняем
    } else download(card);
  });
  function clearMedia() {
    if (media) releaseMedia(media);
    media = null;
    preview.replaceChildren();
    preview.hidden = true;
    showError("");
  }

  // ---------- жизненный цикл ----------
  function start() {
    if (running) return;
    running = true;
    root.hidden = false;
    if (initial) { const l = initial(); setForm(l.form); setColor(l.color, true); }      // выбранное в галерее на главном экране
    const d = draft.take();
    if (d) { nameIn.value = String(d.name || "").slice(0, 40); you.set(null); textIn.value = String(d.text || "").slice(0, 300); countEl.textContent = `${textIn.value.length} / 300`; setForm(d.form); setColor(d.color, true); }
    // окно — сразу, живой фон под ним — следом
    gsap.set(root, { autoAlpha: 1 });
    gsap.fromTo(panel, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: "power1.out" });
    gsap.fromTo(canvas, { opacity: 0 }, { opacity: 1, duration: 0.6, delay: 0.3, ease: "power1.inOut" });
    showStep(1);
    place();
    layout();
    if (gl) { last = 0; raf = requestAnimationFrame(frame); }
  }
  function reset() {
    endFilm();
    stopRec(true);
    cards = {};
    running = false;
    if (ice) { ice.dispose(); ice = null; }
    if (film.open) film.close();
    onHit = null;
    dropView();
    level = 0;
    setForm("sphere");
    setFigure();
    setColor("amber", true);
    setCardBg("none");
    mediaJob++;
    cancelAnimationFrame(raf);
    raf = 0;
    gsap.killTweensOf(root);
    root.hidden = true;
    busy = false;
    nameIn.value = ""; you.set(null); textIn.value = ""; countEl.textContent = "0 / 300";
    clearMedia();
    hushVoice(); voiceField.reset(); voice = null; talking = false; track = null; musicField.set(null); markVoice();
    if (gl) {
      [...frags, ...crystals].forEach((f) => { gsap.killTweensOf(f); f.p = 0; f.vis = 1; });
      gsap.killTweensOf([dust, glass, op, shell.material.uniforms.uFlash, flash.material, flash.scale, beam.material.uniforms.uAlpha, beam.material.uniforms.uGrow]);
      dust.p = dust.glow = dust.warm = 0;
      glass.k = glass.warm = 0;
      op.text = op.side = 0;
      shell.material.uniforms.uFlash.value = 0;
      flash.visible = beam.visible = false;
      if (mediaTex) { mediaTex.dispose(); mediaTex = null; }
      mediaPlane.visible = false;
      spin = tilt = 0; vel = 0.12; drag = null;
    }
    level = 0;
    step = 1;
    savedId = null;
    gsap.globalTimeline.timeScale(1);
    gsap.killTweensOf([away, panel, canvas]);
    canvas.style.opacity = "";
    gsap.set(panel, { clearProps: "opacity,visibility" });
    away.k = 0;
    if (gl) { world.position.set(0, 0, 0); world.scale.setScalar(1); backdrop = bgTex; }
    if (mode === "view") {
      mode = "build";
      panel.hidden = false;
      mine.hidden = true;
      resetDel();
      if (gl) backdrop = bgTex;                  // снова живой фон петли обломков (на телефоне — DOM-видео)
    }
    homeBtn.disabled = addBtn.disabled = false;
    resetLeave();
    readyErr.hidden = true;
    if (gl && S.d) { camera.position.z = S.d; camera.updateMatrixWorld(); }
  }
  window.addEventListener("resize", () => { if (running) { place(); layout(); } });
  // ---------- «Твоя сфера»: сохранённая сфера на тёмном фоне главного экрана ----------
  // фон окна «Твоя сфера» — выбранный фон открытки, живой; у «Чёрного» — темнота с мерцающими снежинками (night.js), в подарке к ней можно добавить руку (GIFT_HAND)
  let viewWall = null, viewKey = "", viewTex = null, night = null;
  function dropView() { if (viewWall) viewWall.dispose(); else if (viewTex) viewTex.dispose(); if (night) night.dispose(); viewWall = viewTex = night = null; viewKey = ""; }
  async function viewBackdrop(fade) {
    if (!gl) return;
    const w = onHit ? { id: "gift" } : wallOf(cardBg);
    if (viewKey !== w.id) {
      let img = null;
      if (w.src) {
        try { img = await loadWall(); } catch (e) { showError(e.userText || ""); return; }
        if (mode !== "view" || onHit || wallOf(cardBg) !== w || viewKey === w.id) return;
      }
      dropView();
      viewKey = w.id;
      if (img) {
        viewWall = createWall(w, img, { small: lite, still: reduced });
        backdrop = viewWall.texture;
        if (fade) gsap.fromTo(viewWall.on, { value: 0 }, { value: 1, duration: 0.6, ease: "sine.out" });
      } else if (w.id === "space") {
        backdrop = viewTex = new THREE.VideoTexture(video);
        viewTex.colorSpace = THREE.SRGBColorSpace;
      } else if (w.id === "none" || onHit) {
        night = createNight({ hand: GIFT_HAND && !!onHit, small: lite, still: reduced });
        backdrop = night.texture;
      } else {
        viewWall = createWall(w, null, { small: lite, still: reduced });
        backdrop = viewWall.texture;
      }
    }
    if (night) night.layout(S.W, S.H, { x: S.cx, y: S.cy, r: S.r }, SHAPES[form].low || 1);
    if (viewWall) {
      const T = viewWall.texture;
      coverTexture(T, viewWall, S.W / S.H, viewWall.at);
      viewWall.u.cen.value.set((S.cx / S.W) * T.repeat.x + T.offset.x, (1 - S.cy / S.H) * T.repeat.y + T.offset.y);      // откуда светит сфера
    }
    else if (viewTex && w.id === "space") coverTexture(viewTex, video, S.W / S.H);
  }
  // фото, видео и голос сферы; у подарка по ссылке они приезжают, пока получатель разбивает лёд
  async function attach(data) {
    const same = () => running && mode === "view" && savedId === data.id;
    let m = null, v = null;
    if (data.mediaBlob) { try { m = data.mediaKind === "video" ? await openVideo(data.mediaBlob) : await loadImage(data.mediaBlob); } catch (e) { m = null; } }
    if (data.voiceBlob) { try { v = await openVoice(data.voiceBlob, audioContext()); } catch (e) { v = null; } }
    let t = null;
    if (data.musicBlob) { try { t = await openMusic(data.musicBlob, data.musicName || "Своя музыка", data.musicV || "", audioContext()); } catch (e) { t = null; } }
    if (!same()) { releaseMedia(m); return; }
    if (m) { media = m; if (level === 3) setMediaSide(); }
    if (v) voice = v;
    if (t) { track = t; musicField.set(t); }
    markVoice();
  }
  let bare = false;                // файлы сферы с другого устройства не докачались: открытку без них не запоминаем
  // frozen — подарок по ссылке: та же сфера, но холодная и во льду, без панели (см. hit)
  let ice = null, taps = 0, onHit = null;
  // warm — подарок, который уже открыли: та же расстановка, но без льда
  async function showSaved(data, frozen, warm) {
    reset();
    mode = "view";
    running = true;
    panel.hidden = true;
    mine.hidden = !!frozen;
    const cold = frozen && !warm;
    taps = warm ? HITS : 0; onHit = frozen || null;
    resetDel();
    savedId = data.id;
    mineFor.textContent = data.name ? `Для: ${data.name}` : "";
    mineShare.hidden = !(isNarrow() && navigator.canShare);
    nameIn.value = data.name || "";
    you.set(!!data.many);
    textIn.value = data.text || "";
    setForm(data.form);
    setFigure(data.figure);
    setColor(data.color, true);
    if (data.bg) setCardBg(data.bg);
    await revReady;
    if (!running || mode !== "view" || savedId !== data.id) return;
    if (data.card && !data.bg) setCardBg(data.card.bg || "space");     // до выбора фона открытки писались на фоне космоса
    if (isFresh(data.cardTall)) { const c = data.cardTall; cards[`${c.bg || "none"} ${colorOf(c.color)} ${shapeOf(c.form)} ${figureOf(c.figure).id} tall`] = c; pickCard(); }
    if (isFresh(data.card)) {                       // запись прежней версии ролика не берём — соберётся новая
      const kind = data.card.bg || "space";
      cards[`${kind} ${colorOf(data.card.color)} ${shapeOf(data.card.form)} ${figureOf(data.card.figure).id}`] = data.card;
      pickCard();
    }
    await attach(data);
    bare = !!data.far;
    if (bare) showError("Фото, видео или звук не загрузились. Проверь интернет и открой сферу ещё раз.");
    if (!running || mode !== "view") return;
    root.hidden = false;
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, ease: "power1.inOut" });
    step = 4;
    layout();
    if (gl) {
      setLevel(1, true); setLevel(2, true); if (!cold) setLevel(3, true);       // сразу готовая (без сборки)
      glass.k = 1; glass.warm = dust.warm = dust.glow = cold ? 0 : 1;
      // отложенные установки шага 2 срабатывают на следующем тике — после них ставим итоговое состояние
      gsap.delayedCall(0.03, () => {
        if (mode !== "view") return;
        gsap.killTweensOf([op, glass]);
        glass.k = 1;
        if (cold) { level = 2; glass.warm = 0; op.text = op.side = dust.warm = dust.glow = 0; return; }
        op.text = op.side = 1;
        glass.warm = 1;
      });
      if (cold) { ice = makeIce(form, lite); body.add(ice.group); }
      last = 0; raf = requestAnimationFrame(frame);
    }
    setCardLabels();
  }
  // удар по льду в точке экрана: первые два — трещины и свет изнутри, третий разбивает лёд и зажигает сферу
  const HITS = 3;
  function hit(x, y) {
    if (!running || taps >= HITS || (gl && !ice)) return;
    taps++;
    const last = taps === HITS;
    if (gl) {
      const u = Math.max(-0.95, Math.min(0.95, (x - S.cx) / S.r)), v = Math.max(-0.95, Math.min(0.95, (S.cy - y) / S.r));
      const d = new V3(u, v, Math.sqrt(Math.max(0.05, 1 - u * u - v * v))).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
      if (!reduced) gsap.fromTo(canvas, { x: 0, y: 0 }, { keyframes: [6, -5, 4, -2, 0].map((a) => ({ x: a * (last ? 1.8 : 1), y: -a * 0.7, duration: 0.05 })), ease: "none" });
      gsap.to(glass, { warm: last ? 1 : 0.16 * taps, duration: last ? 1.6 : 0.5, ease: "sine.out", overwrite: true });
      gsap.fromTo(shell.material.uniforms.uFlash, { value: last ? 4 : 1.6 }, { value: 0, duration: last ? 1.6 : 0.8, ease: "power2.out" });
      if (last) {
        const old = ice;
        if (night && isNarrow()) gsap.to(night, { hand: 0.3, duration: 1.4, delay: 0.6 });      // на телефоне записка ложится поверх руки
        old.burst(d, reduced).then(() => { if (ice === old) { old.dispose(); ice = null; } });
        level = 3; readyT = 0;
        setText(true); setMediaSide();
        gsap.to(dust, { warm: 1, glow: 1, duration: 1.4 });
        gsap.to(op, { text: 1, side: 1, duration: 1.3, delay: 0.5, ease: "power1.in" });
      } else ice.crack(d, taps);
    }
    onHit(taps, last);
  }
  // «Вернуться домой»: сфера улетает в пульсар, форма гаснет (дальше — ролик, см. main.js)
  const away = { k: 0 }, tmpP = new V3();
  function flyHome(dur) {
    gsap.to(panel, { autoAlpha: 0, duration: dur * 0.5, ease: "power1.out" });
    gsap.fromTo(away, { k: 0 }, { k: 1, duration: dur, ease: "power2.in" });
  }

  // ВРЕМЕННО: «Пропустить анимацию» — прокрутить текущий переход до конца
  function skip() {
    if (!busy) return;
    gsap.globalTimeline.timeScale(40);
    const wait = () => { if (busy && running) requestAnimationFrame(wait); else gsap.globalTimeline.timeScale(1); };
    requestAnimationFrame(wait);
  }
  return {
    start, reset, skip, cancelRecord: () => stopRec(true), showSaved, attach, playGift, saveCard, flyHome, holdLeave, hit,
    get spot() { return { x: S.cx, y: S.cy, r: S.r }; },
    get mode() { return mode; },
    back: () => go(-1),
    get step() { return step; },
    get busy() { return busy; },
  };
}

// ================= вспомогательное =================
function fillColors(box) {
  box.append(...Object.entries(COLORS).map(([id, c]) => {
    const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span");
    i.type = "radio"; i.name = box.id; i.value = id; i.dataset.color = ""; i.checked = id === "amber";
    i.setAttribute("aria-label", c.name);
    l.title = c.name;
    s.className = "orb orb--" + id;
    l.append(i, s);
    return l;
  }));
}
// плитки: форма, фигурка внутри
function fillTiles(box, kind, list) {
  box.append(...list.map((d, n) => {
    const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span"), pic = document.createElement("i");
    i.type = "radio"; i.name = box.id; i.value = d.id; i.dataset[kind] = ""; i.checked = !n;
    if (d.icon) pic.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${d.icon}</svg>`;      // своя картинка из shapes.js
    if (d.thumb) pic.style.backgroundImage = `url("${d.thumb}")`;
    s.append(pic, d.name);
    l.append(i, s);
    return l;
  }));
}
// вкладки «Форма · Дизайн · Внутри · Фон»
const MET = "rodnoe-met-figure";                    // во вкладку «Фигурка» уже заглядывали
function lookTabs(box) {
  const tabs = [...box.querySelectorAll("[role=tab]")], open = (t, focus) => {
    tabs.forEach((x) => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; $("#" + x.getAttribute("aria-controls")).hidden = !on; });
    if (focus) t.focus();
    if (t.hasAttribute("data-new")) { document.querySelectorAll("[data-new]").forEach((x) => x.removeAttribute("data-new")); try { localStorage.setItem(MET, "1"); } catch (e) { /* хранилище закрыто */ } }
  };
  try { if (localStorage.getItem(MET)) tabs.forEach((t) => t.removeAttribute("data-new")); } catch (e) { /* то же */ }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => open(t));
    t.addEventListener("keydown", (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); open(tabs[(i + d + tabs.length) % tabs.length], true); } });
  });
}
function tryPlay(v) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }

const randoms = () => ({ a: rnd(-1, 1), b: rnd(-1, 1), c: Math.random(), d: Math.random(), z: rnd(-2.2, 0.8) });
function randomQuat() {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)));
}

// object-fit: cover для текстуры (фокус по центру): aspect — соотношение сторон области
function coverTexture(tex, el, aspect, at = [0.5, 0.5]) {
  const vw = el.videoWidth || el.naturalWidth || 1344, vh = el.videoHeight || el.naturalHeight || 768;
  const va = vw / vh;
  tex.repeat.set(1, 1); tex.offset.set(0, 0);
  if (aspect > va) { tex.repeat.y = va / aspect; tex.offset.y = (1 - tex.repeat.y) * (1 - at[1]); }
  else { tex.repeat.x = aspect / va; tex.offset.x = (1 - tex.repeat.x) * at[0]; }
  tex.matrixAutoUpdate = true;
}
function drawCover(g, img, w, h) {
  const iw = img.width, ih = img.height, k = Math.max(w / iw, h / ih);
  g.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
}

function radialTex(stops) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// окружение для бликов на стекле: тёмно-синий купол, светлая полоса горизонта и пара мягких «софтбоксов»
function makeEnv(renderer) {
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vP; void main() {
      float y = vP.y;
      vec3 c = mix(vec3(0.02, 0.03, 0.12), vec3(0.05, 0.07, 0.25), smoothstep(-1.0, 0.6, y));
      c += vec3(0.35, 0.45, 1.2) * exp(-pow((y + 0.12) * 9.0, 2.0));
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  s.add(dome);
  const box = (x, y, z, w, h, col) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  // блик ложится у края сферы (сверху слева), а не на текст в центре
  box(-6, 6, 1.2, 2.4, 1.2, new THREE.Color(1.6, 1.8, 2.4));
  box(5, 2, -3, 2, 3, new THREE.Color(0.6, 0.8, 2));
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(s, 0.03).texture;
  pm.dispose();
  return env;
}

// подсветка контуров (френель): тёмные осколки-силуэты с голубой каймой от пульсара
function addRim(mat, color, strength, power) {
  mat.userData.rim = { value: color.clone() };
  mat.userData.rimK = { value: strength };
  mat.customProgramCacheKey = () => `rim${power}`;      // без ключа осколки и кристаллы делили одну программу — ширина каймы была случайной
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = mat.userData.rim;
    sh.uniforms.uRimK = mat.userData.rimK;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRim;\nuniform float uRimK;")
      .replace("#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float rimF = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        totalEmissiveRadiance += uRim * uRimK * pow(rimF, ${power.toFixed(1)});`);
  };
  return mat;
}
function debrisMaterial(crystal) {
  const m = new THREE.MeshStandardMaterial({
    color: crystal ? "#0b1430" : "#04060d", roughness: crystal ? 0.25 : 0.6, metalness: crystal ? 0.4 : 0.1,
    flatShading: true, side: THREE.DoubleSide, transparent: true, opacity: 0, envMapIntensity: crystal ? 0.5 : 0.15,
  });
  return addRim(m, crystal ? new THREE.Color("#a9c6ff") : RIM_COLD, crystal ? 2.4 : 2.0, crystal ? 1.6 : 6.0);
}
// два орбитальных кольца: тонкое сплошное с бегущим огоньком и пунктирное
function makeRings() {
  const grp = new THREE.Group();
  const mk = (r, tube, mode, rx, ry) => {
    const pivot = new THREE.Group();
    pivot.rotation.set(rx, ry, 0);
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 320), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, 
      uniforms: { uColor: { value: SEAM_COLD.clone() }, uK: { value: 0 }, uTime: { value: 0 }, uMode: { value: mode } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uK; uniform float uTime; uniform float uMode; varying vec2 vUv;
        void main() {
          float a;
          if (uMode < 0.5) {
            float head = fract(vUv.x - uTime * 0.045);
            a = 0.28 + 1.6 * pow(head, 14.0) + 0.5 * pow(head, 3.0);
          } else {
            a = step(0.55, fract(vUv.x * 120.0)) * 0.55 + step(0.985, fract(vUv.x * 8.0)) * 1.2;
          }
          a *= uK;
          gl_FragColor = vec4(uColor * a, a);
        }`,
    }));
    glowBlend(m.material);
    m.renderOrder = 4;
    pivot.add(m);
    return pivot;
  };
  // у каждого кольца своя ось; в кадре кольцо вращается в своей плоскости (rotation.z)
  const a = mk(1.24, 0.0055, 0, 1.18, 0.25), b = mk(1.36, 0.004, 1, -1.02, -0.5);
  grp.add(a, b);
  grp.children.forEach((p) => { Object.defineProperty(p, "material", { get: () => p.children[0].material }); });
  grp.visible = false;
  return grp;
}
// Осколки сферы: икосфера, грани которой поделены по ближайшему из n «семян» (сферический Вороной) —
// у кусков ломаные острые края. У каждого куска наружная и внутренняя стенки и торцы по краю.
// Для другой формы (shapes.js) каждая точка сдвигается на её поверхность; outer — наружные грани куска.
export function shellFragments(n, detail, th, form = "sphere") {
  const sf = surface(form);
  if (SHAPES[form].detail) detail = SHAPES[form].detail - (detail < 3 ? 2 : 0);
  const SH = SHAPES[form], tris = SH.mesh ? SH.mesh(detail < 3) : [];
  if (!SH.mesh) {
    const ico = new THREE.IcosahedronGeometry(1, detail), p = ico.getAttribute("position");
    for (let i = 0; i < p.count; i += 3) tris.push([0, 1, 2].map((k) => new V3().fromBufferAttribute(p, i + k).normalize()));
    ico.dispose();
  }
  const cut = (groups) => groups.filter((g) => g.length).map((g) => shellPiece(form === "sphere" ? g : g.map((t) => t.map(sf.at)), th));
  if (SH.piece) {                                          // форма сама знает свои осколки: чешуйки, ярусы, лучи
    const by = new Map();
    for (const t of tris) { const k = SH.piece(t[0].clone().add(t[1]).add(t[2]).normalize()); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    return cut([...by.values()]);
  }
  const seeds = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    seeds.push(new V3(Math.cos(a) * r, y, Math.sin(a) * r).add(new V3(rnd(-0.13, 0.13), rnd(-0.13, 0.13), rnd(-0.13, 0.13))).normalize());
  }
  const groups = seeds.map(() => []);
  for (const t of tris) {
    const c = t[0].clone().add(t[1]).add(t[2]).normalize();
    let best = 0, bd = -2;
    for (let i = 0; i < seeds.length; i++) { const d = seeds[i].dot(c); if (d > bd) { bd = d; best = i; } }
    groups[best].push(t);
  }
  return cut(groups);
}
function shellPiece(tris, th) {
  const k = 1 - th, v = [], edges = new Map();
  const push = (a) => v.push(a.x, a.y, a.z);
  const key = (a) => `${a.x.toFixed(4)},${a.y.toFixed(4)},${a.z.toFixed(4)}`;
  const c = new V3();
  for (const [a, b, d] of tris) {
    push(a); push(b); push(d);
    push(d.clone().multiplyScalar(k)); push(b.clone().multiplyScalar(k)); push(a.clone().multiplyScalar(k));
    for (const [u, w] of [[a, b], [b, d], [d, a]]) {
      const k1 = key(u), k2 = key(w), ek = k1 < k2 ? k1 + "|" + k2 : k2 + "|" + k1;
      const e = edges.get(ek);
      if (e) e.n++; else edges.set(ek, { u, w, n: 1 });
    }
    c.add(a).add(b).add(d);
  }
  const rim = [];
  for (const { u, w, n } of edges.values()) {
    if (n !== 1) continue;
    const ui = u.clone().multiplyScalar(k), wi = w.clone().multiplyScalar(k);
    push(u); push(ui); push(w); push(w); push(ui); push(wi);
    rim.push([u, w]);
  }
  c.divideScalar(tris.length * 3);
  const arr = new Float32Array(v);
  for (let i = 0; i < arr.length; i += 3) { arr[i] -= c.x; arr[i + 1] -= c.y; arr[i + 2] -= c.z; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  geo.computeVertexNormals();
  return { geo, home: c, rim, outer: tris };
}

// Текст внутри сферы: имя крупно, ниже слова. Всё укладывается в круг.
// Холодный (сфера ещё не зажжена) — едва различимый голубой.
// Тёплый — новогодний: имя «леденцом» (красно-белые полоски с глянцем), слова — буквами цвета
// новогодних конфет; на буквах мигают огоньки гирлянды (их список возвращается и рисуется в кадре).
const CANDY = ["#ff7d85", "#8df5b0", "#ffe08a", "#fffaf0", "#ffb3d1"];
const BULBS = ["#ff4040", "#ffd23c", "#4dff88", "#4fb8ff", "#ff6fd8", "#fff6c8"];
function layoutText(g, W, name, msg) {
  const serif = '"Cormorant Garamond", "Times New Roman", serif';
  const R = W * 0.48;
  let ns = 230;
  g.font = `600 ${ns}px ${serif}`;
  const fit = (rows, size) => {
    g.font = `600 ${size}px ${serif}`;
    while (size > 64 && Math.max(...rows.map((r) => g.measureText(r).width)) > W * 0.84) { size -= 4; g.font = `600 ${size}px ${serif}`; }
    return size;
  };
  let names = [name];
  ns = fit(names, ns);
  if (ns < 130 && name.includes(" ")) {                  // длинное имя — в две строки, чтобы буквы остались крупными
    const w = name.split(/\s+/);
    for (let i = 1; i < w.length; i++) {
      const two = [w.slice(0, i).join(" "), w.slice(i).join(" ")], s = fit(two, 170);
      if (s > ns) { ns = s; names = two; }
    }
  }
  // слово, которое не помещается и само по себе (ссылка, «ааааа…»), режем на куски; шрифт уже выбран в g
  const chop = (word, max) => {
    if (g.measureText(word).width <= max) return [word];
    const out = [];
    let s = "";
    for (const c of word) { if (s && g.measureText(s + c).width > max) { out.push(s); s = c; } else s += c; }
    return [...out, s];
  };
  g.font = `600 ${ns}px ${serif}`;
  names = names.flatMap((t) => chop(t, W * 0.86));
  const nh = () => ns * (1.05 + (names.length - 1) * 0.92);     // высота имени
  let paras = msg.split(/\n+/);
  const wrap = (size) => {
    g.font = `600 ${size}px ${serif}`;
    const out = [];
    for (const para of paras) {
      let line = [];
      for (const word of para.split(/\s+/).filter(Boolean).flatMap((w) => chop(w, W * 0.8))) {
        const t = [...line, word].join(" ");
        if (g.measureText(t).width > W * 0.8 && line.length) { out.push(line); line = [word]; } else line.push(word);
      }
      if (line.length) out.push(line);
    }
    return out;
  };
  let fs = 92, lines = [];
  for (; fs >= 30; fs -= 2) {
    lines = wrap(fs);
    if (nh() + 40 + lines.length * fs * 1.22 < R * 1.8) break;
    if (fs === 30 && paras.length > 1) { paras = [paras.join(" ")]; fs = 94; continue; }      // строк столько, что в сферу не войдут: дальше сплошным текстом
    if (fs < ns * 0.42 && ns > 120) ns -= 6;          // длинный текст: имя тоже чуть меньше, чтобы слова остались крупными
  }
  const lh = fs * 1.22;
  const total = nh() + (lines.length ? 40 + lines.length * lh : 0);
  const top = W / 2 - total / 2 + ns * 0.82;               // y0 — основание последней строки имени
  return { serif, ns, fs, lh, lines, names: names.map((t, i) => [t, top + i * ns * 0.92]), y0: top + (names.length - 1) * ns * 0.92 };
}
function drawText(cv, name, msg, warm) {
  const g = cv.getContext("2d");
  const W = cv.width;
  g.clearRect(0, 0, W, W);
  if (!name && !msg) return [];
  const L = layoutText(g, W, name, msg);
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  if (!warm) {
    g.fillStyle = "rgba(205, 222, 255, 1)";
    g.font = `600 ${L.ns}px ${L.serif}`;
    for (const [t, y] of L.names) g.fillText(t, W / 2, y);
    g.font = `600 ${L.fs}px ${L.serif}`;
    let y = L.y0 + L.ns * 0.2 + 40;
    for (const line of L.lines) { y += L.lh; g.fillText(line.join(" "), W / 2, y - L.lh * 0.25); }
    return [];
  }
  // мягкая тёмная подложка: отделяет буквы от светлых граней, к краям сходит на нет
  const back = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W * 0.5);
  back.addColorStop(0, "rgba(20, 6, 8, .4)"); back.addColorStop(0.5, "rgba(20, 6, 8, .34)"); back.addColorStop(1, "rgba(24, 7, 8, 0)");
  g.fillStyle = back;
  g.fillRect(0, 0, W, W);
  // имя — леденец: красно-белые диагональные полоски, тёмная обводка, глянец сверху, тёплое свечение
  const nameLayer = document.createElement("canvas");
  nameLayer.width = nameLayer.height = W;
  const n = nameLayer.getContext("2d");
  n.textAlign = "center"; n.textBaseline = "alphabetic";
  n.font = `600 ${L.ns}px ${L.serif}`;
  const stripe = document.createElement("canvas");
  stripe.width = stripe.height = 48;
  const sg = stripe.getContext("2d");
  sg.fillStyle = "#fff4e8"; sg.fillRect(0, 0, 48, 48);
  sg.strokeStyle = "#e8243c"; sg.lineWidth = 15;
  for (let k = -48; k <= 96; k += 24) { sg.beginPath(); sg.moveTo(k, 48); sg.lineTo(k + 48, 0); sg.stroke(); }
  n.fillStyle = n.createPattern(stripe, "repeat");
  for (const [t, y] of L.names) n.fillText(t, W / 2, y);
  n.globalCompositeOperation = "source-atop";             // глянец по верхней половине букв
  for (const [, y] of L.names) {
    const gl = n.createLinearGradient(0, y - L.ns * 0.75, 0, y);
    gl.addColorStop(0, "rgba(255,255,255,.55)"); gl.addColorStop(0.45, "rgba(255,255,255,.08)"); gl.addColorStop(1, "rgba(120,0,20,.18)");
    n.fillStyle = gl;
    n.fillRect(0, y - L.ns * 0.72, W, L.ns * 0.92);
  }
  n.globalCompositeOperation = "source-over";
  g.font = `600 ${L.ns}px ${L.serif}`;
  g.shadowColor = "rgba(255, 190, 90, .95)"; g.shadowBlur = 30;
  g.lineJoin = "round"; g.strokeStyle = "#fff4e8"; g.lineWidth = Math.min(9, L.ns * 0.05);
  for (const [t, y] of L.names) g.strokeText(t, W / 2, y);
  g.shadowBlur = 0;
  g.drawImage(nameLayer, 0, 0);
  // слова — разноцветные «конфетные» буквы с тёмной обводкой (читаются на тёплом стекле)
  g.font = `600 ${L.fs}px ${L.serif}`;
  const spaceW = g.measureText(" ").width;
  let y = L.y0 + L.ns * 0.2 + 40, wi = 0;
  const msgLayer = document.createElement("canvas");
  msgLayer.width = msgLayer.height = W;
  const m = msgLayer.getContext("2d");
  m.font = g.font; m.textBaseline = "alphabetic"; m.textAlign = "left";
  for (const line of L.lines) {
    y += L.lh;
    const yy = y - L.lh * 0.25;
    const lw = g.measureText(line.join(" ")).width;
    let x = W / 2 - lw / 2;
    for (const word of line) {
      const ww = m.measureText(word).width;
      m.lineJoin = "round"; m.strokeStyle = "rgba(70, 12, 10, .85)"; m.lineWidth = 7;
      m.strokeText(word, x, yy);
      m.fillStyle = CANDY[wi++ % CANDY.length];
      m.fillText(word, x, yy);
      m.strokeStyle = m.fillStyle; m.lineWidth = 1.8;      // буквы плотнее: тонкие штрихи не теряются
      m.strokeText(word, x, yy);
      x += ww + spaceW;
    }
  }
  g.shadowColor = "rgba(255, 170, 70, .55)"; g.shadowBlur = 14;
  g.drawImage(msgLayer, 0, 0);
  g.shadowBlur = 0;
  // огоньки гирлянды: точки внутри букв (имя — гуще, слова — реже)
  const lights = [];
  const pick = (layer, step, count) => {
    const d = layer.getContext("2d").getImageData(0, 0, W, W).data, pts = [];
    for (let yy = step / 2; yy < W; yy += step) for (let xx = step / 2; xx < W; xx += step) {
      const i = (((yy | 0) * W) + (xx | 0)) * 4 + 3;
      if (d[i] > 220) pts.push([xx, yy]);
    }
    for (let k = pts.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [pts[k], pts[j]] = [pts[j], pts[k]]; }
    for (const [x, yy] of pts.slice(0, count)) {
      lights.push({ x, y: yy, c: Math.floor(Math.random() * BULBS.length), r: rnd(10, 15), ph: rnd(0, 6.28), sp: rnd(1.6, 4.2) });
    }
  };
  pick(nameLayer, 16, 22);
  pick(msgLayer, 14, Math.min(40, 8 + msg.length / 7));
  return lights;
}
// спрайты огоньков (по одному на цвет): яркая середина и мягкий ореол
let bulbSprites = null;
function bulbs() {
  if (bulbSprites) return bulbSprites;
  bulbSprites = BULBS.map((col) => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.14, "#ffffff"); gr.addColorStop(0.3, col); gr.addColorStop(0.55, col + "77"); gr.addColorStop(1, col + "00");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return c;
  });
  return bulbSprites;
}
// кадр текста с мигающими огоньками: основа + огоньки
function drawLights(cv, base, lights, t) {
  const g = cv.getContext("2d");
  g.clearRect(0, 0, cv.width, cv.height);
  g.drawImage(base, 0, 0);
  const sp = bulbs();
  g.globalCompositeOperation = "lighter";
  for (const L of lights) {
    const a = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.sin(t * L.sp + L.ph), 2);
    const s = L.r * 3.4;
    g.globalAlpha = a;
    g.drawImage(sp[L.c], L.x - s / 2, L.y - s / 2, s, s);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
}

// ---------- файлы ----------
function fileKind(f) {
  const t = (f.type || "").toLowerCase(), n = (f.name || "").toLowerCase();
  if (/^image\/(jpeg|png|webp|heic|heif)$/.test(t) || /\.(jpe?g|png|webp|heic|heif)$/.test(n)) return "image";
  if (/^video\/(mp4|quicktime|webm)$/.test(t) || /\.(mp4|mov|webm)$/.test(n)) return "video";
  return null;
}
const isHeic = (f) => /heic|heif/.test((f.type || "").toLowerCase()) || /\.(heic|heif)$/i.test(f.name || "");
async function loadImage(file) {
  let blob = file, bitmap = null;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { bitmap = null; }
  if (!bitmap && isHeic(file)) {
    // HEIC умеет открывать только Safari; в остальных браузерах — конвертер (грузится лишь при надобности)
    await loadScript("vendor/heic2any.min.js");
    const out = await window.heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
    blob = Array.isArray(out) ? out[0] : out;
    bitmap = await createImageBitmap(blob);
  }
  if (!bitmap) throw new Error("decode");
  return { kind: "image", bitmap, url: URL.createObjectURL(blob), blob };
}
function loadVideo(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    el.muted = true; el.loop = true; el.playsInline = true; el.setAttribute("playsinline", "");
    el.preload = "auto";
    const fail = (text) => { clearTimeout(to); URL.revokeObjectURL(url); el.removeAttribute("src"); el.load(); rej(Object.assign(new Error(text || "video"), { userText: text })); };
    const to = setTimeout(() => fail(), 12000);
    el.addEventListener("error", () => fail(), { once: true });
    el.addEventListener("loadedmetadata", () => {
      if (!isFinite(el.duration) || el.duration > LIMIT_VIDEO_S + 0.5) return fail("Видео длиннее 60 секунд.");
      el.addEventListener("loadeddata", () => { clearTimeout(to); res({ kind: "video", el, url, blob: file }); }, { once: true });
      if (el.readyState >= 2) { clearTimeout(to); res({ kind: "video", el, url, blob: file }); }
    }, { once: true });
    el.src = url;
  });
}
function releaseMedia(m) {
  if (!m) return;
  if (m.kind === "video") { m.el.pause(); m.el.removeAttribute("src"); m.el.load(); }
  if (m.bitmap && m.bitmap.close) m.bitmap.close();
  if (m.url) URL.revokeObjectURL(m.url);
}
const scripts = {};
function loadScript(src) {
  if (!scripts[src]) scripts[src] = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.onload = res; s.onerror = () => { delete scripts[src]; rej(new Error("script")); };
    document.head.appendChild(s);
  });
  return scripts[src];
}
