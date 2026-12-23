// Формы сферы: шар и всё, что можно собрать вместо него. Форма — это расстояние от центра до стекла в каждую сторону
// (из центра должна быть видна вся поверхность). По нему гнутся осколки и грани, а шейдер огня (crystal.js) узнаёт,
// где стекло кончается, из таблицы table. Ножки, рога и палочка — отдельные детали (parts), они появляются со стеклом.
//   side — размер сторон с текстом и фото; mid — где их середина по высоте; flat — плоская форма: если сторон три,
//   она поворачивается так, чтобы к каждой стороне снова встать лицом; low — докуда доходит вниз; shift — сдвиг влево, чтобы форма
//   с головой справа стояла посередине; fit — во сколько раз уменьшить, чтобы вся поместилась.
import * as THREE from "./vendor/three.module.min.js";

const V3 = THREE.Vector3;
// первый выход луча из фигуры, заданной неравенством inside(x, y, z)
const cast = (inside) => (d) => {
  let t = 0.05;
  while (t < 1.6 && inside(d.x * t, d.y * t, d.z * t)) t += 0.04;
  let a = t - 0.04, b = t;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (inside(d.x * m, d.y * m, d.z * m)) a = m; else b = m; }
  return a;
};
const heart = cast((x, y, z) => {
  x /= 0.98; y = (y + 0.06) / 0.94; z /= 0.98;
  const q = x * x + 1.75 * z * z + y * y - 1;
  return q * q * q - x * x * y * y * y - 0.1 * z * z * y * y * y < 0;
});
const LOLLY = { y: 0.2, r: 0.88, z: 0.4 };
const lolly = cast((x, y, z) => Math.pow(Math.hypot(x, y - LOLLY.y) / LOLLY.r, 2.7) + Math.pow(Math.abs(z) / LOLLY.z, 2.7) < 1);
// завитки шерсти: мягкие бугры на яйце
const CURLS = Array.from({ length: 34 }, (_, i) => { const y = 1 - ((i + 0.5) / 34) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963; return new V3(Math.cos(a) * r, y, Math.sin(a) * r); });
const NECK = new V3(0.80, 0.60, 0).normalize();          // шея: от груди вверх и вперёд, из той же светящейся шерсти
const wool = (d) => {
  let best = 0;
  for (const c of CURLS) { const k = 1 - Math.acos(Math.min(1, d.dot(c))) / 0.44; if (k > best) best = k; }
  const egg = 1 / Math.sqrt((d.x / 0.88) ** 2 + (d.y / 0.76) ** 2 + (d.z / 0.68) ** 2);
  const n = Math.max(0, Math.min(1, (d.dot(NECK) - 0.83) / 0.15));
  return egg * (1 + 0.44 * n * n * (3 - 2 * n)) * (0.86 + 0.2 * Math.sqrt(Math.max(0, best)));
};

export const SHAPES = {
  sphere: { name: "Шар", icon: '<circle cx="12" cy="12" r="8.2"/>', side: 1, mid: 0, r: () => 1 },
  heart: { name: "Сердце", icon: '<path d="M12 20 4.6 12.4a4.7 4.7 0 0 1 0-6.6 4.6 4.6 0 0 1 6.6 0l.8.9.8-.9a4.6 4.6 0 0 1 6.6 0 4.7 4.7 0 0 1 0 6.6z"/>', side: 0.78, mid: 0.16, flat: true, detail: 7, r: heart },
  lolly: { name: "Леденец", icon: '<circle cx="12" cy="8.6" r="6.4"/><path d="M12 15v7M12 8.6c1.6-.4 2.4 1.4 1 2.4-2 1.3-4.4-.4-4.2-2.8.3-2.7 3.4-4 5.8-2.9"/>', side: 0.84, mid: LOLLY.y, flat: true, swirl: true, detail: 6, r: lolly, parts: lollyParts, low: 1.42 },
  lamb: { name: "Барашек", icon: '<path d="M7 17.2a3.4 3.4 0 0 1-2.9-5.1 3.3 3.3 0 0 1 3-4.6 3.7 3.7 0 0 1 6.2-.7 3.3 3.3 0 0 1 3.4 3.2M7 17.2c1.6 1.2 3.400 1.200 5 .2 1.600.800 3.400.300 4.200-1.200M7.500 17.500V21M13.800 17.500V21M16.500 9.500c2.600-.8 4.500 1 4.900 4.500-1.900 1.500-4 1.200-5-.5"/>', side: 0.76, mid: 0, flat: true, detail: 8, r: wool, parts: lambParts, low: 1.18, shift: 0.24, fit: 0.86 },
};
export const shapeOf = (id) => (Object.hasOwn(SHAPES, id) ? id : "sphere");

