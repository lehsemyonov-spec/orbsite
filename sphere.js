// «Родное» — конструктор сферы (сцена «Создать сферу», шаги 1–3 и готовая сфера).
// Форма слева (на телефоне — снизу), над пульсаром — 3D-сфера на Three.js. Камера неподвижна.
//  шаг 1 «Кому эта сфера?»      → «Далее»: огоньки с поля поднимаются, из темноты по краям и от обломков
//                                  слева и справа тянутся осколки и кристаллы — рваная полусфера над пульсаром;
//  шаг 2 «Что ты хочешь сказать?» → «Далее»: остальные осколки долетают, сфера смыкается — целая, холодная
//                                  голубоватая стеклянная, текст внутри едва различим;
//  шаг 3 «Добавь воспоминание»  → «Зажечь сферу» / «Пропустить»: пульсар вспыхивает, луч бьёт в сферу,
//                                  она становится тёплой янтарной и загорается изнутри — готовая сфера.
// «Назад» на шагах 2 и 3 возвращает сферу в состояние того шага; введённое сохраняется.
// Ничего никуда не отправляется: имя, текст и файл живут только в памяти страницы.
import * as THREE from "./vendor/three.module.min.js";

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const rnd = (a, b) => a + Math.random() * (b - a);
const V3 = THREE.Vector3;

// --- кадр петли обломков (доли кадра 1344×768) ---
const PULSAR = { x: 0.505, y: 0.79 };
// сфера в ладони на главном экране (доли кадра; как SPHERE в main.js)
const HERO_SPHERE = { x: 0.6875, y: 0.33, r: 0.115 };
// обломки и кристаллы на горизонте в ролике — отсюда «тянутся» осколки
const DEBRIS_SPOTS = [{ x: 0.366, y: 0.74 }, { x: 0.40, y: 0.74 }, { x: 0.634, y: 0.73 }, { x: 0.677, y: 0.71 }, { x: 0.70, y: 0.735 }];

const COLD = new THREE.Color("#a8c4ff");
const COLD_ATT = new THREE.Color("#7ea2ff");
const WARM = new THREE.Color("#e8913c");
const WARM_ATT = new THREE.Color("#ff9636");
const RIM_COLD = new THREE.Color("#6f97ff");
const RIM_WARM = new THREE.Color("#ffbf6a");
const SEAM_COLD = new THREE.Color("#8fd0ff");
const SEAM_WARM = new THREE.Color("#ffc46e");

const TH = 0.055;                 // толщина стенки осколка (радиус сферы — 1)
// видеооткрытка: длительность, оборот сферы, начало вспышки (с) и размер кадра
const CARD = { len: 10, turn: 8.4, flash: 8.6, w: 1280, h: 720 };
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const fileSafe = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").slice(0, 40).trim();
const LIMIT_PHOTO = 15 * 1024 * 1024;
const LIMIT_VIDEO_S = 60;

const isNarrow = () => window.innerWidth < 760 || window.innerWidth / window.innerHeight < 0.8;

