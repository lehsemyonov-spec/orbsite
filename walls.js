// Галерея фонов открытки: однотонные и картинки. Новый фон — одна строка здесь (и файл в assets/walls/).
//   id    — короткое имя латиницей, больше не менять (записано в сохранённых сферах)
//   color — однотонный; src — картинка 3:2 или 16:9, thumb — уменьшенная для галереи
//   dim   — насколько притемнить, 0…1; at — что держать в кадре, если картинку приходится обрезать (как object-position)
//   tallAt — то же для вертикального ролика; tallSrc — отдельная картинка 9:16 для него (файл в assets/walls/), если есть
//   plain — совсем чистый: перед камерой не идёт снег
//   gone  — убран из выбора, но остаётся у сфер, сохранённых с ним
//   fx    — чем живёт картинка (см. createWall). Движения мелкие и медленные: главной остаётся сфера.
import * as THREE from "./vendor/three.module.min.js";

const pic = (id, name, fx, more) => ({ id, name, src: `assets/walls/${id}.webp`, thumb: `assets/walls/${id}-s.webp`, fx, ...more });
export const WALLS = [
  { id: "none", name: "Снежная ночь", night: true },         // по умолчанию: темнота с мерцающими снежинками (night.js)
  { id: "c-black", name: "Чёрный", color: "#000000", fx: {}, plain: true },      // просто чёрный: без снега и блёсток
  { id: "c-night", name: "Ночной синий", color: "#14204a" },
  { id: "c-blue", name: "Синий", color: "#1f4bb8" },
  { id: "c-sky", name: "Голубой", color: "#6fa9d6" },
  { id: "c-teal", name: "Морской", color: "#0f6f78" },
  { id: "c-green", name: "Еловый", color: "#0f4f36" },
  { id: "c-violet", name: "Фиолетовый", color: "#4d2f93" },
  { id: "c-pink", name: "Розовый", color: "#c9628f" },
  { id: "c-red", name: "Красный", color: "#a81420" },
  { id: "c-wine", name: "Винный", color: "#4d0c1a" },
  { id: "c-gold", name: "Золотой", color: "#b07a1e" },
  { id: "c-cream", name: "Сливочный", color: "#e6d8bf" },
  pic("red", "Праздник", { sway: 1, glint: 1, dust: [1.5, 0.95, 0.35], glitter: 1 }, { tallAt: "0% 50%" }),
  pic("fireworks", "Салют", { burst: 1, lights: 0.8, dust: [1.1, 1.1, 1.3] }, { tallAt: "0% 50%" }),
  pic("fair", "Ярмарка", { lights: 1, glint: 0.7, dust: [1.1, 1.1, 1.2] }, { tallAt: "100% 50%" }),
  pic("morning", "Морозное утро", { sway: 0.7, glint: 0.5, dust: [1.4, 1.4, 1.4], glitter: 0.7 }, { tallAt: "100% 50%" }),
  pic("sunrise", "Рассвет", { lights: 0.7, glint: 0.5, dust: [1.3, 1.1, 1.3] }, { tallAt: "0% 50%" }),
  pic("mandarin", "Мандарины", { sway: 0.7, lights: 0.5, glint: 0.8 }, { tallAt: "100% 50%" }),
  pic("candy", "Карамель", { glint: 1, dust: [1.4, 1.1, 1.25], glitter: 0.8 }, { tallAt: "0% 50%" }),
  pic("tree", "Ёлка", { sway: 0.8, lights: 1.2, glint: 0.8 }, { tallAt: "100% 50%" }),
  pic("fireplace", "Камин", { fire: [0.05, 0.37, 0.12, 0.17], glint: 0.35, dust: [1.6, 0.6, 0.15], up: 1 }, { tallAt: "0% 50%" }),
  pic("forest", "Лес", { sway: 0.8, lights: 0.7, dust: [0.55, 0.65, 0.95] }, { tallAt: "100% 50%" }),
  pic("aurora", "Сияние", { wave: 1, lights: 0.8, glint: 0.4 }, { tallAt: "0% 50%" }),
  { id: "window", name: "Окно", src: "assets/final-bg.webp", thumb: "assets/walls/window-s.webp", dim: 0.35, at: "78% 50%", gone: true, fx: { lights: 0.35, dust: [0.8, 0.85, 1.0] } },
  { id: "space", name: "Космос", gone: true },                           // живая петля обломков с пульсаром
];
export const wallOf = (id) => WALLS.find((w) => w.id === id) || WALLS[0];

