// Тёмный фон со снежинками: они мягко загораются и гаснут. Стоит за сферой в подарке во льду и в окне «Ваша сфера»
// без фона. В подарке снизу поднимается рука (assets/hand-up.webp): в холодном свете льда синяя, от зажжённой сферы теплеет.
import * as THREE from "./vendor/three.module.min.js";

const HAND = { w: 460, h: 660, x: 222, tip: 40 };          // картинка руки: размер, середина ладони по x, верх пальцев
export function createNight({ hand, small, still }) {
  const v = (x) => ({ value: x });
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
  const m = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { T: v(0), size: v(new THREE.Vector2(1, 1)), C: v(new THREE.Vector3(0, 0, 1)), hand: v(null), box: v(new THREE.Vector4(0, 0, 1, 1)), hk: v(0), warm: v(0), power: v(1), fall: v(1), pan: v(new THREE.Vector2()), tone: v(new THREE.Color("#ffbf6a")) },
    vertexShader: `varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `varying vec2 v; uniform vec2 size; uniform vec3 C, tone; uniform vec4 box; uniform sampler2D hand; uniform float T, hk, warm, power, fall; uniform vec2 pan;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      // шестилучевая снежинка с веточками, радиус 1
      float flake(vec2 p, float w) {
        float r = length(p), s = 1.0472, t = abs(mod(atan(p.y, p.x), s) - s * 0.5); vec2 z = r * vec2(cos(s * 0.5 - t), sin(s * 0.5 - t));
        float a = smoothstep(w, w * 0.3, z.y) * step(z.x, 0.95);
        vec2 u = z - vec2(0.55, 0.0); a += smoothstep(w, w * 0.3, abs(u.y - u.x * 1.2)) * step(0.0, u.x) * step(u.x, 0.22);
        u = z - vec2(0.28, 0.0); a += smoothstep(w, w * 0.3, abs(u.y - u.x * 1.2)) * step(0.0, u.x) * step(u.x, 0.17);
        return min(a, 1.0) * smoothstep(1.05, 0.9, r);
      }
      void main() {
        vec2 px = vec2(v.x, 1.0 - v.y) * size; float d = length(px - C.xy) / C.z; px += pan * size; float m = min(size.x, size.y * 1.3);
        vec3 glow = mix(vec3(0.035, 0.06, 0.15), tone * 0.09, warm);
        vec3 col = vec3(0.0020, 0.0017, 0.0045) + vec3(0.004, 0.0045, 0.013) * (1.0 - v.y * 0.5) + glow * power * (exp(-d * d * 0.24) + 0.55 * exp(-d * d * 1.1));
        vec3 snow = mix(vec3(0.55, 0.75, 1.15), vec3(1.05, 0.88, 0.72), warm * 0.7);
        for (int i = 0; i < 3; i++) {                        // три слоя: мелкие дальше, крупные ближе
          float I = float(i), cell = m * (0.075 + 0.055 * I); vec2 q = px / cell; q.y -= T * (0.035 + 0.02 * I); q.x += 0.25 * sin(T * 0.11 + I * 2.0 + q.y * 0.2);
          vec2 g = floor(q); float r1 = h(g + I * 31.0), r2 = h(g + 57.0 + I), r3 = h(g + 91.0 + I);
          vec2 p = fract(q) - 0.5 - 0.36 * (vec2(r1, r2) - 0.5); float s = 0.055 + 0.13 * r3 * r3, a = r1 * 6.28 + T * (r2 - 0.5) * 0.25;
          p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / s;
          float blink = pow(0.5 + 0.5 * sin(T * (0.45 + 0.75 * r2) + r3 * 40.0), 2.2), big = step(0.10, s);
          float f = mix(exp(-dot(p, p) * 3.0), flake(p, max(0.09, 2.2 / (s * cell))), big) + 0.22 * exp(-dot(p, p) * 1.1);
          col += snow * f * step(0.42, h(g + 13.0 + I)) * (0.05 + 0.95 * blink) * (0.34 - 0.06 * I) * fall;
        }
        if (hk > 0.0) {
          vec2 q = (px - box.xy) / box.zw;
          if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
            vec3 c = texture2D(hand, vec2(q.x, 1.0 - q.y)).rgb; float l = dot(c, vec3(0.45, 0.45, 0.1));
            c *= smoothstep(0.012, 0.07, max(c.r, max(c.g, c.b))); vec3 lit = mix(vec3(0.42, 0.68, 1.25) * pow(l, 1.35) * 1.25, mix(c, tone * l * 1.9, 0.35), warm);
            float near = 0.35 + 0.65 * smoothstep(1.0, 0.0, q.y);                       // ближе к сфере светлее
            float cover = smoothstep(0.03, 0.12, max(c.r, max(c.g, c.b)));
            col = mix(col, vec3(0.0), cover * 0.9 * hk) + lit * near * hk;
          }
        }
        gl_FragColor = vec4(col + (h(v * 911.0 + fract(T)) - 0.5) * 0.0012, 1.0);
      }`,
  });
  const u = m.uniforms, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  quad.frustumCulled = false; scene.add(quad);
  let tex = null, dead = false;
  if (hand) new THREE.TextureLoader().load("assets/hand-up.webp", (t) => { if (dead) return t.dispose(); t.colorSpace = THREE.SRGBColorSpace; tex = u.hand.value = t; });
  return {
    texture: rt.texture, u,
    hand: 1,                                                // яркость руки: плавно меняют снаружи
    // spot — центр и радиус сферы на экране
    layout(W, H, spot, low) {
      const k = Math.min(1, (small ? 1100 : 1600) / Math.max(W, H));
      rt.setSize(Math.round(W * k), Math.round(H * k));
      u.size.value.set(W, H); u.C.value.set(spot.x, spot.y, spot.r);
      const top = spot.y + spot.r * Math.max(1.1, low), s = Math.max(spot.r * 1.75 / (HAND.w * 0.62), Math.min((H - top) / 520, spot.r * 2.3 / (HAND.w * 0.62)));
      u.box.value.set(spot.x - HAND.x * s, top - HAND.tip * s, HAND.w * s, HAND.h * s);
    },
    update(renderer, t, warm, tone) {
      u.T.value = still ? 5 : t; u.warm.value = warm; u.tone.value.copy(tone); u.hk.value = tex ? this.hand : 0;
      renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
    },
    dispose() { dead = true; rt.dispose(); if (tex) tex.dispose(); m.dispose(); quad.geometry.dispose(); },
  };
}
