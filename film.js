// Постановка видеооткрытки. Порядок задал заказчик (docs/film-script.md):
//   чёрный экран → залпы салюта по углам, в их свете проступает фон, посередине «ИМЯ, это для тебя!» → надпись тает,
//   издалека врывается предмет, тормозит → заряд салюта зажигает его, пошёл снег → поворот к словам, мигнул, камера
//   внутрь, слова во весь экран → поворот к фигурке, мигнул, наезд → поворот к фото/видео: волна света снизу вверх,
//   раскол пополам, туман цвета дизайна, фото 4 с или видео до конца во весь экран, обратно, стекло срослось →
//   мигнул, влетел в камеру → на тёмном он же опускается на золотой нити, как ёлочная игрушка, под ним «С наилучшими пожеланиями!».
// Текст поверх сцены никогда не ложится: только в начале и в конце, на темноте.
import * as THREE from "./vendor/three.module.min.js";
import { glowBlend } from "./crystal.js";
import { ACTS } from "./acts.js";
import { forYou } from "./you.js";

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const seg = (t, a, d) => clamp((t - a) / d);
const PHOTO = 4;                                    // с: сколько висит фото
// залпы: место на экране (доли от середины, y вверх), момент разрыва, размах; dx — откуда взлетел заряд
const SALVO = [{ x: -1.30, y: 0.50, t: 1.05, r: 0.62, dx: 0.16 }, { x: 1.28, y: 0.54, t: 1.55, r: 0.70, dx: -0.2 }, { x: -1.34, y: -0.48, t: 2.1, r: 0.56, dx: 0.1 }, { x: 1.32, y: -0.50, t: 2.6, r: 0.60, dx: -0.12 }];
// вертикальный кадр 9:16: залпы сверху и снизу от надписи (доли те же: от середины до верха — единица)
const SALVO_TALL = [{ x: -0.26, y: 0.66, t: 1.05, r: 0.46, dx: 0.08 }, { x: 0.28, y: 0.50, t: 1.55, r: 0.50, dx: -0.1 }, { x: -0.28, y: -0.56, t: 2.1, r: 0.44, dx: 0.05 }, { x: 0.26, y: -0.70, t: 2.6, r: 0.46, dx: -0.06 }];
const TEXT_IN = 1.35, TEXT_OUT = 3.75, RUSH = 4.15, ARRIVE = 4.75, HIT = 5.85, FACE = 7.3;

// Сколько держать поздравление, чтобы его успели прочесть не торопясь: 15 знаков в секунду (примерно 2,5 слова, как в
// субтитрах для спокойного чтения) и полторы секунды, чтобы взгляд нашёл начало. 50 знаков — 5 с, 150 — 11,5 с, 300 — 21,5 с.
const READ_CPS = 15, READ_START = 1.5;
export const readTime = (chars) => Math.max(3.2, READ_START + chars / READ_CPS);
// Расписание по содержимому: fig — есть фигурка, media — null | "image" | "video", dur — длина видео, asp — ширина к высоте, chars — букв в тексте,
// voice — длина голоса (с), sound — у видео есть свой звук. Одновременно звучит что-то одно: ducks — когда музыка почти стихает [с, до, за сколько].
export function planFilm({ fig, media, dur = 0, chars = 60, voice = 0, act = null, asp = 1.78, sound = false, tall = false }) {
  const P = { shots: [], voiceAt: 0, ducks: [], n: 1 + (fig ? 1 : 0) + (media ? 1 : 0) };
  const read = readTime(chars);
  let c = FACE;
  const near = (kind, side, hold) => { P.shots.push({ kind, side, blink: c, in: c + 0.32, hold: c + 1.05, out: c + 1.05 + hold }); c += 1.05 + hold + 0.75; };
  const turn = (to, d) => { P.shots.push({ kind: "turn", from: c - 0.35, d, to }); c += d - 0.35 + 0.1; };
  // голос звучит, пока камера у фигурки: она пульсирует в такт.
  const speak = (side) => { P.voiceAt = c + 1.0; P.ducks.push([P.voiceAt, P.voiceAt + voice]); near("near", side, voice + 0.4); };
  // без фигурки голос начинается на поздравлении: две секунды, чтобы взгляд нашёл слова, а музыка за это время стихает
  if (voice && !fig) { P.voiceAt = c + 2.3; P.ducks.push([P.voiceAt, P.voiceAt + voice, 2]); near("near", 0, Math.max(read, 1.25 + voice + 0.4)); }
  else near("near", 0, read);
  if (fig && voice) { turn(1, 1.7); speak(1); }
  else if (fig) { turn(1, 1.7); const a = ACTS[act]; P.act = a ? act : null; P.actAt = c + 0.95; near("near", 1, a ? a.dur + 0.1 : 1.6); }      // у фигурки с движением камера ждёт, пока оно не закончится
  if (media) {
    turn(P.n - 1, 1.7);
    const hold = media === "video" ? Math.max(1.2, dur - 0.15) : PHOTO, m = { wave: c, split: c + 0.85, open: c + 1.45 };
    m.full = m.open + 1.05; m.close = m.full + hold; m.heal = m.close + 0.75; m.done = m.heal + 0.95;
    // как показать во весь экран: близкое к 16:9 заполняет кадр; вертикальное и квадратное встаёт посередине, а половинки
    // стекла остаются по бокам, как раскрытый медальон (spread — насколько их развести); очень широкое — просто на фоне
    if (tall) { m.fill = asp > 0.42 && asp < 0.80; m.h = m.fill ? 0.52 : Math.min(0.40, 0.262 / asp); m.w = m.fill ? 0.30 : m.h * asp; m.shell = false; m.spread = 1; }      // горизонтальное — посередине, вокруг оно же размытое
    else {
    m.fill = asp > 1.28 && asp < 2.47;
    m.h = m.fill ? 0.52 : Math.min(0.468, 0.836 / asp); m.w = m.fill ? 0.909 : m.h * asp;
    m.shell = asp <= 1.28; m.spread = m.shell ? Math.max(1, (m.w + 0.055) / 0.316) : 1;
    }
    P.media = m; c = m.done + 0.15;
    if (sound) P.ducks.push([m.open + 0.3, m.close]);
  }
  if (!fig && !media) turn(1, 2.8);
  P.last = c; P.fly = c + 0.42; P.dark = P.fly + 0.62; P.sign = P.dark + 0.95; P.len = P.sign + 3.7; P.tall = tall;
  P.bursts = tall ? [...SALVO_TALL, { x: 0, y: 0, t: HIT, r: 0.8, dx: -0.5, hit: true }, { x: -0.24, y: -0.68, t: P.sign + 0.45, r: 0.34, dx: 0.06 }, { x: 0.24, y: -0.74, t: P.sign + 1.05, r: 0.34, dx: -0.06 }]
    : [...SALVO, { x: 0, y: 0, t: HIT, r: 1.15, dx: -1.35, hit: true }, { x: -1.42, y: 0.66, t: P.sign + 0.45, r: 0.48, dx: 0.1 }, { x: 1.42, y: -0.62, t: P.sign + 1.05, r: 0.48, dx: -0.1 }];
  return P;
}

