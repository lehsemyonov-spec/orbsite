// «Родное» — вид готовой сферы: хрустальные грани с огнём внутри, золотой снег, баран, свечение.
// Огонь не отдельный объект: шейдер грани пускает луч внутрь и собирает огонь вдоль него, поэтому грани
// дробят его, как настоящий хрусталь. Всё без картинок, кроме барана (assets/ram.webp).
import * as THREE from "./vendor/three.module.min.js";
import { SHAPES, shapeOf, surface, table } from "./shapes.js";

// ---------- дизайны сферы ----------
// Всё тёплое в сфере считается янтарным и переводится в цвет дизайна матрицей tint (строки — R, G, B).
// style — доли особых рисунков внутри: радуга, северное сияние, звёздная ночь, галактика, ёлка,
// перламутр, чёрная дыра, прибой, электро, вихрь (см. fire).
// trial — пробный дизайн; mist — цвета тумана, который вылетает из сферы в ролике.
export const COLORS = {
  amber: { name: "Янтарная", about: "Живой огонь", mist: ["#ff7a1e", "#ffb84a", "#fff0c0"], tint: [1, 0, 0, 0, 1, 0, 0, 0, 1], snow: [1.9, 1.25, 0.5] },
  azure: { name: "Голубая", about: "Зимнее небо", mist: ["#1f7dff", "#4fc8ff", "#d8f6ff"], tint: [0, 0.3, 0.1, 0.2, 1.1, 0, 0.95, 0.2, 0], snow: [1.1, 1.55, 1.9] },
  emerald: { name: "Зелёная", about: "Еловый лес", mist: ["#1f9a4a", "#6be07a", "#eaffb8"], tint: [0, 0.7, 0.1, 0.55, 0.6, 0, 0.1, 0.05, 0.5], snow: [1.25, 1.85, 1.0] },
  rainbow: { name: "Радужная", about: "Все цвета сразу, и они текут", mist: ["#ff3fa0", "#3fc8ff", "#ffe14a"], trial: true, style: [1, 0, 0], tint: [0.9, 0.1, 0.1, 0.5, 0.4, 0.2, 0.95, 0.1, 0.2], snow: [1.7, 1.7, 1.8] },
  aurora: { name: "Северное сияние", about: "Зелёные и лиловые ленты в ночи", mist: ["#17c98a", "#9a4dff", "#b8ffe0"], trial: true, style: [0, 1, 0], tint: [0.1, 0.35, 0.1, 0.7, 0.5, 0, 0.55, 0.3, 0.3], snow: [1.1, 1.8, 1.6] },
  night: { name: "Звёздная ночь", about: "Туманность и мерцающие звёзды", mist: ["#4a3aff", "#e04ad0", "#dfe6ff"], trial: true, style: [0, 0, 1], tint: [0.5, 0.3, 0.1, 0.3, 0.45, 0.1, 1.0, 0.3, 0.2], snow: [1.5, 1.5, 1.9] },
  galaxy: { name: "Галактика", about: "Звёздный вихрь, который кружится", mist: ["#5a6bff", "#ff8ad8", "#fff0d8"], trial: true, style: [0, 0, 0, 1], tint: [0.75, 0.25, 0.1, 0.3, 0.5, 0.1, 0.75, 0.3, 0.3], snow: [1.7, 1.4, 1.8] },
  tree: { name: "Ёлка", about: "Огни на ветках мигают вразнобой", mist: ["#118a4c", "#ff5a3a", "#ffd86a"], trial: true, style: [0, 0, 0, 0, 1], tint: [0.5, 0.3, 0.1, 0.55, 0.5, 0, 0.1, 0.2, 0.4], snow: [1.8, 1.7, 1.5] },
  pearl: { name: "Перламутр", about: "Мягкий отлив морской раковины", mist: ["#ff9fc0", "#a9b4ff", "#fff0e0"], trial: true, style: [0, 0, 0, 0, 0, 1], tint: [0.85, 0.3, 0.1, 0.6, 0.5, 0.2, 0.75, 0.5, 0.3], snow: [1.8, 1.6, 1.7] },
  hole: { name: "Чёрная дыра", about: "Свет кружится и не может вырваться", mist: ["#ff7a22", "#5a4aa8", "#ffe2b0"], trial: true, style: [0, 0, 0, 0, 0, 0, 1], tint: [0.8, 0.2, 0.1, 0.55, 0.45, 0.1, 0.3, 0.4, 0.5], snow: [1.7, 1.4, 1.0] },
  surf: { name: "Прибой", about: "Волны катятся и рассыпаются пеной", mist: ["#0e8fa8", "#4fe0dc", "#f0ffff"], trial: true, style: [0, 0, 0, 0, 0, 0, 0, 1], tint: [0.05, 0.35, 0.3, 0.65, 0.6, 0.1, 0.75, 0.5, 0.3], snow: [1.4, 1.8, 1.8] },
  electro: { name: "Электро", about: "Красные молнии бьют изнутри", mist: ["#c00a18", "#ff3a30", "#ffd0c0"], trial: true, style: [0, 0, 0, 0, 0, 0, 0, 0, 1], tint: [1.05, 0.2, 0, 0.12, 0.22, 0.1, 0.14, 0.2, 0.2], snow: [1.9, 0.75, 0.65] },
  vortex: { name: "Вихрь", about: "Смерч закручивает серебро и золото", mist: ["#8e9cff", "#ffc06a", "#ffffff"], trial: true, style: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], tint: [0.6, 0.35, 0.2, 0.6, 0.45, 0.2, 0.75, 0.45, 0.3], snow: [1.8, 1.6, 1.2] },
};
export const colorOf = (id) => (COLORS[id] ? id : "amber");
export const tintMatrix = (id) => new THREE.Matrix3().set(...COLORS[colorOf(id)].tint);
export const styleOf = (id) => Array.from({ length: 10 }, (_, i) => (COLORS[colorOf(id)].style || [])[i] || 0);
export function setStyle(shell, v) { const u = shell.material.uniforms; u.uStyle.value.set(v[0], v[1], v[2]); u.uMore.value.set(v[3], v[4], v[5]); u.uDeep.value.set(v[6], v[7], v[8], v[9]); }

// Добавляет свет, но не непрозрачность — фон под свечением не темнеет.
export function glowBlend(m) {
  m.transparent = true; m.depthWrite = false;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  return m;
}

// Раскол пополам (ролик): стекло рисуется дважды, каждый раз — своя половина (uSide), и половины расходятся от трещины,
// которая бежит снизу вверх (uCut — докуда дошла, uGap — насколько разошлись). uWave — полоса света, поверхность под ней дрожит.
const SPLIT_U = () => ({ uSide: { value: 0 }, uGap: { value: 0 }, uCut: { value: -9 }, uWave: { value: 9 }, uWaveK: { value: 0 }, uRight: { value: new THREE.Vector3(1, 0, 0) } });
const SPLIT_V = `uniform float uSide, uGap, uCut, uWave, uWaveK; uniform vec3 uRight; varying float vSd;
  vec3 torn(vec3 p, vec3 n, float T) {
    float b = exp(-pow((p.y - uWave) / 0.17, 2.0)) * uWaveK; vSd = dot(p, uRight) + 0.05 * (abs(fract(p.y * 2.7) - 0.5) * 4.0 - 1.0) + 0.02 * (abs(fract(p.y * 7.3 + 0.3) - 0.5) * 4.0 - 1.0);
    p += n * b * 0.035 * sin(p.y * 62.0 - T * 48.0);
    float o = uGap * smoothstep(uCut + 0.35, uCut - 0.35, p.y); return p + uRight * uSide * o * 0.95 + vec3(0.0, -0.10 * o * o, 0.0);
  }`;
