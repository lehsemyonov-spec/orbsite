// Постановка видеооткрытки: что когда происходит (direct), титры, искры, огни на переднем плане.
//   0 с      темнота, снег, проступает имя, вдали спит холодная сфера
//   IGNITE   прилетает огонёк, сфера вспыхивает, от неё загорается вся обстановка
//   дальше   камера подъезжает к словам, облетает стороны (фото, фигурка), у каждой задерживается
//   финал    камера отходит, вторая вспышка с искрами, подпись, затемнение
import * as THREE from "./vendor/three.module.min.js";
import { glowBlend } from "./crystal.js";

export const IGNITE = 3.0;
const TAIL = 2.9, TURN = 1.0;                       // с: финал; поворот от стороны к стороне
const MIN = { 1: 10.5, 2: 13, 3: 15.5 };            // с: длина ролика по числу сторон
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const out3 = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const VOICE_AT = IGNITE + 0.6;               // голос начинается, когда сфера уже горит
export const filmLength = (sides, voice) => Math.max(MIN[sides] || 13, voice ? VOICE_AT + voice + TAIL - 0.6 : 0);

// t — время, L — длина, n — сколько сторон. Возвращает всё, чем управляет ролик.
export function direct(t, L, n) {
  const start = IGNITE + 0.7, end = L - TAIL, w = Array.from({ length: n }, (_, i) => (i ? 1 : 1.35)), sum = w.reduce((a, b) => a + b);
  // какая сторона, сколько у неё прошло; поворот — в конце её времени
  let a = start, side = n, u = 1, turn = 0;
  for (let i = 0; i < n; i++) { const d = ((end - start) * w[i]) / sum; if (t < a + d || i === n - 1) { side = i; u = clamp((t - a) / d); turn = smooth((t - (a + d - TURN * 0.5)) / TURN); break; } a += d; }
  // последний поворот заходит в финал: сфера снова встаёт словами к зрителю
  const intro = 0.10 * clamp(t / 2) + 0.90 * smooth((t - 1.75) / 1.75), swirl = (1 - out3(t / (IGNITE + 1.0))) * -2.6;
  const fin = smooth((t - end) / 1.5), boom = end + 0.95, push = smooth(u * 1.15) * (1 - turn);
  const born = t - IGNITE, pop = born < 0 ? 0 : Math.exp(-born * 2.6), pop2 = t < boom ? 0 : Math.exp(-(t - boom) * 2.2);
  return {
    spin: ((side + turn) / n) * Math.PI * 2 + swirl,
    tilt: 0.06 * Math.sin(t * 0.7),
    zoom: (0.27 + 0.73 * intro) * (1 + (side ? 0.17 : 0.25) * push) * (1 - 0.10 * fin) * (1 + 0.05 * pop),
    yaw: (0.20 * Math.sin(t * 0.42 - 0.9) + (side % 2 ? -0.10 : 0.08) * push) * (1 - 0.7 * fin), pitch: 0.05 + 0.07 * Math.sin(t * 0.33 + side * 1.7) * (1 - fin),
    lift: 2.0 * (1 - intro),                       // насколько сфера ниже середины кадра вначале
    warm: smooth(born / 0.8), text: smooth((born - 0.35) / 0.9),
    lit: born < 0 ? 0 : 2.6 * Math.pow(clamp(born / 1.9), 0.75), dim: 0.13 + 0.05 * clamp(t),      // обстановка загорается от сферы
    flash: pop * 1.5 + pop2 * 1.2, boost: pop * 1.3 + pop2 * 1.1,
    ex: smooth(t / 0.7) * (1 - smooth((t - L + 0.55) / 0.5)),
    comet: (t - (IGNITE - 1.15)) / 1.15, burst: born, burst2: t - boom,
    title: smooth((t - 0.45) / 1.3), titleOut: smooth((t - IGNITE + 0.75) / 0.7),
    sign: smooth((t - boom - 0.1) / 0.9),
  };
}

