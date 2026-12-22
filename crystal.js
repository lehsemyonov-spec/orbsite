// «Родное» — вид готовой сферы: хрустальные грани с огнём внутри, золотой снег, баран, свечение.
// Огонь не отдельный объект: шейдер грани пускает луч внутрь и собирает огонь вдоль него, поэтому грани
// дробят его, как настоящий хрусталь. Всё без картинок, кроме барана (assets/ram.webp).
import * as THREE from "./vendor/three.module.min.js";

// ---------- дизайны сферы ----------
// Всё тёплое в сфере считается янтарным и переводится в цвет дизайна матрицей tint (строки — R, G, B).
// style — доли особых рисунков внутри: радуга, северное сияние, звёздная ночь (см. fire). trial — пробный дизайн.
export const COLORS = {
  amber: { name: "Янтарная", about: "Живой огонь", tint: [1, 0, 0, 0, 1, 0, 0, 0, 1], snow: [1.9, 1.25, 0.5] },
  azure: { name: "Голубая", about: "Зимнее небо", tint: [0, 0.3, 0.1, 0.2, 1.1, 0, 0.95, 0.2, 0], snow: [1.1, 1.55, 1.9] },
  emerald: { name: "Зелёная", about: "Еловый лес", tint: [0, 0.7, 0.1, 0.55, 0.6, 0, 0.1, 0.05, 0.5], snow: [1.25, 1.85, 1.0] },
  rainbow: { name: "Радужная", about: "Все цвета сразу, и они текут", trial: true, style: [1, 0, 0], tint: [0.9, 0.1, 0.1, 0.5, 0.4, 0.2, 0.95, 0.1, 0.2], snow: [1.7, 1.7, 1.8] },
  aurora: { name: "Северное сияние", about: "Зелёные и лиловые ленты в ночи", trial: true, style: [0, 1, 0], tint: [0.1, 0.35, 0.1, 0.7, 0.5, 0, 0.55, 0.3, 0.3], snow: [1.1, 1.8, 1.6] },
  night: { name: "Звёздная ночь", about: "Туманность и мерцающие звёзды", trial: true, style: [0, 0, 1], tint: [0.5, 0.3, 0.1, 0.3, 0.45, 0.1, 1.0, 0.3, 0.2], snow: [1.5, 1.5, 1.9] },
};
export const colorOf = (id) => (COLORS[id] ? id : "amber");
export const tintMatrix = (id) => new THREE.Matrix3().set(...COLORS[colorOf(id)].tint);
export const styleOf = (id) => COLORS[colorOf(id)].style || [0, 0, 0];

// Добавляет свет, но не непрозрачность — фон под свечением не темнеет.
export function glowBlend(m) {
  m.transparent = true; m.depthWrite = false;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  return m;
}

