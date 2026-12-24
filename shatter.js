// Выстрел НЛО: экран трескается, гаснет, стекло вылетает на зрителя, за ним — телевизор без сигнала,
// который ловит город. Всё на одном холсте WebGL2, без библиотек.
//   • стекло — объёмные куски с толщиной: сквозь них видно экран (преломление), на гранях — отражения;
//   • снег — аналоговый: зерно вытянуто вдоль строк, гул, срывы строк; город проступает сквозь него.
const MARGIN = 14;                                 // px: холст шире экрана на запас под тряску (.scene__stage)
export const CRACK = 0.74, BURST = 1.0, GONE = 2.66;    // с от удара: паутина дошла до краёв; куски полетели; стекла больше нет
export const TICKS = [0, 0.34, 0.59];              // с: паутина растёт рывками — под щелчки в assets/glass-crack.mp3 (докуда — WEB)
const WEB = [0.30, 0.66, 1.1];
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };

const NOISE = `
uint h3(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v.x ^ v.z; }
float h(float x, float y, float z) { return float(h3(uvec3(ivec3(int(x) + 4096, int(y) + 4096, int(z) + 64))) >> 8u) / 16777215.0; }
`;

const QUAD = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`;

// ---------- экран за стеклом ----------
const TV = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uRes, uView; uniform float uPx, uT, uSig, uWhite, uLines, uRoll, uKick, uOn; uniform vec4 uCity, uShot; uniform sampler2D city, shot; uniform vec2 uHit; uniform vec4 uBand[5];
out vec4 o;
${NOISE}
// зерно вдоль строки: полоса частот приёмника ограничена, поэтому точки — короткие мягкие штрихи
float line(float x, float y, float f, float w) {
  x /= w; float i = floor(x), t = x - i; t = t * t * (3.0 - 2.0 * t);
  return mix(h(i, y, f), h(i + 1.0, y, f), t);
}
float snow(vec2 p, float row, float f) {
  float a = line(p.x + h(row, 3.0, f) * 97.0, row, f, 1.9), b = line(p.x, row, f + 31.0, 5.5);
  float v = a * 0.76 + b * 0.24;
  return pow(clamp((v - 0.16) * 1.42, 0.0, 1.0), 1.9);
}
vec3 pic(vec2 p) { return texture(city, clamp(p * uCity.xy + uCity.zw, 0.0, 1.0)).rgb; }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uPx - ${MARGIN}.0;       // px экрана, начало сверху слева
  vec2 q = px / uView, c = q - 0.5;
  float miss = 1.0 - uSig;
  // выпуклый кинескоп; к моменту захвата сигнала экран становится плоским
  vec2 bent = px + c * uView * dot(c, c) * 0.09 * miss;
  float fr = floor(uT * 30.0), field = mod(floor(uT * 60.0), 2.0);
  float rowH = uView.y / uLines, row = floor(bent.y / rowH), inRow = fract(bent.y / rowH);
  float y = bent.y / uView.y;
  // --- срывы строк: общий снос верха кадра, дрожание и пачки уехавших строк
  float bend = exp(-y * 9.0) * sin(uT * 7.0) * 0.05;
  float jit = (h(row, 1.0, fr) - 0.5) * 0.012;
  float blk = floor(y * 23.0 + h(2.0, 2.0, fr) * 3.0), tear = step(0.93 - 0.1 * uKick, h(blk, 5.0, floor(uT * 15.0))) * (h(blk, 6.0, floor(uT * 15.0)) - 0.5) * 0.22;
  float dx = (bend + jit + tear) * miss * uView.x;
  // --- снег: чересстрочно, с послесвечением прошлого поля
  float fresh = mod(row + field, 2.0), gx = bent.x / max(1.0, uView.x / 760.0) + dx;
  float n = mix(snow(vec2(gx, 0.0), row, fr * 2.0 + field), snow(vec2(gx, 0.0), row, fr * 2.0 + field - 1.0), 0.45 - 0.33 * fresh);
  // помехи-искры: редкие яркие чёрточки с хвостом
  float sx = floor(gx / 46.0), sp = step(0.9965, h(sx, row, fr + 9.0));
  n += sp * exp(-fract(gx / 46.0) * 5.0) * 0.9;
  // медленный гул сети и крупные «облака» яркости
  float hum = 0.84 + 0.13 * sin((y * 1.6 - uT * 0.55) * 6.2832) + 0.06 * sin((y * 5.3 + uT * 1.7) * 6.2832);
  float cl = line(gx, floor(row / 14.0), fr, 130.0), lvl = 0.94 + 0.12 * h(1.0, 1.0, fr);
  n *= hum * lvl * (0.88 + 0.24 * cl);
  vec3 cn = vec3(line(gx, floor(row / 2.0), fr + 71.0, 9.0), line(gx, floor(row / 2.0), fr + 72.0, 9.0), line(gx, floor(row / 2.0), fr + 73.0, 9.0)) - 0.5;
  vec3 stat = (n * vec3(0.92, 0.98, 1.06) * 1.22 + cn * n * 0.2) * uOn + vec3(0.010, 0.012, 0.020);
  // --- сигнал: у каждой строки своя сила, сначала чёрно-белый и с двоением, цвет приходит последним
  vec3 col = stat;
  if (uSig > 0.001) {
    float str = clamp(uSig * 1.5 - 0.42 * line(y * 900.0, 0.0, floor(uT * 12.0), 60.0) * miss - 0.12 * h(row, 8.0, fr) * miss, 0.0, 1.0);
    str = mix(str, 1.0, smoothstep(0.86, 1.0, uSig));
    vec2 p = vec2(bent.x + dx, mod(bent.y + uRoll * uView.y, uView.y));
    float bl = 2.0 + 7.0 * miss * miss;
    vec3 a = pic(p), b = pic(p + vec2(-bl, 0.0)), g = pic(p - vec2(uView.x * 0.022, 0.0));
    vec3 Y = vec3(0.3, 0.59, 0.11); float l = dot(mix(a, b, 0.45 * miss), Y) + dot(g, Y) * 0.28 * miss;
    float sat = smoothstep(0.34, 0.9, uSig);
    vec3 im = mix(vec3(l) * vec3(0.92, 0.98, 1.08), a + (dot(g, Y) * 0.28 * miss), sat);
    im.r = mix(im.r, mix(l, pic(p + vec2(5.0 * miss, 0.0)).r, sat), miss);
    // полоса гашения между кадрами, пока кадр ползёт
    float seam = abs(p.y / uView.y - 0.5) * 2.0; im *= 1.0 - smoothstep(0.93, 0.95, seam) * step(0.0005, uRoll);
    col = im * (1.0 + 0.25 * miss) * str + stat * (1.0 - str * 0.93) * mix(1.0, 0.8, uSig);
    col = mix(col, a, smoothstep(0.93, 1.0, uSig));
  }
  // --- проскоки: в полосах на разной высоте на миг виден чистый космос; полоса сорвана вбок, края рваные
  for (int i = 0; i < 5; i++) {
    vec4 B = uBand[i]; if (B.w <= 0.0) continue;           // высота середины, полувысота, сдвиг вбок, сила
    float e = abs(y - B.x) / B.y + (h(row, 11.0 + float(i), fr) - 0.5) * 0.16, inn = 1.0 - smoothstep(0.93, 1.0, e);
    vec2 p = px + vec2((B.z + jit * 0.6) * uView.x, 0.0); vec3 a = pic(p); a.r = pic(p + vec2(4.0, 0.0)).r; a.b = pic(p - vec2(4.0, 0.0)).b;
    col = mix(col, a * 1.18 + stat * 0.10, inn * B.w);
    col += (0.35 + 0.65 * n) * 0.55 * B.w * smoothstep(0.86, 0.97, e) * (1.0 - smoothstep(0.99, 1.1, e));
  }
  // --- кинескоп: строки светятся посередине, решётка люминофора, виньетка
  float d = abs(inRow - 0.5) * 2.0, scan = mix(1.12, 0.62, d * d);
  float tri = mod(floor(gl_FragCoord.x), 3.0); vec3 mask = vec3(tri == 0.0 ? 1.1 : 0.95, tri == 1.0 ? 1.1 : 0.95, tri == 2.0 ? 1.1 : 0.95);
  float vig = 1.0 - smoothstep(0.32, 0.82, length(c * vec2(0.95, 1.0))) * 0.62;
  col *= mix(vec3(1.0), vec3(scan) * mask * vig, smoothstep(0.0, 0.35, miss));
  // --- последний белый кадр: гаснет, как разряженная трубка, дольше всего — у места удара
  if (uWhite > 0.001) {
    vec3 s = texture(shot, clamp(px * uShot.xy + uShot.zw, 0.0, 1.0)).rgb;
    float r = length(px - uHit) / uView.y, k = clamp(uWhite * 1.35 - 0.35 * smoothstep(0.0, 1.1, r) * (1.0 - uWhite), 0.0, 1.0);
    col = mix(col, s, k * k * (3.0 - 2.0 * k));
  }
  o = vec4(col, 1.0);
}`;