// поверхность формы: точка и гладкая нормаль по направлению
export function surface(id) {
  const f = SHAPES[shapeOf(id)].r, t = new V3(), at = (d) => d.clone().multiplyScalar(f(d));
  return {
    at,
    normal(d) {
      const n = d.clone().normalize();
      if (id === "sphere") return n;
      const u = t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).clone().cross(n).normalize(), w = n.clone().cross(u), e = 0.07;
      const a = at(n.clone().addScaledVector(u, e).normalize()).sub(at(n.clone().addScaledVector(u, -e).normalize()));
      const b = at(n.clone().addScaledVector(w, e).normalize()).sub(at(n.clone().addScaledVector(w, -e).normalize()));
      const r = a.cross(b).normalize();
      return r.dot(n) < 0 ? r.negate() : r;
    },
  };
}
// таблица расстояний 128×64 для шейдера и снега (одна на форму)
const TW = 128, TH = 64, tables = {};
export function table(id) {
  if (id === "sphere") return null;
  if (tables[id]) return tables[id];
  const f = SHAPES[id].r, v = new Float32Array(TW * TH), half = new Uint16Array(TW * TH), d = new V3();
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    const a = ((i + 0.5) / TW - 0.5) * Math.PI * 2, b = ((j + 0.5) / TH) * Math.PI;
    v[j * TW + i] = f(d.set(Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)));
    half[j * TW + i] = THREE.DataUtils.toHalfFloat(v[j * TW + i]);
  }
  const make = () => {                                      // текстура — своя у каждого рисовальщика не нужна: three сам загрузит её в каждый
    const t = new THREE.DataTexture(half, TW, TH, THREE.RedFormat, THREE.HalfFloatType);
    t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  };
  return (tables[id] = {
    tex: make(),
    // расстояние до стекла в сторону точки (x, y, z)
    reach(x, y, z) {
      const l = Math.hypot(x, y, z) || 1, i = Math.floor((Math.atan2(z, x) / 6.2832 + 0.5) * TW) % TW, j = Math.min(TH - 1, Math.floor((Math.acos(y / l) / Math.PI) * TH));
      return v[j * TW + i];
    },
  });
}

// ---------- детали ----------
// каждая деталь — геометрия и её свечение (r, g, b); склеиваются в одну с плоскими гранями
function join(list) {
  const pos = [], nor = [], col = [];
  for (const [g0, c] of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.computeVertexNormals();
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(...c);
  }
  const g = new THREE.BufferGeometry();
  for (const [n, d] of [["position", pos], ["normal", nor], ["aC", col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, 3));
  return g;
}
function rod(a, b, r0, r1, n = 7) {
  const g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), n, 3);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}