// ---------- кристалл ----------
// uK — проявление, uWarm — холодный → янтарный, uCalm — огонь за картинкой стороны гаснет,
// uFlash — вспышка швов, uBoost — общая яркость (вспышка в конце открытки), uSteps — шагов по лучу.
export function makeShell(pieces, lite) {
  const pos = [], nor = [], shn = [], edg = [];
  const key = (a) => `${a.x.toFixed(3)},${a.y.toFixed(3)},${a.z.toFixed(3)};`;
  for (const pc of pieces) {
    const a = pc.geo.getAttribute("position"), sn = pc.home.clone().normalize(), rim = new Set();
    for (const [u, w] of pc.rim) { rim.add(key(u) + key(w)); rim.add(key(w) + key(u)); }
    for (let i = 0; i < a.count; i += 3) {
      const v = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(a, i + j).add(pc.home));
      if (v.some((p) => Math.abs(p.length() - 1) > 0.004)) continue;      // только наружная стенка осколка
      const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
      if (n.dot(v[0]) < 0) n.negate();
      const seam = [[1, 2], [2, 0], [0, 1]].map(([x, y]) => rim.has(key(v[x]) + key(v[y])));   // ребро напротив вершины — шов?
      v.forEach((p, j) => {
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); shn.push(sn.x, sn.y, sn.z);
        for (let m = 0; m < 3; m++) edg.push(seam[m] ? (m === j ? 1 : 0) : 1);
      });
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [n, d] of [["position", pos], ["normal", nor], ["aS", shn], ["aE", edg]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, 3));
  const val = (v) => ({ value: v });
  const m = new THREE.ShaderMaterial({
    defines: lite ? { LITE: 1 } : {},
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uCam: val(new THREE.Vector3()), uRot: val(new THREE.Matrix3()), uTime: val(0), uK: val(0), uWarm: val(0), uCalm: val(0), uTint: val(new THREE.Matrix3()), uStyle: val(new THREE.Vector3()), uFlash: val(0), uBoost: val(0), uSteps: val(lite ? 18 : 28) },
    vertexShader: `attribute vec3 aS; attribute vec3 aE; varying vec3 vP, vN, vS, vE;
      void main() { vP = position; vN = normal; vS = aS; vE = aE; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uCam; uniform mat3 uRot, uTint; uniform vec3 uStyle; uniform float uTime, uK, uWarm, uCalm, uFlash, uBoost; uniform int uSteps;
      varying vec3 vP, vN, vS, vE;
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
      vec3 pal(float t) { return 0.5 + 0.5 * cos(6.2832 * (t + vec3(0.0, 0.33, 0.67))); }
      // чистый спектр: ярче и насыщеннее pal, без серого
      vec3 spec(float t) { vec3 c = clamp(abs(fract(t + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); return c * c * (3.0 - 2.0 * c); }
      // тёплый свет в цвете дизайна; t — где мы на радуге
      vec3 warm(vec3 c, float t) { return mix(uTint * c, (spec(t) * 0.92 + 0.08) * max(c.r, max(c.g, c.b)), uStyle.x); }
      // шёлковые завихрения: пространство складывается синусами — дёшево и на телефоне
      vec4 fire(vec3 p) {
        vec3 p0 = p; float r = length(p), a = 1.5 * (1.0 - r) + uTime * 0.12;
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
        return vec4(mix(ice, col, uWarm), den * m * mix(0.45, 1.0, uWarm));
      }
      // звёзды в глубине: по одной в клетке объёма, у каждой свой цвет и ритм
      vec3 stars(vec3 p, float n) {
        vec3 g = floor(p * n), f = fract(p * n) - 0.5; vec3 r = fract(sin(vec3(dot(g, vec3(127.1, 311.7, 74.7)), dot(g, vec3(269.5, 183.3, 246.1)), dot(g, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
        float d = length(f - (r - 0.5) * 0.6), tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.8 + 2.5 * r.y) + r.x * 40.0), 2.0);
        return mix(vec3(0.75, 0.85, 1.3), vec3(1.3, 1.0, 0.75), r.z) * step(0.5, r.x) * tw * (pow(max(1.0 - d * 6.0, 0.0), 2.0) * 3.2 + pow(max(1.0 - d * 2.4, 0.0), 4.0) * 0.22);
      }
      void main() {
        vec3 P = vP, V = normalize(P - uCam), up = normalize(P), N = normalize(mix(vN, vS, 0.35));
        float e = min(vE.x, min(vE.y, vE.z)), wE = fwidth(e) * 0.7 + 0.007;
        float seam = smoothstep(wE * 1.6, 0.0, e), bev = smoothstep(0.12, 0.0, e);
        N = normalize(N + (up - vS) * bev * 1.1);                    // фаска у шва ловит блики
        float c = max(-dot(V, N), 0.0), F = 0.045 + 0.955 * pow(1.0 - c, 4.5);
        vec3 refl = env(uRot * reflect(V, N)), T = refract(V, N, 1.0 / 1.42);
        float L = max(-2.0 * dot(P, T), 0.02);
        float calm = uCalm * smoothstep(0.92, 0.5, length(cross(uCam, V)));      // расстояние луча от центра
        vec3 col = vec3(0.0); float tr = 1.0, st = L / float(uSteps);
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // ровный узор вместо зерна
        for (int i = 0; i < 32; i++) {
          if (i >= uSteps) break;
          vec4 f = fire(P + T * st * (float(i) + 0.15 + 0.7 * j));
          float d = 1.0 - exp(-f.a * st * 4.6);
          col += tr * d * f.rgb * 1.05; tr *= 1.0 - d * 0.9;
        }
        if (uStyle.z > 0.001) {
          vec3 st3 = vec3(0.0);
          for (int i = 1; i < 5; i++) st3 += stars(P + T * L * (0.16 * float(i) + 0.08), 5.0 + 1.3 * float(i));
          col += st3 * uStyle.z * uWarm * 1.5;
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
        col += tr * o * mix(vec3(0.55, 0.75, 1.25), warm(vec3(1.25, 0.72, 0.36), Q.y * 0.4 + Q.x * 0.3), uWarm) * mix(0.16, 0.08, uStyle.y + uStyle.z);
        float edge = pow(1.0 - max(-dot(V, up), 0.0), 2.2);
        col += mix(vec3(0.10, 0.22, 0.80), warm(vec3(0.95, 0.27, 0.04), up.y * 0.42 + up.x * 0.2 - uTime * 0.03), uWarm) * edge * mix(0.5, 0.2, uStyle.y + uStyle.z);
        col = mix(col, refl * 0.6, F) + refl * 0.05 * (1.0 - calm * 0.8);
        float wave = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(dot(P, vec3(2.3, 3.1, 1.7)) * 2.6 - uTime * 1.6), 3.0);
        vec3 sc = mix(vec3(0.30, 0.72, 1.7), warm(vec3(1.7, 0.72, 0.16), dot(P, vec3(0.35, 0.5, 0.2)) - uTime * 0.05), uWarm);
        col += seam * (sc * (wave * (0.3 + 0.8 * edge) * (1.0 - calm * 0.8) + uFlash)
          + pal(dot(P, vec3(1.3, 2.1, 0.7)) + c * 1.5) * (0.08 + 0.4 * edge) * (1.0 - calm * 0.85));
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

// сразу надеть дизайн на кристалл (без перехода)
export function dress(shell, id) {
  shell.material.uniforms.uTint.value.copy(tintMatrix(id));
  shell.material.uniforms.uStyle.value.fromArray(styleOf(id));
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
  // stir — насколько быстро крутят сферу: снег взвивается, как в новогоднем шаре
  pts.userData.step = (dt, t, stir) => {
    turn += dt * stir;
    for (let i = 0; i < n; i++) {
      const a = seed[i * 4], b = seed[i * 4 + 1], c = seed[i * 4 + 2], d = seed[i * 4 + 3];
      const an = a * 6.283 + t * (0.12 + 0.2 * c) + turn * (0.4 + c), y = 1 - 2 * ((b + t * (0.02 + 0.03 * d)) % 1);
      const r = Math.sqrt(1 - y * y * 0.9) * (0.25 + 0.65 * Math.sqrt(c)) * 0.9;
      pos[i * 3] = Math.cos(an) * r; pos[i * 3 + 1] = y * 0.86; pos[i * 3 + 2] = Math.sin(an) * r;
    }
    g.attributes.position.needsUpdate = true;
  };
  return pts;
}

// ---------- сторона с бараном (2027 — его год) ----------
// Картинка на чёрном: чёрное не добавляет света, поэтому баран светится прямо внутри огня.
export function makeRam() {
  const m = glowBlend(new THREE.ShaderMaterial({
    depthTest: false,
    uniforms: { uMap: { value: null }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uK, uTime; varying vec2 vUv;
      void main() {
        float s = fract(uTime * 0.14) * 3.0 - 0.6, sweep = exp(-pow((vUv.x + vUv.y * 0.6 - s) * 5.0, 2.0));   // пробегающий блик
        gl_FragColor = linearToOutputTexel(vec4(texture2D(uMap, vUv).rgb * (0.95 + 1.1 * sweep) * uK, 1.0));
      }`,
  }));
  const p = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.72), m);
  p.renderOrder = 4; p.visible = false;
  new THREE.TextureLoader().load("assets/ram.webp", (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.uniforms.uMap.value = t; }, undefined, () => { /* без барана */ });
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
      b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null } },
    fragmentShader: `varying vec2 v; uniform sampler2D m, bg, b0, b1, b2, b3; uniform float k, dec; uniform vec4 s; uniform vec3 col;
      void main() {
        vec4 c = texture2D(m, v);
        vec3 g = texture2D(b0, v).rgb * 0.16 + texture2D(b1, v).rgb * 0.18 + texture2D(b2, v).rgb * 0.24 + texture2D(b3, v).rgb * 0.34;
        vec3 x = c.rgb; x = mix(x, x * (1.0 + x / 6.0) / (1.0 + x * 0.55), 0.75);
        vec3 b = texture2D(bg, v * s.xy + s.zw).rgb;
        if (dec > 0.5) b = mix(b / 12.92, pow((b + 0.055) / 1.055, vec3(2.4)), step(0.04045, b));   // кадр видео приходит без перевода в линейный цвет
        gl_FragColor = linearToOutputTexel(vec4((b + col) * (1.0 - clamp(c.a, 0.0, 1.0)) + x + g * k, 1.0));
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
    render(scene, camera, backdrop, power) {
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
      u.k.value = power;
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
