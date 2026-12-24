// Движения фигурок внутри сферы: колокол качается и звенит, ракета взлетает и возвращается, кот просыпается и жмурится.
// Играют в ролике, когда камера у фигурки, и в окне, когда она повернулась к зрителю. Только если нет записанного голоса.
//   n — номер в шейдере, dur — сколько длится (с), src — слои рисунка столбиком 768×2304 (tools/build-figures.cjs);
//   у кота слоёв нет: рисунок цельный, глаза закрываются и открываются поверх него.
export const ACTS = {
  bell: { n: 1, dur: 3.8, src: "assets/figures/act/bell.webp" },
  rocket: { n: 2, dur: 3.8, src: "assets/figures/act/rocket.webp" },
  cat: { n: 3, dur: 4.4 },
};
const SWING = 1.05;                                   // качаний колокола в секунду; удар — на каждом краю

// act(p, t) — свет фигурки в точке p (доли рисунка, y вниз); t < 0 — покой, рисунок как есть
export const ACT_GLSL = `
  uniform sampler2D uLay; uniform float uAct, uT;
  float ss(float a, float b, float x) { return smoothstep(a, b, x); }
  vec2 rot(vec2 p, vec2 c, float a) { p -= c; float s = sin(a), k = cos(a); return c + vec2(k * p.x + s * p.y, -s * p.x + k * p.y); }
  vec3 lay(float i, vec2 p) { vec2 q = clamp(p, 0.004, 0.996); vec2 o = step(abs(p - 0.5), vec2(0.496)); return texture2D(uLay, vec2(q.x, 1.0 - (q.y + i) / 3.0)).rgb * o.x * o.y; }
  vec3 pic(vec2 p) { return texture2D(uMap, vec2(p.x, 1.0 - p.y)).rgb; }
  vec3 ink(float d) { return vec3(1.0, 0.87, 0.62) * ss(0.0062, 0.0022, d) + vec3(0.75, 0.24, 0.03) * exp(-d * 110.0) * 0.38; }      // линия как в рисунке

  float sway(float t) { return t < 0.0 ? 0.0 : 0.36 * exp(-t * 0.42) * sin(6.2832 * ${SWING} * t) * ss(0.0, 0.18, t) * ss(3.8, 2.9, t); }
  vec3 bell(vec2 p, float t) {
    vec2 c = vec2(0.5, 0.256); float a = sway(t), a2 = sway(t - 0.12) * 1.22, on = ss(0.0, 0.2, t) * ss(3.8, 3.3, t);
    vec3 col = lay(0.0, rot(p, c, a)) + lay(1.0, rot(p, c, a * 0.22));
    vec2 q = rot(p, c, a2); col += lay(2.0, q) * step(abs(q.x - 0.5), 0.12);
    // чёрточки по бокам вспыхивают на ударах, от колокола расходится звон
    float k = floor(t * ${(2 * SWING).toFixed(3)} - 0.5), since = t - (k + 0.5) / ${(2 * SWING).toFixed(3)}, hit = k < 0.0 || t < 0.0 ? 0.0 : exp(-since * 4.0) * exp(-t * 0.35), side = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
    vec2 m = p - vec2((p.x < 0.5 ? -1.0 : 1.0) * 0.035 * on, 0.0);
    col += lay(2.0, m) * step(0.12, abs(m.x - 0.5)) * mix(1.0, 0.25 + 2.6 * hit, on);
    vec2 w = p - vec2(0.5 - 0.10 * side, 0.66);
    for (int i = 0; i < 3; i++) { float I = float(i), R = 0.20 + 0.42 * since - 0.075 * I, d = abs(length(w) - R); col += k < 0.0 ? vec3(0.0) : vec3(1.0, 0.62, 0.24) * exp(-d * d * 26000.0) * hit * (0.75 - 0.2 * I) * step(0.17, R) * ss(3.8, 3.2, t) * ss(0.5, 0.36, length(p - 0.5)); }
    return col;
  }

  vec3 rocket(vec2 p, float t) {
    float go = clamp((t - 0.85) / 0.95, 0.0, 1.0), back = clamp((t - 2.25) / 1.25, 0.0, 1.0);
    float up = t < 2.05 ? 1.3 * pow(go, 2.3) : -1.2 * pow(1.0 - back, 3.0) + 0.018 * sin(back * 9.4) * (1.0 - back);
    float push = t < 0.0 ? 0.0 : t < 2.05 ? ss(0.0, 0.8, t) : 0.75 * (1.0 - ss(0.5, 1.0, back)), sh = push * (1.0 - go) * 0.0045;
    vec2 q = p + vec2(sh * sin(t * 71.0), up + sh * cos(t * 53.0)); float edge = ss(0.0, 0.07, p.y) * ss(1.0, 0.93, p.y);
    float still = t < 0.0 ? 1.0 : 0.0, fl = 1.0 + push * (0.55 + 0.16 * sin(t * 47.0) + 0.10 * sin(t * 83.0));
    vec2 f = q; f.y = q.y > 0.695 ? 0.695 + (q.y - 0.695) / fl : q.y;
    vec3 col = (lay(0.0, q) + lay(1.0, f) * (1.0 + push * 1.5)) * mix(edge, 1.0, still);
    // след: столб искр под соплом
    float dy = q.y - 0.74, x = abs(p.x - 0.5), wd = 0.022 + 0.05 * max(dy, 0.0);
    float sparks = 0.0; for (int i = 0; i < 2; i++) { float I = float(i); vec2 g = vec2(p.x * (38.0 + 14.0 * I) + 3.0 * I, p.y * (15.0 + 6.0 * I) - t * (16.0 + 9.0 * I)), id = floor(g); float h = fract(sin(dot(id, vec2(127.1, 311.7 + I))) * 43758.5); sparks += step(0.55, h) * ss(0.42, 0.05, length((fract(g) - 0.5) * vec2(1.0, 0.8))); }
    col += vec3(1.0, 0.46, 0.12) * exp(-x * x / (wd * wd)) * ss(0.0, 0.10, dy) * exp(-max(dy, 0.0) * 2.6) * push * (0.42 + 1.5 * sparks) * edge;
    // звёзды гаснут, навстречу летят тонкие штрихи, у посадки звёзды возвращаются на места
    float fly = t < 0.0 ? 0.0 : ss(0.75, 1.3, t) * ss(3.3, 2.6, t); col += lay(2.0, p) * (1.0 - fly);
    for (int i = 0; i < 18; i++) {
      float I = float(i), h1 = fract(sin(I * 12.99) * 43758.5), h2 = fract(sin(I * 78.23) * 12543.7), x0 = 0.06 + 0.88 * (I + 0.8 * h1) / 18.0, y0 = fract(h2 + t * (0.9 + 0.9 * h1)) * 1.4 - 0.2, len = 0.05 + 0.10 * h2;
      float yy = (y0 - p.y) / len; col += vec3(1.0, 0.86, 0.62) * fly * (0.35 + 0.65 * h1) * exp(-pow((p.x - x0) / 0.0024, 2.0)) * step(0.0, yy) * exp(-yy * 1.8) * ss(0.5, 0.40, length(p - 0.5));
    }
    return col;
  }

  float heart(vec2 p, float s) { p /= s; p.y = -p.y; p.x = abs(p.x); p.y += 0.25; float d = p.y + p.x > 1.0 ? length(p - vec2(0.25, 0.75)) - 0.3536 : min(length(p - vec2(0.0, 1.0)), length(p - 0.5 * max(p.x + p.y, 0.0))) * sign(p.x - p.y); return abs(d) * s; }
  vec3 cat(vec2 p, float t) {
    float on = t < 0.0 ? 0.0 : 1.0, open = ss(0.30, 0.62, t) * (1.0 - ss(2.45, 2.62, t)) * (1.0 - 0.96 * exp(-pow((t - 1.85) / 0.075, 2.0))), joy = ss(2.55, 2.72, t) * (1.0 - ss(4.0, 4.25, t)), old = 1.0 - ss(0.24, 0.36, t) * (1.0 - ss(4.05, 4.3, t));
    // ушки вздрагивают, кончик хвоста качается, на мурчании всё чуть дрожит
    vec2 q = p; float e1 = exp(-pow((t - 0.95) / 0.13, 2.0)) * sin(t * 38.0) + joy * 0.25, e2 = exp(-pow((t - 1.5) / 0.13, 2.0)) * sin(t * 38.0) + joy * 0.25;
    vec2 a = p - vec2(0.158, 0.263), b = p - vec2(0.59, 0.263), c = p - vec2(0.165, 0.725);
    q.x += on * (0.024 * e1 * exp(-dot(a, a) * 260.0) - 0.024 * e2 * exp(-dot(b, b) * 260.0));
    q.y += on * (0.022 * sin(t * 5.2) * ss(0.0, 0.5, t) * ss(4.4, 3.9, t) * exp(-dot(c, c) * 210.0)); q.x += joy * 0.0013 * sin(t * 88.0);
    vec3 col = pic(q);
    // старые глаза убираем, рисуем живые
    float inL = ss(0.200, 0.208, q.x) * ss(0.350, 0.342, q.x), rx = q.x + max(q.y - 0.505, 0.0) * 0.55, inR = ss(0.402, 0.410, q.x) * ss(0.541, 0.535, rx), box = max(inL, inR) * ss(0.503, 0.509, q.y) * ss(0.582, 0.574, q.y);
    col *= 1.0 - box * (1.0 - old);
    float s = q.x < 0.375 ? -1.0 : 1.0; vec2 g = q - vec2(0.3745 + s * 0.0985, 0.543); g.y += g.x * s * 0.16; float w = 0.056, u = clamp(1.0 - g.x * g.x / (w * w), 0.0, 1.0), h = 0.050 * open * pow(u, 0.62), out_ = max(abs(g.x) - w, 0.0) * 1.5;
    float look = -0.017 * ss(0.68, 0.80, t) + 0.034 * ss(1.20, 1.36, t) - 0.017 * ss(1.78, 1.90, t); vec2 pu = g - vec2(look, 0.0);
    float inside = ss(-0.001, 0.003, h - abs(g.y)), ball = length(pu * vec2(1.12, 1.0));
    // радужка тёплая, зрачок большой и тёмный, в нём блик — взгляд живой, а не хищный
    vec3 eye = vec3(0.95, 0.52, 0.16) * 0.55 * ss(0.041, 0.036, ball) * ss(0.018, 0.026, ball) + vec3(1.0, 0.95, 0.84) * (ss(0.0095, 0.0065, length(pu - vec2(0.010, -0.012))) + 0.7 * ss(0.0050, 0.0030, length(pu - vec2(-0.009, 0.010))));
    col += (1.0 - old) * step(0.02, open) * (ink(abs(abs(g.y) - h) + out_) + inside * eye);
    col += (1.0 - old) * joy * ink(abs(g.y + 0.026 * u - 0.012) + out_);
    for (int i = 0; i < 2; i++) { float I = float(i), k = (t - 2.7 - 0.5 * I) / 1.35; if (k > 0.0 && k < 1.0) col += ink(heart(p - vec2(0.44 + 0.10 * I + 0.012 * sin(k * 9.0), 0.31 - 0.15 * k), 0.030 + 0.016 * k)) * ss(0.0, 0.15, k) * ss(1.0, 0.6, k) * 1.3; }
    return col;
  }
  vec3 act(vec2 p, float t) { return uAct < 1.5 ? bell(p, t) : uAct < 2.5 ? rocket(p, t) : cat(p, t); }
`;