// выбор фона: палитра и плитки; одинаковы у готовой сферы и у сохранённой
export function fillWalls(box) {
  const pal = document.createElement("div"), pics = document.createElement("div");
  pal.className = "palette"; pics.className = "card-bg__list";
  for (const w of WALLS.filter((x) => !x.gone)) {
    const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span");
    i.type = "radio"; i.name = box.id; i.value = w.id; i.dataset.cardBg = ""; i.checked = w === WALLS[0];
    if (w.color) { i.setAttribute("aria-label", w.name); l.title = w.name; s.style.background = w.color; pal.append(l); }
    else {
      const p = document.createElement("i");
      p.className = "card-bg__" + w.id;
      if (w.src) p.style.backgroundImage = `url("${w.thumb || w.src}")`;
      s.append(p, w.name); pics.append(l);
    }
    l.append(i, s);
    if (w.src) {                                           // лупа: посмотреть картинку целиком
      const z = document.createElement("button");
      z.type = "button"; z.className = "card-bg__zoom"; z.dataset.wallZoom = w.id; z.setAttribute("aria-label", `Открыть фон «${w.name}» на весь экран`);
      z.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg><span>Открыть</span>';
      l.append(z);
    }
  }
  box.append(pal, pics);
}

// ---------- фон на весь экран ----------
// Картинка в том же кадре, что и в ролике, вертикальном или горизонтальном. onPick(id) — «Поставить этот фон», tall() — какой формат выбран сейчас
export function createWallView({ onPick, tall }) {
  const $ = (s) => document.querySelector(s), box = $("#wallview"), frame = $("#wallviewFrame"), img = $("#wallviewImg"), list = WALLS.filter((w) => w.src && !w.gone);
  let i = 0;
  const fmt = [...box.querySelectorAll("[data-wall-fmt]")];
  function draw() {
    const w = list[i], up = fmt[0].checked;
    frame.classList.toggle("is-tall", up);
    img.src = up && w.tallSrc ? w.tallSrc : w.src;
    img.alt = `Фон «${w.name}»`;
    img.style.objectPosition = (up && !w.tallSrc && w.tallAt) || w.at || "50% 50%";
    $("#wallviewName").textContent = w.name;
  }
  const move = (d) => { i = (i + d + list.length) % list.length; draw(); };
  fmt.forEach((x) => x.addEventListener("change", draw));
  $("#wallviewPrev").addEventListener("click", () => move(-1));
  $("#wallviewNext").addEventListener("click", () => move(1));
  $("#wallviewPick").addEventListener("click", () => { box.close(); onPick(list[i].id); });
  $("#wallviewClose").addEventListener("click", () => box.close());
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") e.stopPropagation();
    if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && e.target.type !== "radio") move(e.key === "ArrowRight" ? 1 : -1);
  });
  return (id) => { i = Math.max(0, list.findIndex((w) => w.id === id)); const up = tall(); fmt[0].checked = up; fmt[1].checked = !up; draw(); box.showModal(); };
}