const SPLIT_F = `uniform float uSide, uCut, uWave, uWaveK; varying float vSd;
  float seamGlow(float y) { return exp(-abs(vSd) * 34.0) * smoothstep(uCut + 0.12, uCut - 0.05, y) * step(-8.0, uCut); }`;
// вторая половина: та же сетка и материал, рисуется, только пока стекло расколото
export function makeTwin(mesh) {
  const t = new THREE.Mesh(mesh.geometry, mesh.material), u = mesh.material.uniforms, one = mesh.onBeforeRender, inv = new THREE.Matrix4();
  t.renderOrder = mesh.renderOrder; t.visible = false;
  const before = (m, side) => (r, s, cam, ...a) => { one.call(m, r, s, cam, ...a); u.uSide.value = u.uCut.value > -8 ? side : 0; u.uRight.value.setFromMatrixColumn(cam.matrixWorld, 0).transformDirection(inv.copy(m.matrixWorld).invert()); m.material.uniformsNeedUpdate = true; };
  mesh.onBeforeRender = before(mesh, -1); t.onBeforeRender = before(t, 1);
  return t;
}
const ENV = `
      // мягкий прямоугольный источник света в направлении c
      float box(vec3 d, vec3 c, vec2 s) {
        vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), c)), y = cross(c, x);
        float w = dot(d, c); if (w <= 0.0) return 0.0;
        vec2 p = abs(vec2(dot(d, x), dot(d, y)) / w);
        return smoothstep(s.x * 1.25, s.x * 0.8, p.x) * smoothstep(s.y * 1.25, s.y * 0.8, p.y);
      }
      // что отражается в гранях: ночное небо, голубой горизонт и несколько ярких огней
      vec3 env(vec3 d) {
        vec3 c = mix(vec3(0.004, 0.006, 0.03), vec3(0.02, 0.03, 0.11), smoothstep(-1.0, 0.8, d.y));
        c += vec3(0.13, 0.22, 1.0) * exp(-pow((d.y + 0.22) * 7.0, 2.0));
        c += vec3(5.0, 5.2, 6.0) * box(d, normalize(vec3(-0.8, 0.85, 0.5)), vec2(0.10, 0.26));
        c += vec3(7.0, 5.0, 2.8) * box(d, normalize(vec3(0.95, 0.35, 0.35)), vec2(0.045, 0.5));
        c += vec3(2.4, 1.3, 0.5) * box(d, normalize(vec3(0.1, 0.95, -0.5)), vec2(0.7, 0.05));
        c += vec3(0.7, 0.9, 2.4) * box(d, normalize(vec3(0.1, -0.8, 0.7)), vec2(0.5, 0.09));
        return c;
      }
`;