// ---------- титры ----------
const SERIF = '"Cormorant Garamond", "Times New Roman", serif', HAND = '"Marck Script", "Segoe Print", cursive';
function titleTexture(lines) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = 1600; c.height = 560;
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  for (const { text, font, size, y, color } of lines) {
    let s = size;
    do { g.font = font.replace("%", s); s -= 6; } while (g.measureText(text).width > 1460 && s > 40);
    g.shadowColor = "rgba(0, 0, 0, .75)"; g.shadowBlur = 26; g.fillStyle = color; g.fillText(text, 800, y);
    g.shadowBlur = 0; g.fillText(text, 800, y);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function title(w, y) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.35), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { map: { value: null }, a: { value: 0 }, o: { value: 0 }, tone: { value: new THREE.Color("#ffc46e") } },
    vertexShader: `varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    // a — проступает слева направо, по краю бежит свет; o — тает вверх
    fragmentShader: `varying vec2 v; uniform sampler2D map; uniform float a, o; uniform vec3 tone;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 p = v; p.y -= o * 0.05 * (0.5 + h(floor(v * vec2(90.0, 30.0)))); vec4 c = texture2D(map, p); float x = a * 1.3 - 0.15 - v.x, on = smoothstep(0.0, 0.16, x), edge = smoothstep(0.0, 0.03, x) * smoothstep(0.16, 0.03, x);
        float al = c.a * on * smoothstep(0.0, 0.35, 1.0 - o * (0.7 + 0.6 * h(floor(v * vec2(260.0, 90.0)))));
        gl_FragColor = linearToOutputTexel(vec4(c.rgb * 0.95 + tone * (edge * 2.6 + o * 1.2), al));
      }`,
  }));
  m.renderOrder = 30; m.position.set(0, y, -3); m.frustumCulled = false;
  return m;
}

// ---------- искры: вспышка, спираль вокруг сферы, комета ----------
function sparks(n) {
  const g = new THREE.BufferGeometry(), s = new Float32Array(n * 4).map(() => Math.random());
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("aD", new THREE.BufferAttribute(s, 4));
  g.setAttribute("aI", new THREE.BufferAttribute(new Float32Array(n).map((_, i) => i / n), 1));
  const p = new THREE.Points(g, glowBlend(new THREE.ShaderMaterial({
    depthTest: false,
    uniforms: { uT: { value: 0 }, uB: { value: -1 }, uB2: { value: -1 }, uC: { value: -1 }, uScale: { value: 1 }, tone: { value: new THREE.Color("#ffc46e") } },
    vertexShader: `attribute vec4 aD; attribute float aI; uniform float uT, uB, uB2, uC, uScale; varying float vA, vH;
      vec3 path(float t) { t = clamp(t, 0.0, 1.0); float k = 1.0 - t; return vec3(-4.6, 2.5, 1.2) * k * k + vec3(-0.4, 3.1, 1.8) * 2.0 * k * t; }      // дуга кометы, в конце — сердце сферы
      void main() {
        vec3 p = vec3(0.0); vA = 0.0; vH = 0.5; float sz = 0.020;
        float th = aD.x * 6.2832, y = aD.y * 2.0 - 1.0; vec3 dir = vec3(sqrt(1.0 - y * y) * cos(th), y, sqrt(1.0 - y * y) * sin(th));
        if (aI < 0.14) {                                     // комета: хвост отстаёт
          float lag = aI / 0.14, t = uC - lag * 0.26; p = path(t) + dir * (0.02 + 0.13 * lag) * (1.0 - clamp(t, 0.0, 1.0) * 0.6);
          vA = step(0.0, t) * step(uC, 1.12) * (1.0 - lag) * (0.5 + 0.5 * aD.z) * 1.6; sz = mix(0.085, 0.022, sqrt(lag)); vH = 1.0 - lag;
        } else if (aI < 0.66) {                              // вспышка: разлетаются, замедляются, оседают
          float b = aI < 0.42 ? uB : uB2, life = 1.6 + 1.9 * aD.z;
          if (b > 0.0) { p = dir * (0.9 + (1.0 - exp(-b * 1.7)) * (0.6 + 2.6 * aD.w * aD.w)); p.y -= 0.13 * b * b; vA = pow(max(1.0 - b / life, 0.0), 1.4) * (0.55 + 0.45 * sin(uT * (9.0 + 14.0 * aD.w) + aD.x * 40.0)); sz = 0.014 + 0.028 * aD.w; vH = aD.w; }
        } else {                                             // спираль: поднимается вокруг сферы, пока та горит
          float k = fract(aD.x + uT * (0.05 + 0.03 * aD.z)), an = aD.y * 6.2832 + uT * (0.5 + 0.35 * aD.w) + k * 5.0, R = 1.35 + 0.75 * aD.w;
          p = vec3(cos(an) * R, -1.25 + 2.7 * k, sin(an) * R); vA = smoothstep(0.2, 1.8, uB) * sin(k * 3.1416) * (0.15 + 0.55 * pow(0.5 + 0.5 * sin(uT * (2.0 + 3.0 * aD.z) + aD.w * 50.0), 3.0)); sz = 0.010 + 0.014 * aD.z;
        }
        vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(uScale * sz * 2.6 / -m.z, 90.0); gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: `uniform vec3 tone; varying float vA, vH; void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = pow(max(1.0 - r, 0.0), 2.4) * 2.2; gl_FragColor = linearToOutputTexel(vec4(mix(tone * 1.5, vec3(2.4, 2.2, 1.9), vH * vH) * a * vA, 1.0)); }`,
  })));
  p.renderOrder = 12; p.frustumCulled = false;
  return p;
}
// размытые огни между камерой и сферой: глубина кадра
function bokeh(n) {
  const g = new THREE.BufferGeometry(), pos = [], d = [];
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.2832, r = 0.75 + Math.random() * 0.9; pos.push(Math.cos(a) * r * 1.5, Math.sin(a) * r * 0.85, 0); d.push(Math.random(), Math.random(), Math.random(), Math.random()); }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aD", new THREE.Float32BufferAttribute(d, 4));
  const p = new THREE.Points(g, glowBlend(new THREE.ShaderMaterial({
    depthTest: false, uniforms: { uT: { value: 0 }, k: { value: 0 }, tone: { value: new THREE.Color("#ffc46e") } },
    vertexShader: `attribute vec4 aD; uniform float uT; varying float vA; varying float vM; void main() { vec3 p = position; p.x += 0.16 * sin(uT * (0.13 + 0.1 * aD.x) + aD.y * 9.0); p.y += 0.12 * sin(uT * (0.11 + 0.1 * aD.z) + aD.w * 9.0); vA = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uT * (0.4 + 0.5 * aD.w) + aD.x * 20.0), 2.0); vM = aD.z; vec4 m = modelViewMatrix * vec4(p.xy, -3.0, 1.0); gl_PointSize = 40.0 + 110.0 * aD.y * aD.y; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform float k; uniform vec3 tone; varying float vA, vM; void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = smoothstep(1.0, 0.86, r) * (0.55 + 0.45 * smoothstep(0.55, 0.95, r)); gl_FragColor = linearToOutputTexel(vec4(mix(tone, vec3(1.0, 0.9, 0.75), vM * 0.6) * a * vA * 0.075 * k, 1.0)); }`,
  })));
  p.renderOrder = 25; p.frustumCulled = false;
  return p;
}