// store — хранилище сферы в браузере (IndexedDB, см. main.js): get / put / patch / del.
// onSaved — сфера сохранена (на главном экране появляется «Ваша сфера»); onHome — «Вернуться домой»;
// onNew — «Создать новую» из «Ваша сфера»; onDeleted — сфера удалена.
export function createBuilder({ video, reduced, audio, store, onSaved, onHome, onNew, onDeleted }) {
  // ---------- DOM ----------
  const root = $("#builder");
  const canvas = $("#builderGl");
  const form = $("#builderForm");
  const steps = [...form.querySelectorAll(".builder__step")];
  const dots = [...form.querySelectorAll("[data-dot]")];
  const nameIn = $("#bName"), textIn = $("#bText"), countEl = $("#bCount");
  const fileIn = $("#bFile"), preview = $("#bPreview"), errEl = $("#bError");
  const backBtn = $("#bBack"), skipBtn = $("#bSkip"), nextBtn = $("#bNext");
  const nav = $("#bNav"), done = $("#bDone"), cardBtn = $("#bCard"), shareBtn = $("#bShare"), homeBtn = $("#bHome");
  // «Ваша сфера»
  const mine = $("#bMine"), mineFor = $("#bMineFor"), mineCard = $("#bMineCard"), mineShare = $("#bMineShare");
  const mineNew = $("#bMineNew"), mineDel = $("#bMineDel"), mineErr = $("#bMineErr");
  let mode = "build";               // build — конструктор; view — сохранённая сфера на тёмном фоне главного экрана

  const lite = isNarrow();        // телефон: меньше осколков, стекло без преломления
  let step = 1, media = null, mediaJob = 0, running = false;

  // ---------- Three.js ----------
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, alpha: lite, powerPreference: "high-performance" });
  } catch (e) { renderer = null; }
  const gl = !!renderer;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const world = new THREE.Group();        // сфера и всё, что к ней летит
  const ball = new THREE.Group();         // вращается в готовом состоянии
  world.add(ball);
  scene.add(world);
  let bgTex = null;
  const S = { W: 1, H: 1, cx: 0, cy: 0, r: 100, px: 0, py: 0 };    // экран: центр и радиус сферы, пульсар

  if (gl) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    if (!lite) {
      // фон — та же петля обломков, что и под холстом: стекло преломляет настоящий кадр
      bgTex = new THREE.VideoTexture(video);
      bgTex.colorSpace = THREE.SRGBColorSpace;
      scene.background = bgTex;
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
  let crystalMat = null, seams = null, rings = null, grid = null, crystalOn = false;
  let bowlSet = [], restSet = [];
  if (gl) {
    const pieces = shellFragments(lite ? 34 : 72, lite ? 2 : 3, TH);
    crystalMat = crystalMaterial(lite);
    for (const pc of pieces) {
      const dm = debrisMaterial();
      const m = new THREE.Mesh(pc.geo, dm);
      m.renderOrder = 1;
      ball.add(m);
      const f = { mesh: m, dm, home: pc.home, p: 0, vis: 1, start: new V3(), ctrl: new V3(), q0: randomQuat(), s0: rnd(0.35, 0.7), rs: randoms() };
      frags.push(f);
    }
    seams = makeSeams(pieces);
    ball.add(seams);
    // рваная полусфера: нижняя «чаша» с неровным краем
    const edge = (f) => f.home.y + 0.28 * Math.sin(f.home.x * 7.1 + f.home.z * 4.3) * Math.cos(f.home.z * 5.7);
    bowlSet = frags.filter((f) => edge(f) < 0.12);
    restSet = frags.filter((f) => !bowlSet.includes(f));
    // кристаллы: прилетают от обломков в кадре и ложатся на чашу
    const cg = new THREE.OctahedronGeometry(0.11, 0);
    cg.scale(0.75, 1.9, 0.75);
    for (let i = 0; i < (lite ? 4 : 9); i++) {
      const m = new THREE.Mesh(cg, debrisMaterial(true));
      m.renderOrder = 1;
      ball.add(m);
      const host = bowlSet[Math.floor(Math.random() * bowlSet.length)];
      const home = host.home.clone().normalize().multiplyScalar(1.03);
      crystals.push({ mesh: m, home, p: 0, vis: 1, start: new V3(), ctrl: new V3(), q0: randomQuat(), s0: 0.5, crystal: true, hq: randomQuat(), rs: randoms() });
    }
  }
  const bowl = () => [...bowlSet, ...crystals];

  // ---------- звёздная пыль: огоньки с поля на горизонте ----------
  const DUST = lite ? 150 : 420;
  const dust = { p: 0, glow: 0, warm: 0, start: new Float32Array(DUST * 3), end: new Float32Array(DUST * 3), delay: new Float32Array(DUST), rs: [], pts: null };
  for (let i = 0; i < DUST; i++) {
    const v = new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(Math.cbrt(Math.random()) * 0.88);
    dust.end.set([v.x, v.y, v.z], i * 3);
    dust.rs.push({ x: rnd(0.04, 0.96), y: rnd(0.01, 0.16), z: rnd(-3, 1.2) });
  }
  if (gl) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
    const seed = new Float32Array(DUST);
    for (let i = 0; i < DUST; i++) { seed[i] = Math.random(); dust.delay[i] = Math.random() * 0.45; }
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uWarm: { value: 0 }, uScale: { value: 1 } },
      vertexShader: `
        attribute float aSeed; uniform float uTime; uniform float uScale; varying float vTw;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vTw = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 40.0);
          gl_PointSize = uScale * (1.6 + aSeed * 2.6) * (6.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uAlpha; uniform float uWarm; varying float vTw;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d); a *= a;
          vec3 c = mix(vec3(0.62, 0.74, 1.0), vec3(1.0, 0.78, 0.42), uWarm);
          gl_FragColor = vec4(c * a * vTw * uAlpha, a * vTw * uAlpha);
        }`,
    });
    dust.pts = new THREE.Points(g, mat);
    dust.pts.frustumCulled = false;
    dust.pts.renderOrder = 5;
    world.add(dust.pts);
  }

  // ---------- стекло, свечение, текст, воспоминание ----------
  const glass = { k: 0, warm: 0 };
  let innerGlow = null, halo = null, textPlane = null, mediaPlane = null, warmPlane = null;
  let textCanvas = null, textTex = null, mediaTex = null, textBase = null, textLights = null, lightsT = 0;
  if (gl) {
    rings = makeRings();
    ball.add(rings);
    grid = makeGrid();
    ball.add(grid);
    innerGlow = new THREE.Mesh(new THREE.SphereGeometry(0.97, 48, 32), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: WARM.clone() }, uK: { value: 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uK; varying vec3 vN; varying vec3 vV;
        void main() { float c = max(dot(normalize(vN), normalize(vV)), 0.0); float a = pow(c, 1.6) * uK;
          gl_FragColor = vec4(uColor * a, a); }`,
    }));
    innerGlow.renderOrder = 2;
    innerGlow.visible = false;
    ball.add(innerGlow);
    halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, "rgba(255,255,255,.9)"], [0.35, "rgba(255,255,255,.35)"], [1, "rgba(255,255,255,0)"]]), color: RIM_COLD.clone(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(3.6);
    halo.position.z = -1.2;
    halo.renderOrder = 0;
    world.add(halo);
    // сторона 1 — имя и слова; сторона 2 — фото или видео (или мягкое тёплое свечение)
    textCanvas = document.createElement("canvas");
    textCanvas.width = textCanvas.height = 1024;
    textTex = new THREE.CanvasTexture(textCanvas);
    textTex.colorSpace = THREE.SRGBColorSpace;
    textTex.anisotropy = 4;
    textPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 1.86), new THREE.MeshBasicMaterial({ map: textTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    textPlane.position.z = 0.36;
    textPlane.renderOrder = 4;
    ball.add(textPlane);
    mediaPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.42), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false, alphaMap: radialTex([[0, "#fff"], [0.72, "#fff"], [0.98, "#000"]]) }));
    mediaPlane.rotation.y = Math.PI;
    mediaPlane.position.z = -0.3;
    mediaPlane.renderOrder = 4;
    mediaPlane.visible = false;
    ball.add(mediaPlane);
    warmPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: radialTex([[0, "rgba(255,214,150,1)"], [0.35, "rgba(255,170,80,.55)"], [1, "rgba(255,140,40,0)"]]), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    warmPlane.rotation.y = Math.PI;
    warmPlane.position.z = -0.3;
    warmPlane.renderOrder = 4;
    warmPlane.visible = false;
    ball.add(warmPlane);
  }

  // ---------- вспышка пульсара и луч ----------
  let flash = null, beam = null;
  if (gl) {
    flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, "rgba(255,255,255,1)"], [0.18, "rgba(200,220,255,.8)"], [0.5, "rgba(120,150,255,.25)"], [1, "rgba(80,100,255,0)"]]), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    flash.renderOrder = 6;
    world.add(flash);
    const bg = new THREE.PlaneGeometry(1, 1);
    bg.translate(0, 0.5, 0);
    beam = new THREE.Mesh(bg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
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
  function layout() {
    S.W = window.innerWidth; S.H = window.innerHeight;
    const pul = frameToScreen(PULSAR.x, PULSAR.y);
    S.px = pul.x; S.py = pul.y;
    const pr = (mode === "view" ? mine : form).getBoundingClientRect();
    if (mode === "view") {
      // «Ваша сфера» — на месте сферы с главного экрана, в ладони (кадр 1344×768, кадрирование как у главного экрана)
      const vw = 1344, vh = 768, k = Math.max(S.W / vw, S.H / vh);
      const [fx, fy] = isNarrow() ? [0.74, 0.4] : [0.5, 0.5];
      S.cx = (S.W - vw * k) * fx + HERO_SPHERE.x * vw * k;
      S.cy = (S.H - vh * k) * fy + HERO_SPHERE.y * vh * k;
      S.r = HERO_SPHERE.r * vw * k * 1.04;
    } else if (isNarrow()) {
      // зона над формой (форма снизу, не выше 58 % экрана) — не зависит от высоты текущего шага
      const top = 70, bottom = Math.max(top + 160, S.H * 0.42 - 10);
      S.r = Math.max(64, Math.min(S.W * 0.29, (bottom - top) * 0.33));
      S.cx = S.W / 2;
      S.cy = (top + bottom) / 2;
    } else {
      S.r = Math.max(90, Math.min(S.H * 0.22, 250, (S.py - 90) / 2.7));
      S.cy = S.py - S.r * 1.55;
      S.cx = Math.max(S.W / 2, pr.right + 28 + S.r * 1.45);
      if (S.cx + S.r * 1.2 > S.W) S.cx = S.W / 2;
    }
    if (!gl) return;
    renderer.setSize(S.W, S.H, false);
    if (bgTex) coverTexture(bgTex, video, S.W / S.H);
    if (mode === "view") drawHeroBg();
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.sqrt(1 + Math.pow(S.H / (2 * S.r * t), 2));
    camera.position.set(0, 0, d);
    S.d = d;
    camera.aspect = S.W / S.H;
    camera.setViewOffset(S.W, S.H, S.W / 2 - S.cx, S.H / 2 - S.cy, S.W, S.H);
    camera.updateProjectionMatrix();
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
        tw(crystals, { vis: 0, duration: 0.6 });
        useCrystal(true);
        if (!fast) gsap.fromTo(seams.material.uniforms.uFlash, { value: 2.6 }, { value: 0, duration: 1.2, ease: "power2.out" });
        tw(glass, { k: 1, duration: 1.1 });
        tw(textPlane.material, { opacity: 0.16, duration: 1.4 });
      });
      wait = t0 + 1.2;
    }
    if (to < 2 && from >= 2) {
      // обратно на шаг 2: стекло снова распадается на осколки, верхние улетают
      useCrystal(false);
      tw(crystals, { vis: 1, duration: 0.5 });
      tw(glass, { k: 0, duration: 0.5 });
      tw(textPlane.material, { opacity: 0, duration: 0.4 });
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
      tw(textPlane.material, { opacity: 0.16, duration: 0.6 });
      tw(mediaPlane.material, { opacity: 0, duration: 0.5 });
      tw(warmPlane.material, { opacity: 0, duration: 0.5 });
      wait = 1.0;
    }
    return new Promise((res) => gsap.delayedCall(fast ? 0.05 : wait, res));
  }

  // зажечь: пульсар вспыхивает, луч бьёт в сферу, холодное стекло становится тёплым янтарным
  function useCrystal(on) {
    if (crystalOn === on) return;
    crystalOn = on;
    for (const f of frags) f.mesh.material = on ? crystalMat : f.dm;
  }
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
      .to(textPlane.material, { opacity: 1, duration: d * 0.8, ease: "power1.in" }, at + d * 0.3)
      .to([mediaPlane.material, warmPlane.material], { opacity: 1, duration: d * 0.8 }, at + d * 0.3);
    return (fast ? 1.2 : 2.4);
  }

  // ---------- текст внутри сферы ----------
  async function setText(warm) {
    if (!gl) return;
    try { await Promise.all([document.fonts.load('500 120px "Cormorant Garamond"'), document.fonts.load('500 48px "Cormorant Garamond"')]); } catch (e) { /* шрифт по умолчанию */ }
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
    mediaPlane.visible = warmPlane.visible = false;
    if (!media) { warmPlane.visible = true; return; }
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
  let raf = 0, last = 0, spin = 0, tilt = 0, vel = 0.12, drag = null, readyT = 0;
  const tmpQ = new THREE.Quaternion(), qI = new THREE.Quaternion(), tmpV = new V3(), tmpC = new THREE.Color();
  function placeFrag(f) {
    const e = f.p;
    const u = 1 - e;
    tmpV.copy(f.start).multiplyScalar(u * u).addScaledVector(f.ctrl, 2 * u * e).addScaledVector(f.home, e * e);
    f.mesh.position.copy(tmpV);
    tmpQ.copy(f.q0).slerp(f.crystal ? f.hq : qI, e);
    f.mesh.quaternion.copy(tmpQ);
    f.mesh.scale.setScalar(f.s0 + (1 - f.s0) * e);
    if (crystalOn && !f.crystal) { f.mesh.visible = true; return; }
    // осколок проявляется из темноты в начале пути
    const a = Math.min(1, e / 0.12) * f.vis;
    f.mesh.visible = a > 0.004;
    f.mesh.material.opacity = a;
    f.mesh.material.transparent = a < 0.999;
    f.mesh.material.depthWrite = a > 0.999;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const t = now / 1000;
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
    du.uAlpha.value = Math.min(1, dust.p * 3) * (0.55 + 0.45 * dust.glow) * (1 - 0.35 * glass.k * (1 - dust.glow));
    du.uWarm.value = dust.warm;
    // стекло: холодное голубое → тёплое янтарное
    // кристалл из граней: холодный голубой → тёплый янтарный
    const gm = crystalMat;
    gm.opacity = 0.25 + 0.75 * glass.k;
    gm.color.copy(COLD).lerp(WARM, glass.warm);
    if (gm.attenuationColor) gm.attenuationColor.copy(COLD_ATT).lerp(WARM_ATT, glass.warm);
    gm.userData.rim.value.copy(RIM_COLD).lerp(RIM_WARM, glass.warm);
    gm.userData.rimK.value = 0.7 + 1.0 * glass.warm;
    // огоньки на буквах мигают (обновление текстуры ~15 раз в секунду, только когда текст виден)
    if (textLights && textLights.length && textPlane.material.opacity > 0.03 && now - lightsT > 66) {
      lightsT = now;
      drawLights(textCanvas, textBase, textLights, t);
      textTex.needsUpdate = true;
    }
    // светящиеся швы, орбитальные кольца, голографическая сетка
    const lineCol = tmpC.copy(SEAM_COLD).lerp(SEAM_WARM, glass.warm);
    for (const m of [seams.material, grid.material, ...rings.children.map((r) => r.material)]) {
      m.uniforms.uK.value = glass.k;
      m.uniforms.uTime.value = t;
      m.uniforms.uColor.value.copy(lineCol);
    }
    seams.visible = grid.visible = rings.visible = glass.k > 0.002;
    rings.scale.setScalar(0.86 + 0.14 * glass.k);
    rings.children[0].rotation.z = t * 0.11;
    rings.children[1].rotation.z = -t * 0.07;
    innerGlow.visible = glass.warm > 0.002;
    innerGlow.material.uniforms.uK.value = glass.warm * 0.5 * (0.93 + 0.07 * Math.sin(t * 2.1));
    halo.material.opacity = Math.max(dust.p * 0.18, glass.k * 0.22) + glass.warm * 0.55;
    halo.material.color.copy(RIM_COLD).lerp(RIM_WARM, glass.warm);
    // запись открытки: полный оборот (сначала текст, потом воспоминание), в конце — яркая вспышка
    let rt = 0, fl = 0;
    if (rec && rec.t0) {
      rt = (now - rec.t0) / 1000;
      const p = Math.min(1, rt / CARD.turn);
      spin = rec.spin0 + Math.PI * 2 * (0.5 - 0.5 * Math.cos(Math.PI * p));
      tilt = 0.07 * Math.sin(rt * 0.8);
      fl = rt < CARD.flash ? 0 : rt < CARD.flash + 0.45 ? smooth((rt - CARD.flash) / 0.45) : 1 - smooth((rt - CARD.flash - 0.45) / (CARD.len - CARD.flash - 0.45));
      innerGlow.material.uniforms.uK.value += fl * 1.7;
      halo.material.opacity += fl * 1.3;
      seams.material.uniforms.uFlash.value = fl * 2.4;
      rec.onProgress(Math.min(1, rt / CARD.len));
    }
    halo.scale.setScalar(3.6 * (1 + fl * 0.7));
    // готовая сфера медленно вращается; её можно крутить мышью или пальцем
    if (rec) { /* вращение задаёт запись */ }
    else if (level === 3 && glass.warm > 0.98) {
      readyT += dt;
      if (!drag) {
        vel += (0.16 - vel) * Math.min(1, dt * 2.2);     // после броска быстро успокаивается к медленному вращению
        spin += vel * dt;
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
    // до готовности сфера чуть покачивается
    world.position.y = level === 3 ? 0 : 0.025 * Math.sin(t * 0.9);
    if (dive.k > 0) {
      // камера влетает в сферу: к центру и сквозь стенку
      camera.position.z = S.d - (S.d - 0.35) * dive.k;
      camera.updateMatrixWorld();
    }
    renderer.render(scene, camera);
    if (rec) {
      // второй холст 1280×720: свой фон (та же петля обломков, кадрирование 16:9) и своё окружение
      const bg = scene.background, env = scene.environment;
      if (!rec.t0 && rec.bg.isTexture) rec.bg.needsUpdate = true;      // прогрев: сразу загрузить текущий кадр фона во второй холст
      scene.background = rec.bg; scene.environment = rec.env;
      rec.renderer.render(scene, rec.camera);
      scene.background = bg; scene.environment = env;
      // прогрев: пара кадров, пока фон-видео загрузится во второй холст, — потом запись (без чёрного кадра)
      if (!rec.t0) { if (++rec.warm >= 3 && video.readyState >= 2) { rec.t0 = now; rec.recorder.start(250); } }
      else if (rt >= CARD.len + 0.25 && !rec.stopping) stopRec();   // небольшой запас: запуск записи занимает доли секунды
    }
  }

  // ---------- видеооткрытка: canvas + MediaRecorder, 10 с, 1280×720 ----------
  let rec = null, card = null;          // card — готовый файл { blob, name, type, bg } для выбранного фона
  // фон открытки: none — чёрный (по умолчанию), space — петля обломков, window — зимнее окно
  let cardBg = "none", cards = {}, windowImg = null;
  const bgInputs = [...root.querySelectorAll("[data-card-bg]")];
  function setCardBg(kind) {
    cardBg = kind;
    card = cards[kind] || null;                 // уже записанная с этим фоном отдаётся без новой записи
    bgInputs.forEach((i) => { i.checked = i.value === kind; });
    [shareBtn, mineShare].forEach((b) => b.classList.toggle("is-ready", !!card));
    if (kind === "window") loadWindowImg().catch(() => {});
  }
  bgInputs.forEach((i) => i.addEventListener("change", () => { if (i.checked && !rec) setCardBg(i.value); }));
  function loadWindowImg() {
    if (!windowImg) {
      const im = new Image();
      im.src = "assets/final-bg.webp";
      windowImg = im.decode().then(() => im).catch((e) => { windowImg = null; throw e; });
    }
    return windowImg;
  }
  function cardBackground(img) {
    if (cardBg === "none") return new THREE.Color("#000000");
    if (cardBg === "window") {
      const c = document.createElement("canvas");
      c.width = CARD.w; c.height = CARD.h;
      const g = c.getContext("2d");
      drawCover(g, img, CARD.w, CARD.h);
      g.fillStyle = "rgba(4, 5, 12, .35)";      // чуть темнее — сфера остаётся главной
      g.fillRect(0, 0, CARD.w, CARD.h);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    const t = new THREE.VideoTexture(video);
    t.colorSpace = THREE.SRGBColorSpace;
    coverTexture(t, video, CARD.w / CARD.h);
    return t;
  }
  function recorderType() {
    if (!window.MediaRecorder) return null;
    // MP4 с H.264 (открывается везде, включая QuickTime и мессенджеры); иначе WebM;
    // MP4 с другим кодеком (VP9) — только если больше ничего нет
    const types = ['video/mp4;codecs="avc1.42E01E,mp4a.40.2"', 'video/mp4;codecs="avc1.4D401F,mp4a.40.2"', "video/mp4;codecs=avc1",
      "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    return types.find((t) => MediaRecorder.isTypeSupported(t)) || null;
  }
  function makePostcard(onProgress, img) {
    if (card) return Promise.resolve(card);
    if (rec) return rec.promise;
    const type = recorderType();
    if (!gl || !type) return Promise.reject(Object.assign(new Error("rec"), { userText: "Этот браузер не умеет записывать видео." }));
    const cv = document.createElement("canvas");
    cv.width = CARD.w; cv.height = CARD.h;
    let r2;
    try { r2 = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false }); } catch (e) { r2 = null; }
    if (!r2) return Promise.reject(Object.assign(new Error("rec"), { userText: "Не получилось начать запись." }));
    r2.setPixelRatio(1);
    r2.setSize(CARD.w, CARD.h, false);
    r2.outputColorSpace = THREE.SRGBColorSpace;
    r2.toneMapping = THREE.NoToneMapping;
    const cam = new THREE.PerspectiveCamera(camera.fov, CARD.w / CARD.h, 0.1, 100);
    const space = cardBg === "space", kind = cardBg;
    const rr = space ? 225 : 255, t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    cam.position.set(0, 0, Math.sqrt(1 + Math.pow(CARD.h / (2 * rr * t), 2)));
    cam.setViewOffset(CARD.w, CARD.h, 0, CARD.h / 2 - (space ? 292 : CARD.h / 2), CARD.w, CARD.h);   // по центру; в космосе — над пульсаром
    cam.updateProjectionMatrix();
    const bg = cardBackground(img);
    const env = makeEnv(r2);
    // видео холста + эмбиент петли обломков
    const tracks = [...cv.captureStream(30).getVideoTracks()];
    const a = audio && audio();
    if (a) tracks.push(...a.getAudioTracks());
    let mr;
    try { mr = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: 6000000, audioBitsPerSecond: 160000 }); }
    catch (e) { r2.dispose(); return Promise.reject(Object.assign(new Error("rec"), { userText: "Не получилось начать запись." })); }
    const chunks = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    mr.onstop = () => {
      tracks.forEach((tr) => { if (tr.kind === "video") tr.stop(); });
      r2.dispose(); if (bg.dispose) bg.dispose(); env.dispose();
      const cancelled = !rec || rec.cancelled;
      rec = null;
      if (cancelled) return reject(new Error("cancelled"));
      const mime = (mr.mimeType || type).split(";")[0];
      const ext = mime.includes("mp4") ? "mp4" : "webm";
      card = { blob: new Blob(chunks, { type: mime }), name: `Сфера для ${fileSafe(nameIn.value.trim()) || "тебя"}.${ext}`, type: mime, bg: kind };
      cards[kind] = card;
      if (store) store.patch({ card }).catch(() => {});     // «скачать открытку снова» — без новой записи
      resolve(card);
    };
    // оборот начинается с лицевой стороны (текст к зрителю)
    const spin0 = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
    spin = spin0; drag = null;
    rec = { t0: 0, warm: 0, renderer: r2, camera: cam, bg, env, recorder: mr, onProgress, promise, spin0, cancelled: false };
    onProgress(0);
    return promise;
  }
  function stopRec(cancel) {
    if (!rec) return;
    if (cancel) rec.cancelled = true;
    if (rec.stopping) return;                    // остановка уже идёт — ждём onstop
    rec.stopping = true;
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    else { rec.renderer.dispose(); if (rec.bg.dispose) rec.bg.dispose(); rec.env.dispose(); rec = null; }
  }

  // ---------- вращение мышью / пальцем ----------
  canvas.addEventListener("pointerdown", (e) => {
    if (level !== 3) return;
    if (Math.hypot(e.clientX - S.cx, e.clientY - S.cy) > S.r * 1.35) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now() };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now();
    const k = 2.4 / Math.max(80, S.r * 2);
    spin += dx * k;
    tilt = Math.max(-0.7, Math.min(0.7, tilt + dy * k));
    vel = (dx * k) / Math.max(0.008, (now - drag.t) / 1000);
    drag = { x: e.clientX, y: e.clientY, t: now };
  });
  const endDrag = () => { if (drag) { drag = null; vel = Math.max(-1.2, Math.min(1.2, vel)); } };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  // ---------- форма ----------
  const valid = () => (step === 1 ? !!nameIn.value.trim() : step === 2 ? !!textIn.value.trim() : !!media);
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
    form.classList.toggle("is-ready", ready);      // сфера готова: заголовок шага, поле загрузки и превью не нужны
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
    updateNext();
    if (focus && !ready) {
      const el = n === 1 ? nameIn : n === 2 ? textIn : fileIn;
      setTimeout(() => el.focus({ preventScroll: true }), 50);
    }
  }
  let busy = false;
  function updateNext() { nextBtn.disabled = busy || !valid(); backBtn.disabled = skipBtn.disabled = busy; }
  nameIn.addEventListener("input", updateNext);
  textIn.addEventListener("input", () => { countEl.textContent = `${textIn.value.length} / 300`; updateNext(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); go(+1); });
  backBtn.addEventListener("click", () => go(-1));
  skipBtn.addEventListener("click", () => { clearMedia(); go(+1, true); });

  async function go(dir, skipMedia) {
    if (busy || !running || rec) return;
    if (dir < 0) { cards = {}; card = null; }                    // ушли с готовой сферы — открытку соберём заново
    if (dir > 0 && !skipMedia && !valid()) return;
    const next = step + dir;
    if (next < 1 || next > 4) return;
    busy = true;
    updateNext();
    showStep(next);
    await setLevel(next - 1);
    busy = false;
    if (running) updateNext();
    if (running && next === 4) persist();
  }
  // готовая сфера сохраняется в браузере — для «Ваша сфера» на главном экране
  async function persist() {
    if (!store) return;
    try {
      await store.put({
        name: nameIn.value.trim(), text: textIn.value.trim(),
        mediaKind: media ? media.kind : null, mediaBlob: media ? media.blob : null,
        card: null, createdAt: Date.now(),
      });
      if (onSaved) onSaved();
    } catch (e) { /* хранилище недоступно — сфера живёт до закрытия страницы */ }
  }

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
      const m = kind === "image" ? await loadImage(file) : await loadVideo(file);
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
  function showError(t) { const el = mode === "view" ? mineErr : errEl; el.textContent = t; el.hidden = !t; }

  // «Скачать открытку» / «Отправить»: сначала запись (с прогрессом), потом файл
  function setCardLabels(p) {
    const recNow = p != null;
    const [cb, sb] = mode === "view" ? [mineCard, mineShare] : [cardBtn, shareBtn];
    cb.textContent = recNow ? `Запись открытки… ${Math.round(p * 100)} %` : "Скачать открытку";
    cb.style.setProperty("--p", recNow ? (p * 100).toFixed(1) + "%" : "0%");
    cb.classList.toggle("is-recording", recNow);
    sb.textContent = "Отправить";
    cb.disabled = sb.disabled = recNow;
    bgInputs.forEach((i) => { i.disabled = recNow; });
    homeBtn.disabled = mineNew.disabled = mineDel.disabled = recNow;
  }
  async function ensureCard() {
    showError("");
    if (card) return card;
    setCardLabels(0);
    try {
      let img = null;
      if (cardBg === "window") {
        try { img = await loadWindowImg(); }
        catch (e) { throw Object.assign(new Error("bg"), { userText: "Фон не загрузился. Попробуй ещё раз или выбери другой." }); }
        if (!running) return null;
      }
      return await makePostcard((p) => setCardLabels(p), img);
    }
    catch (e) { if (e && e.userText) showError(e.userText); return null; }
    finally { if (running) setCardLabels(); }
  }
  async function download(c) {
    // в артефакте claude.ai страница сама не скачивает файлы — сохраняем через платформу (с подтверждением)
    let dl = null;
    try { dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null; } catch (e) { dl = null; }
    if (dl) {
      try { await dl.save({ filename: c.name, data: c.blob }); return; }
      catch (e) {
        if (e && (e.code === "declined" || e.code === "rate_limited")) return;
        if (e && e.code === "host_unavailable") { showError("Здесь файл не сохранить — открой страницу в браузере или на компьютере."); return; }
      }
    }
    const url = URL.createObjectURL(c.blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: c.name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  cardBtn.addEventListener("click", async () => {
    if (step !== 4 || rec) return;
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
  mineCard.addEventListener("click", async () => {
    if (mode !== "view" || rec) return;
    const c = await ensureCard();
    if (c && running) download(c);
  });
  homeBtn.addEventListener("click", () => { if (step === 4 && !rec && onHome) onHome(); });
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
    try { if (store) await store.del(); } catch (e) { /* уже нет */ }
    if (onDeleted) onDeleted();
  });
  function resetDel() { clearTimeout(delT); mineDel.classList.remove("is-confirm"); mineDel.textContent = "Удалить сферу"; }
  shareBtn.addEventListener("click", async () => {
    if (step !== 4 || rec) return;
    if (!card) {
      // запись идёт 10 с — после неё браузер требует новое нажатие, поэтому «Отправить» нажимают ещё раз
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
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.7, ease: "power1.inOut" });
    showStep(1);
    layout();
    if (gl) { last = 0; raf = requestAnimationFrame(frame); }
  }
  function reset() {
    stopRec(true);
    cards = {};
    setCardBg("none");
    running = false;
    mediaJob++;
    cancelAnimationFrame(raf);
    raf = 0;
    gsap.killTweensOf(root);
    root.hidden = true;
    busy = false;
    nameIn.value = ""; textIn.value = ""; countEl.textContent = "0 / 300";
    clearMedia();
    if (gl) {
      [...frags, ...crystals].forEach((f) => { gsap.killTweensOf(f); f.p = 0; f.vis = 1; });
      gsap.killTweensOf([dust, glass, textPlane.material, mediaPlane.material, warmPlane.material, flash.material, flash.scale, beam.material.uniforms.uAlpha, beam.material.uniforms.uGrow]);
      dust.p = dust.glow = dust.warm = 0;
      glass.k = glass.warm = 0;
      useCrystal(false);
      textPlane.material.opacity = mediaPlane.material.opacity = warmPlane.material.opacity = 0;
      flash.visible = beam.visible = false;
      if (mediaTex) { mediaTex.dispose(); mediaTex = null; }
      mediaPlane.visible = warmPlane.visible = false;
      spin = tilt = 0; vel = 0.12; drag = null;
    }
    level = 0;
    step = 1;
    gsap.killTweensOf(dive);
    dive.k = 0;
    if (mode === "view") {
      mode = "build";
      form.hidden = false;
      mine.hidden = true;
      resetDel();
      if (gl) scene.background = bgTex;                  // снова живой фон петли обломков (на телефоне — DOM-видео)
    }
    homeBtn.disabled = false;
    if (gl && S.d) { camera.position.z = S.d; camera.updateMatrixWorld(); }
  }
  window.addEventListener("resize", () => { if (running) layout(); });
  // ---------- «Ваша сфера»: сохранённая сфера на тёмном фоне главного экрана ----------
  let heroImg = null, heroCanvas = null, heroTex = null;
  function drawHeroBg() {
    if (!heroCanvas) {
      heroCanvas = document.createElement("canvas");
      heroTex = new THREE.CanvasTexture(heroCanvas);
      heroTex.colorSpace = THREE.SRGBColorSpace;
    }
    const k = Math.min(1, 1600 / S.W);
    heroCanvas.width = Math.round(S.W * k); heroCanvas.height = Math.round(S.H * k);
    const g = heroCanvas.getContext("2d");
    g.fillStyle = "#07060a"; g.fillRect(0, 0, heroCanvas.width, heroCanvas.height);
    if (heroImg && heroImg.complete && heroImg.naturalWidth) {
      const iw = heroImg.naturalWidth, ih = heroImg.naturalHeight, kk = Math.max(heroCanvas.width / iw, heroCanvas.height / ih);
      const fx = isNarrow() ? 0.74 : 0.5, fy = isNarrow() ? 0.4 : 0.5;          // как кадрирование главного экрана
      g.drawImage(heroImg, (heroCanvas.width - iw * kk) * fx, (heroCanvas.height - ih * kk) * fy, iw * kk, ih * kk);
      g.fillStyle = "rgba(5, 4, 10, .82)";                                      // тёмный фон
      g.fillRect(0, 0, heroCanvas.width, heroCanvas.height);
    }
    heroTex.needsUpdate = true;
    scene.background = heroTex;
  }
  async function showSaved(data) {
    reset();
    mode = "view";
    running = true;
    form.hidden = true;
    mine.hidden = false;
    resetDel();
    mineFor.textContent = data.name ? `Для: ${data.name}` : "";
    mineShare.hidden = !(isNarrow() && navigator.canShare);
    nameIn.value = data.name || "";
    textIn.value = data.text || "";
    if (data.card) {
      const kind = data.card.bg || "space";     // до выбора фона открытки писались на фоне космоса
      cards[kind] = data.card;
      setCardBg(kind);
    }
    if (data.mediaBlob) {
      try { media = data.mediaKind === "video" ? await loadVideo(data.mediaBlob) : await loadImage(data.mediaBlob); }
      catch (e) { media = null; }
    }
    if (!running || mode !== "view") return;
    if (!heroImg) { heroImg = new Image(); heroImg.onload = () => { if (mode === "view") drawHeroBg(); }; heroImg.src = "assets/hero.webp"; }
    root.hidden = false;
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, ease: "power1.inOut" });
    step = 4;
    layout();
    if (gl) {
      setLevel(1, true); setLevel(2, true); setLevel(3, true);       // сразу готовая (без сборки)
      glass.k = 1; glass.warm = 1; dust.warm = dust.glow = 1;
      // отложенные установки шага 2 срабатывают на следующем тике — после них ставим итоговое состояние
      gsap.delayedCall(0.03, () => {
        if (mode !== "view") return;
        gsap.killTweensOf([textPlane.material, mediaPlane.material, warmPlane.material, glass]);
        textPlane.material.opacity = mediaPlane.material.opacity = warmPlane.material.opacity = 1;
        glass.k = 1; glass.warm = 1;
      });
      last = 0; raf = requestAnimationFrame(frame);
    }
    setCardLabels();
  }
  // «Вернуться домой»: сфера приближается, камера влетает внутрь (тёплая вспышка — в main.js)
  let dive = { k: 0 };
  function diveHome(dur) {
    return new Promise((res) => {
      gsap.killTweensOf(dive);
      gsap.fromTo(dive, { k: 0 }, { k: 1, duration: dur, ease: "power2.in", onComplete: res });
    });
  }
  const sphereScreen = () => ({ x: S.cx, y: S.cy, r: S.r });

  // ВРЕМЕННО: «Пропустить анимацию» — прокрутить текущий переход до конца
  function skip() {
    if (!busy) return;
    gsap.globalTimeline.timeScale(40);
    const wait = () => { if (busy && running) requestAnimationFrame(wait); else gsap.globalTimeline.timeScale(1); };
    requestAnimationFrame(wait);
  }
  return {
    start, reset, skip, showSaved, diveHome, sphereScreen,
    get mode() { return mode; },
    back: () => go(-1),
    get step() { return step; },
    get busy() { return busy; },
  };
}

// ================= вспомогательное =================
function tryPlay(v) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }

const randoms = () => ({ a: rnd(-1, 1), b: rnd(-1, 1), c: Math.random(), d: Math.random(), z: rnd(-2.2, 0.8) });
function randomQuat() {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)));
}

// object-fit: cover для текстуры (фокус по центру): aspect — соотношение сторон области
function coverTexture(tex, el, aspect) {
  const vw = el.videoWidth || el.naturalWidth || 1344, vh = el.videoHeight || el.naturalHeight || 768;
  const va = vw / vh;
  tex.repeat.set(1, 1); tex.offset.set(0, 0);
  if (aspect > va) { tex.repeat.y = va / aspect; tex.offset.y = (1 - tex.repeat.y) / 2; }
  else { tex.repeat.x = aspect / va; tex.offset.x = (1 - tex.repeat.x) / 2; }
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
// кристалл из граней (вместо гладкого стекла): плоские грани, преломление, блики
function crystalMaterial(lite) {
  const m = lite
    ? new THREE.MeshPhysicalMaterial({ color: COLD, roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.08, flatShading: true, transparent: true, opacity: 0.4, depthWrite: false, envMapIntensity: 1.6 })
    : new THREE.MeshPhysicalMaterial({
      color: COLD, roughness: 0.1, metalness: 0, transmission: 1, thickness: 0.3, ior: 1.5, flatShading: true,
      attenuationColor: COLD_ATT, attenuationDistance: 1.4, clearcoat: 1, clearcoatRoughness: 0.05,
      specularIntensity: 1, envMapIntensity: 1.6, transparent: true, opacity: 1, depthWrite: false,
    });
  return addRim(m, RIM_COLD, 0.7, 2.2);
}
// швы между гранями — тонкие линии света, по ним бегут мягкие волны
function makeSeams(pieces) {
  const seen = new Set(), pos = [];
  const key = (a) => `${a.x.toFixed(3)},${a.y.toFixed(3)},${a.z.toFixed(3)}`;
  for (const pc of pieces) for (const [u, w] of pc.rim) {
    const k1 = key(u), k2 = key(w), k = k1 < k2 ? k1 + k2 : k2 + k1;
    if (seen.has(k)) continue;
    seen.add(k);
    pos.push(u.x * 1.006, u.y * 1.006, u.z * 1.006, w.x * 1.006, w.y * 1.006, w.z * 1.006);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: SEAM_COLD.clone() }, uK: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: `varying vec3 vP; varying float vEdge;
      void main() {
        vP = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normalize(position));
        vEdge = 1.0 - abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uK; uniform float uTime; uniform float uFlash; varying vec3 vP; varying float vEdge;
      void main() {
        float w = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(dot(vP, vec3(2.3, 3.1, 1.7)) * 2.6 - uTime * 1.6), 3.0);
        // в центре (где текст) швы тише, к краю сферы — ярче
        float a = uK * (w * (0.3 + 0.7 * pow(vEdge, 0.9)) + uFlash);
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const l = new THREE.LineSegments(g, m);
  l.renderOrder = 3;
  l.visible = false;
  return l;
}
// два орбитальных кольца: тонкое сплошное с бегущим огоньком и пунктирное
function makeRings() {
  const grp = new THREE.Group();
  const mk = (r, tube, mode, rx, ry) => {
    const pivot = new THREE.Group();
    pivot.rotation.set(rx, ry, 0);
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 320), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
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
    m.renderOrder = 3;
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
// голографическая сетка внутри: широты, долготы и медленная полоса сканирования; по центру прозрачна
function makeGrid() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: SEAM_COLD.clone() }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uK; uniform float uTime; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      float line(float v, float n, float w) { float f = abs(fract(v * n) - 0.5) * 2.0; return smoothstep(1.0 - w, 1.0, f); }
      void main() {
        vec3 p = normalize(vP);
        float lat = asin(clamp(p.y, -1.0, 1.0)) / 3.14159 + 0.5;
        float lon = atan(p.z, p.x) / 6.28318 + 0.5;
        float g = max(line(lat, 12.0, 0.06), line(lon, 24.0, 0.05));
        float scan = exp(-pow((p.y - sin(uTime * 0.45) * 0.9) * 9.0, 2.0));
        float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.4);
        float a = uK * (g * 0.32 + scan * 0.22) * edge;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.985, 96, 64), m);
  s.renderOrder = 2;
  s.visible = false;
  return s;
}