const COPY = `#version 300 es
precision highp float; uniform vec2 uRes; uniform sampler2D tv; out vec4 o; void main() { o = textureLod(tv, gl_FragCoord.xy / uRes, 0.0); }`;

// ---------- стекло ----------
const GLASS_V = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP;      // точка куска относительно центра
layout(location=1) in vec4 aN;      // нормаль; w: 0 — лицо/изнанка, 1 — торец
layout(location=2) in vec4 aC;      // центр, задержка, случайное
layout(location=3) in vec4 aV;      // скорость, расстояние от удара
layout(location=4) in vec4 aW;      // ось вращения, скорость вращения
layout(location=5) in vec2 aE;      // px до края куска, вдоль края
uniform vec2 uView; uniform float uB, uG, uD, uCrackR;
out vec3 vN, vPos; out vec4 vI; out vec2 vE; out float vA; flat out float vS;
mat3 rot(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1.0 - c; return mat3(c+a.x*a.x*k, a.x*a.y*k+a.z*s, a.x*a.z*k-a.y*s, a.x*a.y*k-a.z*s, c+a.y*a.y*k, a.y*a.z*k+a.x*s, a.x*a.z*k+a.y*s, a.y*a.z*k-a.x*s, c+a.z*a.z*k); }
void main() {
  float t = max(0.0, uB - aC.z), dr = (1.0 - exp(-1.1 * t)) / 1.1, on = step(aV.w, uCrackR);
  // треснувшее, но ещё не упавшее стекло: каждый кусок чуть перекошен — отсюда разная яркость соседей
  mat3 R = rot(normalize(aW.xyz), aW.w * dr + (aC.w - 0.5) * 0.05 * on);
  vec3 p = R * aP + vec3(aC.xy, 0.0) + aV.xyz * dr + vec3(0.0, 0.5 * uG * t * t, 0.0);
  p.z += on * (aC.w - 0.5) * 3.0;
  vN = R * aN.xyz; vPos = p; vI = vec4(aN.w, on, t, aV.w); vE = aE; vS = aC.w;
  vA = 1.0 - smoothstep(0.75, 1.0, p.z / uD);
  float w = (uD - p.z) / uD;
  vec2 q = (p.xy - uView * 0.5) / (uView * 0.5 + ${MARGIN}.0);
  gl_Position = vec4(q.x, -q.y, 0.0, w);
}`;
const GLASS_F = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uRes, uView; uniform float uPx, uD, uWhite, uFade, uFlash, uGlow; uniform vec2 uHit; uniform sampler2D tv;
in vec3 vN, vPos; in vec4 vI; in vec2 vE; in float vA; flat in float vS;
out vec4 o;
${NOISE}
// что отражается: тёмная комната, холодный отсвет экрана, окно и лампа
vec3 room(vec3 d) {
  vec3 c = mix(vec3(0.012, 0.015, 0.024), vec3(0.10, 0.12, 0.17), smoothstep(-0.7, 0.9, -d.y));
  vec2 a = abs(vec2(d.x + 0.42, d.y + 0.36));
  c += vec3(1.7, 1.95, 2.4) * smoothstep(0.34, 0.16, a.x) * smoothstep(0.42, 0.2, a.y) * step(0.0, d.z);
  c += vec3(1.5, 1.05, 0.62) * smoothstep(0.26, 0.0, length(vec2(d.x - 0.62, d.y + 0.12)));
  c += vec3(0.55, 0.7, 1.0) * smoothstep(0.2, 0.0, abs(d.y - 0.5));
  return c;
}
void main() {
  if (vI.y < 0.5 && vI.x > 0.5) discard;               // трещина сюда ещё не дошла
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 V = normalize(vec3(uView * 0.5, uD) - vPos), N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  float fly = smoothstep(0.0, 0.12, vI.z), e = max(vE.x, 0.0), wpx = max(fwidth(vE.x), 1e-3);
  vec3 col; float al;
  if (vI.x < 0.5) {
    // лицо куска: у скола фаска с мелкими раковинами, поэтому свет там ломается резче
    float chip = 1.4 + 3.4 * h(floor(vE.y / 7.0), vS * 900.0, 1.0), rim = vI.y * (1.0 - smoothstep(0.0, chip, e));
    vec3 B = normalize(N + vec3(dFdx(vE.x), -dFdy(vE.x), 0.0) / wpx * -rim * 0.9);
    float F = 0.04 + 0.96 * pow(1.0 - max(dot(B, V), 0.0), 5.0);
    vec2 sh = (B.xy - vec2(0.0)) * vec2(1.0, -1.0) * (0.012 + 0.05 * fly + 0.02 * rim) * vec2(uView.y / uView.x, 1.0);
    float lod = 0.6 + 1.2 * fly;
    vec3 T = vec3(textureLod(tv, uv - sh * 0.92, lod).r, textureLod(tv, uv - sh, lod).g, textureLod(tv, uv - sh * 1.1, lod).b);
    vec3 R = room(reflect(-V, B)) * vI.y;       // целое стекло не бликует — стык с роликом незаметен
    // отсвет гаснущего экрана и вспышки на кусках
    vec3 L = normalize(vec3(uHit, 160.0) - vPos); float sp = pow(max(dot(reflect(-V, B), L), 0.0), 24.0);
    col = T * mix(vec3(1.0), vec3(0.76, 0.86, 0.83), fly) * (1.0 - vI.y * 0.13 * vS * (1.0 - fly));
    float face = pow(max(dot(reflect(-V, N), L), 0.0), 3.0);
    col = mix(col, R, F * vI.y) + R * (0.05 + 0.15 * fly) + (sp * 1.3 + face * 0.32 * fly) * uFlash * vec3(0.9, 1.0, 1.1)
      + fly * vec3(0.030, 0.042, 0.050) * (0.6 + 0.8 * vS);
    // линия скола: тёмная щель и светлая грань рядом
    float ln = vI.y * (1.0 - smoothstep(0.35, 0.35 + max(wpx, 0.8), e)), hi = vI.y * smoothstep(0.4, 1.2, e) * (1.0 - smoothstep(1.2, chip + 0.6, e));
    float lit = 0.35 + 0.65 * h(floor(vE.y / 11.0), vS * 700.0, 2.0);
    col = mix(col, vec3(0.05, 0.075, 0.08) + 0.3 * T * T, ln * mix(0.62 + 0.24 * uWhite, 0.35, fly));
    col += hi * lit * vec3(0.52, 0.68, 0.70) * (0.35 + 0.65 * fly + uGlow) + hi * R * 0.35;
    col -= hi * (1.0 - lit) * uWhite * 0.35;                                            // на белом скол виден тенью
    al = mix(1.0, 0.62 + 0.38 * max(F, max(ln, hi)), fly);
  } else {
    // торец: зелёная глубина стекла, светлые рёбра и плавные волны излома
    float z = vE.x, wv = 0.5 + 0.5 * sin(vE.y * 0.045 + vS * 40.0 + z * 2.0), up = 0.5 - 0.5 * N.y, rb = max(smoothstep(0.24, 0.0, z), smoothstep(0.76, 1.0, z));
    vec3 T = textureLod(tv, uv + N.xy * vec2(0.05, -0.05), 4.0).rgb;
    col = mix(vec3(0.015, 0.075, 0.075), vec3(0.24, 0.42, 0.42), (0.25 + 0.75 * wv) * (0.3 + 0.7 * up)) * (0.55 + 1.1 * T.g + 0.6 * uFlash)
      + room(reflect(-V, N)) * 0.32 * wv + vec3(0.66, 0.82, 0.84) * rb * (0.12 + 0.6 * wv * wv);
    col = mix(mix(col * 0.75, vec3(0.42, 0.48, 0.5), uWhite), col, fly);
    al = 0.96;
  }
  al *= vA * uFade;
  o = vec4(max(col, 0.0) * al, al);
}`;