export function createFilm({ name, lite }) {
  const front = new THREE.Group(), world = new THREE.Group();      // front едет вместе с камерой, world стоит со сферой
  const head = title(2.25, 0.17), sign = title(1.35, -0.66), sp = sparks(lite ? 420 : 760), bk = bokeh(lite ? 12 : 20);
  front.add(head, sign, bk); world.add(sp);
  front.visible = world.visible = false;
  Promise.all([document.fonts.load(`600 120px ${SERIF}`, "Aя"), document.fonts.load(`400 90px ${HAND}`, "Aя")]).catch(() => {}).then(() => {
    head.material.uniforms.map.value = titleTexture([{ text: name || "Тебе", font: `600 %px ${SERIF}`, size: 250, y: 270, color: "#fff3dc" }, { text: "это для тебя", font: `400 %px ${HAND}`, size: 118, y: 440, color: "#ffd79a" }]);
    sign.material.uniforms.map.value = titleTexture([{ text: "С теплом", font: `400 %px ${HAND}`, size: 220, y: 340, color: "#ffe3b0" }]);
  });
  const q = new THREE.Vector3();
  return {
    front, world,
    // камера: dist — расстояние до сферы при zoom 1, aim — середина формы
    camera(cam, d, dist, aim) {
      const z = dist / d.zoom;
      q.set(aim.x, aim.y + d.lift, 0);
      cam.position.set(q.x + Math.sin(d.yaw) * Math.cos(d.pitch) * z, q.y + Math.sin(d.pitch) * z, Math.cos(d.yaw) * Math.cos(d.pitch) * z);
      cam.lookAt(q); cam.updateMatrixWorld();
      front.position.copy(cam.position); front.quaternion.copy(cam.quaternion);
    },
    step(d, t, tone, scale) {
      const u = sp.material.uniforms;
      u.uT.value = t; u.uB.value = d.burst; u.uB2.value = d.burst2; u.uC.value = d.comet; u.uScale.value = scale; u.tone.value.copy(tone);
      bk.material.uniforms.uT.value = t; bk.material.uniforms.k.value = 0.35 + 0.65 * d.warm; bk.material.uniforms.tone.value.copy(tone);
      head.visible = d.title > 0.001 && d.titleOut < 0.999; sign.visible = d.sign > 0.001;
      head.material.uniforms.a.value = d.title; head.material.uniforms.o.value = d.titleOut; sign.material.uniforms.a.value = d.sign;
    },
    dispose() { for (const o of [head, sign, sp, bk]) { o.geometry.dispose(); const m = o.material.uniforms.map; if (m && m.value) m.value.dispose(); o.material.dispose(); } front.removeFromParent(); world.removeFromParent(); },
  };
}