function lollyParts() {
  const top = new V3(0, LOLLY.y - LOLLY.r + 0.06, 0), end = new V3(0, -1.42, 0);
  const ring = new THREE.TorusGeometry(0.075, 0.035, 6, 12).rotateX(Math.PI / 2).translate(0, LOLLY.y - LOLLY.r - 0.015, 0);
  return join([[rod(end, top, 0.055, 0.055, 9), [0.9, 0.5, 0.22]], [ring, [1.7, 0.8, 0.2]]]);
}
// труба по кривой pts с радиусами rs (между точками — плавно), n граней по кругу; концы закрыты
function limb(pts, rs, n = 8, steps = 14) {
  const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"), g = new THREE.TubeGeometry(c, steps, 1, n), p = g.attributes.position, m = rs.length - 1;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, o = c.getPointAt(u), t = c.getUtoTmapping(u) * m, k = Math.min(m - 1, Math.floor(t)), f = t - k, w = rs[k] + (rs[k + 1] - rs[k]) * f * f * (3 - 2 * f);
    for (let j = 0; j <= n; j++) { const q = i * (n + 1) + j; p.setXYZ(q, o.x + (p.getX(q) - o.x) * w, o.y + (p.getY(q) - o.y) * w, o.z + (p.getZ(q) - o.z) * w); }
  }
  return g;
}
// Барашек. Голова — по рисунку assets/ram.webp: точки рисунка (px от его середины) плюс глубина, грани между ними,
// светящиеся линии с узелками; рога растут из темени и закручиваются в стороны и назад.
function lambParts() {
  const FACE = [0.62, 0.23, 0.08], WOOL = [1.2, 0.5, 0.14], HOOF = [0.34, 0.13, 0.055], HORN = [1.5, 0.72, 0.2], LINE = [4.6, 2.9, 1.15], list = [];
  const K = 0.00142, F = new V3(0.94, -0.34, 0).normalize(), R = new V3(0, 1, 0).cross(F).normalize(), U = F.clone().cross(R), O = new V3(1.15, 0.63, 0);
  // x — вбок, y — как на рисунке вниз, d — вперёд
  const at = (x, y, d) => O.clone().addScaledVector(R, x * K).addScaledVector(U, (540 - y) * K).addScaledVector(F, d);
  const P = {
    top: [0, 324, 0.02], crown: [62, 333, 0], base: [176, 405, -0.09], temple: [172, 492, -0.10], brow: [86, 431, 0.11], mid: [0, 498, 0.19], eye: [66, 545, 0.17], cheek: [137, 610, -0.01],
    jaw: [94, 695, 0.15], nose: [0, 673, 0.31], lip: [0, 735, 0.33], mouth: [66, 764, 0.21], chin: [0, 807, 0.21], back: [0, 350, -0.26], side: [150, 480, -0.30], low: [104, 690, -0.14], throat: [0, 760, -0.06],
  };
  const T = "top crown brow|top brow mid|crown base brow|base temple brow|brow temple eye|brow eye mid|temple cheek eye|eye cheek jaw|eye jaw nose|eye nose mid|jaw mouth lip|jaw lip nose|mouth chin lip|top back crown|crown back base|base back side|base side temple|temple side cheek|cheek side low|cheek low jaw|jaw low mouth|mouth low throat|mouth throat chin|low side throat|side back throat";
  const E = "top crown|crown base|top brow|base brow|crown brow|base temple|brow temple|brow mid|brow eye|mid nose|temple cheek|eye cheek|eye jaw|eye nose|cheek jaw|jaw nose|jaw mouth|mouth chin";
  const dot = (p, r) => list.push([new THREE.IcosahedronGeometry(r, 1).translate(p.x, p.y, p.z), LINE]);
  for (const s of [1, -1]) {
    const q = (n) => at(P[n][0] * s, P[n][1], P[n][2]), out = (n) => at(P[n][0] * s, P[n][1], P[n][2] + 0.004);
    const tri = T.split("|").flatMap((t) => t.split(" ").flatMap((n) => q(n).toArray())), g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
    list.push([g, FACE]);
    for (const e of E.split("|")) { const [a, b] = e.split(" "); list.push([rod(out(a), out(b), 0.0055, 0.0055, 4), LINE]); }
    ["top", "crown", "base", "brow", "mid", "eye", "cheek", "jaw", "nose", "chin"].forEach((n) => dot(out(n), 0.0125));
    // глаз: верхнее веко, нижнее и зрачок лежат на грани «бровь — висок — уголок»
    const on = (x, y, d) => at(x * s, y, d);
    const up = [on(70, 540, 0.178), on(92, 497, 0.128), on(128, 480, 0.055), on(166, 488, -0.045)], dn = [on(70, 540, 0.178), on(98, 527, 0.125), on(132, 520, 0.052), on(148, 492, 0.005)];
    list.push([limb(up, [0.004, 0.012, 0.012, 0.003], 5, 10), LINE], [limb(dn, [0.004, 0.006, 0.006, 0.003], 5, 8), LINE]);
    dot(on(118, 508, 0.085), 0.019);
    // нос и улыбка: две плавные линии от носа
    list.push([limb([on(56, 686, 0.232), on(26, 712, 0.298), on(0, 742, 0.337)], [0.003, 0.008, 0.006], 5, 8), LINE], [limb([on(0, 742, 0.337), on(24, 770, 0.294), on(68, 765, 0.214)], [0.006, 0.008, 0.003], 5, 8), LINE]);
    // рог: основание между теменем и виском, дальше — спираль рисунка; плоскость спирали уходит вбок и назад
    const A = R.clone().multiplyScalar(s * 0.80).addScaledVector(F, -0.60), C = at(120 * s, 369, -0.06).addScaledVector(A, 0.255).addScaledVector(U, -0.15);
    const turn = [[2.62, 0.300, 0.098], [2.1, 0.290, 0.102], [1.5, 0.262, 0.098], [0.8, 0.212, 0.086], [0.1, 0.170, 0.072], [-0.7, 0.142, 0.061], [-1.5, 0.126, 0.052], [-2.3, 0.110, 0.043], [-3.1, 0.090, 0.034], [-4.0, 0.066, 0.025], [-4.9, 0.044, 0.016], [-5.6, 0.030, 0.008]];
    const N = 46, pts = turn.map(([a, r], i) => C.clone().addScaledVector(A, Math.cos(a) * r).addScaledVector(U, Math.sin(a) * r).addScaledVector(R, s * 0.012 * i));
    pts.unshift(at(96 * s, 392, -0.10));
    const rs = [0.085, ...turn.map((t) => t[2])], horn = limb(pts, rs, 7, N), hp = horn.attributes.position;
    list.push([horn, HORN]);
    for (let i = 4; i < N; i += 4) {                          // кольца рога — светящиеся линии с узелками
      const ring = Array.from({ length: 8 }, (_, j) => new V3().fromBufferAttribute(hp, i * 8 + j));
      for (let j = 0; j < 7; j++) list.push([rod(ring[j], ring[j + 1], 0.004, 0.004, 4), LINE]);
      if (i < 34) dot(ring[2], 0.011);
    }
    // ухо под рогом
    const ear = new THREE.IcosahedronGeometry(1, 1).scale(0.115, 0.03, 0.055); ear.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(1, 0, 0), A.clone().addScaledVector(U, -0.35).normalize()));
    const ep = at(206 * s, 520, -0.16); list.push([ear.translate(ep.x, ep.y, ep.z), FACE]);
    // ноги: спереди колено, сзади скакательный сустав; ниже пясть, бабка и раздвоенное копыто — все копыта на одной высоте
    const leg = (pts, rs) => {
      list.push([limb(pts.map(([x, y, z]) => new V3(x, y, z * s)), rs, 8, 18), FACE]);
      const [x, , z] = pts[pts.length - 1];
      for (const h of [1, -1]) list.push([new THREE.CylinderGeometry(0.052, 0.070, 0.125, 8).rotateY(Math.PI / 8).scale(1.3, 1, 0.72).translate(x + 0.018, -1.0975, z * s + h * 0.047), HOOF]);
      list.push([new THREE.CylinderGeometry(0.066, 0.072, 0.03, 8).rotateY(Math.PI / 8).scale(1.15, 1, 1.1).translate(x + 0.008, -1.03, z * s), HORN]);      // венчик над копытом
    };
    leg([[0.38, -0.40, 0.20], [0.43, -0.60, 0.25], [0.45, -0.75, 0.27], [0.445, -0.90, 0.27], [0.445, -1.03, 0.27]], [0.10, 0.118, 0.080, 0.060, 0.064]);
    leg([[-0.36, -0.38, 0.20], [-0.38, -0.58, 0.25], [-0.475, -0.76, 0.27], [-0.455, -0.90, 0.27], [-0.445, -1.03, 0.27]], [0.12, 0.150, 0.080, 0.061, 0.064]);
  }
  list.push([limb([new V3(-0.80, 0.24, 0), new V3(-0.94, 0.20, 0), new V3(-1.0, 0.04, 0)], [0.09, 0.105, 0.03], 8, 8), WOOL]);      // хвост
  return join(list);
}