// Звук движения; at — через сколько секунд. Всё синтезируется. Возвращает остановку.
export function playAct(ac, outs, id, at = 0) {
  const t0 = ac.currentTime + at, bus = ac.createGain(), src = [];
  outs.forEach((o) => bus.connect(o));
  const tone = (f, t, vol, len, type = "sine", to) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0 + t); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + t + len);
    g.gain.setValueAtTime(0.0001, t0 + t); g.gain.exponentialRampToValueAtTime(vol, t0 + t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + len);
    o.connect(g); g.connect(bus); o.start(t0 + t); o.stop(t0 + t + len + 0.05); src.push(o);
  };
  const hiss = (type, q, pts, vols) => {              // шум: pts — [время, частота фильтра], vols — [время, громкость]
    const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0), n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    n.buffer = b; n.loop = true; f.type = type; f.Q.value = q;
    pts.forEach(([t, v], i) => (i ? f.frequency.exponentialRampToValueAtTime(v, t0 + t) : f.frequency.setValueAtTime(v, t0 + t)));
    vols.forEach(([t, v], i) => (i ? g.gain.linearRampToValueAtTime(v, t0 + t) : g.gain.setValueAtTime(v, t0 + t)));
    n.connect(f); f.connect(g); g.connect(bus); n.start(t0 + vols[0][0]); n.stop(t0 + vols[vols.length - 1][0] + 0.05); src.push(n);
    return g;
  };
  if (id === "bell") {
    for (let k = 0; k < 7; k++) {
      const t = (k + 0.5) / (2 * SWING), v = 0.20 * Math.exp(-t * 0.5), f = k % 2 ? 784 : 880;      // два края — две чуть разные ноты
      [[0.5, 0.35, 2.2], [1, 1, 1.8], [1.19, 0.45, 1.4], [1.56, 0.3, 1.1], [2, 0.5, 0.9], [2.74, 0.25, 0.6], [4.1, 0.12, 0.3]].forEach(([m, a, l]) => tone(f * m, t, v * a, l));
    }
  } else if (id === "rocket") {
    hiss("lowpass", 0.8, [[0, 180], [0.8, 500], [1.7, 2600], [2.1, 900]], [[0, 0], [0.5, 0.30], [1.4, 0.55], [2.1, 0]]);
    hiss("lowpass", 0.8, [[2.2, 1800], [3.4, 220]], [[2.2, 0], [2.5, 0.32], [3.5, 0]]);
    [1319, 1568, 2093].forEach((f, i) => tone(f, 3.35 + i * 0.08, 0.05, 0.9));
  } else if (id === "cat") {
    tone(520, 0.42, 0.05, 0.22, "triangle", 880);      // «мр?» — проснулся
    tone(620, 1.02, 0.03, 0.18, "triangle", 760);
    const g = hiss("lowpass", 1.2, [[2.5, 260], [3.3, 340], [4.2, 240]], [[2.5, 0], [2.8, 0.55], [3.9, 0.5], [4.3, 0]]), lfo = ac.createOscillator(), dep = ac.createGain(), am = ac.createGain();
    lfo.type = "sawtooth"; lfo.frequency.value = 25; dep.gain.value = 0.5; am.gain.value = 0.5;                    // мурчание: 25 толчков в секунду
    g.disconnect(); g.connect(am); lfo.connect(dep); dep.connect(am.gain); am.connect(bus); lfo.start(t0 + 2.4); lfo.stop(t0 + 4.4); src.push(lfo);
  }
  return () => { src.forEach((s) => { try { s.stop(); } catch (e) { /* уже */ } }); bus.disconnect(); };
}