// ---------- музыка ----------
// Музыкальная шкатулка и перезвон на вспышках: всё синтезируется, файлов нет. Возвращает остановку. quiet — под голосом.
export function playMusic(ac, outs, L, quiet) {
  const bus = ac.createGain(), t0 = ac.currentTime + 0.05, src = [];
  bus.gain.value = quiet ? 0.26 : 0.75;
  bus.gain.setValueAtTime(bus.gain.value, t0 + L - 1.1); bus.gain.linearRampToValueAtTime(0.0001, t0 + L);
  // лёгкое эхо, как в большой комнате
  const echo = ac.createDelay(1), back = ac.createGain(), wet = ac.createGain();
  echo.delayTime.value = 0.31; back.gain.value = 0.38; wet.gain.value = 0.32;
  bus.connect(echo); echo.connect(back); back.connect(echo); echo.connect(wet);
  outs.forEach((o) => { bus.connect(o); wet.connect(o); });
  const f = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const bell = (n, at, vol, len) => [[1, 1], [2.01, 0.34], [3.02, 0.16], [5.4, 0.05]].forEach(([k, a]) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = t0 + at;
    o.frequency.value = f(n) * k; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len / Math.sqrt(k));
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + len + 0.05); src.push(o);
  });
  // комета: шум, который поднимается к вспышке
  const nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain(), tc = t0 + IGNITE - 1.15;
  n.buffer = nb; n.loop = true; bp.type = "bandpass"; bp.Q.value = 1.6; bp.frequency.setValueAtTime(500, tc); bp.frequency.exponentialRampToValueAtTime(5200, tc + 1.15);
  ng.gain.setValueAtTime(0.0001, tc); ng.gain.exponentialRampToValueAtTime(0.10, tc + 1.1); ng.gain.exponentialRampToValueAtTime(0.0001, tc + 1.9);
  n.connect(bp); bp.connect(ng); ng.connect(bus); n.start(tc); n.stop(tc + 2); src.push(n);
  [[76, 0.7], [83, 1.25], [81, 1.8]].forEach(([m, at]) => bell(m, at, 0.07, 1.8));                                              // пока проступает имя
  [64, 71, 76, 80, 83, 88].forEach((m, i) => bell(m, IGNITE + i * 0.045, 0.13 - i * 0.012, 3.2));                                // вспышка
  // мелодия по аккордам E — C♯m — A — B, по пентатонике: не спорит со словами
  const chords = [[64, 71, 76, 80], [61, 68, 73, 76], [57, 64, 73, 76], [59, 66, 71, 78]], order = [0, 2, 1, 3, 2, 3], tops = [88, 85, 83, 80, 83, 85, 83, 90], beat = 0.36;
  for (let k = 0, at = IGNITE + 0.9; at < L - 1.9; k++, at += beat) {
    const c = chords[Math.floor(k / 6) % 4];
    bell(c[order[k % 6]] + 12 * (k % 6 > 2 ? 1 : 0), at, 0.050, 1.5);
    if (k % 6 === 0) bell(tops[Math.floor(k / 6) % 8], at, 0.060, 2.2);
  }
  [76, 80, 83, 88, 92].forEach((m, i) => bell(m, L - TAIL + 0.95 + i * 0.09, 0.10 - i * 0.01, 2.4));                              // финал
  return () => { src.forEach((o) => { try { o.stop(); } catch (e) { /* уже */ } }); bus.disconnect(); wet.disconnect(); };
}