// ---------- живая картинка ----------
// Рисует фон в текстуру: ветки чуть качаются (sway), огоньки мигают вразнобой (lights), по предметам от одного к
// другому пробегает мягкий свет (glint), салют разгорается и гаснет (burst), сияние колышется (wave), горит камин
// (fire: x, y, ширина, высота, доли от левого нижнего угла), летит снег или блёстки (dust — цвет, glitter — мерцание, up — вверх).
// Однотонный фон (img нет) — как стена в студии: пятно света за сферой, к краям темнее, редкие блёстки.
// Свет сферы: spill — её цвет и сила, cen — где она на картинке, lit — докуда уже загорелась обстановка (ролик), base —
// какой она видна до этого. zoom, pan — ход камеры; fall — сила снега.
export function createWall(w, img, { small, still, tall } = {}) {
  const flat = !img, f = w.fx || (flat ? { dust: [0.75, 0.62, 0.45], glitter: 1 } : {}), iw = flat ? (tall ? 720 : 1280) : img.naturalWidth, ih = flat ? (tall ? 1280 : 720) : img.naturalHeight, k = Math.min(1, (small && !tall ? 1100 : 1536) / iw);
  const c0 = new THREE.Color(w.color || "#000"), src = flat ? new THREE.DataTexture(new Uint8Array([c0.clone().convertLinearToSRGB().r * 255, c0.clone().convertLinearToSRGB().g * 255, c0.clone().convertLinearToSRGB().b * 255, 255]), 1, 1) : new THREE.Texture(img);
  src.colorSpace = THREE.SRGBColorSpace; src.minFilter = THREE.LinearFilter; src.generateMipmaps = false; src.needsUpdate = true;
  const rt = new THREE.WebGLRenderTarget(Math.round(iw * k), Math.round(ih * k), { type: THREE.HalfFloatType, depthBuffer: false });
  const v = (x) => ({ value: x }), d = f.dust || [0, 0, 0];
  const m = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { t: v(src), T: v(0), dim: v(w.dim || 0), asp: v(iw / ih), sway: v(f.sway || 0), lights: v(f.lights || 0), glint: v(f.glint || 0), burst: v(f.burst || 0), wave: v(f.wave || 0),
      fire: v(new THREE.Vector4(...(f.fire || [0, 0, 0, 0]))), dust: v(new THREE.Vector3(...d)), glitter: v(f.glitter || 0), up: v(f.up ? -1 : 1), on: v(1), flat_: v(flat ? 1 : 0), pure: v(w.plain ? 0.06 : 1), spill: v(new THREE.Vector3()), cen: v(new THREE.Vector2(0.5, 0.5)), lit: v(9), base: v(1), zoom: v(1), fall: v(1), pan: v(new THREE.Vector2()) },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float T, dim, asp, sway, lights, glint, burst, wave, glitter, up, on, flat_, lit, base, zoom, fall; uniform float pure; uniform vec2 cen, pan; uniform vec3 spill; uniform vec4 fire; uniform vec3 dust;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 v = mix(vec2(0.5), cen, step(1.001, zoom)); v += (vUv - v) / zoom + pan; vec2 c = v - 0.5, p = 0.5 + c * (0.982 - 0.010 * sin(T * 0.13));             // кадр едва заметно «дышит»
        float side = smoothstep(0.20, 0.40, abs(c.x)), sg = step(0.5, v.x) * 2.3;
        p.x += sway * side * smoothstep(0.05, 0.7, v.y) * (0.0026 * sin(T * 0.62 + v.y * 5.0 + sg) + 0.0012 * sin(T * 1.13 + v.y * 13.0 + sg));
        p.y += sway * side * smoothstep(0.1, 0.8, v.y) * 0.0016 * sin(T * 0.8 + v.x * 17.0);
        if (wave > 0.0) { float a = smoothstep(0.66, 0.80, v.y); p.x += wave * a * (0.010 * sin(v.y * 11.0 + T * 0.35) + 0.005 * sin(v.y * 27.0 - T * 0.6 + v.x * 6.0)); }
        float fk = 0.0;
        if (fire.z > 0.0) {
          vec2 q = (v - fire.xy) / fire.zw; fk = exp(-dot(q, q) * 2.2);
          p += fk * vec2(0.0035 * sin(v.y * 90.0 - T * 6.5) , 0.004 * sin(v.x * 70.0 + T * 5.0)) * smoothstep(-0.6, 0.5, q.y);
        }
        vec3 col = texture2D(t, p).rgb, back = texture2D(t, vec2(0.5, clamp(p.y, 0.14, 1.0))).rgb;
        float obj = smoothstep(0.02, 0.16, distance(sqrt(col), sqrt(back))), hi = max(col.r, max(col.g, col.b));
        // мигают только самые яркие тёплые точки
        float bulb = smoothstep(0.42, 0.9, hi) * smoothstep(0.02, 0.3, hi - min(col.r, min(col.g, col.b))) * obj;
        float ph = 30.0 * n(v * vec2(asp, 1.0) * 7.0);
        col *= 1.0 + lights * bulb * (0.65 * sin(T * 1.5 + ph) + 0.12);
        if (wave > 0.0) col += max(col - back, 0.0) * wave * smoothstep(0.62, 0.8, v.y) * (0.9 + 0.8 * sin(T * 0.5 + v.x * 9.0) + 0.5 * sin(T * 0.83 + v.x * 23.0));
        if (burst > 0.0) {                                                         // каждый залп разгорается в свой черёд
          float up1 = smoothstep(0.36, 0.5, v.y) * obj, b = 0.5 + 0.5 * sin(T * 1.05 + 14.0 * n(v * vec2(asp, 1.0) * 2.6 + 3.0));
          col = mix(col, back + (col - back) * (0.22 + 1.45 * b * b) * (0.8 + 0.4 * h(floor(v * 420.0) + floor(T * 9.0))), burst * up1);
        }
        // свет обходит кадр по кругу и загорается на предметах
        float an = atan(c.y, c.x), run = pow(0.5 + 0.5 * cos(an - T * 0.42), 14.0) + 0.7 * pow(0.5 + 0.5 * cos(an - T * 0.42 + 2.7), 18.0);
        col += glint * obj * run * smoothstep(0.24, 0.44, length(c * vec2(1.0, 0.8))) * (col * 0.85 + 0.012);
        if (fire.z > 0.0) {
          float fl = 0.62 * n(vec2(T * 3.1, 1.0)) + 0.38 * n(vec2(T * 7.7, 5.0)); vec2 q = (v - fire.xy) * vec2(asp, 1.0);
          col *= 1.0 + (fl - 0.45) * (1.1 * fk + 1.1 * exp(-dot(q, q) * 5.0));
        }
        float near = fire.z > 0.0 ? smoothstep(0.55, 0.0, distance(v * vec2(1.0, 0.6), vec2(0.06, 0.3))) : 1.0;      // искры — только у огня
        if (dot(dust, dust) > 0.0) for (int i = 0; i < 3; i++) {                     // снег и блёстки
          float I = float(i), z = 9.0 + 7.0 * I; vec2 q = v * vec2(asp, 1.0) * z; q.y += up * T * (0.42 + 0.1 * I); q.x += 0.5 * sin(T * 0.23 + I * 2.0 + q.y * 0.35);
          vec2 g = floor(q), r = vec2(h(g + I * 17.0), h(g + 41.0 + I)); float dd = length(fract(q) - 0.2 - 0.6 * r), s = 0.05 + 0.07 * h(g + 9.0);
          float tw = mix(1.0, 0.1 + 1.6 * pow(0.5 + 0.5 * sin(T * (1.5 + 2.0 * r.x) + r.y * 40.0), 6.0), glitter);
          col += dust * step(0.70, h(g + 77.0)) * near * smoothstep(s, s * 0.2, dd) * tw * (0.5 - 0.12 * I) * fall;
        }
        vec2 cd = (v - cen) * vec2(asp, 1.0); float cr = length(cd);
        if (flat_ > 0.5) {                                   // студия: пятно света за сферой и линия пола
          float fy = 0.5 - (cen.y - v.y), fl = smoothstep(0.17, 0.10, fy); col *= 0.50 + 0.85 * exp(-cr * cr * 1.9) + 0.10 * fl; col *= 1.0 - 0.28 * smoothstep(0.02, 0.0, abs(fy - 0.135)) * smoothstep(1.3, 0.2, cr);
        }
        // свет сферы ложится на предметы, ближние — сильнее
        col += spill * (obj * (col * 2.2 + 0.05) * exp(-cr * cr * 1.1) + 0.045 * pure * exp(-cr * cr * 4.0));
        float wave = smoothstep(0.0, 0.35, lit - cr);
        col *= mix(base, 1.0 + 0.9 * wave * (1.0 - smoothstep(0.0, 0.8, lit - cr)) * step(lit, 8.0), wave);      // по краю волны света обстановка вспыхивает ярче
        gl_FragColor = vec4(max(col * (1.0 - dim), 0.0) * on + (h(vUv * 911.0 + fract(T)) - 0.5) * 0.0012, 1.0);
      }`,
  });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  quad.frustumCulled = false; scene.add(quad);
  return {
    texture: rt.texture, naturalWidth: iw, naturalHeight: ih, at: ((tall && !w.tallSrc && w.tallAt) || w.at || "50% 50%").split(" ").map((x) => parseFloat(x) / 100), on: m.uniforms.on, u: m.uniforms,
    update(renderer, t) { m.uniforms.T.value = still ? 3 : t; renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); },
    dispose() { rt.dispose(); src.dispose(); m.dispose(); quad.geometry.dispose(); },
  };
}