// ---------- кристалл ----------
// uK — проявление, uWarm — холодный → янтарный, uCalm — огонь за картинкой стороны гаснет,
// uFlash — вспышка швов, uBoost — общая яркость (вспышка в конце открытки), uSteps — шагов по лучу.
// form — форма из shapes.js; осколки pieces собраны для неё же.
export function makeShell(pieces, lite, form = "sphere") {
  const pos = [], nor = [], shn = [], edg = [], smo = [], sf = surface(form), T = table(form), SH = SHAPES[shapeOf(form)];
  const key = (a) => `${a.x.toFixed(3)},${a.y.toFixed(3)},${a.z.toFixed(3)};`;
  for (const pc of pieces) {
    const sn = sf.normal(pc.home), rim = new Set();
    for (const [u, w] of pc.rim) { rim.add(key(u) + key(w)); rim.add(key(w) + key(u)); }
    // грань шара гнём по сфере, чтобы край был круглым, а не многоугольником; нормаль остаётся одна на грань
    for (const v of pc.outer) {                                            // только наружная стенка осколка
      const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
      if (n.dot(v[0]) < 0) n.negate();
      const seam = [[1, 2], [2, 0], [0, 1]].map(([x, y]) => rim.has(key(v[x]) + key(v[y])));   // ребро напротив вершины — шов?
      const put = (p, e) => {
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); shn.push(sn.x, sn.y, sn.z);
        if (T) { const s = sf.normal(p); smo.push(s.x, s.y, s.z); }
        edg.push(...e);
      };
      const cut = (ps, es, k) => {
        if (!k) return ps.forEach((p, j) => put(p, es[j]));
        const pm = [0, 1, 2].map((j) => ps[j].clone().add(ps[(j + 1) % 3]).normalize()), em = [0, 1, 2].map((j) => es[j].map((x, m) => (x + es[(j + 1) % 3][m]) / 2));
        for (let j = 0; j < 3; j++) cut([ps[j], pm[j], pm[(j + 2) % 3]], [es[j], em[j], em[(j + 2) % 3]], k - 1);
        cut(pm, em, k - 1);
      };
      cut(v, v.map((_, j) => seam.map((s, m) => (s ? (m === j ? 1 : 0) : 1))), T ? 0 : 2);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [n, d] of [["position", pos], ["normal", nor], ["aS", shn], ["aE", edg], ...(T ? [["aU", smo]] : [])]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, 3));
  const val = (v) => ({ value: v });
  const m = new THREE.ShaderMaterial({
    defines: { ...(lite ? { LITE: 1 } : {}), ...(T ? { FORM: 1 } : {}) },
    transparent: true, depthWrite: !!T,                    // у невыпуклой формы ближняя грань закрывает дальнюю
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uCam: val(new THREE.Vector3()), uRot: val(new THREE.Matrix3()), uTime: val(0), uK: val(0), uWarm: val(0), uCalm: val(0), uTint: val(new THREE.Matrix3()), uStyle: val(new THREE.Vector3()), uMore: val(new THREE.Vector3()), uDeep: val(new THREE.Vector4()), uReach: val(T ? T.tex : null), uMid: val(SH.mid), uSwirl: val(SH.swirl ? 1 : 0), ...SPLIT_U(), uFlash: val(0), uBoost: val(0), uSteps: val(lite ? 18 : 28) },
    vertexShader: `attribute vec3 aS; attribute vec3 aE; varying vec3 vP, vN, vS, vE;
      #ifdef FORM
        attribute vec3 aU; varying vec3 vU;
      #endif
      uniform float uTime; ${SPLIT_V}
      void main() { vP = position; vN = normal; vS = aS; vE = aE;
      #ifdef FORM
        vU = aU;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * vec4(torn(position, normalize(position), uTime), 1.0); }`,
    fragmentShader: `
      ${SPLIT_F}
      uniform vec3 uCam; uniform mat3 uRot, uTint; uniform vec3 uStyle, uMore; uniform vec4 uDeep; uniform float uTime, uK, uWarm, uCalm, uFlash, uBoost, uMid, uSwirl; uniform int uSteps;
      varying vec3 vP, vN, vS, vE;
      #ifdef FORM
        varying vec3 vU; uniform sampler2D uReach;
        float reach(vec3 p) { return texture2D(uReach, vec2(atan(p.z, p.x) / 6.2831853 + 0.5, acos(clamp(p.y / max(length(p), 1e-4), -1.0, 1.0)) / 3.1415927)).r; }
      #endif
      ${ENV}      vec3 pal(float t) { return 0.5 + 0.5 * cos(6.2832 * (t + vec3(0.0, 0.33, 0.67))); }
      // чистый спектр: ярче и насыщеннее pal, без серого
      vec3 spec(float t) { vec3 c = clamp(abs(fract(t + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); return c * c * (3.0 - 2.0 * c); }
      // тёплый свет в цвете дизайна; t — где мы на радуге
      vec3 warm(vec3 c, float t) { return mix(uTint * c, (spec(t) * 0.92 + 0.08) * max(c.r, max(c.g, c.b)), uStyle.x); }
      // шёлковые завихрения: пространство складывается синусами — дёшево и на телефоне
      vec4 fire(vec3 p) {
        vec3 p0 = p; float r = length(p);
        #ifdef FORM
          r /= reach(p);
        #endif
        float a = 1.5 * (1.0 - r) + uTime * 0.12;
        p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
        vec3 q = p * 1.45 + vec3(0.3, -uTime * 0.05, 0.7); float f = 1.0;
        for (int i = 0; i < 5; i++) { q += 0.62 / f * sin(q.yzx * f * 1.75 + vec3(1.7, 0.4, 2.6) * float(i) + uTime * 0.17); f *= 1.52; }
        float v = 0.5 + 0.5 * sin(q.x * 3.3 + q.y * 2.4), w = 0.5 + 0.5 * sin(q.z * 3.4 - q.x * 1.6);
        float rib = pow(v, 6.5), m = smoothstep(0.95, 0.55, r);
        vec3 h = mix(vec3(0.16, 0.006, 0.002), vec3(0.85, 0.10, 0.006), smoothstep(0.04, 0.5, rib));
        h = mix(h, vec3(1.9, 0.62, 0.09), smoothstep(0.4, 0.95, rib * (0.4 + 0.75 * w)));
        h = mix(h, vec3(0.42, 0.07, 0.04), 0.5 * w * (1.0 - rib));
        vec3 ice = (h.bgr * vec3(0.9, 0.7, 0.42) + vec3(0.02, 0.05, 0.14) * rib) * 0.42;
        vec3 col = uTint * h; float den = rib * 2.6 + 0.13 * w;
        if (uStyle.x > 0.001) {                              // радуга: цвет плывёт вдоль завихрений
          float t = q.x * 0.24 + q.y * 0.17 + p0.y * 0.34 + p0.x * 0.16 - uTime * 0.045;
          vec3 sp = spec(t); sp *= mix(1.0, 0.72, sp.g); vec3 c = sp * (0.05 + 0.98 * smoothstep(0.0, 0.6, rib)) + spec(t + 0.1) * 0.07 * w + (sp + 0.35) * 0.45 * smoothstep(0.7, 1.0, rib);
          col = mix(col, c, uStyle.x); den = mix(den, rib * 2.5 + 0.26 * w, uStyle.x);
        }
        if (uStyle.y > 0.001) {                              // сияние: тонкие вертикальные занавеси
          float s = p0.x * 2.3 + 0.9 * sin(p0.z * 2.6 + uTime * 0.21) + 0.45 * sin(p0.x * 5.1 - uTime * 0.33 + p0.z * 3.0);
          float k = pow(1.0 - abs(sin(s * 1.6)), 8.0), ray = 0.6 + 0.4 * sin(s * 23.0 + p0.y * 1.5), up = smoothstep(-0.62, -0.28, p0.y + 0.16 * sin(s * 2.0)) * smoothstep(1.0, 0.1, p0.y);
          vec3 c = mix(vec3(0.10, 1.75, 0.62), vec3(0.95, 0.16, 1.45), smoothstep(-0.25, 0.62, p0.y + 0.15 * sin(s))) * k * ray * up * 2.0 + vec3(0.001, 0.007, 0.022) + vec3(0.002, 0.014, 0.022) * w;
          col = mix(col, c, uStyle.y); den = mix(den, k * up * 2.4 + 0.5, uStyle.y);
        }
        if (uStyle.z > 0.001) {                              // ночь: туманность, звёзды — отдельно
          float neb = pow(v, 8.0); vec3 c = mix(vec3(0.003, 0.004, 0.026), mix(vec3(0.09, 0.07, 0.62), vec3(0.95, 0.14, 0.60), smoothstep(0.4, 0.95, w)), neb) + vec3(1.0, 0.75, 1.0) * pow(rib, 3.0) * 0.45;
          col = mix(col, c, uStyle.z); den = mix(den, neb * 0.8 + 0.42, uStyle.z);
        }
        if (uMore.x > 0.001) {                               // галактика: наклонный диск, рукава кружатся, в середине ядро
          vec3 g = p0; g.yz = mat2(0.5, -0.866, 0.866, 0.5) * g.yz; float R = length(g.xz), th = atan(g.z, g.x);
          float arm = pow(0.5 + 0.5 * cos(2.0 * th + 6.5 * log(R + 0.12) + uTime * 0.35 + 0.35 * sin(q.x * 2.0)), 3.2), disc = exp(-pow(g.y / (0.07 + 0.05 * R), 2.0)) * smoothstep(0.98, 0.55, R), core = exp(-dot(g, g) * 75.0);
          vec3 c = (mix(vec3(1.5, 0.72, 0.95), vec3(0.22, 0.42, 1.7), smoothstep(0.1, 0.7, R)) * (0.03 + 1.75 * arm) + vec3(1.2, 0.25, 0.6) * pow(arm * w, 3.0)) * disc + vec3(3.6, 2.6, 1.5) * core + vec3(0.8, 0.4, 0.4) * exp(-dot(g, g) * 14.0) * disc + vec3(0.004, 0.003, 0.022);
          col = mix(col, c, uMore.x); den = mix(den, disc * (0.2 + 2.4 * arm) + core * 5.0 + 0.22, uMore.x);
        }
        if (uMore.y > 0.001) {                               // ёлка: тёмная хвоя, огни — отдельно (bulbs)
          float R = length(p0.xz), cone = smoothstep(0.10, -0.06, R - 0.6 * (0.74 - p0.y) / 1.4 * (0.72 + 0.28 * fract(p0.y * 3.4 + 0.2))) * step(-0.68, p0.y);
          vec3 c = mix(vec3(0.004, 0.008, 0.02), vec3(0.008, 0.13, 0.055) * (0.45 + rib + w * 0.7), cone) + vec3(3.4, 2.3, 0.9) * exp(-dot(p0 - vec3(0.0, 0.76, 0.0), p0 - vec3(0.0, 0.76, 0.0)) * 130.0);
          col = mix(col, c, uMore.y); den = mix(den, 0.32 + cone * 1.1, uMore.y);
        }
        if (uMore.z > 0.001) {                               // перламутр: молочные слои с радужным отливом
          float t = 0.5 + 0.5 * sin(q.x * 1.3 + v * 3.6 + uTime * 0.12), k = 0.5 + 0.5 * sin(q.y * 1.7 + w * 2.6 + p0.y * 2.0);
          vec3 c = mix(mix(vec3(1.0, 0.42, 0.58), vec3(0.45, 0.50, 1.05), t), vec3(1.15, 0.74, 0.46), k * k * 0.75) * (0.10 + 0.72 * v * v) + vec3(1.0, 0.86, 0.95) * pow(rib, 1.6) * 0.5;
          col = mix(col, c, uMore.z); den = mix(den, 0.35 + 1.5 * v * v, uMore.z);
        }
        if (uDeep.x > 0.001) {                               // чёрная дыра: диск слегка наклонён к зрителю, середина не пропускает свет
          vec3 n = normalize(vec3(0.0, 1.0, 0.0) + 0.26 * normalize(vec3(uCam.x, 0.0, uCam.z))), X = normalize(cross(n, vec3(0.31, 0.12, 0.94))), Z = cross(n, X);
          float y = dot(p0, n); vec2 g = vec2(dot(p0, X), dot(p0, Z)); float R = length(g), th = atan(g.y, g.x), hole = smoothstep(0.31, 0.27, length(p0));
          float st1 = 0.5 + 0.5 * sin(R * 46.0 + 2.0 * sin(th * 2.0 + 5.0 * log(R + 0.05) - uTime * 0.9)), st2 = 0.5 + 0.5 * sin(3.0 * th + 9.0 * log(R + 0.05) - uTime * 1.5);
          float disc = exp(-pow(y / (0.030 + 0.045 * R), 2.0)) * smoothstep(0.31, 0.36, R) * smoothstep(0.92, 0.5, R);
          float side = 1.0 + 0.55 * dot(g, vec2(sin(uTime * 0.02), 1.0)) ;
          vec3 c = mix(vec3(2.5, 1.65, 0.85), vec3(1.25, 0.24, 0.03), smoothstep(0.32, 0.66, R)) * (0.25 + 0.6 * st1 + 0.7 * st2 * st2) * disc * side;
          col = mix(col, mix(c + vec3(0.0015, 0.001, 0.004), vec3(0.0), hole), uDeep.x); den = mix(den, disc * 2.8 + hole * 40.0 + 0.10, uDeep.x);
        }
        if (uDeep.y > 0.001) {                               // прибой: волны идут на зрителя, гребни рвутся в пену
          float a1 = p0.x * 2.1 + p0.z * 3.4 - uTime * 0.85, a2 = p0.x * -3.0 + p0.z * 4.3 - uTime * 1.15 + 1.7, c1 = pow(0.5 + 0.5 * sin(a1 + 0.5 * sin(p0.x * 3.0 + uTime * 0.3)), 2.4), c2 = pow(0.5 + 0.5 * sin(a2), 2.0);
          float top = -0.20 + 0.30 * c1 + 0.13 * c2 + 0.03 * sin(p0.x * 11.0 + p0.z * 7.0 + uTime * 1.6), dp = top - p0.y, sea = smoothstep(-0.02, 0.03, dp);
          float net = abs(sin(p0.x * 13.0 + 2.2 * sin(p0.z * 6.0 + uTime * 0.5)) * sin(p0.z * 12.0 + 2.0 * sin(p0.x * 7.0 - uTime * 0.4))), lace = pow(1.0 - net, 5.0);
          float foam = exp(-abs(dp) * 34.0) * (0.12 + 0.95 * c1 * c1) * (0.45 + 0.55 * lace) + sea * lace * exp(-dp * 9.0) * 0.55;
          float spray = exp(-max(-dp, 0.0) * 9.0) * (1.0 - sea) * c1 * c1 * pow(w, 3.0) * 0.5;
          vec3 c = sea * mix(vec3(0.03, 0.46, 0.50), vec3(0.002, 0.04, 0.19), smoothstep(0.0, 0.50, dp)) * (0.35 + 0.55 * v + 0.7 * c1) + foam * vec3(0.95, 1.12, 1.15) + spray * vec3(0.4, 0.6, 0.7) + (1.0 - sea) * vec3(0.003, 0.009, 0.028);
          col = mix(col, c, uDeep.y); den = mix(den, sea * 0.9 + foam * 1.5 + spray * 0.5 + 0.12, uDeep.y);
        }
        if (uDeep.z > 0.001) {                               // электро: тёмная багровая плазма, молнии — отдельно (bolts)
          vec3 c = vec3(0.075, 0.002, 0.005) * (0.15 + 2.0 * rib) + vec3(0.006, 0.0, 0.006) * w; col = mix(col, c, uDeep.z); den = mix(den, 0.35 + rib * 0.9, uDeep.z);
        }
        if (uDeep.w > 0.001) {                               // вихрь: воронка смерча, ленты бегут вверх по спирали
          float h1 = clamp((p0.y + 0.86) / 1.62, 0.0, 1.0); vec2 ax = 0.07 * vec2(sin(p0.y * 2.6 + uTime * 0.7), cos(p0.y * 2.2 + uTime * 0.6)), g = p0.xz - ax * (1.0 - h1 * 0.4);
          float R = length(g), th = atan(g.y, g.x), F = 0.055 + 0.60 * pow(h1, 1.7), sh = (R - F) / (0.05 + 0.10 * h1);
          float band = 0.5 + 0.5 * sin(3.0 * th - p0.y * 9.5 + uTime * 3.0 + 1.2 * sin(p0.y * 5.0)), thin = pow(0.5 + 0.5 * sin(7.0 * th - p0.y * 21.0 + uTime * 5.0), 4.0), wall = exp(-sh * sh) * (0.25 + 1.1 * band * band) + 0.5 * thin * exp(-sh * sh * 2.5), inn = smoothstep(1.0, 0.0, R / F) * 0.16;
          float skirt = exp(-pow((p0.y + 0.74 - 0.05 * sin(5.0 * th + uTime * 2.0)) / 0.08, 2.0)) * smoothstep(0.62, 0.1, R) * (0.4 + 0.6 * band);
          vec3 c = mix(vec3(0.55, 0.62, 0.95), vec3(1.5, 0.95, 0.42), thin * 0.8 + 0.35 * smoothstep(0.55, 1.0, band)) * (wall * 1.05 + skirt * 0.9) + vec3(0.10, 0.10, 0.22) * inn + vec3(0.003, 0.003, 0.012);
          col = mix(col, c, uDeep.w); den = mix(den, wall * 1.9 + skirt * 1.4 + inn + 0.16, uDeep.w);
        }
        return vec4(mix(ice, col, uWarm), den * m * mix(0.45, 1.0, uWarm));
      }
      // огни на ёлке: по спирали; каждый отрезок луча st проверяет ближайший к нему огонёк, ни один не теряется
      vec3 bulbs(vec3 p, vec3 T, float st) {
        const float W = 25.0; float a = atan(p.z, p.x), n = floor((p.y * W - a) / 6.2832 + 0.5); vec3 o = vec3(0.0);
        float id = floor((a + 6.2832 * n) / 0.7 + 0.5), A = id * 0.7, y = A / W, R = 0.6 * (0.72 - y) / 1.4;
        if (y > 0.68 || y < -0.66) return o;
        vec3 w = vec3(cos(A) * R, y, sin(A) * R) - p; float al = dot(w, T), d = length(w - T * al), k = step(abs(al), st * 0.5);
        float h = fract(sin(id * 12.9898) * 43758.5453), tw = 0.35 + 0.65 * smoothstep(-0.2, 0.6, sin(uTime * (1.2 + 1.8 * h) + h * 40.0));
        vec3 c = h < 0.3 ? vec3(1.9, 0.85, 0.22) : h < 0.5 ? vec3(2.0, 0.16, 0.12) : h < 0.7 ? vec3(0.2, 1.4, 0.45) : h < 0.85 ? vec3(0.25, 0.6, 2.2) : vec3(1.9, 0.5, 1.3);
        return c * k * tw * (exp(-d * d * 2200.0) * 7.0 + exp(-d * d * 260.0) * 0.6);
      }
      // молнии: семь ломаных от ядра к стеклу; каждая раз в секунду-другую бьёт в новую сторону. Считаются один раз на луч:
      // ломаная проецируется вдоль него, и берётся ближайший отрезок
      vec3 hash3(vec3 p) { return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453) - 0.5; }
      vec3 bolts(vec3 P, vec3 T) {
        vec3 e1 = normalize(cross(T, vec3(0.31, 0.9, 0.2))), e2 = cross(T, e1), o = vec3(0.0); vec2 P2 = vec2(dot(P, e1), dot(P, e2));
        for (int i = 0; i < 7; i++) {
          float I = float(i), tk = uTime * (0.55 + 0.07 * I) + I * 3.7, k = floor(tk), f = fract(tk), jump = floor(uTime * 9.0 + I * 0.37);
          vec3 a = normalize(hash3(vec3(k, I, 3.0)) + 0.10 * vec3(sin(uTime * 0.9 + I), cos(uTime * 0.7 + I * 2.0), sin(uTime * 0.8 + I * 3.0))); float len = 0.97;
          #ifdef FORM
            len *= reach(a);
          #endif
          vec2 q = -P2; float d = 9.0;
          for (int j = 1; j <= 10; j++) {
            float s = float(j) * 0.1; vec3 c = (a * s + hash3(vec3(I, float(j), k)) * 0.30 * s * (1.25 - s) + hash3(vec3(I, float(j), jump)) * 0.11 * s) * len;
            vec2 n = vec2(dot(c, e1), dot(c, e2)) - P2, g = n - q; float h = clamp(-dot(q, g) / max(dot(g, g), 1e-6), 0.0, 1.0); vec2 z = q + g * h;
            d = min(d, dot(z, z) * (1.0 + 0.8 * s)); q = n;
          }
          float lit = smoothstep(0.0, 0.05, f) * smoothstep(1.0, 0.5, f) * (0.6 + 0.4 * sin(uTime * 40.0 + I * 5.0));
          o += (vec3(4.6, 2.0, 1.7) * exp(-d * 9000.0) + vec3(2.1, 0.06, 0.04) * exp(-d * 620.0) * 0.55 + vec3(0.9, 0.01, 0.02) * exp(-d * 60.0) * 0.16) * lit;
        }
        float r = dot(P2, P2);
        return o + (vec3(3.0, 1.1, 0.8) * exp(-r * 420.0) + vec3(1.8, 0.10, 0.08) * exp(-r * 45.0) * 0.6) * (0.85 + 0.15 * sin(uTime * 23.0));
      }
      // звёзды в глубине: по одной в клетке объёма, у каждой свой цвет и ритм
      vec3 stars(vec3 p, float n) {
        vec3 g = floor(p * n), f = fract(p * n) - 0.5; vec3 r = fract(sin(vec3(dot(g, vec3(127.1, 311.7, 74.7)), dot(g, vec3(269.5, 183.3, 246.1)), dot(g, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
        float d = length(f - (r - 0.5) * 0.6), tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.8 + 2.5 * r.y) + r.x * 40.0), 2.0);
        return mix(vec3(0.75, 0.85, 1.3), vec3(1.3, 1.0, 0.75), r.z) * step(0.5, r.x) * tw * (pow(max(1.0 - d * 6.0, 0.0), 2.0) * 3.2 + pow(max(1.0 - d * 2.4, 0.0), 4.0) * 0.22);
      }
      void main() {
        if (uSide * vSd < 0.0) discard;
        vec3 P = vP, V = normalize(P - uCam);
        #ifdef FORM
          vec3 up = normalize(vU);
        #else
          vec3 up = normalize(P);
        #endif
        vec3 N = normalize(mix(vN, vS, 0.35));
        float e = min(vE.x, min(vE.y, vE.z)), wE = fwidth(e) * 0.7 + 0.007;
        float seam = smoothstep(wE * 1.6, 0.0, e), bev = smoothstep(0.12, 0.0, e);
        N = normalize(N + (up - vS) * bev * 1.1);                    // фаска у шва ловит блики
        float c = max(-dot(V, N), 0.0), F = 0.045 + 0.955 * pow(1.0 - c, 4.5);
        vec3 refl = env(uRot * reflect(V, N)), T = refract(V, N, 1.0 / 1.42);
        T = normalize(mix(T, V, dot(uDeep, vec4(0.88, 0.45, 0.6, 0.8)) * uWarm));      // цельные картины грани дробят слабее
        float dark = uStyle.y + uStyle.z + uMore.x + uMore.y + uDeep.x + uDeep.z + uDeep.w * 0.6;
        #ifdef FORM
          float L = 0.05, g0 = 0.0;                            // идём по лучу до стекла с другой стороны
          for (int i = 0; i < 16; i++) { vec3 x = P + T * L; float g1 = length(x) - reach(x); if (g1 > 0.0 && i > 0) { L -= 0.13 * g1 / max(g1 - g0, 1e-3); break; } g0 = g1; L += 0.13; }
          L = max(L, 0.05);
        #else
          float L = max(-2.0 * dot(P, T), 0.02);
        #endif
        float calm = uCalm * smoothstep(0.92, 0.5, length(cross(uCam - vec3(0.0, uMid, 0.0), V)));      // расстояние луча от центра
        vec3 col = vec3(0.0); float tr = 1.0, st = L / float(uSteps);
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // ровный узор вместо зерна
        for (int i = 0; i < 32; i++) {
          if (i >= uSteps) break;
          vec3 x = P + T * st * (float(i) + 0.33 + 0.34 * j);
          vec4 f = fire(x);
          if (uMore.y > 0.001) col += tr * bulbs(x, T, st) * uMore.y * uWarm;
          float d = 1.0 - exp(-f.a * st * 4.6);
          col += tr * d * f.rgb * 1.05; tr *= 1.0 - d * 0.9;
        }
        if (uStyle.z + uMore.x + uDeep.x > 0.001) {
          vec3 st3 = vec3(0.0);
          for (int i = 1; i < 5; i++) st3 += stars(P + T * L * (0.16 * float(i) + 0.08), 5.0 + 1.3 * float(i));
          col += st3 * (uStyle.z + uMore.x * 0.8 + uDeep.x * 0.7) * uWarm * (1.0 - uDeep.x * smoothstep(0.42, 0.30, length(cross(uCam, V)))) * 1.5;
        }
        if (uDeep.z > 0.001) col += bolts(P, T) * uDeep.z * uWarm;
        if (uDeep.x > 0.001) {                                 // кольцо света вокруг дыры: диск за ней, выгнутый тяготением
          vec3 O = uCam + V * -dot(uCam, V); float b = length(O), up1 = O.y / max(b, 0.01), sw = 0.72 + 0.28 * sin(atan(O.y, dot(O, normalize(cross(vec3(0.0, 1.0, 0.0), uCam)))) * 5.0 + uTime * 1.3);
          col += uDeep.x * uWarm * (1.0 - calm * 0.6) * (vec3(2.4, 1.7, 1.0) * exp(-pow((b - 0.318) / 0.008, 2.0)) + vec3(1.35, 0.48, 0.10) * exp(-pow((b - 0.385) / 0.045, 2.0)) * (0.35 + 0.75 * abs(up1)) * sw);
        }
        col *= 1.0 - calm * 0.95; tr *= 1.0 - calm * 0.93;
        // дальняя стенка: красный, зелёный и синий преломляются чуть по-разному — радужный отлив
        vec3 Q = normalize(P + T * L), nb = -normalize(floor(Q * 4.5 + 0.5)), o = vec3(0.0);
        for (int i = 0; i < 3; i++) {
          vec3 d = refract(T, normalize(nb - Q * 1.6), 1.30 + 0.055 * float(i));
          if (dot(d, d) < 0.01) d = reflect(T, nb);
          vec3 x = env(uRot * d);
          if (i == 0) o.r = x.r; else if (i == 1) o.g = x.g; else o.b = x.b;
        }
        col += tr * o * mix(vec3(0.55, 0.75, 1.25), warm(vec3(1.25, 0.72, 0.36), Q.y * 0.4 + Q.x * 0.3), uWarm) * mix(0.16, 0.08, dark);
        float edge = pow(1.0 - max(-dot(V, up), 0.0), 2.2);
        col += mix(vec3(0.10, 0.22, 0.80), warm(vec3(0.95, 0.27, 0.04), up.y * 0.42 + up.x * 0.2 - uTime * 0.03), uWarm) * edge * mix(0.5, 0.2, dark);
        if (uSwirl > 0.5) {                                    // леденец: закрученные полосы на стекле
          vec2 z = P.xy - vec2(0.0, uMid); float rr = length(z), s = sin(atan(z.y, z.x) * 5.0 + rr * 8.5), k = smoothstep(-0.12, 0.12, s) * (1.0 - calm * 0.72);
          col = mix(col, col * 0.75 + mix(vec3(0.30, 0.42, 0.8), warm(vec3(1.0, 0.72, 0.5), rr) + 0.12, uWarm) * (0.38 + 0.3 * bev), k * 0.8);
        }
        col = mix(col, refl * 0.6, F) + refl * 0.05 * (1.0 - calm * 0.8);
        float wave = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(dot(P, vec3(2.3, 3.1, 1.7)) * 2.6 - uTime * 1.6), 3.0);
        vec3 sc = mix(vec3(0.30, 0.72, 1.7), warm(vec3(1.7, 0.72, 0.16), dot(P, vec3(0.35, 0.5, 0.2)) - uTime * 0.05), uWarm);
        col += seam * (sc * (wave * (0.3 + 0.8 * edge) * (1.0 - calm * 0.8) + uFlash)
          + pal(dot(P, vec3(1.3, 2.1, 0.7)) + c * 1.5) * (0.08 + 0.4 * edge) * (1.0 - calm * 0.85));
        col += (sc * 0.9 + 0.08) * (seamGlow(P.y) * 1.5 + exp(-pow((P.y - uWave) / 0.10, 2.0)) * uWaveK * (0.9 + 1.4 * edge));      // край раскола и волна света
        col *= 1.0 + uBoost;
        float al = clamp(mix(0.62, 0.8, uWarm) + 0.2 * max(edge, 1.0 - tr) + seam * 0.3 + calm * 0.2, 0.0, 1.0) * uK;
        #ifdef LITE
          col = mix(col, col * (1.0 + col / 6.0) / (1.0 + col * 0.55), 0.75);      // без прохода свечения яркость сжимаем здесь
        #endif
        gl_FragColor = vec4(linearToOutputTexel(vec4(col, 1.0)).rgb * al, al);
      }`,
  });
  const mesh = new THREE.Mesh(g, m), inv = new THREE.Matrix4();
  mesh.renderOrder = 3;
  mesh.visible = false;
  // камера в координатах сферы — своя у экрана и у открытки
  mesh.onBeforeRender = (_r, _s, cam) => {
    m.uniforms.uCam.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv.copy(mesh.matrixWorld).invert());
    m.uniforms.uRot.value.setFromMatrix4(mesh.matrixWorld);
    m.uniformsNeedUpdate = true;
  };
  return mesh;
}