// ---------- стеклянная пыль ----------
const DUST_V = `#version 300 es
precision highp float;
layout(location=0) in vec4 aP; layout(location=1) in vec4 aV;   // место, размер, случайное; скорость, задержка
uniform vec2 uView; uniform float uB, uG, uD, uPx, uT; out float vK; out float vR;
void main() {
  float t = max(0.0, uB - aV.w), dr = (1.0 - exp(-2.6 * t)) / 2.6;
  vec3 p = vec3(aP.xy, 0.0) + aV.xyz * dr + vec3(0.0, 0.5 * uG * 0.7 * t * t, 0.0);
  float w = (uD - p.z) / uD; vec2 q = (p.xy - uView * 0.5) / (uView * 0.5 + ${MARGIN}.0);
  gl_Position = vec4(q.x, -q.y, 0.0, w);
  float tw = pow(0.5 + 0.5 * sin(uT * (22.0 + 50.0 * aP.w) + aP.w * 90.0), 5.0);
  vK = step(0.0001, t) * (0.16 + 1.5 * tw) * (1.0 - smoothstep(0.5, 1.25, t)); vR = aP.w * 6.28 + uT * 9.0;
  gl_PointSize = w > 0.02 ? min(aP.z * uPx / w, 26.0 * uPx) : 0.0;
}`;
const DUST_F = `#version 300 es
precision highp float; in float vK; in float vR; out vec4 o; uniform float uFade;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; p = mat2(cos(vR), -sin(vR), sin(vR), cos(vR)) * p;
  float d = max(abs(p.x) * 1.5 + p.y * 0.5, -p.y * 1.3), a = (1.0 - smoothstep(0.55, 0.8, d)) * vK * uFade;
  o = vec4(vec3(0.86, 0.95, 1.0) * a, a * 0.5);
}`;

