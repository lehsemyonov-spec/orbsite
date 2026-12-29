// Движения фигурок внутри сферы: колокол качается, ракета взлетает и возвращается, кот просыпается и жмурится, баран бодает
// стекло, в домике зажигается свет, снегирь поёт и вспархивает, снеговик подпрыгивает и машет, у оленя загораются рога, мишка просыпается и подмигивает.
// Играют в ролике, когда камера у фигурки, и в окне, когда она повернулась к зрителю. Только если нет записанного голоса.
//   n — номер в шейдере, dur — сколько длится (с), src — слои рисунка столбиком 768×2304 (tools/build-figures.cjs,
//   у снегиря — tools/build-bird-layers.py); без src рисунок цельный, движется он сам или то, что нарисовано поверх.
export const ACTS = {
  bell: { n: 1, dur: 3.8, src: "assets/figures/act/bell.webp" },
  rocket: { n: 2, dur: 3.8, src: "assets/figures/act/rocket.webp" },
  cat: { n: 3, dur: 4.4 },
  ram: { n: 4, dur: 4.0 },
  house: { n: 5, dur: 4.6 },
  bird: { n: 6, dur: 4.0, src: "assets/figures/act/bird-whole.webp" },
  snowman: { n: 7, dur: 4.0, src: "assets/figures/act/snowman.webp" },
  deer: { n: 8, dur: 4.6, src: "assets/figures/act/deer.webp" },
  bear: { n: 9, dur: 4.0, src: "assets/figures/act/bear.webp" },
};
const SWING = 1.05;                                   // качаний колокола в секунду; удар — на каждом краю