const VIEW = Math.tan(Math.PI / 12) * 3;      // половина высоты кадра там, где стоят титры
// в космосе кадр сдвинут вверх (off — доля половины высоты): финалу сдвиг не нужен, возвращаем надпись и салюты на место
export const hang = (P, off) => ({ ...P, off, bursts: P.bursts.map((b) => (b.t > P.dark ? { ...b, y: b.y - off * VIEW } : b)) });

// что происходит в момент t. near — во сколько раз приблизиться к стороне, чтобы она заняла экран; P.nearText — предел для слов:
// длинное поздравление должно поместиться целиком; P.nearFig — то же для фигурки
export function direct(t, P, near) {
  const n = P.n, u = seg(t, RUSH, ARRIVE - RUSH), after = t - ARRIVE;
  let zoom = t < RUSH ? 0.012 + 0.016 * seg(t, 2.6, RUSH - 2.6) : t < ARRIVE ? 0.028 * Math.pow(1.30 / 0.028, u * u) : 1 + 0.30 * Math.exp(-after * 4.2) * Math.cos(after * 5.5);
  // влетел, крутясь, и доворачивается лицом
  let spin = -Math.PI * 2 * 1.5 * Math.pow(1 - seg(t, RUSH, FACE - 0.05 - RUSH), 2.3), push = 0, side = 0, blink = 0;
  const wink = (at) => { const x = (t - at) / 0.42; return x > 0 && x < 1 ? Math.pow(Math.sin(Math.PI * x), 2) : 0; };
  let turned = 0;
  for (const s of P.shots) {
    if (s.kind === "turn") turned += (s.to * (n === 1 ? 1 : 1 / n) - turned) * smooth((t - s.from) / s.d);
    else { blink = Math.max(blink, wink(s.blink)); const k = smooth((t - s.in) / (s.hold - s.in)) * (1 - smooth((t - s.out) / 0.8)); if (k > push) { push = k; side = s.side; } }
  }
  spin += turned * Math.PI * 2;
  blink = Math.max(blink, wink(P.last));
  zoom *= 1 + (Math.min(near, (side === 0 ? P.nearText : P.nearFig) || near) - 1) * push + 0.035 * push * Math.sin(t * 0.5);
  const M = P.media, wave = M ? seg(t, M.wave, 1.05) : 0;
  const cut = M ? seg(t, M.split, 0.75) : 0, gap = M ? smooth((t - M.split - 0.12) / 1.0) * (1 - smooth((t - M.heal + 0.1) / 0.9)) : 0, show = M ? smooth((t - M.open) / 1.05) * (1 - smooth((t - M.close) / 0.95)) : 0, open_ = M && M.shell ? show : 0;
  const fly = seg(t, P.fly, P.dark - P.fly), dark = t >= P.dark, lit = smooth((t - HIT) / 0.7), born = t - HIT, pop = born < 0 ? 0 : Math.exp(-born * 2.8);
  if (fly > 0) zoom *= Math.pow(26, Math.pow(fly, 2.1));
  // финал: предмет — маленькая игрушка на нити: опускается с пружинкой, покачивается, поворачивается лицом
  const e = t - P.dark, toy = dark ? smooth((e - 0.05) / 0.3) : 0, fall = dark ? 1.5 * Math.exp(-e * 3.0) * Math.cos(e * 4.4) : 0;
  if (dark) { zoom = P.tall ? 0.72 : 0.52; spin = 0.34 * Math.sin(e * 0.9) - 2.8 * Math.exp(-e * 1.5); }
  const calm = 1 - push, shake = after > 0 && after < 0.7 ? Math.exp(-after * 6) * 0.05 : 0;
  // свет залпов на фоне: вспышка и остаток — обстановка проступает по углам
  const fires = P.bursts.slice(0, 5).map((b) => { const a = t - b.t; return [b.x, b.y, a < 0 ? 0 : (b.hit ? 0.9 : 0.85) * Math.exp(-a * 1.5) + (b.hit ? 0 : 0.30) * (1 - smooth((t - RUSH) / 1)), b.r * 0.95]; });
  return {
    spin, zoom, tilt: 0.05 * Math.sin(t * 0.7) * calm,
    yaw: 0.13 * Math.sin(t * 0.45 - 0.7) * calm * (M ? 1 - gap : 1), pitch: (0.05 + 0.05 * Math.sin(t * 0.36)) * calm,
    push, side, toy: dark, sway: dark ? 0.085 * Math.exp(-e * 0.22) * Math.sin(e * 2.1 + 0.4) : 0,
    lift: dark ? (P.off || 0) - (P.tall ? 0.31 : 0.35) - fall : 0.62 * (1 - smooth((t - RUSH) / (ARRIVE - RUSH))),       // вдали предмет виден под надписью
    shakeX: shake * Math.sin(t * 71), shakeY: shake * Math.cos(t * 83),
    body: t > 2.6 && !(M && !M.shell && t > M.full && t < M.close), warm: lit, text: dark ? toy : smooth((born - 0.2) / 0.8) * (1 - smooth(gap * 1.6)) * (1 - smooth(fly * 2)),
    base: dark ? 0 : 0.38 * smooth((t - TEXT_OUT - 0.1) / 0.9) + 0.62 * lit, fires, snow: smooth((born - 0.05) / 1.6) * (dark ? 0.35 : 1) * (1 - 0.75 * push),
    flash: pop * 1.6 + blink * 1.5 + (M ? gap * 0.15 : 0), boost: pop * 1.2 + blink * 1.15 + (dark ? 0 : smooth(fly * 1.4) * 0.35) - 0.42 * open_,
    warp: Math.sin(Math.PI * clamp(seg(t, RUSH - 0.15, ARRIVE - RUSH + 0.35))) + 1.1 * smooth(fly * 1.6) * (dark ? 0 : 1), ring: after > 0 && after < 1.1 ? after : -1, star: t > 2.7 && t < ARRIVE ? smooth((t - 2.7) / 0.6) * (1 - smooth(u * 1.5)) : 0,
    ex: smooth((t - 0.42) / 0.15) * (1 - smooth((t - P.len + 0.6) / 0.5)), flood: smooth((fly - 0.50) / 0.20) * (dark ? 1 - smooth((t - P.dark) / 0.28) : 1),
    title: seg(t, TEXT_IN, 1.35), titleOut: smooth((t - TEXT_OUT) / 0.5), sign: seg(t, P.sign, 1.4),
    wave: wave > 0 && wave < 1 ? -1.5 + 3.2 * wave : 9, waveK: Math.sin(Math.PI * wave), cut: M && t > M.split && t < M.done ? -1.5 + 3.4 * cut : -9, gap: gap * (1 + (M ? M.spread - 1 : 0) * show),      // раскол бежит снизу вверх, а смыкаются половинки разом
    seam: M ? (1 - 0.7 * open_) * (1 - smooth((t - M.heal - 0.5) / 0.4)) : 1,
    mist: M ? smooth((t - M.split - 0.35) / 1.25) * (1 - smooth((t - M.heal + 0.25) / 1.0)) : 0, mistOut: M ? smooth((t - M.open - 0.35) / 1.0) * (1 - smooth((t - M.close) / 0.45)) : 0,
    show, videoReady: !!M && t >= M.wave - 1.4 && t < M.open, videoOn: !!M && t >= M.open && t < M.heal + 0.2,
  };
}