// ---------- как трескается стекло ----------
// Лучи почти прямые, чуть изгибаются и дальше от удара ветвятся; поперечные дуги у каждого сектора на своём
// расстоянии (сплошных колец не бывает); у центра — мелкое крошево.
function fracture(W, H, P) {
  const far = Math.hypot(Math.max(P.x, W - P.x), Math.max(P.y, H - P.y)) + 30, unit = clamp(Math.min(W, H) / 800, 0.55, 1.4);
  const small = Math.min(W, H) < 560, N = small ? 11 : 15;
  const wob = () => { const a = rnd(-0.05, 0.05), b = rnd(0.6, 1.5), c = rnd(0, 6.3); return (r) => a * Math.sin((r / far) * 4.2 * b + c); };
  let a0 = rnd(0, 6.28);
  const gaps = Array.from({ length: N }, () => rnd(0.55, 1.5)), sum = gaps.reduce((x, y) => x + y);
  const rays = gaps.map((g) => { a0 += (g / sum) * Math.PI * 2; const f = wob(), z = a0; return (r) => z + f(r); });
  const at = (f, r) => { const a = f(r); return { x: P.x + Math.cos(a) * r, y: P.y + Math.sin(a) * r }; };
  const cells = [];
  // дуга поперёк сектора: ряд точек от fa к fb; у обоих соседних кусков она общая
  const arc = (fa, fb, r) => { const sag = rnd(-0.015, 0.045), tip = rnd(-0.05, 0.05), n = Math.max(2, Math.ceil((r * Math.abs(fb(r) - fa(r))) / 34));
    return Array.from({ length: n + 1 }, (_, i) => { const u = i / n, q = r * (1 + tip * (u - 0.5) - sag * 4 * u * (1 - u)); return { r: q, u, ...at((x) => fa(x) + (fb(x) - fa(x)) * u, q) }; }); };
  const side = (f, a, b) => { const n = Math.ceil(Math.abs(b - a) / 60); return Array.from({ length: Math.max(0, n - 1) }, (_, i) => at(f, a + ((b - a) * (i + 1)) / n)); };
  function sector(fa, fb, low, depth) {
    for (;;) {
      const r = Math.max(low[0].r, low[low.length - 1].r), width = r * Math.abs(fb(r) - fa(r));
      if (r > far) return;
      if (depth < 2 && low.length > 2 && width > (small ? 105 : 120) * unit) {      // трещина ветвится
        const m = clamp(Math.round((low.length - 1) * rnd(0.3, 0.7)), 1, low.length - 2), k = low[m].u, g = wob(), g0 = g(low[m].r), [u0, u1] = [low[0].u, low[low.length - 1].u];
        const fm = (q) => fa(q) + (fb(q) - fa(q)) * ((k - u0) / (u1 - u0)) + (g(q) - g0) * 0.8;
        sector(fa, fm, low.slice(0, m + 1), depth + 1); sector(fm, fb, low.slice(m), depth + 1);
        return;
      }
      const step = Math.max(9 * unit, (0.55 * width + r * 0.32) * rnd(0.6, 1.5) * (r > far * 0.55 ? 1.7 : 1)), r1 = r + step > far * 0.92 ? far * 1.05 : r + step, high = arc(fa, fb, r1);
      const A = low[0], B = low[low.length - 1], C = high[high.length - 1], D = high[0], sa = side(fa, A.r, D.r), sb = side(fb, C.r, B.r), lowBack = low.slice(1, -1).reverse(), hi = high.slice(1, -1);
      // часть кусков треснула ещё раз наискосок
      if (r > 20 * unit && r1 < far && Math.random() < 0.3) cells.push([A, ...sa, D, ...hi, C], [A, C, ...sb, B, ...lowBack]);
      else cells.push([A, ...sa, D, ...hi, C, ...sb, ...(low.length > 1 ? [B] : []), ...lowBack]);
      low = high;
    }
  }
  for (let i = 0; i < N; i++) { const fa = rays[i], fb0 = rays[(i + 1) % N]; sector(fa, i === N - 1 ? (r) => fb0(r) + Math.PI * 2 : fb0, [{ r: 0, u: 0, x: P.x, y: P.y }], 0); }
  return { cells, far, unit, small };
}
function clip(poly, a, b, c) {
  const out = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], fp = a * p.x + b * p.y - c, fq = a * q.x + b * q.y - c;
    if (fp <= 0) out.push(p);
    if ((fp <= 0) !== (fq <= 0)) { const t = fp / (fp - fq); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
  });
  return out;
}
function mesh(W, H, P) {
  const { cells, far, unit, small } = fracture(W, H, P), M = MARGIN + 2, shards = [];
  for (const raw of cells) {
    const poly = clip(clip(clip(clip(raw, -1, 0, M), 1, 0, W + M), 0, -1, M), 0, 1, H + M).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 0.3; });
    if (poly.length < 3) continue;
    let area = 0, cx = 0, cy = 0;
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], k = p.x * q.y - q.x * p.y; area += k; cx += (p.x + q.x) * k; cy += (p.y + q.y) * k; });
    if (Math.abs(area) < 6) continue;
    cx /= 3 * area; cy /= 3 * area;
    if (area < 0) poly.reverse();
    const dx = cx - P.x, dy = cy - P.y, r = Math.hypot(dx, dy) || 1, near = Math.exp(-r / (far * 0.26)), size = Math.sqrt(Math.abs(area) / 2);
    // центр выбивает на зрителя, края держатся дольше и просто осыпаются
    const vz = (1900 * near + rnd(120, 900)) * rnd(0.7, 1.25) + (Math.random() < 0.09 ? rnd(700, 1300) : 0), out = (620 * near + rnd(60, 260)) * (0.5 + unit * 0.5);
    const sp = clamp(120 / size, 0.35, 3) * rnd(1.4, 3.4);
    shards.push({ poly, cx, cy, r, size, vz, delay: (r / far) * 0.17 + rnd(0, 0.17) * (1 - near), v: [dx / r * out + rnd(-70, 70), dy / r * out - rnd(0, 120), vz],
      w: [-dy / r + rnd(-0.5, 0.5), dx / r + rnd(-0.5, 0.5), rnd(-0.35, 0.35), sp * (Math.random() < 0.15 ? -1 : 1)], seed: Math.random() });
  }
  shards.sort((a, b) => a.vz - b.vz);                    // ближние рисуются последними
  const d = [], T = 7 * unit;
  for (const s of shards) {
    const n = s.poly.length, C = [s.cx, s.cy, s.delay, s.seed], V = [...s.v, s.r], put = (x, y, z, N, e, l) => d.push(x, y, z, ...N, ...C, ...V, ...s.w, e, l);
    let len = 0;
    const walls = [];
    for (let i = 0; i < n; i++) {
      const p = s.poly[i], q = s.poly[(i + 1) % n], ax = p.x - s.cx, ay = p.y - s.cy, bx = q.x - s.cx, by = q.y - s.cy, L = Math.hypot(bx - ax, by - ay), nx = (by - ay) / L, ny = -(bx - ax) / L;
      const hgt = Math.max(0.5, Math.abs(ax * nx + ay * ny)), l0 = len, l1 = len + L, lm = (l0 + l1) / 2; len = l1;
      for (const [z, N] of [[-T, [0, 0, -1, 0]], [0, [0, 0, 1, 0]]]) { put(0, 0, z, N, hgt, lm); put(ax, ay, z, N, 0, l0); put(bx, by, z, N, 0, l1); }
      walls.push(() => { const N = [nx, ny, 0, 1]; for (const [x, y, z, l] of [[ax, ay, 0, l0], [bx, by, 0, l1], [bx, by, -T, l1], [ax, ay, 0, l0], [bx, by, -T, l1], [ax, ay, -T, l0]]) put(x, y, z, N, z ? 1 : 0, l); });
    }
    walls.forEach((f) => f());
  }
  const dust = [];
  for (let i = 0; i < (small ? 420 : 1100); i++) {
    // пыль летит из места удара и сыплется вдоль всех трещин
    const core = i % 3 > 0, s = shards[Math.floor(Math.random() * shards.length)], v = s.poly[Math.floor(Math.random() * s.poly.length)], a = rnd(0, 6.28), r = Math.pow(Math.random(), 2) * 60 * unit;
    const x = core ? P.x + Math.cos(a) * r : v.x, y = core ? P.y + Math.sin(a) * r : v.y, k = core ? rnd(200, 1900) : rnd(20, 260);
    dust.push(x, y, rnd(1.4, 5) * unit * (Math.random() < 0.12 ? 1.9 : 1), Math.random(), Math.cos(a) * k, Math.sin(a) * k - (core ? 160 : 0), core ? rnd(300, 2600) : rnd(40, 700), core ? rnd(0, 0.05) : s.delay);
  }
  return { glass: new Float32Array(d), dust: new Float32Array(dust), far };
}