// Детали формы (рога, ножки, палочка): огранённое стекло попроще, светится в цвет дизайна вместе с кристаллом shell.
export function makeParts(form, shell) {
  const make = SHAPES[shapeOf(form)].parts;
  if (!make) return null;
  const u = shell.material.uniforms, m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uCam: u.uCam, uRot: u.uRot, uK: u.uK, uWarm: u.uWarm, uTint: u.uTint, uBoost: u.uBoost, uTime: u.uTime, uSide: u.uSide, uGap: u.uGap, uCut: u.uCut, uWave: u.uWave, uWaveK: u.uWaveK, uRight: u.uRight },
    vertexShader: `attribute vec3 aC; varying vec3 vP, vN, vC; uniform float uTime; ${SPLIT_V} void main() { vP = position; vN = normal; vC = aC; gl_Position = projectionMatrix * modelViewMatrix * vec4(torn(position, normal, uTime), 1.0); }`,
    fragmentShader: `uniform vec3 uCam; uniform mat3 uRot, uTint; uniform float uK, uWarm, uBoost, uTime; varying vec3 vP, vN, vC;
      ${ENV} ${SPLIT_F}
      void main() {
        if (uSide * vSd < 0.0) discard;
        vec3 V = normalize(vP - uCam), N = normalize(vN); if (dot(N, V) > 0.0) N = -N;
        float c = -dot(V, N), F = 0.06 + 0.94 * pow(1.0 - c, 3.5);
        vec3 g = mix(vec3(0.10, 0.17, 0.5) * max(vC.r, 0.5), uTint * vC, uWarm);
        float lit = max(dot(uRot * N, normalize(vec3(-0.5, 0.8, 0.6))), 0.0);
        vec3 col = g * (0.10 + 0.95 * lit * lit + 0.07 * sin(uTime * 1.3 + vP.y * 6.0)) + g * pow(1.0 - c, 2.0) * 0.8 + min(env(uRot * reflect(V, N)), vec3(1.3)) * (0.06 + 0.5 * F);
        col = mix(col, g * 0.42, step(2.8, vC.r));             // светящиеся линии: ровный свет без теней
        col += g * (exp(-pow((vP.y - uWave) / 0.10, 2.0)) * uWaveK * 1.6);
        col *= 1.0 + uBoost;
        col = mix(col, col * (1.0 + col / 6.0) / (1.0 + col * 0.55), 0.75);
        gl_FragColor = vec4(linearToOutputTexel(vec4(col, 1.0)).rgb * uK, uK);
      }`,
  });
  const mesh = new THREE.Mesh(make(), m);
  mesh.renderOrder = 2;
  return mesh;
}

