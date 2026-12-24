// Формы сферы: шар и всё, что можно собрать вместо него. Форма — это расстояние от центра до стекла в каждую сторону
// (из центра должна быть видна вся поверхность). По нему гнутся осколки и грани, а шейдер огня (crystal.js) узнаёт,
// где стекло кончается, из таблицы table. Ножки, рога и палочка — отдельные детали (parts), они появляются со стеклом.
//   side — размер сторон с текстом и фото; mid — где их середина по высоте; flat — плоская форма: если сторон три,
//   она поворачивается так, чтобы к каждой стороне снова встать лицом; low — докуда доходит вниз; shift — сдвиг влево, чтобы форма
//   с головой справа стояла посередине; fit — во сколько раз уменьшить, чтобы вся поместилась;
//   drop — сдвиг вниз; mesh — своя сетка (иначе грани шара, detail — насколько мелкие); piece — какому осколку принадлежит грань.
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
// баран: длинное тело с ровной спиной, короткая шея, мягкие завитки шерсти
const CURLS = Array.from({ length: 54 }, (_, i) => { const y = 1 - ((i + 0.5) / 54) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963; return new V3(Math.cos(a) * r, y, Math.sin(a) * r); });
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const torso = cast((x, y, z) => {
  const b = (Math.pow(Math.pow(Math.abs(x + 0.04) / 1.02, 2.7) + Math.pow(Math.abs(y + 0.03 * x) / 0.6, 2.4) + Math.pow(Math.abs(z) / 0.52, 2.4), 1 / 2.5) - 1) * 0.55;
  // шея — капсула от плеч к затылку, к голове уже
  const ax = 0.66, ay = 0.24, bx = 1.10, by = 0.57, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  const n = Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t, z * 1.08) - (0.285 - 0.10 * t);
  return smin(b, n, 0.16) < 0;
});
const wool = (d) => {
  let best = 0;
  for (const c of CURLS) { const k = 1 - Math.acos(Math.min(1, d.dot(c))) / 0.34; if (k > best) best = k; }
  return torso(d) * (0.93 + 0.1 * Math.sqrt(best));
};
// яблоко: ямки сверху и снизу, книзу уже, снизу пять мягких долей
const apple = (d) => {
  const a = Math.acos(Math.max(-1, Math.min(1, d.y))), b = Math.PI - a, low = Math.max(0, -d.y);
  return 0.99 * (1 - 0.44 * Math.exp(-((a / 0.46) ** 2)) - 0.20 * Math.exp(-((b / 0.36) ** 2))) * (1 + 0.095 * d.y) * (1 + 0.03 * low * low * Math.cos(5 * Math.atan2(d.z, d.x)));
};
// ёлочка: четыре яруса (верх, низ, радиус внизу), каждый — конус с чуть вогнутым скатом
const TIERS = [[1.12, 0.46, 0.40], [0.80, 0.04, 0.60], [0.42, -0.40, 0.78], [0.0, -0.86, 0.95]];
const fir = cast((x, y, z) => { const p = Math.hypot(x, z); return TIERS.some(([a, b, w]) => y < a && y > b && p < w * Math.pow((a - y) / (a - b), 0.88)); });
// звезда: пять лучей, от середины к краю тоньше
const STAR = { out: 1.24, in: 0.60, z: 0.46 };
const starEdge = (a) => {                                    // край звезды в направлении a (верхний луч — π/2)
  const s = Math.PI / 5; let t = Math.abs(((((a - Math.PI / 2) % (2 * s)) + 3 * s) % (2 * s)) - s);
  const x1 = STAR.out, x2 = STAR.in * Math.cos(s), y2 = STAR.in * Math.sin(s);
  return (x1 * y2) / (y2 * Math.cos(t) + (x1 - x2) * Math.sin(t));
};
const star = cast((x, y, z) => { const p = Math.hypot(x, y) / starEdge(Math.atan2(y, x)); return p < 1 && Math.abs(z) < STAR.z * (1 - Math.pow(p, 1.35)); });
// шишка: яйцо, на нём ровные ряды чешуек вразбежку; каждая приподнята к нижнему краю и заострена книзу
const CONE = { rows: 10, cells: 10, tip: 0.42, seam: 0.004 };
const coneU = (row, turn) => { const x = (turn + 1 + ((row % 2) * 0.5) / CONE.cells) * CONE.cells; return [Math.floor(x) % CONE.cells, (x - Math.floor(x)) * 2 - 1]; };
// нижний край ряда row в направлении turn (доля оборота)
const coneEdge = (row, turn) => (row < 0 ? 0 : row >= CONE.rows - 1 ? Math.PI : (Math.PI / CONE.rows) * (row + 1 + CONE.tip * (Math.cos(Math.PI * coneU(row, turn)[1]) * 0.5)));
const coneCell = (d, shift = 0) => {
  const a = Math.acos(Math.max(-1, Math.min(1, d.y))) - shift, turn = Math.atan2(d.z, d.x) / (Math.PI * 2);
  let row = 0; while (row < CONE.rows - 1 && a > coneEdge(row, turn)) row++;
  const top = coneEdge(row - 1, turn), [cell, u] = coneU(row, turn);
  return { row, cell, u, v: Math.max(0, Math.min(1, (a - top) / (coneEdge(row, turn) - top))) };
};
const cone = (d) => {
  const e = 1 / Math.sqrt((d.x * d.x + d.z * d.z) / 0.41 + (d.y * d.y) / 0.94), c = coneCell(d), end = Math.sin(((c.row + 0.6) / CONE.rows) * Math.PI);
  return e * (1 + 0.10 * d.y) * (0.93 + (0.04 + 0.21 * end) * Math.pow(c.v, 1.4) * (1 - 0.75 * c.u * c.u));
};
// сетка тел вращения: кольца на углах от верха (число или функция от доли оборота), n отрезков в кольце
function rings(list, n) {
  const at = (f, j) => { const a = typeof f === "function" ? f(j / n > 0.5 ? j / n - 1 : j / n) : f; return new V3(Math.sin(a) * Math.cos((j / n) * Math.PI * 2), Math.cos(a), Math.sin(a) * Math.sin((j / n) * Math.PI * 2)); }, out = [];
  for (let i = 0; i + 1 < list.length; i++) for (let j = 0; j < n; j++) {
    const p = at(list[i], j), q = at(list[i], j + 1), u = at(list[i + 1], j), w = at(list[i + 1], j + 1);
    if (i > 0) out.push([p, q, w]);
    if (i + 2 < list.length) out.push([p, w, u]);
  }
  return out;
}
const firMesh = (lite) => {
  const cut = TIERS.map(([, b, w]) => Math.atan2(w, b)), marks = [0, 0.05], e = 0.008;
  cut.forEach((c, i) => { const from = marks[marks.length - 1], k = lite ? 3 : 5; for (let q = 1; q < k; q++) marks.push(from + ((c - e - from) * q) / k); marks.push(c - e, c + e); });
  const last = marks[marks.length - 1]; for (let q = 1; q <= 4; q++) marks.push(last + ((Math.PI - last) * q) / 4);
  return rings(marks, lite ? 24 : 40);
};
const coneMesh = (lite) => {
  const marks = [0], e = CONE.seam, k = lite ? 3 : 4;
  for (let i = 0; i < CONE.rows; i++) {
    const end = i === CONE.rows - 1;
    for (let q = 1; q < k; q++) marks.push((t) => { const a = coneEdge(i - 1, t) + e, b = coneEdge(i, t) - e; return a + ((b - a) * q) / k; });
    if (end) marks.push(Math.PI); else marks.push((t) => coneEdge(i, t) - e, (t) => coneEdge(i, t) + e);
  }
  return rings(marks, CONE.cells * (lite ? 4 : 6));
};
const starMesh = (lite) => {
  const out = [], n = lite ? 5 : 10;
  for (let i = 0; i < 10; i++) for (const s of [1, -1]) {
    const pt = (j) => { const a = Math.PI / 2 + (j * Math.PI) / 5, w = j % 2 ? STAR.in : STAR.out; return new V3(Math.cos(a) * w, Math.sin(a) * w, 0); };
    const A = new V3(0, 0, s * STAR.z), B = pt(i), C = pt(i + 1), at = (u, v) => A.clone().multiplyScalar(1 - (u + v) / n).addScaledVector(B, u / n).addScaledVector(C, v / n);
    for (let u = 0; u < n; u++) for (let v = 0; u + v < n; v++) {
      const t = [[at(u, v), at(u + 1, v), at(u, v + 1)]];
      if (u + v < n - 1) t.push([at(u + 1, v), at(u + 1, v + 1), at(u, v + 1)]);
      for (const x of t) out.push((s > 0 ? x : [x[0], x[2], x[1]]).map((p) => p.normalize()));
    }
  }
  return out;
};
const starPiece = (c) => { const k = Math.floor((((Math.atan2(c.y, c.x) - Math.PI / 2) / (Math.PI / 5)) % 10 + 10) % 10); const q = (Math.hypot(c.x, c.y) / starEdge(Math.atan2(c.y, c.x))) * (STAR.z / Math.max(Math.abs(c.z), 1e-4)); return `${k} ${c.z > 0} ${q / (1 + q) > 0.6}`; };
const firPiece = (c) => { const a = Math.acos(c.y), t = TIERS.findIndex(([, b, w]) => a < Math.atan2(w, b) + 0.008), n = [4, 6, 8, 10][t] || 6; return t + " " + Math.floor(((Math.atan2(c.z, c.x) / (Math.PI * 2) + 1 + t * 0.07) * n) % n); };