// ---------- титры: золото с блёстками ----------
const SERIF = '"Cormorant Garamond", "Times New Roman", serif', HAND = '"Marck Script", "Segoe Print", cursive';
function titleTexture(lines, W = 1800, H = 720) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = W; c.height = H;
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  for (const { text, font, size, y } of lines) {
    let s = size;
    do { g.font = font.replace("%", s); s -= 6; } while (g.measureText(text).width > W - 160 && s > 40);
    const gr = g.createLinearGradient(0, y - s * 0.75, 0, y + s * 0.2);
    gr.addColorStop(0, "#fff6dc"); gr.addColorStop(0.45, "#ffd98c"); gr.addColorStop(1, "#e79a35");
    g.fillStyle = gr; g.fillText(text, W / 2, y);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function title(w, y, k = 0.4) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * k), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { map: { value: null }, a: { value: 0 }, o: { value: 0 }, T: { value: 0 } },
    vertexShader: `varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    // a — буквы проявляются слева направо, чуть поднимаясь, по краю бежит искра; o — рассыпаются
    fragmentShader: `varying vec2 v; uniform sampler2D map; uniform float a, o, T;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float x = a * 1.35 - 0.18 - v.x, on = smoothstep(0.0, 0.18, x), edge = smoothstep(0.0, 0.03, x) * smoothstep(0.18, 0.03, x);
        vec2 p = v; p.y += (1.0 - on) * 0.05; float gr = h(floor(v * vec2(300.0, 120.0)));
        p += o * (vec2(h(floor(v * vec2(150.0, 60.0))), gr) - vec2(0.5, 0.3)) * 0.10;
        vec4 c = texture2D(map, p); float al = c.a * on * smoothstep(0.0, 0.35, 1.0 - o * (0.65 + 0.7 * gr));
        float gl = pow(0.5 + 0.5 * sin(T * (2.0 + 5.0 * gr) + gr * 60.0), 14.0) * step(0.72, h(floor(v * vec2(420.0, 168.0)) + 3.0));      // блёстки
        float shine = exp(-pow((v.x + v.y * 0.25 - fract(T * 0.22) * 1.8 + 0.3) * 9.0, 2.0));
        gl_FragColor = linearToOutputTexel(vec4(c.rgb * (1.0 + 0.35 * shine) + vec3(2.6, 1.9, 0.9) * (gl * 0.9 + edge * 1.4 + o * 0.9), al));
      }`,
  }));
  m.renderOrder = 30; m.position.set(0, y, -3); m.frustumCulled = false; m.visible = false;
  return m;
}

// ---------- салют ----------
// У каждого залпа — заряд с вьющимся хвостом и разрыв: искры-штрихи (каждая — цепочка точек) тормозят, оседают и дотлевают.
function fireworks(bursts, lite, size) {
  const pos = [], c = [], d = [], e = [], N = lite ? 70 : 120, K = lite ? 7 : 10;
  bursts.forEach((b, i) => {
    const push = (...r) => { pos.push(b.x, b.y, 0); c.push(b.t, b.r, b.dx, b.hit ? 1 : 0); d.push(...r); e.push(i, Math.random(), Math.random()); };
    for (let k = 0; k < 90; k++) push(0, 0, k / 90, -1);                       // заряд
    for (let s = 0; s < N * (b.hit ? 1.5 : 1); s++) {
      const a = Math.random() * 6.2832, z = Math.random() * 2 - 1, q = Math.sqrt(1 - z * z) * (0.75 + 0.35 * Math.random());
      for (let k = 0; k < K; k++) push(Math.cos(a) * q, Math.sin(a) * q, k / K, Math.random());
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [n, v, k] of [["position", pos, 3], ["aC", c, 4], ["aD", d, 4], ["aE", e, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(v, k));
  const p = new THREE.Points(g, glowBlend(new THREE.ShaderMaterial({
    depthTest: false, uniforms: { T: { value: 0 }, tone: { value: new THREE.Color("#ffc46e") }, S: { value: size } },
    vertexShader: `attribute vec4 aC, aD; attribute vec3 aE; uniform float T, S; varying float vA, vH; varying vec3 vK;
      void main() {
        float t = T - aC.x, k = aD.z; vec2 c = position.xy, q = c; float sz = 0.0; vA = 0.0; vH = 0.0; vK = mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.36, 0.12), step(0.5, fract(aE.x * 0.5)) * 0.6);
        if (aD.w < 0.0) {                                     // заряд взлетает, хвост вьётся и осыпается
          float up = 0.80, lag = k * 0.42, s = (t - lag * (0.6 + 0.4 * aE.y) + up) / up; vec2 from = vec2(c.x + aC.z, -1.0);
          if (s > 0.0 && t - lag < 0.0 && t < 0.5) {
            float r = 1.0 - pow(1.0 - clamp(s, 0.0, 1.0), 1.7); q = mix(from, c, r); vec2 dir = normalize(c - from), side = vec2(-dir.y, dir.x);
            q += side * (0.10 * sin(r * 3.1416) * sign(aC.z + 0.001) * (1.0 + 2.2 * aC.w) + 0.022 * sin(s * 26.0) * (1.0 + aC.w)) + (vec2(aE.y, aE.z) - 0.5) * 0.05 * k; q.y -= k * k * 0.05;
            vA = (1.0 - k) * (0.5 + 0.5 * aE.z) * 1.5; vH = 1.0 - k * 1.4; sz = mix(26.0, 5.0, sqrt(k)) * (1.0 + 0.7 * aC.w);
          }
        } else if (t > 0.0) {
          float life = 1.5 + 0.9 * aD.w, s = max(t - k * (0.05 + 0.16 * exp(-t * 1.2)), 0.0), R = aC.y * (1.0 - exp(-s * 2.7));
          q = c + aD.xy * R; q.y -= 0.16 * s * s * (0.6 + 0.6 * aD.w);
          float old = clamp(t / life, 0.0, 1.0); vA = pow(1.0 - old, 1.3) * (1.0 - k * 0.85) * mix(1.0, step(0.35, fract(sin(dot(vec2(aE.y, floor(T * 18.0)), vec2(12.9, 78.2))) * 43758.5)), smoothstep(0.45, 0.8, old)) * 1.25;
          vH = (1.0 - smoothstep(0.0, 0.5, old)) * (1.0 - k); sz = mix(8.5, 3.6, k) * (1.0 - 0.4 * old);
        }
        gl_PointSize = sz * S; gl_Position = projectionMatrix * modelViewMatrix * vec4(q * 0.8, -3.0, 1.0);
      }`,
    fragmentShader: `varying float vA, vH; varying vec3 vK; void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = pow(max(1.0 - r, 0.0), 1.5); gl_FragColor = linearToOutputTexel(vec4(mix(vK * 1.5, vec3(2.8, 2.3, 1.4), clamp(vH, 0.0, 1.0)) * a * vA, 1.0)); }`,
  })));
  p.renderOrder = 28; p.frustumCulled = false;
  return p;
}

// ---------- снег перед камерой ----------
function snowfall(n, wide, size) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 4).map(() => Math.random());
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("aD", new THREE.BufferAttribute(a, 4));
  const p = new THREE.Points(g, glowBlend(new THREE.ShaderMaterial({
    depthTest: false, uniforms: { T: { value: 0 }, k: { value: 0 }, S: { value: new THREE.Vector2(wide, size) } },
    vertexShader: `attribute vec4 aD; uniform float T, k; uniform vec2 S; varying float vA, vB; void main() {
        float z = aD.z * aD.z, y = 1.0 - 2.0 * fract(aD.y + T * (0.035 + 0.075 * z)), x = (aD.x * 2.0 - 1.0) * S.x + 0.09 * sin(T * (0.4 + aD.w) + aD.y * 20.0);
        vA = step(aD.w, k) * (0.25 + 0.6 * z) * (0.6 + 0.4 * sin(T * (1.0 + 2.0 * aD.x) + aD.y * 30.0)); vB = z; gl_PointSize = (3.0 + 15.0 * z * z) * S.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, -3.0, 1.0); }`,
    fragmentShader: `varying float vA, vB; void main() { float r = length(gl_PointCoord * 2.0 - 1.0), a = pow(max(1.0 - r, 0.0), mix(1.2, 0.8, vB)); gl_FragColor = linearToOutputTexel(vec4(vec3(0.92, 0.95, 1.05) * a * vA * 0.8, 1.0)); }`,
  })));
  p.renderOrder = 24; p.frustumCulled = false;
  return p;
}

// ---------- полный экран: сверхсвет, ударная волна, туман, фото или видео ----------
const FULL = `varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`, plane = () => new THREE.PlaneGeometry(1, 1);
const NOISE = `float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + 7.1; a *= 0.5; } return s; }`;
function overlay(uniforms, fragment, order, normal) {
  const mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms, vertexShader: FULL, fragmentShader: fragment });
  if (!normal) { mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor; }
  const m = new THREE.Mesh(plane(), mat); m.renderOrder = order; m.frustumCulled = false; m.visible = false;
  return m;
}
const val = (value) => ({ value });
const speedLines = (A) => overlay({ A: val(A), T: val(0), k: val(0), ring: val(-1), star: val(0), sy: val(0), flood: val(0), tone: val(new THREE.Color(1, 1, 1)) }, `varying vec2 v; uniform float A, T, k, ring, star, sy, flood; uniform vec3 tone; ${NOISE}
  void main() {
    vec2 c = (v - 0.5) * vec2(A, 1.0); float r = length(c), an = atan(c.y, c.x), o = 0.0; vec3 col = vec3(0.0);
    for (int i = 0; i < 3; i++) { float I = float(i), cells = 70.0 + 60.0 * I, a = an / 6.2832 * cells, id = floor(a), q = h(vec2(id, I)), w = abs(fract(a) - 0.5) * 2.0; float z = fract(q * 7.0 + T * (1.6 + 1.4 * q)), len = 0.10 + 0.55 * z; float s = smoothstep(z * 1.1 - len, z * 1.1, r) * smoothstep(z * 1.1 + 0.02, z * 1.1, r); o += step(0.45, q) * s * smoothstep(0.9, 0.0, w) * smoothstep(0.04, 0.4, r); }
    col += o * k * mix(vec3(0.75, 0.85, 1.4), tone * 1.4, 0.45) * 0.8 + k * exp(-r * r * 40.0) * vec3(1.2, 1.25, 1.5) * 0.07;
    if (ring > 0.0) { float R = ring * 1.5, e = exp(-pow((r - R) / (0.007 + ring * 0.022), 2.0)); col += e * exp(-ring * 3.6) * mix(vec3(0.7, 0.85, 1.5), tone, 0.3) * 1.3; }
    if (star > 0.0) { vec2 s = c - vec2(0.0, sy); float g = exp(-dot(s, s) * 900.0) * 2.2 + exp(-abs(s.y) * 260.0 - abs(s.x) * 16.0) * 0.9 + exp(-abs(s.x) * 260.0 - abs(s.y) * 26.0) * 0.6; col += g * star * (0.8 + 0.2 * sin(T * 21.0)) * vec3(0.8, 0.95, 1.5); }
    float f = flood; col = mix(col, tone * (0.75 + 0.5 * exp(-r * r * 5.0)) + 0.10 * exp(-r * r * 9.0), f);
    gl_FragColor = linearToOutputTexel(vec4(col, 1.0)) * vec4(1.0, 1.0, 1.0, 0.0) + vec4(0.0, 0.0, 0.0, f);
  }`, 40);
const mist = (A) => overlay({ A: val(A), T: val(0), p: val(0), o: val(0), a: val(new THREE.Color()), b: val(new THREE.Color()), c: val(new THREE.Color()) }, `varying vec2 v; uniform float A, T, p, o; uniform vec3 a, b, c; ${NOISE}
  void main() {
    vec2 q = (v - 0.5) * vec2(A, 1.0); float r = length(q), sw = 1.7 * exp(-r * 1.6) + T * 0.22; vec2 s = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * q;
    vec2 w = vec2(fbm(s * 2.6 + T * 0.25), fbm(s * 2.6 - T * 0.2 + 5.0)); float f = fbm(s * 3.1 + w * 2.2 - q * p * 1.6), g = fbm(s * 5.0 - w * 1.7 + 9.0);
    float R = p * 1.55, body = smoothstep(R, R * 0.25 - 0.05, r + (f - 0.5) * 0.7) * smoothstep(0.0, 0.12, p), ray = pow(fbm(vec2(atan(q.y, q.x) * 3.2, T * 0.5 - r * 1.5)), 2.0) * exp(-r * 1.7);
    vec3 col = mix(a, b, smoothstep(0.3, 0.7, f)); col = mix(col, c, smoothstep(0.45, 0.8, g) * 0.8); float d = body * (0.35 + 1.0 * f) * (1.0 - o);
    col = col * d * (0.45 + 1.1 * pow(g, 2.0)) + mix(b, c, 0.4) * (ray * 0.55 + exp(-r * r * 20.0) * 0.30) * body * (1.0 - o) * (1.0 - p * 0.6);
    gl_FragColor = linearToOutputTexel(vec4(col, 1.0)) * vec4(1.0, 1.0, 1.0, 0.0) + vec4(0.0, 0.0, 0.0, clamp(d * 0.92, 0.0, 1.0));
  }`, 26);
// g — от круга в сфере до полного показа; H1 — его половинные размеры; fill — заполняет весь кадр, иначе рамка со скруглением,
// тонким светом по краю и мягкой тенью, а вокруг видна сцена; back — вокруг тот же снимок, размытый (вертикальный кадр)
const screen = (A, back) => overlay({ A: val(A), back: val(back), map: val(null), g: val(0), asp: val(1), r0: val(0.3), H1: val(new THREE.Vector2(0.91, 0.52)), fill: val(1), a: val(new THREE.Color()), T: val(0) }, `varying vec2 v; uniform sampler2D map; uniform float A, back, g, asp, r0, T, fill; uniform vec2 H1; uniform vec3 a;
  void main() {
    vec2 q = (v - 0.5) * vec2(A, 1.0), H = mix(vec2(r0), H1, g); float rad = mix(r0, mix(0.022, 0.0, fill), smoothstep(0.55, 1.0, g));
    vec2 e = abs(q) - H + rad; float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - rad;
    vec2 s = q / (2.0 * H), k = H.x / H.y > asp ? vec2(1.0, asp * H.y / H.x) : vec2(H.x / (H.y * asp), 1.0);                       // cover
    vec3 col = texture2D(map, s * k + 0.5).rgb;
    float in1 = smoothstep(0.002, -0.002, d), rim = exp(-abs(d) * 60.0) * (1.0 - smoothstep(0.85, 1.0, g)) + (1.0 - fill) * g * (exp(-abs(d) * 420.0) * 0.55 + exp(-max(d, 0.0) * 26.0) * 0.16 * (1.0 - in1) * (0.9 + 0.1 * sin(T * 0.9)));
    float dim = (1.0 - fill) * g * (0.26 + 0.34 * exp(-max(d, 0.0) * 9.0));
    vec4 o = linearToOutputTexel(vec4(col, 1.0)); vec3 around = vec3(0.0); float cover = 0.0;
    if (back > 0.5 && fill < 0.5 && in1 < 0.999) {             // размытие: 40 проб по спирали
      vec2 f = (v - 0.5) * (A > asp ? vec2(1.0, asp / A) : vec2(A / asp, 1.0)) * 0.86;
      for (int i = 0; i < 40; i++) { float I = float(i), R = sqrt((I + 0.5) / 40.0) * 0.085; around += texture2D(map, clamp(f + 0.5 + R * vec2(cos(I * 2.39996), sin(I * 2.39996) * asp), 0.01, 0.99)).rgb; }
      around = linearToOutputTexel(vec4(around / 40.0 * 0.30, 1.0)).rgb * (1.0 - 0.35 * exp(-max(d, 0.0) * 16.0)); cover = smoothstep(0.35, 1.0, g) * (1.0 - in1);
    }
    gl_FragColor = vec4(o.rgb * in1 + around * cover + a * rim * 1.6, max(max(in1, dim), cover));
  }`, 27);

// mist — три цвета тумана дизайна; media — { kind, el | bitmap }
// still — запись по кадрам: видео не играет само, кадры приходят через show(canvas)
// top — где у предмета верх (туда крепится нить); asp — ширина кадра к высоте; many — обращение «для вас»
// колпачок, петелька и нить
function hanger(top) {
  const g = new THREE.Group(), m = new THREE.ShaderMaterial({
    vertexShader: `varying vec3 n; varying float y; void main() { n = normalize(normalMatrix * normal); y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 n; varying float y;
      void main() {
        vec3 N = normalize(n); float a = pow(max(dot(N, normalize(vec3(-0.5, 0.6, 0.6))), 0.0), 2.0), b = pow(max(dot(N, normalize(vec3(-0.35, 0.35, 0.87))), 0.0), 24.0);
        gl_FragColor = linearToOutputTexel(vec4(vec3(0.30, 0.15, 0.03) + vec3(0.95, 0.58, 0.18) * a + vec3(1.3, 1.0, 0.6) * b, 1.0));
      }`,
  });
  const put = (geo, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.frustumCulled = false; g.add(o); };
  put(new THREE.CylinderGeometry(0.095, 0.115, 0.12, 24), 0.03);
  put(new THREE.TorusGeometry(0.055, 0.014, 8, 24), 0.13);
  put(new THREE.CylinderGeometry(0.0085, 0.0085, 14, 6), 7.18);
  g.position.y = top; g.visible = false;
  return g;
}
export function createFilm({ name, many, lite, plan, colors, media, still, top = 1, asp = 16 / 9, snow = true }) {
  const front = new THREE.Group(), world = new THREE.Group();      // front едет вместе с камерой
  const tall = asp < 1, head = tall ? title(0.9, 0.0, 0.75) : title(2.45, 0.0), low = (plan.off || 0) * VIEW, sign = tall ? title(0.9, -0.30 * VIEW - low, 0.75) : title(2.0, -0.50 * VIEW - low), cord = hanger(top), fw = fireworks(plan.bursts, lite, tall ? 1.3 : 1), sn = snowfall(lite ? 150 : 260, tall ? 0.62 : 1.9, tall ? 1.2 : 1), sl = speedLines(asp), mi = mist(asp), sc = screen(asp, tall ? 1 : 0);
  front.add(head, sign, fw, sn, sl, mi, sc);
  world.add(cord); front.visible = world.visible = false;
  ["a", "b", "c"].forEach((k, i) => mi.material.uniforms[k].value.set(colors[i])); sc.material.uniforms.a.value.set(colors[1]);
  let tex = null, playing = false, ready = false, vc = null, held = false;
  const S0 = fw.material.uniforms.S.value, S1 = sn.material.uniforms.S.value.y;
  if (media) {
    if (media.kind === "image") {
      const b = media.bitmap, k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement("canvas");
      c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
      tex = new THREE.CanvasTexture(c); sc.material.uniforms.asp.value = b.width / b.height;
    } else {
      if (still) { vc = document.createElement("canvas"); vc.width = still.width; vc.height = still.height; vc.getContext("2d").drawImage(still, 0, 0); }
      tex = vc ? new THREE.CanvasTexture(vc) : new THREE.VideoTexture(media.el); sc.material.uniforms.asp.value = (media.el.videoWidth || 16) / (media.el.videoHeight || 9); }
    tex.colorSpace = THREE.SRGBColorSpace; if (media.kind === "video") { tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; }
    sc.material.uniforms.map.value = tex;
    const M = plan.media; sc.material.uniforms.H1.value.set(M.w, M.h); sc.material.uniforms.fill.value = M.fill ? 1 : 0;
  }
  const loaded = Promise.all([document.fonts.load(`600 120px ${SERIF}`, "Aя"), document.fonts.load(`400 90px ${HAND}`, "Aя")]).catch(() => {}).then(() => {
    if (tall) {
      head.material.uniforms.map.value = titleTexture([{ text: name ? name + "," : "Привет,", font: `600 %px ${SERIF}`, size: 330, y: 400 }, { text: forYou(many), font: `400 %px ${HAND}`, size: 210, y: 660 }], 1200, 900);
      sign.material.uniforms.map.value = titleTexture([{ text: "С наилучшими", font: `400 %px ${HAND}`, size: 210, y: 400 }, { text: "пожеланиями!", font: `400 %px ${HAND}`, size: 210, y: 640 }], 1200, 900);
      return;
    }
    head.material.uniforms.map.value = titleTexture([{ text: name ? name + "," : "Привет,", font: `600 %px ${SERIF}`, size: 290, y: 330 }, { text: forYou(many), font: `400 %px ${HAND}`, size: 170, y: 560 }]);
    sign.material.uniforms.map.value = titleTexture([{ text: "С наилучшими", font: `400 %px ${HAND}`, size: 230, y: 320 }, { text: "пожеланиями!", font: `400 %px ${HAND}`, size: 230, y: 560 }]);
  });
  const q = new THREE.Vector3();
  return {
    front, world, loaded,
    video: vc ? tex : null,
    show(c) { vc.getContext("2d").drawImage(c, 0, 0, vc.width, vc.height); tex.needsUpdate = true; },
    // прогрев: первый раз нарисовать всё сразу, пока экран чёрный, — чтобы посреди ролика ничего не собиралось на ходу
    warm() { cord.visible = true; for (const m of [head, sign, fw, sn, sl, mi, sc]) m.visible = (m !== sc || !!tex) && (m !== sn || snow); },
    // камера: dist — расстояние до сферы при zoom 1, aim — на что смотрим, half — сколько видно от середины вверх при zoom 1
    camera(cam, d, dist, aim, half) {
      const z = dist / d.zoom;
      q.set(aim.x + d.shakeX, aim.y + d.shakeY + d.lift * half / d.zoom, 0);
      cam.position.set(q.x + Math.sin(d.yaw) * Math.cos(d.pitch) * z, q.y + Math.sin(d.pitch) * z, Math.cos(d.yaw) * Math.cos(d.pitch) * z);
      cam.lookAt(q); cam.updateMatrixWorld();
      front.position.copy(cam.position); front.quaternion.copy(cam.quaternion);
    },
    // r0 — радиус фото внутри сферы на экране (доля высоты кадра)
    step(d, t, tone, r0) {
      cord.visible = d.toy;
      for (const m of [head, sign]) m.material.uniforms.T.value = t;
      fw.material.uniforms.T.value = t; sn.material.uniforms.T.value = t; sn.material.uniforms.k.value = d.snow; sn.visible = snow && d.snow > 0.001;
      head.visible = d.title > 0 && d.titleOut < 0.999; sign.visible = d.sign > 0;
      head.material.uniforms.a.value = d.title; head.material.uniforms.o.value = d.titleOut; sign.material.uniforms.a.value = d.sign;
      const s = sl.material.uniforms; s.T.value = t; s.k.value = d.warp; s.ring.value = d.ring; s.star.value = d.star; s.sy.value = -d.lift * 0.5; s.flood.value = d.flood; s.tone.value.copy(tone);
      sl.visible = d.warp > 0.001 || d.ring > 0 || d.star > 0 || d.flood > 0.001;
      const m = mi.material.uniforms; m.T.value = t; m.p.value = d.mist; m.o.value = d.mistOut; mi.visible = d.mist > 0.001 && d.mistOut < 0.999;
      const c = sc.material.uniforms; c.g.value = d.show; c.r0.value = r0; c.T.value = t; sc.visible = !!tex && d.show > 0.001;
      if (media && media.kind === "video" && !vc && d.videoReady && !ready) { ready = true; media.el.pause(); media.el.currentTime = 0; }      // к расколу видео уже стоит на первом кадре
      if (media && media.kind === "video" && !vc && d.videoOn !== playing) {       // видео идёт с начала и до конца, один раз
        playing = d.videoOn; const v = media.el;
        if (playing) { v.loop = false; const at = Math.max(0, t - plan.media.open); if (at > 0 ? Math.abs(v.currentTime - at) > 0.12 : v.currentTime > 0.05) v.currentTime = Math.min(at, Math.max(0, v.duration - 0.05)); if (held) v.pause(); else { const p = v.play(); if (p && p.catch) p.catch(() => {}); } } else { ready = false; v.loop = true; const p = v.play(); if (p && p.catch) p.catch(() => {}); }
      }
    },
    // пауза и перемотка: видео человека идёт вместе с роликом
    hold(on) { held = on; if (!media || media.kind !== "video" || vc || !playing) return; if (on) media.el.pause(); else { const p = media.el.play(); if (p && p.catch) p.catch(() => {}); } },
    jump() { playing = null; ready = false; },
    // слабая видеокарта: холст меньше, а искры и снег — того же вида
    scale(k) { fw.material.uniforms.S.value = S0 * k; sn.material.uniforms.S.value.y = S1 * k; },
    dispose() {
      if (media && media.kind === "video" && !vc) { media.el.loop = true; const p = media.el.play(); if (p && p.catch) p.catch(() => {}); }
      for (const o of [head, sign, fw, sn, sl, mi, sc]) { o.geometry.dispose(); const m = o.material.uniforms.map; if (m && m.value) m.value.dispose(); o.material.dispose(); }
      cord.children.forEach((o) => { o.geometry.dispose(); o.material.dispose(); });
      front.removeFromParent(); world.removeFromParent();
    },
  };
}

// ---------- музыка ----------
// Музыкальная шкатулка и перезвон на вспышках: всё синтезируется, файлов нет. Возвращает остановку. quiet — под голосом.
const LOUD = 0.75, HUSH = 0.035;                     // музыка: обычная и под голосом
// own — своя музыка человека (music.js); без неё играет наша шкатулка
export function playMusic(ac, outs, P, own) {
  const L = P.len, tail = own ? 2.4 : 1.1;
  const bus = ac.createGain(), t0 = ac.currentTime + 0.05, src = [];
  bus.gain.value = LOUD;
  P.ducks.forEach(([a, b, lead = 1]) => { bus.gain.setValueAtTime(LOUD, t0 + a - lead); bus.gain.linearRampToValueAtTime(HUSH, t0 + a); bus.gain.setValueAtTime(HUSH, t0 + b); bus.gain.linearRampToValueAtTime(LOUD, t0 + b + 1.1); });
  bus.gain.setValueAtTime(LOUD, t0 + L - tail); bus.gain.linearRampToValueAtTime(0.0001, t0 + L);
  if (own) {
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = own.buffer; s.loop = true; s.connect(g); g.connect(bus); outs.forEach((o) => bus.connect(o));
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(own.gain, t0 + 0.8);
    s.start(t0); s.stop(t0 + L + 0.05);
    return () => { try { s.stop(); } catch (e) { /* уже */ } bus.disconnect(); };
  }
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
  // сверхсвет: шум, который поднимается к прилёту
  const nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain(), tc = t0 + RUSH - 0.55;
  n.buffer = nb; n.loop = true; bp.type = "bandpass"; bp.Q.value = 1.6; bp.frequency.setValueAtTime(500, tc); bp.frequency.exponentialRampToValueAtTime(5200, tc + 1.15);
  ng.gain.setValueAtTime(0.0001, tc); ng.gain.exponentialRampToValueAtTime(0.10, tc + 1.1); ng.gain.exponentialRampToValueAtTime(0.0001, tc + 1.9);
  n.connect(bp); bp.connect(ng); ng.connect(bus); n.start(tc); n.stop(tc + 2); src.push(n);
  [[76, 1.05], [83, 1.55], [81, 2.1], [88, 2.6]].forEach(([m, at]) => bell(m, at, 0.07, 1.8));                                              // залпы и имя
  [64, 71, 76, 80, 83, 88].forEach((m, i) => bell(m, HIT + i * 0.045, 0.13 - i * 0.012, 3.2));                                // вспышка
  // мелодия по аккордам E — C♯m — A — B, по пентатонике: не спорит со словами
  const chords = [[64, 71, 76, 80], [61, 68, 73, 76], [57, 64, 73, 76], [59, 66, 71, 78]], order = [0, 2, 1, 3, 2, 3], tops = [88, 85, 83, 80, 83, 85, 83, 90], beat = 0.36;
  for (let k = 0, at = HIT + 0.9; at < P.fly - 0.3; k++, at += beat) {
    const c = chords[Math.floor(k / 6) % 4];
    bell(c[order[k % 6]] + 12 * (k % 6 > 2 ? 1 : 0), at, 0.050, 1.5);
    if (k % 6 === 0) bell(tops[Math.floor(k / 6) % 8], at, 0.060, 2.2);
  }
  [76, 80, 83, 88, 92].forEach((m, i) => bell(m, P.sign + 0.1 + i * 0.09, 0.10 - i * 0.01, 2.4));                              // финал
  return () => { src.forEach((o) => { try { o.stop(); } catch (e) { /* уже */ } }); bus.disconnect(); wet.disconnect(); };
}