// сразу надеть дизайн на кристалл (без перехода)
export function dress(shell, id) {
  shell.material.uniforms.uTint.value.copy(tintMatrix(id));
  setStyle(shell, styleOf(id));
}

// ---------- снег ----------
export function makeSnow(n) {
  const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4).map(() => Math.random());
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aD", new THREE.BufferAttribute(seed, 4));
  const pts = new THREE.Points(g, glowBlend(new THREE.ShaderMaterial({
    depthTest: false,
    uniforms: { uK: { value: 0 }, uScale: { value: 1 }, uTime: { value: 0 }, uCalm: { value: 0 }, uCol: { value: new THREE.Vector3(...COLORS.amber.snow) } },
    vertexShader: `attribute vec4 aD; uniform float uScale, uTime, uCalm; varying float vA, vR, vB;
      void main() {
        vec4 m = modelViewMatrix * vec4(position, 1.0);
        vB = step(0.86, aD.w); vR = aD.x * 6.28 + uTime * (aD.y - 0.5);
        vec3 v = mat3(modelMatrix) * position;
        vA = (0.3 + 0.7 * pow(0.5 + 0.5 * sin(uTime * (1.0 + 2.0 * aD.z) + aD.y * 40.0), 2.0)) * mix(1.0, 0.8, vB)
          * (1.0 - 0.9 * uCalm * smoothstep(0.95, 0.62, length(v.xy))) * mix(1.0, 0.35, step(v.z, 0.0) * vB);
        gl_PointSize = uScale * (vB > 0.5 ? 0.076 + 0.036 * aD.z : 0.02 + 0.024 * aD.z) / -m.z;
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: `uniform float uK; uniform vec3 uCol; varying float vA, vR, vB;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), a;
        if (vB > 0.5) {                                  // шестилучевая снежинка с веточками
          float s = 1.0472, t = abs(mod(atan(p.y, p.x) + vR, s) - s * 0.5);
          vec2 z = r * vec2(cos(s * 0.5 - t), sin(s * 0.5 - t));
          a = smoothstep(0.075, 0.02, z.y) * step(z.x, 0.92);
          vec2 u = z - vec2(0.52, 0.0); a += smoothstep(0.06, 0.015, abs(u.y - u.x * 1.1)) * step(0.0, u.x) * step(u.x, 0.22);
          u = z - vec2(0.26, 0.0); a += smoothstep(0.06, 0.015, abs(u.y - u.x * 1.1)) * step(0.0, u.x) * step(u.x, 0.17);
          a = min(a, 1.0) * 1.1;
        } else a = pow(max(1.0 - r, 0.0), 2.2) * 1.7;
        gl_FragColor = linearToOutputTexel(vec4(uCol * a * vA * uK, 1.0));
      }`,
  })));
  pts.renderOrder = 5; pts.frustumCulled = false; pts.visible = false;
  let turn = 0;
  pts.userData.reach = null;                               // форма: снег держится внутри неё
  // stir — насколько быстро крутят сферу: снег взвивается, как в новогоднем шаре
  pts.userData.step = (dt, t, stir) => {
    turn += dt * stir;
    const T = pts.userData.reach;
    for (let i = 0; i < n; i++) {
      const a = seed[i * 4], b = seed[i * 4 + 1], c = seed[i * 4 + 2], d = seed[i * 4 + 3];
      const an = a * 6.283 + t * (0.12 + 0.2 * c) + turn * (0.4 + c), y = 1 - 2 * ((b + t * (0.02 + 0.03 * d)) % 1);
      const r = Math.sqrt(1 - y * y * 0.9) * (0.25 + 0.65 * Math.sqrt(c)) * 0.9;
      pos[i * 3] = Math.cos(an) * r; pos[i * 3 + 1] = y * 0.86; pos[i * 3 + 2] = Math.sin(an) * r;
      if (T) { const k = T.reach(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) * 0.98; pos[i * 3] *= k; pos[i * 3 + 1] *= k; pos[i * 3 + 2] *= k; }
    }
    g.attributes.position.needsUpdate = true;
  };
  return pts;
}

// ---------- сторона с фигуркой (figures.js) ----------
// Картинка на чёрном: чёрное не добавляет света, поэтому фигурка светится прямо внутри огня.
export function makeFigure() {
  const m = glowBlend(new THREE.ShaderMaterial({
    depthTest: false,
    // uFit — фигурка меньше и выше, под ней место для пожелания; uWish — насколько оно проявилось; uSay — громкость голоса
    // сейчас и немного раньше: фигурка пульсирует, а от неё расходятся волны
    uniforms: { uMap: { value: null }, uText: { value: null }, uFit: { value: 0 }, uWish: { value: 0 }, uSay: { value: new Array(8).fill(0) }, tone: { value: new THREE.Color("#ffc46e") }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D uMap, uText; uniform float uK, uTime, uFit, uWish, uSay[8]; uniform vec3 tone; varying vec2 vUv;
      void main() {
        float s = fract(uTime * 0.14) * 3.0 - 0.6, sweep = exp(-pow((vUv.x + vUv.y * 0.6 - s) * 5.0, 2.0));   // пробегающий блик
        float say = uSay[0], z = mix(1.0, 0.68, uFit) * (1.0 + 0.11 * say); vec2 q = (vUv - vec2(0.5, 0.5 + 0.12 * uFit)) / z + 0.5;
        vec3 c = max(abs(q.x - 0.5), abs(q.y - 0.5)) < 0.5 ? texture2D(uMap, q).rgb * (0.95 + 1.1 * sweep + 1.3 * say) : vec3(0.0);
        // волны голоса: чем дальше кольцо, тем раньше оно вышло
        float d = length(vUv - 0.5), at = clamp((d - 0.16) / 0.34, 0.0, 1.0) * 7.0, h = 0.0;
        for (int i = 0; i < 8; i++) h += uSay[i] * max(1.0 - abs(at - float(i)), 0.0);
        c += tone * h * pow(0.5 + 0.5 * cos((d * 15.0 - uTime * 2.6) * 6.2832), 10.0) * smoothstep(0.16, 0.26, d) * smoothstep(0.5, 0.36, d) * 0.85;
        // пожелание: проявляется слева направо
        vec2 w = vec2(vUv.x, (vUv.y - 0.12) / 0.21); float x = uWish * 1.3 - 0.15 - vUv.x;
        if (w.y > 0.0 && w.y < 1.0) c += texture2D(uText, w).rgb * smoothstep(0.0, 0.15, x) * (1.0 + 1.8 * smoothstep(0.0, 0.03, x) * smoothstep(0.15, 0.03, x) + 0.5 * sweep);
        // под строкой огонь притушен, чтобы она читалась
        vec2 e = (vUv - vec2(0.5, 0.225)) / vec2(0.46, 0.13); float shade = 0.78 * uFit * smoothstep(-0.1, 0.5, uWish) * smoothstep(1.0, 0.25, dot(e, e)) * uK;
        gl_FragColor = vec4(linearToOutputTexel(vec4(c * uK, 1.0)).rgb, shade);
      }`,
  }));
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;      // alpha — только чтобы притушить огонь под строкой
  const p = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.72), m);
  p.renderOrder = 4; p.visible = false;
  const maps = {}, cv = document.createElement("canvas"), text = new THREE.CanvasTexture(cv);
  let want = null, line = "";
  cv.width = 1024; cv.height = 215; text.colorSpace = THREE.SRGBColorSpace; text.anisotropy = 4;
  m.uniforms.uText.value = text;
  p.userData.wish = async (s) => {                          // пожелание под фигуркой, на чёрном — как и рисунок
    line = s || "";
    try { await document.fonts.load('400 90px "Marck Script"', "Aя"); } catch (e) { /* запасной шрифт */ }
    if (line !== (s || "")) return;
    const g = cv.getContext("2d");
    let k = 132;
    g.fillStyle = "#000"; g.fillRect(0, 0, 1024, 215);
    do { g.font = `400 ${k}px "Marck Script", "Segoe Print", cursive`; k -= 4; } while (g.measureText(line).width > 800 && k > 40);
    g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = "#a85a10"; g.shadowBlur = 18; g.fillStyle = "#ffe7b8"; g.fillText(line, 512, 108);
    text.needsUpdate = true;
  };
  p.userData.show = (src) => {                             // null — без фигурки
    want = src || null;
    m.uniforms.uMap.value = maps[src] || null;
    if (!src || maps[src]) return;
    new THREE.TextureLoader().load(src, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; maps[src] = t; if (want === src) m.uniforms.uMap.value = t; }, undefined, () => { /* без фигурки */ });
  };
  return p;
}