export const SHAPES = {
  sphere: { name: "Шар", icon: '<circle cx="12" cy="12" r="8.2"/>', side: 1, mid: 0, r: () => 1 },
  heart: { name: "Сердце", icon: '<path d="M12 20 4.6 12.4a4.7 4.7 0 0 1 0-6.6 4.6 4.6 0 0 1 6.6 0l.8.9.8-.9a4.6 4.6 0 0 1 6.6 0 4.7 4.7 0 0 1 0 6.6z"/>', side: 0.78, mid: 0.16, flat: true, detail: 7, r: heart },
  lamb: { name: "Барашек", icon: '<path d="M7 17.2a3.4 3.4 0 0 1-2.9-5.1 3.3 3.3 0 0 1 3-4.6 3.7 3.7 0 0 1 6.2-.7 3.3 3.3 0 0 1 3.4 3.2M7 17.2c1.6 1.2 3.400 1.200 5 .2 1.600.800 3.400.300 4.200-1.200M7.500 17.500V21M13.800 17.500V21M16.500 9.500c2.600-.8 4.500 1 4.900 4.500-1.900 1.500-4 1.200-5-.5"/>', side: 0.66, mid: 0, flat: true, detail: 9, r: wool, parts: lambParts, low: 1.12, shift: 0.24, fit: 0.9 },
  star: { name: "Звезда", icon: '<path d="m12 3.200 2.700 5.600 6.100.8-4.500 4.300 1.100 6.100L12 17l-5.400 3 1.100-6.100-4.500-4.300 6.100-.8z"/>', side: 0.7, mid: 0, flat: true, mesh: starMesh, piece: starPiece, r: star, drop: 0.08, fit: 0.95 },
  fir: { name: "Ёлочка", icon: '<path d="M12 3 8.400 8.200h2L6.600 13h2.200L5 18.400h14L15.200 13h2.200l-3.800-4.800h2zM12 18.400V21.500"/>', side: 0.62, mid: -0.3, mesh: firMesh, piece: firPiece, r: fir, parts: firParts, drop: 0.13, fit: 0.9 },
  cone: { name: "Шишка", icon: '<path d="M12 5c3.600 0 5.600 3 5.600 6.700 0 4.200-2.600 8.300-5.600 9.300-3-1-5.600-5.100-5.600-9.300C6.400 8 8.400 5 12 5zM12 5V2.500M7 9.200c1.700 1.700 3.300 1.700 5 0 1.700 1.700 3.300 1.700 5 0M6.600 13c1.800 1.600 3.600 1.600 5.400 0 1.800 1.600 3.600 1.600 5.400 0M8 16.800c1.300 1.200 2.700 1.200 4 0 1.300 1.200 2.700 1.200 4 0"/>', side: 0.72, mid: -0.02, mesh: coneMesh, piece: (c) => { const k = coneCell(c, CONE.seam); return k.row === 0 || k.row === CONE.rows - 1 ? k.row + " " + (k.cell >> 1) : k.row + " " + k.cell; }, r: cone, parts: coneParts, drop: 0.08, fit: 0.95 },
  apple: { name: "Яблоко", icon: '<path d="M12 7.6c-1.6-1.300-3.600-1.400-5.200-.2-2.400 1.900-2.300 6 -.6 9 1.200 2.200 2.900 3.600 4.600 3.100.8-.2 1.600-.2 2.400 0 1.700.5 3.400-.9 4.600-3.100 1.700-3 1.800-7.100-.6-9-1.600-1.200-3.600-1.100-5.200.2zM12 7.600c0-1.800.5-3 1.600-4M12.400 5.600c1.500.4 3.200-.3 3.900-1.900-1.600-.5-3.300.2-3.900 1.900z"/>', side: 0.9, mid: -0.04, detail: 7, r: apple, parts: appleParts, drop: 0.05 },
  lolly: { name: "Леденец", gone: true, icon: '<circle cx="12" cy="8.6" r="6.4"/><path d="M12 15v7M12 8.6c1.6-.4 2.4 1.4 1 2.4-2 1.3-4.4-.4-4.2-2.8.3-2.7 3.4-4 5.8-2.9"/>', side: 0.84, mid: LOLLY.y, flat: true, swirl: true, detail: 6, r: lolly, parts: lollyParts, low: 1.42 },
};
// формы для выбора; gone — убранные: их больше не предлагаем, но сохранённые сферы остаются такими
export const FORMS = Object.entries(SHAPES).filter(([, f]) => !f.gone);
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
const LINE = [4.6, 2.9, 1.15], LEAF = [1.5, 0.62, 0.18], STEM = [0.8, 0.32, 0.11];
// лист: две половинки с прожилкой; от a к b, w — ширина, up — куда выгнут
function leaf(list, a, b, w, up) {
  const dir = b.clone().sub(a), side = dir.clone().cross(up).normalize(), n = 7, tri = [];
  const at = (k, s) => a.clone().addScaledVector(dir, k).addScaledVector(up, 0.10 * Math.sin(k * Math.PI) - Math.abs(s) * 0.05).addScaledVector(side, s * w * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.8)), 0.9));
  for (let i = 0; i < n; i++) for (const s of [1, -1]) { const p = at(i / n, 0), q = at((i + 1) / n, 0), u = at(i / n, s), v = at((i + 1) / n, s); tri.push(p, q, v, p, v, u); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(tri.flatMap((p) => p.toArray()), 3));
  list.push([g, LEAF]);
  list.push([limb(Array.from({ length: 6 }, (_, i) => at(i / 5, 0)), [0.009, 0.006, 0.002], 4, 8), LINE]);
  for (let i = 1; i < n - 1; i++) for (const s of [1, -1]) list.push([rod(at(i / n, 0), at((i + 0.8) / n, s * 0.8), 0.0045, 0.0025, 4), LINE]);
}
function appleParts() {
  const list = [], up = new V3(-0.35, 0.55, 0.76).normalize();
  list.push([limb([new V3(0, 0.60, 0), new V3(0.01, 0.84, 0), new V3(0.09, 1.10, 0.02)], [0.035, 0.032, 0.05], 7, 10), STEM]);
  leaf(list, new V3(0.02, 0.88, 0), new V3(0.62, 1.10, 0.06), 0.19, up);
  return join(list);
}
function firParts() {
  const list = [], dot = (x, y, z, r, c = LINE) => list.push([new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), c]);
  list.push([limb([new V3(0, -0.80, 0), new V3(0, -1.08, 0)], [0.13, 0.16], 8, 3), STEM], [new THREE.CylinderGeometry(0.16, 0.16, 0.01, 8).translate(0, -1.08, 0), STEM]);
  // шарики на краях ярусов
  TIERS.forEach(([, b, w], t) => { const n = [5, 7, 9, 11][t]; for (let i = 0; i < n; i++) { const a = ((i + t * 0.5) / n) * Math.PI * 2; dot(Math.cos(a) * w * 0.955, b + 0.004, Math.sin(a) * w * 0.955, 0.036, i % 2 ? LINE : [4.2, 1.1, 0.5]); } });
  // звезда на макушке: объёмная, с двух сторон
  const tri = [], C = new V3(0, 1.22, 0), pt = (j) => { const a = Math.PI / 2 + (j * Math.PI) / 5, w = j % 2 ? 0.075 : 0.18; return new V3(Math.cos(a) * w, 1.22 + Math.sin(a) * w, 0); };
  for (let j = 0; j < 10; j++) for (const s of [1, -1]) tri.push(C.clone().setZ(s * 0.055), pt(j), pt(j + 1));
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(tri.flatMap((p) => p.toArray()), 3));
  list.push([g, [2.7, 1.6, 0.6]]);
  for (let j = 0; j < 10; j++) list.push([rod(pt(j), pt(j + 1), 0.007, 0.007, 4), LINE]);
  return join(list);
}
function coneParts() {
  const list = [];
  list.push([limb([new V3(0, 0.92, 0), new V3(0, 1.08, 0), new V3(0, 1.24, 0)], [0.06, 0.045, 0.05], 7, 8), STEM]);
  // две веточки с иголками, зеркально
  for (const s of [1, -1]) {
    const at = (k) => new V3(s * (0.03 + 0.62 * k), 1.10 + 0.13 * Math.sin(k * 2.6) - 0.10 * k * k, 0.02);
    list.push([limb([0, 0.33, 0.66, 1].map(at), [0.022, 0.014, 0.006], 5, 10), STEM]);
    for (let i = 1; i < 15; i++) for (let j = 0; j < 4; j++) {
      const p = at(i / 14), a = (j / 4) * Math.PI * 2 + i * 0.7, l = 0.20 * (1 - 0.45 * (i / 14));
      list.push([rod(p, p.clone().add(new V3(s * l * 0.75, Math.sin(a) * l * 0.75, Math.cos(a) * l * 0.75)), 0.007, 0.002, 4), i % 3 ? LEAF : LINE]);
    }
  }
  return join(list);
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
  const FACE = [0.62, 0.23, 0.08], WOOL = [1.2, 0.5, 0.14], HOOF = [0.34, 0.13, 0.055], HORN = [1.5, 0.72, 0.2], list = [];
  const h = 0.86, K = 0.00142 * h, F = new V3(0.955, -0.30, 0).normalize(), R = new V3(0, 1, 0).cross(F).normalize(), U = F.clone().cross(R), O = new V3(1.30, 0.62, 0);
  // x — вбок, y — как на рисунке вниз, d — вперёд
  const at = (x, y, d) => O.clone().addScaledVector(R, x * K).addScaledVector(U, (540 - y) * K).addScaledVector(F, d * h);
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
    const A = R.clone().multiplyScalar(s * 0.80).addScaledVector(F, -0.60), C = at(120 * s, 369, -0.06).addScaledVector(A, 0.255 * h).addScaledVector(U, -0.15 * h);
    const turn = [[2.62, 0.300, 0.098], [2.1, 0.290, 0.102], [1.5, 0.262, 0.098], [0.8, 0.212, 0.086], [0.1, 0.170, 0.072], [-0.7, 0.142, 0.061], [-1.5, 0.126, 0.052], [-2.3, 0.110, 0.043], [-3.1, 0.090, 0.034], [-4.0, 0.066, 0.025], [-4.9, 0.044, 0.016], [-5.6, 0.030, 0.008]];
    const N = 46, pts = turn.map(([a, r], i) => C.clone().addScaledVector(A, Math.cos(a) * r * h).addScaledVector(U, Math.sin(a) * r * h).addScaledVector(R, s * 0.012 * h * i));
    pts.unshift(at(96 * s, 392, -0.10));
    const rs = [0.085, ...turn.map((t) => t[2])].map((x) => x * h), horn = limb(pts, rs, 7, N), hp = horn.attributes.position;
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
      for (const c of [1, -1]) list.push([new THREE.CylinderGeometry(0.052, 0.070, 0.125, 8).rotateY(Math.PI / 8).scale(1.3, 1, 0.72).translate(x + 0.018, -1.0975, z * s + c * 0.047), HOOF]);
      list.push([new THREE.CylinderGeometry(0.066, 0.072, 0.03, 8).rotateY(Math.PI / 8).scale(1.15, 1, 1.1).translate(x + 0.008, -1.03, z * s), HORN]);      // венчик над копытом
    };
    leg([[0.54, -0.30, 0.18], [0.58, -0.55, 0.22], [0.60, -0.74, 0.23], [0.595, -0.90, 0.23], [0.595, -1.03, 0.23]], [0.12, 0.125, 0.080, 0.060, 0.064]);
    leg([[-0.62, -0.26, 0.18], [-0.62, -0.52, 0.23], [-0.74, -0.74, 0.24], [-0.715, -0.90, 0.24], [-0.70, -1.03, 0.24]], [0.16, 0.165, 0.080, 0.061, 0.064]);
  }
  list.push([limb([new V3(-0.98, 0.26, 0), new V3(-1.10, 0.18, 0), new V3(-1.12, -0.06, 0)], [0.07, 0.085, 0.035], 8, 8), WOOL]);      // хвост
  return join(list);
}