// ACT — номер фигурки, собирается только её код (makeFigure в crystal.js).
// act(p, t) — свет фигурки в точке p (доли рисунка, y вниз); t < 0 — покой, рисунок как есть
export const ACT_GLSL = `
  uniform sampler2D uLay; uniform float uT;
  float ss(float a, float b, float x) { float k = clamp((x - a) / (b - a), 0.0, 1.0); return k * k * (3.0 - 2.0 * k); }      // a > b — убывает (у smoothstep это не определено)
  vec2 ss2(vec2 a, vec2 b, vec2 x) { return vec2(ss(a.x, b.x, x.x), ss(a.y, b.y, x.y)); }
  vec2 rot(vec2 p, vec2 c, float a) { p -= c; float s = sin(a), k = cos(a); return c + vec2(k * p.x + s * p.y, -s * p.x + k * p.y); }
  vec3 lay(float i, vec2 p) { vec2 q = clamp(p, 0.004, 0.996); vec2 o = step(abs(p - 0.5), vec2(0.496)); return texture2D(uLay, vec2(q.x, 1.0 - (q.y + i) / 3.0)).rgb * o.x * o.y; }
  vec3 pic(vec2 p) { return texture2D(uMap, vec2(p.x, 1.0 - p.y)).rgb; }
  vec3 ink(float d) { return vec3(1.0, 0.87, 0.62) * ss(0.0062, 0.0022, d) + vec3(0.75, 0.24, 0.03) * exp(-d * 110.0) * 0.38; }      // линия как в рисунке

  float heart(vec2 p, float s) { p /= s; p.y = -p.y; p.x = abs(p.x); p.y += 0.25; float d = p.y + p.x > 1.0 ? length(p - vec2(0.25, 0.75)) - 0.3536 : min(length(p - vec2(0.0, 1.0)), length(p - 0.5 * max(p.x + p.y, 0.0))) * sign(p.x - p.y); return abs(d) * s; }
  float bump(float t, float c, float w) { t = (t - c) / w; return exp(-t * t); }
  float jump(float t, float a, float d) { float u = clamp((t - a) / d, 0.0, 1.0); return 4.0 * u * (1.0 - u); }
  vec3 bulb(vec2 p, vec2 c, vec3 col, float k) { float d = length(p - c); return (col * (exp(-d * d * 9000.0) * 1.6 + exp(-d * 60.0) * 0.5) + vec3(1.0, 0.95, 0.85) * ss(0.0075, 0.004, d)) * k; }
  vec3 candy(float i) { i = mod(i, 5.0); return i < 0.5 ? vec3(1.0, 0.16, 0.12) : i < 1.5 ? vec3(0.25, 1.0, 0.35) : i < 2.5 ? vec3(1.0, 0.68, 0.18) : i < 3.5 ? vec3(0.25, 0.60, 1.0) : vec3(1.0, 0.35, 0.80); }
  // открытый глаз: радужка, большой тёмный зрачок, блик (g — от середины глаза, h — раскрытие в этой точке)
  vec3 eye(vec2 g, float h, vec2 look) { vec2 pu = g - look; float ball = length(pu * vec2(1.12, 1.0)); return ss(-0.001, 0.003, h - abs(g.y)) * (vec3(0.95, 0.52, 0.16) * 0.55 * ss(0.041, 0.036, ball) * ss(0.018, 0.026, ball) + vec3(1.0, 0.95, 0.84) * (ss(0.0095, 0.0065, length(pu - vec2(0.010, -0.012))) + 0.7 * ss(0.0050, 0.0030, length(pu - vec2(-0.009, 0.010))))); }

#if ACT == 1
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
  vec3 act(vec2 p, float t) { return bell(p, t); }
#endif

#if ACT == 2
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
  vec3 act(vec2 p, float t) { return rocket(p, t); }
#endif

#if ACT == 3
  vec3 cat(vec2 p, float t) {
    float on = t < 0.0 ? 0.0 : 1.0, open = ss(0.30, 0.62, t) * (1.0 - ss(2.45, 2.62, t)) * (1.0 - 0.96 * exp(-pow((t - 1.85) / 0.075, 2.0))), joy = ss(2.55, 2.72, t) * (1.0 - ss(4.0, 4.25, t)), old = 1.0 - ss(0.24, 0.36, t) * (1.0 - ss(4.05, 4.3, t));
    // ушки вздрагивают, кончик хвоста качается, на мурчании всё чуть дрожит
    vec2 q = p; float e1 = exp(-pow((t - 0.95) / 0.13, 2.0)) * sin(t * 38.0) + joy * 0.25, e2 = exp(-pow((t - 1.5) / 0.13, 2.0)) * sin(t * 38.0) + joy * 0.25;
    vec2 a = p - vec2(0.158, 0.263), b = p - vec2(0.59, 0.263), c = p - vec2(0.165, 0.725);
    q.x += on * (0.024 * e1 * exp(-dot(a, a) * 260.0) - 0.024 * e2 * exp(-dot(b, b) * 260.0));
    if (p.y > 0.699) q.y = max(p.y - on * 0.026 * (0.5 - 0.5 * cos(t * 5.2)) * ss(4.4, 3.9, t) * exp(-c.x * c.x * 380.0 - c.y * c.y * 210.0), 0.699);      // только вниз и ниже щеки: она лежит вплотную
    q.x += joy * 0.0013 * sin(t * 88.0);
    vec3 col = pic(q);
    // старые глаза убираем, рисуем живые
    float inL = ss(0.200, 0.208, q.x - max(q.y - 0.505, 0.0) * 0.55) * ss(0.350, 0.342, q.x), rx = q.x + max(q.y - 0.505, 0.0) * 0.55, inR = ss(0.402, 0.410, q.x) * ss(0.541, 0.535, rx), box = max(inL, inR) * ss(0.503, 0.509, q.y) * ss(0.582, 0.574, q.y);
    col *= 1.0 - box * (1.0 - old);
    float s = q.x < 0.375 ? -1.0 : 1.0; vec2 g = q - vec2(0.3745 + s * 0.0985, 0.543); g.y += g.x * s * 0.16; float w = 0.056, u = clamp(1.0 - g.x * g.x / (w * w), 0.0, 1.0), h = 0.050 * open * pow(u, 0.62), out_ = max(abs(g.x) - w, 0.0) * 1.5;
    float look = -0.017 * ss(0.68, 0.80, t) + 0.034 * ss(1.20, 1.36, t) - 0.017 * ss(1.78, 1.90, t);
    col += (1.0 - old) * step(0.02, open) * (ink(abs(abs(g.y) - h) + out_) + eye(g, h, vec2(look, 0.0)));
    col += (1.0 - old) * joy * ink(abs(g.y + 0.026 * u - 0.012) + out_);
    for (int i = 0; i < 2; i++) { float I = float(i), k = (t - 2.7 - 0.5 * I) / 1.35; if (k > 0.0 && k < 1.0) col += ink(heart(p - vec2(0.44 + 0.10 * I + 0.012 * sin(k * 9.0), 0.31 - 0.15 * k), 0.030 + 0.016 * k)) * ss(0.0, 0.15, k) * ss(1.0, 0.6, k) * ss(4.4, 4.05, t) * 1.3; }
    return col;
  }
  vec3 act(vec2 p, float t) { return cat(p, t); }
#endif

#if ACT == 4
  // опускает голову, отходит и дважды бьёт лбом в стекло: трещинки, кольцо, искры; потом фыркает
  vec3 ram(vec2 p, float t) {
    const float A = 1.05, B = 2.15; float h1 = t - A, h2 = t - B, since = h2 > 0.0 ? h2 : h1, hit = since > 0.0 ? exp(-since * 5.5) : 0.0, env = t < 0.0 ? 0.0 : 1.0;
    float back = ss(0.15, 0.80, t) * (1.0 - ss(0.88, 1.05, t)) + ss(1.40, 1.92, t) * (1.0 - ss(1.99, 2.15, t)), thrust = ss(0.88, 1.05, t) * (1.0 - ss(1.08, 1.5, t)) + ss(1.99, 2.15, t) * (1.0 - ss(2.18, 2.7, t));
    float size = 1.0 + env * (-0.13 * back + 0.09 * thrust), bow = env * (0.55 * back + 0.75 * thrust), sway = env * 0.05 * sin((t - 2.75) * 9.0) * ss(2.75, 2.9, t) * ss(3.65, 3.3, t);
    vec2 c = vec2(0.5, 0.40), q = rot(p + hit * 0.010 * vec2(sin(t * 97.0), cos(t * 83.0)) * env, c, sway) - c; q *= (1.0 + bow * q.y) / size; q.y *= 1.0 + 0.22 * bow; q += c; q.y -= env * 0.02 * back;
    vec3 col = abs(q.x - 0.5) < 0.497 && abs(q.y - 0.5) < 0.497 ? pic(q) * (1.0 + 1.1 * hit) : vec3(0.0);
    if (since > 0.0 && t > A) {
      vec2 g = p - vec2(0.5, 0.315); float d = length(g), an = atan(g.y, g.x), n = 13.0, id = floor((an + 3.1416) / 6.2832 * n), hh = fract(sin(id * 12.99 + (h2 > 0.0 ? 4.0 : 0.0)) * 43758.5), live = exp(-since * 1.5) * ss(4.0, 3.5, t);
      float mid = ((id + 0.3 + 0.4 * hh) / n) * 6.2832 - 3.1416 + 0.10 * (abs(fract(d * 9.0 + hh) - 0.5) * 2.0 - 0.5), away = abs(sin(an - mid)) * d, len = (0.16 + 0.26 * hh) * ss(0.0, 0.07, since);
      col += vec3(0.85, 0.95, 1.0) * exp(-away * away * 260000.0) * ss(len, len * 0.6, d) * ss(0.02, 0.05, d) * live * 1.1;
      float R = since * 0.75; col += vec3(1.0, 0.75, 0.45) * exp(-pow((d - R) / 0.012, 2.0)) * exp(-since * 4.5) * ss(0.40, 0.26, d) * 0.9 + vec3(1.0, 0.85, 0.6) * exp(-d * d * 60.0) * hit * 0.7;
      for (int i = 0; i < 12; i++) { float I = float(i), a = I * 2.39996 + (h2 > 0.0 ? 1.0 : 0.0), v = 0.22 + 0.30 * fract(I * 0.618); vec2 s = vec2(cos(a), sin(a)) * v * (1.0 - exp(-since * 4.0)) * 1.3 + vec2(0.0, 0.22 * since * since); col += vec3(1.0, 0.78, 0.40) * exp(-dot(g - s, g - s) * 26000.0) * exp(-since * 2.4) * 1.5; }
    }
    for (int i = 0; i < 2; i++) { float s = i == 0 ? -1.0 : 1.0, k = clamp((t - 2.95) / 0.95, 0.0, 1.0); vec2 g = p - vec2(0.5 + s * (0.045 + 0.13 * k), 0.725 + 0.05 * k - 0.05 * k * k); col += vec3(0.95, 0.88, 0.80) * exp(-dot(g, g) / (0.0005 + 0.0045 * k)) * step(0.001, k) * (1.0 - k) * 0.36; }      // пар из ноздрей
    return col;
  }
  vec3 act(vec2 p, float t) { return ram(p, t); }
#endif

#if ACT == 5
  float box(vec2 p, vec2 a, vec2 b) { vec2 s = ss2(a - 0.002, a + 0.002, p) * ss2(b + 0.002, b - 0.002, p); return s.x * s.y; }
  // свет в окне мигнул и загорелся, гирлянда по краю крыши, приоткрылась дверь, из трубы вместо дыма — сердечки
  vec3 house(vec2 p, float t) {
    float off = ss(4.6, 4.1, t) * step(0.0, t), w = off * (ss(0.25, 0.32, t) * (1.0 - ss(0.36, 0.40, t)) + ss(0.52, 0.62, t)) * (0.92 + 0.08 * sin(t * 13.0)), door = off * ss(1.75, 2.25, t);
    // дым колышется тем сильнее, чем он выше
    vec2 q = p; float up = ss(0.36, 0.14, p.y) * step(0.58, p.x) * step(p.y, 0.355); q.x += off * up * 0.016 * sin(p.y * 17.0 + t * 4.2); q.y += off * up * 0.008 * sin(t * 3.1);
    vec3 col = pic(q);
    float win = box(p, vec2(0.338, 0.675), vec2(0.441, 0.777)); vec2 wc = p - vec2(0.39, 0.726);
    col += vec3(1.0, 0.55, 0.16) * win * w * (0.55 + 0.35 * exp(-dot(wc, wc) * 300.0)) + vec3(1.0, 0.48, 0.12) * exp(-dot(wc, wc) * 85.0) * w * 0.24;
    float gable = box(p, vec2(0.30, 0.47), vec2(0.64, 0.605)) * ss(0.0, 0.01, p.y - 0.475 - abs(p.x - 0.468) * 0.78); col += vec3(1.0, 0.50, 0.14) * gable * w * 0.16;
    // дверь: светлая щель растёт, на снег ложится полоса света
    float x1 = 0.512 + 0.088 * door; col += vec3(1.0, 0.62, 0.24) * box(p, vec2(0.512, 0.716), vec2(x1, 0.852)) * door * 0.75;
    vec2 f = p - vec2(0.556, 0.856); float fan = ss(0.0, 0.004, f.y) * ss(0.050 + 0.55 * f.y, 0.030 + 0.4 * f.y, abs(f.x + 0.25 * f.y)) * exp(-f.y * 20.0) * ss(0.142, 0.06, f.y); col += vec3(1.0, 0.55, 0.20) * fan * door * 0.55;
    vec2 e[10]; e[0] = vec2(0.245, 0.632); e[1] = vec2(0.292, 0.582); e[2] = vec2(0.345, 0.556); e[3] = vec2(0.385, 0.512); e[4] = vec2(0.430, 0.478); e[5] = vec2(0.500, 0.478); e[6] = vec2(0.560, 0.518); e[7] = vec2(0.612, 0.572); e[8] = vec2(0.668, 0.600); e[9] = vec2(0.740, 0.636);
    for (int i = 0; i < 10; i++) { float I = float(i); col += bulb(p, e[i], candy(I), off * ss(0.95 + I * 0.09, 1.10 + I * 0.09, t) * (0.55 + 0.45 * sin(t * 5.0 + I * 2.1))); }
    for (int i = 0; i < 3; i++) { float I = float(i), k = (t - 1.6 - 0.65 * I) / 1.6; if (k > 0.0 && k < 1.0) col += ink(heart(p - vec2(0.645 + 0.055 * sin(k * 5.0 + I * 2.0) + 0.05 * k, 0.33 - 0.27 * k), 0.026 + 0.026 * k)) * ss(0.0, 0.15, k) * ss(1.0, 0.6, k) * 1.3; }
    return col;
  }
  vec3 act(vec2 p, float t) { return house(p, t); }
#endif

#if ACT == 6
  float note(vec2 p, float s) { p /= s; vec2 e = rot(p, vec2(0.0), 0.35) * vec2(0.78, 1.15); float d = max(length(e) - 0.26, 0.0); d = min(d, max(abs(p.x - 0.26) - 0.03, max(p.y - 0.02, -p.y - 1.02))); vec2 f = p - vec2(0.29, -1.0); d = min(d, max(abs(f.y - f.x * 0.75) - 0.07, max(-f.x, f.x - 0.36))); return max(d, 0.0) * s; }
  // крыло закрывает собой тело: 1 внутри его контура (точки — из tools/build-bird-layers.py)
  float wing(vec2 p) {
    vec2 w[16]; w[0] = vec2(0.554, 0.296); w[1] = vec2(0.574, 0.255); w[2] = vec2(0.603, 0.235); w[3] = vec2(0.668, 0.250); w[4] = vec2(0.677, 0.254); w[5] = vec2(0.725, 0.296); w[6] = vec2(0.744, 0.319); w[7] = vec2(0.770, 0.361); w[8] = vec2(0.790, 0.428); w[9] = vec2(0.805, 0.486); w[10] = vec2(0.799, 0.496); w[11] = vec2(0.764, 0.504); w[12] = vec2(0.722, 0.503); w[13] = vec2(0.622, 0.450); w[14] = vec2(0.582, 0.394); w[15] = vec2(0.564, 0.362);
    float d = 1.0, s = 1.0; vec2 b = w[15];
    for (int i = 0; i < 16; i++) { vec2 a = w[i], e = b - a, v = p - a, o = v - e * clamp(dot(v, e) / dot(e, e), 0.0, 1.0); d = min(d, dot(o, o)); bool x = p.y >= a.y, y = p.y < b.y, z = e.x * v.y > e.y * v.x; if ((x && y && z) || (!x && !y && !z)) s = -s; b = a; }
    return ss(0.006, 0.001, s * sqrt(d));
  }
  // поёт (клюв, ноты), подпрыгивает и дважды взмахивает крыльями, ветка качается, поёт ещё
  vec3 bird(vec2 p, float t) {
    float on = t < 0.0 ? 0.0 : 1.0, sing = max(max(bump(t, 0.40, 0.11), bump(t, 0.80, 0.11)), max(bump(t, 1.20, 0.11), max(bump(t, 3.05, 0.11), bump(t, 3.42, 0.11)))), fly = jump(t, 1.72, 0.78);
    float lean = on * (-0.075 * sing + 0.05 * sin(t * 3.0) * ss(0.0, 0.3, t) * ss(4.0, 3.6, t) - 0.10 * fly), flap = on * ss(1.62, 1.78, t) * ss(2.62, 2.42, t) * (0.62 + 0.62 * sin((t - 1.70) * 25.0));
    // ветка пружинит вместе с лапками; пока снегирь сидит, лапки стоят на месте, наклоняется только тело
    float give = on * (0.016 * bump(t, 1.68, 0.10) * ss(1.76, 1.70, t) + 0.020 * exp(-max(t - 2.50, 0.0) * 3.2) * sin((t - 2.50) * 15.0) * step(2.50, t)), hold = ss(0.572, 0.612, p.y) * ss(0.665, 0.62, p.x) * (1.0 - ss(0.0, 0.15, fly));
    vec2 q = rot(p + vec2(0.0, 0.055 * fly * on - give), vec2(0.49, 0.62), lean * (1.0 - hold)), b = q;
    // клюв раскрывается: нижняя половинка уходит вниз, верхняя чуть вверх
    float beak = ss(0.322, 0.330, q.x) * ss(0.430, 0.424, q.x) * ss(0.150, 0.158, q.y) * ss(0.262, 0.256, q.y), far = ss(0.425, 0.335, q.x), gap = 0.024 * sing * on * far * beak; b.y += q.y > 0.209 ? -min(gap, q.y - 0.209) : 0.6 * min(gap, 0.209 - q.y);
    vec2 w = rot(q, vec2(0.612, 0.247), -flap); w.x = 0.612 + (w.x - 0.612) * (1.0 + 0.10 * flap);
    vec3 col = lay(0.0, b) * (1.0 - wing(w)) + lay(1.0, w);
    // ветка целая; там, где её обхватили пальцы, её не видно. Ягоды качаются
    vec2 r = p; r.y -= give * ss(0.20, 0.40, p.x) + 0.010 * fly * on * ss(0.20, 0.5, p.x);
    float toes = max(ss(0.3945, 0.3985, q.x) * ss(0.4315, 0.4275, q.x) * ss(0.612, 0.618, q.y) * ss(0.656, 0.650, q.y), ss(0.5285, 0.5325, q.x) * ss(0.5650, 0.5610, q.x) * ss(0.634, 0.640, q.y) * ss(0.680, 0.674, q.y));
    float hang = ss(0.63, 0.72, p.y) * ss(0.42, 0.40, p.x); r.x += on * hang * (0.010 * sin(t * 4.0) * ss(0.0, 0.5, t) * ss(4.0, 3.5, t) + 0.030 * exp(-max(t - 1.7, 0.0) * 1.6) * sin((t - 1.7) * 9.0) * step(1.7, t)); col += lay(2.0, r) * (1.0 - toes);
    for (int i = 0; i < 5; i++) { float I = float(i), st = i < 3 ? 0.40 + 0.40 * I : 3.05 + 0.37 * (I - 3.0), z = (t - st) / 1.25; if (z > 0.0 && z < 1.0) col += ink(note(p - vec2(0.30 - 0.17 * z + 0.02 * sin(z * 9.0 + I) - 0.03 * mod(I, 2.0), 0.215 - 0.13 * z + 0.05 * mod(I, 2.0) * z), 0.040 + 0.018 * z)) * ss(0.0, 0.12, z) * ss(1.0, 0.65, z) * ss(4.0, 3.8, t) * 1.2; }
    return col;
  }
  vec3 act(vec2 p, float t) { return bird(p, t); }
#endif

#if ACT == 7
  // подпрыгивает так, что слетает шляпа, ловит её головой, машет рукой, прыгает ещё раз
  vec3 snowman(vec2 p, float t) {
    float on = t < 0.0 ? 0.0 : 1.0, hop = jump(t, 0.38, 0.50) + 0.8 * jump(t, 3.02, 0.46), sq = on * 0.075 * (bump(t, 0.28, 0.09) + bump(t, 0.94, 0.08) + 0.8 * bump(t, 2.94, 0.08) + 0.8 * bump(t, 3.54, 0.08));
    vec2 q = p; q.y += 0.042 * hop * on; q.y = 0.90 - (0.90 - q.y) * (1.0 + sq); q.x = 0.5 + (q.x - 0.5) * (1.0 - 0.8 * sq);
    float wave = on * ss(1.18, 1.42, t) * ss(2.85, 2.6, t), side = on * 0.045 * sin(t * 5.6) * wave; q = rot(q, vec2(0.5, 0.88), side);
    vec3 col = lay(0.0, q);
    float up = on * (0.085 * jump(t, 0.46, 0.66) + 0.05 * jump(t, 3.10, 0.56)); col += lay(1.0, rot(q + vec2(0.0, up), vec2(0.5, 0.32), on * (0.30 * jump(t, 0.46, 0.66) * sin(t * 7.0) - 0.16 * jump(t, 3.10, 0.56)) - 0.10 * wave));
    float flail = on * (jump(t, 0.36, 0.62) + 0.8 * jump(t, 3.0, 0.56));
    vec2 l = rot(q, vec2(0.345, 0.625), 0.45 * flail - 0.10 * wave * sin(t * 5.6)), r = rot(q, vec2(0.655, 0.625), -0.45 * flail - wave * (0.30 + 0.34 * sin((t - 1.2) * 12.5)));
    col += lay(2.0, l) * step(l.x, 0.5) + lay(2.0, r) * step(0.5, r.x);
    // из-под снеговика при приземлении разлетается снежная пыль
    for (int j = 0; j < 2; j++) { float s = t - (j == 0 ? 0.88 : 3.48); if (s > 0.0 && s < 0.9) for (int i = 0; i < 12; i++) { float I = float(i), a = -0.25 - 2.64 * (I + 0.5) / 12.0, v = 0.30 + 0.35 * fract(I * 0.618); vec2 g = p - vec2(0.5, 0.885) - vec2(cos(a) * v * 1.15, sin(a) * v * 0.42) * s * (1.6 - 0.7 * s) - vec2(cos(a) * 0.17, 0.25 * s * s); col += vec3(0.85, 0.93, 1.0) * exp(-dot(g, g) * 16000.0) * ss(0.9, 0.35, s) * ss(4.0, 3.75, t) * 1.3; } }
    return col;
  }
  vec3 act(vec2 p, float t) { return snowman(p, t); }
#endif

#if ACT == 8
  // свет поднимается по рогам, на кончиках загораются огоньки, нос краснеет, олень поводит ушами и кивает
  vec3 deer(vec2 p, float t) {
    float on = t < 0.0 ? 0.0 : 1.0, off = ss(4.6, 4.0, t) * on, live = ss(0.0, 0.4, t) * ss(4.6, 4.1, t);
    vec2 q = rot(p, vec2(0.5, 0.80), on * live * 0.065 * sin(t * 2.5)); q.y += on * 0.018 * (bump(t, 2.75, 0.13) + bump(t, 3.15, 0.13));
    vec3 col = lay(0.0, q);
    float front = 0.40 - 0.36 * ss(0.35, 1.55, t), glow = on * step(t, 1.8); col += lay(1.0, q) * (1.0 + glow * 2.6 * exp(-pow((q.y - front) / 0.045, 2.0)) + 0.35 * off * ss(0.4, 1.5, t));
    float e1 = on * (bump(t, 0.55, 0.10) + bump(t, 2.25, 0.09) - 0.5 * bump(t, 2.42, 0.08)), e2 = on * (bump(t, 0.95, 0.10) + bump(t, 2.30, 0.09) - 0.5 * bump(t, 2.47, 0.08));
    vec2 l = rot(q, vec2(0.40, 0.465), 0.30 * e1), r = rot(q, vec2(0.60, 0.465), -0.30 * e2); col += lay(2.0, l) * step(l.x, 0.5) + lay(2.0, r) * step(0.5, r.x);
    vec2 m = vec2(abs(q.x - 0.5), q.y); float sd = q.x < 0.5 ? 0.0 : 2.0;
    vec2 k[8]; k[0] = vec2(0.111, 0.293); k[1] = vec2(0.268, 0.305); k[2] = vec2(0.344, 0.289); k[3] = vec2(0.208, 0.256); k[4] = vec2(0.365, 0.168); k[5] = vec2(0.127, 0.125); k[6] = vec2(0.203, 0.105); k[7] = vec2(0.260, 0.090);
    for (int i = 0; i < 8; i++) { float I = float(i); col += bulb(m, k[i], candy(I + sd), off * ss(k[i].y + 0.01, k[i].y - 0.03, front) * (0.62 + 0.38 * sin(t * 4.6 + I * 1.9 + sd))); }
    vec2 n = q - vec2(0.5, 0.737); float red = off * ss(1.5, 1.8, t) * (0.75 + 0.25 * sin(t * 6.0)); col = mix(col, col * vec3(1.0, 0.22, 0.14), red * ss(0.036, 0.028, length(n))); col += vec3(1.0, 0.07, 0.03) * (exp(-dot(n, n) * 900.0) * 0.9 + exp(-length(n) * 26.0) * 0.40) * red;
    return col;
  }
  vec3 act(vec2 p, float t) { return deer(p, t); }
#endif

#if ACT == 9
  // просыпается, поводит ушами, моргает, наклоняет голову и подмигивает, потом снова засыпает
  vec3 bear(vec2 p, float t) {
    float on = t < 0.0 ? 0.0 : 1.0, wide = ss(0.35, 0.62, t) * ss(3.75, 3.55, t) * (1.0 - 0.96 * bump(t, 1.25, 0.075)), old = 1.0 - ss(0.28, 0.40, t) * ss(3.85, 3.65, t);
    float wink = ss(2.02, 2.14, t) * ss(2.72, 2.58, t), nod = ss(1.80, 2.15, t) * ss(3.15, 2.70, t);
    vec2 q = rot(p, vec2(0.5, 0.74), on * (0.075 * nod + 0.014 * sin(t * 2.2) * ss(0.0, 0.5, t) * ss(4.0, 3.5, t)));
    vec3 col = lay(0.0, q);
    float ear = on * (0.20 * (bump(t, 0.70, 0.09) - 0.6 * bump(t, 0.86, 0.08)) + 0.16 * bump(t, 2.12, 0.10) + 0.12 * bump(t, 2.95, 0.10));
    if (q.y < 0.335) { vec2 a = rot(q, vec2(0.345, 0.285), -ear), b = rot(q, vec2(0.655, 0.285), ear); col += lay(1.0, a) * step(a.x, 0.45) * step(a.y, 0.345) + lay(1.0, b) * step(0.55, b.x) * step(b.y, 0.345); }
    else if (q.y < 0.43) { vec2 z = q + vec2(0.0, 0.016 * wide - (q.x > 0.5 ? 0.024 * wink : -0.006 * wink)); col += lay(1.0, z) * step(0.36, q.y) * step(z.y, 0.428); }      // брови: одна опускается, другая вверх
    if (q.y > 0.36 && q.y < 0.60) {      // глаза; их свечение доходит и до бровей
      col += lay(1.0, q) * old * step(0.43, q.y); float s = q.x < 0.5 ? -1.0 : 1.0, shut = s > 0.0 ? wink : 0.0, open = wide * (1.0 - shut); vec2 g = q - vec2(0.5 + s * 0.1005, 0.480); float w = 0.036, u = clamp(1.0 - g.x * g.x / (w * w), 0.0, 1.0), e = 0.036 * open * pow(u, 0.55), out_ = max(abs(g.x) - w, 0.0) * 1.5;
      col += (1.0 - old) * step(0.02, open) * (ink(abs(abs(g.y) - e) + out_) + eye(g, e, vec2(0.0)));
      col += (1.0 - old) * ss(0.85, 1.0, shut) * ink(0.7 * abs(g.y + 0.020 * u - 0.008) + out_);                       // подмигнувший глаз — весёлая дужка
    }
    if (q.y >= 0.60) { float bow = on * 0.05 * sin(t * 5.0) * ss(0.0, 0.4, t) * ss(4.0, 3.5, t); vec2 z = q - vec2(0.5, 0.781); z.y += abs(z.x) * bow * 0.9; col += lay(1.0, z + vec2(0.5, 0.781)); }
    return col;
  }
  vec3 act(vec2 p, float t) { return bear(p, t); }
#endif
`;
