// Лёд на сфере-подарке: корка из толстых кусков поверх формы. crack — трещины вокруг удара, из них пробивается
// тёплый свет; burst — куски разлетаются и падают.
import * as THREE from "./vendor/three.module.min.js";
import { shellFragments } from "./sphere.js";

const V3 = THREE.Vector3, K = 1.07;              // корка чуть больше стекла
export function makeIce(form, lite) {
  const group = new THREE.Group(), time = { value: 0 };
  const pieces = shellFragments(lite ? 26 : 38, lite ? 5 : 8, 0.13, form).map((pc) => {
    // край куска светится по трещине: для наружных граней — расстояние до шва
    const n = pc.geo.attributes.position.count, e = new Float32Array(n * 3).fill(1), rim = new Set();
    const key = (a) => `${a.x.toFixed(3)},${a.y.toFixed(3)},${a.z.toFixed(3)};`;
    for (const [u, w] of pc.rim) { rim.add(key(u) + key(w)); rim.add(key(w) + key(u)); }
    pc.outer.forEach((v, t) => {                   // в shellPiece на каждый треугольник — 3 наружные вершины и 3 внутренние
      const seam = [[1, 2], [2, 0], [0, 1]].map(([a, b]) => rim.has(key(v[a]) + key(v[b])));
      for (let j = 0; j < 3; j++) for (let m = 0; m < 3; m++) e[(t * 6 + j) * 3 + m] = seam[m] ? (m === j ? 1 : 0) : 1;
    });
    e.fill(0.12, pc.outer.length * 18);            // торцы
    pc.geo.setAttribute("aE", new THREE.BufferAttribute(e, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide,
      uniforms: { uTime: time, uCrack: { value: 0 }, uA: { value: 1 }, uHome: { value: pc.home } },
      vertexShader: `attribute vec3 aE; uniform vec3 uHome; varying vec3 vP, vV, vE; void main() { vP = position + uHome; vE = aE; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = v.xyz; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float uTime, uCrack, uA; varying vec3 vP, vV, vE;
        float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        void main() {
          vec3 V = normalize(vV), N = normalize(cross(dFdx(vV), dFdy(vV))); if (dot(N, V) > 0.0) N = -N;
          float c = -dot(V, N), a = n(vP * 3.1), b = n(vP * 9.0 + a * 3.0), f = n(vP * 26.0);
          float frost = smoothstep(0.35, 0.8, a * 0.55 + b * 0.45), vein = pow(1.0 - abs(2.0 * n(vP * 5.0 + b) - 1.0), 14.0);
          vec3 R = reflect(V, N);
          float gl = pow(max(dot(R, normalize(vec3(-0.45, 0.75, 0.5))), 0.0), 26.0) * 1.5 + pow(max(dot(R, normalize(vec3(0.8, 0.1, 0.6))), 0.0), 40.0) * 0.8;
          vec3 col = mix(vec3(0.05, 0.12, 0.27), vec3(0.42, 0.60, 0.80), frost * 0.75) * (0.42 + 0.58 * max(dot(N, normalize(vec3(-0.4, 0.8, 0.5))), 0.0));
          col += vein * vec3(0.30, 0.42, 0.55) + pow(1.0 - c, 3.0) * vec3(0.30, 0.52, 0.85) + gl * vec3(0.85, 0.95, 1.0);
          col += step(0.93, f) * pow(0.5 + 0.5 * sin(uTime * 1.6 + a * 50.0), 8.0) * vec3(0.8, 0.95, 1.1);      // искры инея
          float e = min(vE.x, min(vE.y, vE.z)), w = fwidth(e) + 0.004;
          col += smoothstep(w * 1.8, 0.0, e) * vec3(0.10, 0.17, 0.24);
          float cr = uCrack * (smoothstep(0.045 + w * 1.5, 0.0, e) * 1.6 + exp(-e * 7.0) * 0.5) * (0.85 + 0.15 * sin(uTime * 5.0 + a * 9.0));
          col += cr * vec3(2.4, 1.05, 0.28);
          float al = clamp(0.60 + 0.34 * frost + 0.3 * (1.0 - c) + cr, 0.0, 1.0) * uA;
          gl_FragColor = linearToOutputTexel(vec4(col, al));
        }`,
    });
    const mesh = new THREE.Mesh(pc.geo, m);
    mesh.position.copy(pc.home).multiplyScalar(K); mesh.scale.setScalar(K);
    mesh.renderOrder = 5;
    group.add(mesh);
    return { mesh, m, home: mesh.position.clone(), dir: pc.home.clone().normalize(), crack: 0, v: new V3(), w: new V3() };
  });
  let flying = false;
  return {
    group,
    crack(d, n) {
      for (const p of pieces) {
        const a = Math.acos(Math.max(-1, Math.min(1, p.dir.dot(d)))), k = Math.max(0, 1 - a / (n * 0.95));
        p.crack = Math.min(1, p.crack + k * 1.3);
        if (k > 0) p.home.addScaledVector(p.dir, 0.018 * k);                    // куски чуть разошлись
      }
    },
    burst(d, reduced) {
      flying = true;
      for (const p of pieces) {
        p.crack = 1;
        if (reduced) continue;
        p.v.copy(p.dir).multiplyScalar(1.5 + Math.random() * 1.6).addScaledVector(d, 0.5);
        p.v.y += 0.7;
        p.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9);
      }
      return new Promise((res) => setTimeout(res, 1900));
    },
    step(dt, t) {
      time.value = t;
      for (const p of pieces) {
        const u = p.m.uniforms;
        u.uCrack.value += (p.crack - u.uCrack.value) * Math.min(1, dt * 7);
        if (flying) {
          p.v.y -= 4.2 * dt;
          p.mesh.position.addScaledVector(p.v, dt);
          p.mesh.rotation.x += p.w.x * dt; p.mesh.rotation.y += p.w.y * dt; p.mesh.rotation.z += p.w.z * dt;
          u.uA.value = Math.max(0, u.uA.value - dt * 0.62);
        } else p.mesh.position.lerp(p.home, Math.min(1, dt * 14));
      }
    },
    dispose() { group.removeFromParent(); pieces.forEach((p) => { p.mesh.geometry.dispose(); p.m.dispose(); }); },
  };
}