// докуда дошли трещины: каждый рывок быстрый, потом стекло «держится»
const web = (t) => TICKS.reduce((r, at, i) => r + (WEB[i] - (WEB[i - 1] || 0)) * (1 - Math.pow(1 - clamp((t - at) / 0.13), 3)), 0);
export function createShatter(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
  if (!gl) return null;
  function program(v, f) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("shatter: " + gl.getAttachedShaders(p).map((x) => gl.getShaderInfoLog(x)).join(" ") + gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  const tvP = program(QUAD, TV), coP = program(QUAD, COPY), glP = program(GLASS_V, GLASS_F), duP = program(DUST_V, DUST_F);
  const texture = (mip) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, mip ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE); return t; };
  const cityT = texture(), shotT = texture(), tvT = texture(true), fbo = gl.createFramebuffer(), empty = gl.createVertexArray();
  const buffer = (sizes) => { const vao = gl.createVertexArray(), b = gl.createBuffer(), st = sizes.reduce((x, y) => x + y) * 4; let o = 0; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); o += n * 4; });
    return { vao, n: 0, set(d) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); this.n = d.byteLength / st; } }; };
  const glassB = buffer([3, 4, 4, 4, 4, 2]), dustB = buffer([4, 4]);
  let S = null, raf = 0, city = null;

  // кадр видео → экран, как object-fit: cover: uv = px · xy + zw
  const cover = (v, [fx, fy]) => { const vw = v.videoWidth || 1344, vh = v.videoHeight || 768, k = Math.max(S.W / vw, S.H / vh); return [1 / (vw * k), 1 / (vh * k), -((S.W - vw * k) * fx) / (vw * k), -((S.H - vh * k) * fy) / (vh * k)]; };
  const upload = (t, v) => { if (v.readyState < 2) return; gl.bindTexture(gl.TEXTURE_2D, t); try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v); } catch (e) { /* кадр ещё не готов */ } };
  // тяжёлая часть — заранее, пока на экране тот же белый кадр. P — место удара
  function prepare(video, focus, P) {
    const W = window.innerWidth, H = window.innerHeight, px = Math.min(window.devicePixelRatio || 1, Math.sqrt((Math.min(W, H) < 560 ? 1.1e6 : 2.4e6) / (W * H)), 2);
    canvas.width = Math.round((W + MARGIN * 2) * px); canvas.height = Math.round((H + MARGIN * 2) * px);
    S = { W, H, px, P };
    S.shot = cover(video, focus);
    upload(shotT, video);
    gl.bindTexture(gl.TEXTURE_2D, tvT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const m = mesh(W, H, P);
    glassB.set(m.glass); dustB.set(m.dust);
    S.far = m.far;
    draw(0);                                             // прогрев шейдеров: кадр того же белого экрана
  }
  function use(pr, set) { gl.useProgram(pr.p); for (const k in set) { const v = set[k], l = pr.u[k]; if (l === undefined) continue; Array.isArray(v) ? gl["uniform" + v.length + "f"](l, ...v) : gl.uniform1f(l, v); } }
  function draw(t) {
    const { W, H, P } = S, sg = S.sig ? clamp((t - S.sig[0]) / S.sig[1]) : 0;
    // сначала проскакивают полосы (HITS), потом сигнал держится
    const k = sg * 1.02, sig = smooth((k - 0.30) / 0.68), hit = S.hits && S.hits.find((e) => t >= e.at && t < e.end), bands = new Float32Array(20);
    if (hit) hit.bands.forEach((b, i) => { const q = Math.floor((t - hit.at) * 15); bands.set([b.y + b.v * (t - hit.at), b.h, b.dx * (q % 2 ? -0.6 : 1), 1], i * 4); });
    const roll = sg > 0 ? Math.max(0, 1 - sg / 0.66) : 0, rollY = roll > 0 ? (roll * roll * 2.6) % 1 : 0;
    // экран гаснет с двумя дрожащими всполохами
    const off = clamp(1 - (t - BURST + 0.10) / 0.42), white = t < BURST - 0.10 ? 1 : off * off * (0.82 + 0.18 * Math.sin(t * 95));
    // снег разгорается, когда стекло уже летит: на тёмном экране видно каждый кусок
    const on = 0.10 + 0.24 * smooth((t - BURST + 0.09) / 0.5) + 0.66 * smooth((t - BURST - 0.66) / 0.55), live = t < GONE, B = Math.max(0, t - BURST);
    // лёгкое замедление в полёте, чтобы стекло успели разглядеть
    const b = B < 0.16 ? B : 0.16 + (B - 0.16) * 0.62 + Math.pow(Math.max(0, B - 0.5), 2) * 0.55;
    const base = { uRes: [canvas.width, canvas.height], uView: [W, H], uPx: S.px, uT: t, uHit: [P.x, P.y], uWhite: white, uD: Math.max(W, H) * 0.95, uB: b, uG: 2100 * Math.max(0.8, H / 900) };
    if (city && S.sig && (sg > 0 || hit)) upload(cityT, city);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shotT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cityT);
    use(tvP, { ...base, uSig: sig, uLines: Math.min(H / 2.6, 330), uRoll: rollY, uOn: on, uKick: sg > 0 && sg < 0.8 ? 1 : 0, uCity: S.city || [1 / W, 1 / H, 0, 0], uShot: S.shot });
    gl.uniform4fv(tvP.u["uBand[0]"], bands);
    gl.uniform1i(tvP.u.city, 0); gl.uniform1i(tvP.u.shot, 1);
    gl.bindVertexArray(empty);
    if (live) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tvT, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, tvT); gl.generateMipmap(gl.TEXTURE_2D);
      use(coP, base);
      gl.uniform1i(coP.u.tv, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!live) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const fade = 1 - smooth((t - GONE + 0.3) / 0.3);
    use(glP, { ...base, uFade: fade, uFlash: Math.exp(-B * 2.2) * 1.5, uGlow: 1.2 * (1 - white) * Math.exp(-B * 3), uCrackR: t <= 0 ? -1 : S.far * web(t) });
    gl.uniform1i(glP.u.tv, 0);
    gl.bindVertexArray(glassB.vao); gl.drawArrays(gl.TRIANGLES, 0, glassB.n);
    use(duP, { ...base, uFade: fade });
    gl.bindVertexArray(dustB.vao); gl.drawArrays(gl.POINTS, 0, dustB.n);
  }
  // проскоки: 6 раз, по 0,1–0,22 с, чем ближе к концу — тем больше полос, дольше и чаще
  function script(from, to) {
    const n = 6;
    return Array.from({ length: n }, (_, i) => {
      const k = i / (n - 1), at = from + (to - from) * Math.pow((i + rnd(0, 0.35)) / n, 0.85), m = 1 + Math.round(k * 2.4 + rnd(0, 1)), y0 = Math.random();
      return { at, end: at + 0.10 + 0.07 * k + rnd(0, 0.05), bands: Array.from({ length: m }, (_, j) => ({ y: 0.06 + 0.88 * ((y0 + (j + rnd(-0.2, 0.2)) / m + 1) % 1), h: (0.022 + 0.050 * k) * rnd(0.7, 1.3), dx: rnd(-0.07, 0.07), v: rnd(-0.25, 0.25) })) };
    });
  }
  // Возвращает проскоки [{ at, end }] — звук шума в них проваливается.
  // hold — когда начинает ловиться сигнал, fade — за сколько он ловится
  function start(cityVideo, focus, hold, fade) {
    cancelAnimationFrame(raf);
    city = cityVideo;
    S.sig = [hold, fade]; S.city = cover(cityVideo, focus);
    S.hits = script(BURST + 0.75, hold + fade * 0.42);
    const t0 = performance.now();
    draw(0.001);
    canvas.style.opacity = 1;
    const step = (now) => { raf = requestAnimationFrame(step); draw(Math.max(0.001, (now - t0) / 1000)); };
    raf = requestAnimationFrame(step);
    return S.hits;
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0; city = null;
    canvas.style.opacity = 0;
    if (S) S.sig = S.hits = null;
  }
  return { prepare, start, stop, get ready() { return !!S && !!glassB.n; }, drawAt: (t) => draw(t) };
}