// Осколки сферы: икосфера, грани которой поделены по ближайшему из n «семян» (сферический Вороной) —
// у кусков ломаные острые края. У каждого куска наружная и внутренняя стенки и торцы по краю.
function shellFragments(n, detail, th) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const p = ico.getAttribute("position");
  const tris = [];
  for (let i = 0; i < p.count; i += 3) {
    tris.push([0, 1, 2].map((k) => new V3().fromBufferAttribute(p, i + k).normalize()));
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
  ico.dispose();
  return groups.filter((g) => g.length).map((g) => shellPiece(g, th));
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
  return { geo, home: c, rim };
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
  while (ns > 64 && g.measureText(name).width > W * 0.84) { ns -= 4; g.font = `600 ${ns}px ${serif}`; }
  const wrap = (size) => {
    g.font = `600 ${size}px ${serif}`;
    const out = [];
    for (const para of msg.split(/\n+/)) {
      let line = [];
      for (const word of para.split(/\s+/).filter(Boolean)) {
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
    if (ns * 1.05 + 40 + lines.length * fs * 1.22 < R * 1.8) break;
    if (fs < ns * 0.42 && ns > 120) ns -= 6;          // длинный текст: имя тоже чуть меньше, чтобы слова остались крупными
  }
  const lh = fs * 1.22;
  const total = ns * 1.05 + (lines.length ? 40 + lines.length * lh : 0);
  return { serif, ns, fs, lh, lines, y0: W / 2 - total / 2 + ns * 0.82 };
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
    g.fillText(name, W / 2, L.y0);
    g.font = `600 ${L.fs}px ${L.serif}`;
    let y = L.y0 + L.ns * 0.2 + 40;
    for (const line of L.lines) { y += L.lh; g.fillText(line.join(" "), W / 2, y - L.lh * 0.25); }
    return [];
  }
  // мягкая тёмная подложка: отделяет буквы от светлых граней, к краям сходит на нет
  const back = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W * 0.5);
  back.addColorStop(0, "rgba(24, 7, 8, .86)"); back.addColorStop(0.62, "rgba(24, 7, 8, .78)");
  back.addColorStop(0.84, "rgba(24, 7, 8, .4)"); back.addColorStop(1, "rgba(24, 7, 8, 0)");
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
  n.fillText(name, W / 2, L.y0);
  n.globalCompositeOperation = "source-atop";             // глянец по верхней половине букв
  const gl = n.createLinearGradient(0, L.y0 - L.ns * 0.75, 0, L.y0);
  gl.addColorStop(0, "rgba(255,255,255,.55)"); gl.addColorStop(0.45, "rgba(255,255,255,.08)"); gl.addColorStop(1, "rgba(120,0,20,.18)");
  n.fillStyle = gl;
  n.fillRect(0, L.y0 - L.ns, W, L.ns * 1.2);
  n.globalCompositeOperation = "source-over";
  g.font = `600 ${L.ns}px ${L.serif}`;
  g.shadowColor = "rgba(255, 190, 90, .95)"; g.shadowBlur = 30;
  g.lineJoin = "round"; g.strokeStyle = "#fff4e8"; g.lineWidth = 9;
  g.strokeText(name, W / 2, L.y0);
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