// ---------- кадр со свечением ----------
// Сцена рисуется в буфер с запасом яркости; из самого яркого получается свечение четырёх размеров;
// всё сводится поверх фона (цвет, картинка или видео).
export function makeGlow(renderer, samples) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), fs = new THREE.Scene(), oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; fs.add(quad);
  const vs = `varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const blur = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: vs,
    uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, b: { value: 0 } },
    fragmentShader: `varying vec2 v; uniform sampler2D t; uniform vec2 d; uniform float b;
      void main() {
        vec3 c = vec3(0.0); float s = 0.0;
        for (int i = -6; i <= 6; i++) {
          float w = exp(-float(i * i) / 14.0); vec3 x = min(texture2D(t, v + d * float(i)).rgb, vec3(6.0));
          if (b > 0.5) x *= smoothstep(0.55, 1.5, max(x.r, max(x.g, x.b)));
          c += x * w; s += w;
        }
        gl_FragColor = vec4(c / s, 1.0);
      }`,
  });
  const empty = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); empty.needsUpdate = true;
  const comp = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: vs,
    uniforms: { m: { value: null }, bg: { value: empty }, col: { value: new THREE.Color(0) }, k: { value: 1 }, dec: { value: 0 }, s: { value: new THREE.Vector4(1, 1, 0, 0) },
      b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, fl: { value: 0 }, fk: { value: 0 }, ex: { value: 1 }, vg: { value: 0 }, bk: { value: 1 }, fw: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) } },
    // fl, fk — блестящий пол: высота линии и сила отражения; ex — общая яркость кадра; vg — виньетка;
    // bk — насколько виден фон; fw — залпы, что его подсвечивают (место, сила, размах)
    fragmentShader: `varying vec2 v; uniform sampler2D m, bg, b0, b1, b2, b3; uniform float k, dec, fl, fk, ex, vg, bk; uniform vec4 fw[5]; uniform vec4 s; uniform vec3 col;
      void main() {
        vec4 c = texture2D(m, v);
        vec3 g = texture2D(b0, v).rgb * 0.16 + texture2D(b1, v).rgb * 0.18 + texture2D(b2, v).rgb * 0.24 + texture2D(b3, v).rgb * 0.34;
        vec3 x = c.rgb; x = mix(x, x * (1.0 + x / 6.0) / (1.0 + x * 0.55), 0.75);
        vec3 b = texture2D(bg, v * s.xy + s.zw).rgb;
        if (dec > 0.5) b = mix(b / 12.92, pow((b + 0.055) / 1.055, vec3(2.4)), step(0.04045, b));   // кадр видео приходит без перевода в линейный цвет
        b += col;
        float see = bk; vec2 z = (v - 0.5) * vec2(3.5556, 2.0) * vec2(1.0, 1.0);
        for (int i = 0; i < 5; i++) { vec2 q = z - fw[i].xy; float s = fw[i].z * exp(-dot(q, q) / (fw[i].w * fw[i].w)); see += s; b += vec3(0.020, 0.011, 0.004) * s; }
        b *= min(see, 1.35);
        vec2 e = v - 0.5; b *= 1.0 - vg * smoothstep(0.12, 0.62, dot(e, e) * 1.6);
        if (fk > 0.0 && v.y < fl) {                          // отражение мягче и слабее с глубиной
          float d = fl - v.y, w = 0.0; vec3 r = vec3(0.0);
          for (int i = -3; i <= 3; i++) { float q = float(i), h = exp(-q * q * 0.18); r += min(texture2D(m, vec2(v.x + q * d * 0.018, fl + d * (1.0 + q * 0.035))).rgb, vec3(3.0)) * h; w += h; }
          r /= w; b += r * fk * exp(-d * 7.0) * (0.85 + 0.15 * sin(v.y * 900.0));
        }
        gl_FragColor = linearToOutputTexel(vec4((b * (1.0 - clamp(c.a, 0.0, 1.0)) + x + g * k) * ex, 1.0));
      }`,
  });
  const opt = { type: THREE.HalfFloatType };
  const main = new THREE.WebGLRenderTarget(2, 2, { ...opt, samples });
  const lv = [0, 1, 2, 3].map(() => [new THREE.WebGLRenderTarget(2, 2, { ...opt, depthBuffer: false }), new THREE.WebGLRenderTarget(2, 2, { ...opt, depthBuffer: false })]);
  comp.uniforms.m.value = main.texture;
  lv.forEach((l, i) => { comp.uniforms["b" + i].value = l[1].texture; });
  const pass = (mat, to) => { quad.material = mat; renderer.setRenderTarget(to); renderer.render(fs, oc); };
  const size = new THREE.Vector2();
  return {
    render(scene, camera, backdrop, power, o = {}) {
      renderer.getDrawingBufferSize(size);
      if (main.width !== size.x || main.height !== size.y) {
        main.setSize(size.x, size.y);
        lv.forEach((l, i) => { const h = Math.max(8, 360 >> i), w = Math.max(8, Math.round(h * size.x / size.y)); l.forEach((t) => t.setSize(w, h)); });
      }
      const u = comp.uniforms, tex = backdrop && backdrop.isTexture ? backdrop : null;
      u.bg.value = tex || empty;
      u.dec.value = tex && tex.isVideoTexture ? 1 : 0;
      if (backdrop && backdrop.isColor) u.col.value.copy(backdrop); else u.col.value.setRGB(0, 0, 0);
      if (tex) u.s.value.set(tex.repeat.x, tex.repeat.y, tex.offset.x, tex.offset.y); else u.s.value.set(1, 1, 0, 0);
      u.k.value = power; u.fl.value = o.floor || 0; u.fk.value = o.shine || 0; u.ex.value = o.ex == null ? 1 : o.ex; u.vg.value = o.vignette || 0; u.bk.value = o.base == null ? 1 : o.base; u.fw.value.forEach((v, i) => { const f = o.fires && o.fires[i]; if (f) v.set(...f); else v.set(0, 0, 0, 1); });
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(main);
      renderer.clear();
      renderer.render(scene, camera);
      let src = main.texture;
      lv.forEach(([a, b], i) => {
        blur.uniforms.t.value = src; blur.uniforms.d.value.set(1 / a.width, 0); blur.uniforms.b.value = i ? 0 : 1;
        pass(blur, a);
        blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(0, 1 / a.height); blur.uniforms.b.value = 0;
        pass(blur, b);
        src = b.texture;
      });
      pass(comp, null);
    },
    dispose() { main.dispose(); lv.flat().forEach((t) => t.dispose()); blur.dispose(); comp.dispose(); empty.dispose(); quad.geometry.dispose(); },
  };
}
