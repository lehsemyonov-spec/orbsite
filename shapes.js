// Формы сферы: шар и всё, что можно собрать вместо него. Форма — это расстояние от центра до стекла в каждую сторону
// (из центра должна быть видна вся поверхность). По нему гнутся осколки и грани, а шейдер огня (crystal.js) узнаёт,
// где стекло кончается, из таблицы table. Ножки, рога и палочка — отдельные детали (parts), они появляются со стеклом.
//   side — размер сторон с текстом и фото; mid — где их середина по высоте; flat — плоская форма: если сторон три,
//   она поворачивается так, чтобы к каждой стороне снова встать лицом; span — на сколько форма шире шара.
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
const wool = (d) => {
  let best = 0;
  for (const c of CURLS) { const k = 1 - Math.acos(Math.min(1, d.dot(c))) / 0.44; if (k > best) best = k; }
  const egg = 1 / Math.sqrt((d.x / 0.88) ** 2 + (d.y / 0.76) ** 2 + (d.z / 0.68) ** 2);
  return egg * (0.86 + 0.2 * Math.sqrt(Math.max(0, best)));
};

export const SHAPES = {
  sphere: { name: "Шар", icon: '<circle cx="12" cy="12" r="8.2"/>', side: 1, mid: 0, r: () => 1 },
  heart: { name: "Сердце", icon: '<path d="M12 20 4.6 12.4a4.7 4.7 0 0 1 0-6.6 4.6 4.6 0 0 1 6.6 0l.8.9.8-.9a4.6 4.6 0 0 1 6.6 0 4.7 4.7 0 0 1 0 6.6z"/>', side: 0.78, mid: 0.16, flat: true, detail: 7, r: heart },
  lolly: { name: "Леденец", icon: '<circle cx="12" cy="8.6" r="6.4"/><path d="M12 15v7M12 8.6c1.6-.4 2.4 1.4 1 2.4-2 1.3-4.4-.4-4.2-2.8.3-2.7 3.4-4 5.8-2.9"/>', side: 0.84, mid: LOLLY.y, flat: true, swirl: true, detail: 6, r: lolly, parts: lollyParts, low: 1.42 },
  lamb: { name: "Барашек", icon: '<path d="M7 17.2a3.4 3.4 0 0 1-2.9-5.1 3.3 3.3 0 0 1 3-4.6 3.7 3.7 0 0 1 6.2-.7 3.3 3.3 0 0 1 3.4 3.2M7 17.2c1.6 1.2 3.400 1.200 5 .2 1.600.800 3.400.300 4.200-1.200M7.500 17.500V21M13.800 17.500V21M16.500 9.500c2.600-.8 4.500 1 4.900 4.500-1.900 1.500-4 1.200-5-.5"/>', side: 0.76, mid: 0, flat: true, detail: 8, r: wool, parts: lambParts, low: 1.12 },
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
function lambParts() {
  const FACE = [0.95, 0.36, 0.13], GOLD = [2.3, 1.2, 0.34], TUFT = [1.5, 0.62, 0.16], list = [];
  const ball = (x, y, z, r, d = 2) => new THREE.IcosahedronGeometry(r, d).translate(x, y, z);
  list.push([new THREE.IcosahedronGeometry(1, 3).scale(0.23, 0.33, 0.2).rotateZ(0.42).translate(1.02, 0.2, 0), FACE], [ball(1.17, -0.02, 0, 0.13), FACE]);
  list.push([ball(0.88, 0.53, 0, 0.17), TUFT], [ball(1.02, 0.5, 0, 0.11), TUFT]);
  for (const s of [1, -1]) {
    // рог: спираль сбоку головы, к концу тоньше и дальше от неё
    const pts = Array.from({ length: 30 }, (_, i) => { const k = i / 29, a = 1.7 + k * 8.2, r = 0.3 * (1 - 0.72 * k); return new V3(0.9 + Math.cos(a) * r, 0.33 + Math.sin(a) * r, s * (0.2 + 0.2 * k)); });
    const N = 60, horn = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, 1, 8), p = horn.attributes.position, c = horn.parameters.path;
    for (let i = 0; i <= N; i++) {                           // труба сужается, на ней кольца
      const o = c.getPointAt(i / N), w = 0.088 * (1 - 0.72 * (i / N)) * (i % 4 ? 1 : 0.8);
      for (let j = 0; j <= 8; j++) { const n = i * 9 + j; p.setXYZ(n, o.x + (p.getX(n) - o.x) * w, o.y + (p.getY(n) - o.y) * w, o.z + (p.getZ(n) - o.z) * w); }
    }
    list.push([horn, GOLD]);
    list.push([ball(1.2, 0.22, s * 0.13, 0.036, 1), [5, 4, 2.6]]);                                              // глаз
    for (const x of [-0.42, 0.4]) list.push([rod(new V3(x * 1.06, -1.02, s * 0.26), new V3(x, -0.42, s * 0.24), 0.07, 0.115), FACE]);
  }
  list.push([new THREE.IcosahedronGeometry(0.17, 2).translate(-0.93, 0.22, 0), TUFT]);             // хвост
  return join(list);
}
