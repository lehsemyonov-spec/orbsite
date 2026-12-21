import * as THREE from "./vendor/three.module.min.js";
import { shellFragments, makeRings, drawText, drawLights } from "./base.js";
const q = new URLSearchParams(location.search);
const W = +q.get("w") || 1280, H = +q.get("h") || 720, R = +q.get("r") || 250, CY = +q.get("cy") || H / 2, CX = +q.get("cx") || W / 2, STEPS = +q.get("steps") || 26;
const ren = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); ren.setSize(W, H); document.body.append(ren.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, .1, 100);
const D = Math.sqrt(1 + (H / (2 * R * Math.tan(Math.PI / 12))) ** 2); cam.position.z = D; cam.setViewOffset(W, H, W / 2 - CX, H / 2 - CY, W, H);
const ball = new THREE.Group(); scene.add(ball);

// ---- кристалл: грани-осколки, преломлённый луч проходит через огонь внутри
const pieces = shellFragments(72, 3, .055), pos = [], nor = [], shn = [], edg = [];
for (const pc of pieces) {
  const a = pc.geo.getAttribute("position"), sn = pc.home.clone().normalize();
  const rim = new Set(pc.rim.map(([u, w]) => k(u) + k(w)).concat(pc.rim.map(([u, w]) => k(w) + k(u))));
  for (let i = 0; i < a.count; i += 3) {
    const v = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(a, i + j).add(pc.home));
    if (v.some((p) => Math.abs(p.length() - 1) > .004)) continue;            // только внешняя поверхность
    const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(); if (n.dot(v[0]) < 0) n.negate();
    const on = [[1, 2], [2, 0], [0, 1]].map(([x, y]) => rim.has(k(v[x]) + k(v[y])));   // ребро напротив вершины — шов?
    v.forEach((p, j) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); shn.push(sn.x, sn.y, sn.z);
      const b = [0, 0, 0]; b[j] = 1; edg.push(...b.map((x, m) => on[m] ? x : 1)); });
  }
}
function k(a) { return `${a.x.toFixed(3)},${a.y.toFixed(3)},${a.z.toFixed(3)};`; }
const g = new THREE.BufferGeometry();
for (const [n, d] of [["position", pos], ["normal", nor], ["aS", shn], ["aE", edg]]) g.setAttribute(n, new THREE.Float32BufferAttribute(d, 3));
const U = { uCam: { value: new THREE.Vector3() }, uRot: { value: new THREE.Matrix3() }, uT: { value: 0 }, uCalm: { value: 0 }, uWarm: { value: 1 }, uC: { value: new THREE.Vector2(CX, H - CY) }, uR: { value: R } };
const shell = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U,
  vertexShader: `attribute vec3 aS; attribute vec3 aE; varying vec3 vP, vN, vS, vE;
    void main(){ vP=position; vN=normal; vS=aS; vE=aE; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
    uniform vec3 uCam; uniform mat3 uRot; uniform float uT,uCalm,uWarm,uR; uniform vec2 uC; varying vec3 vP,vN,vS,vE;
    float box(vec3 d, vec3 c, vec2 s){ vec3 x=normalize(cross(vec3(0,1,0),c)), y=cross(c,x); float w=dot(d,c); if(w<=0.) return 0.; vec2 p=abs(vec2(dot(d,x),dot(d,y))/w); return smoothstep(s.x*1.25,s.x*.8,p.x)*smoothstep(s.y*1.25,s.y*.8,p.y); }
    vec3 env(vec3 d){
      vec3 c=mix(vec3(.004,.006,.03),vec3(.02,.03,.11),smoothstep(-1.,.8,d.y));
      c+=vec3(.12,.2,.9)*exp(-pow((d.y+.22)*7.,2.))*1.1;
      c+=vec3(5.,5.2,6.)*box(d,normalize(vec3(-.8,.85,.5)),vec2(.10,.26));
      c+=vec3(7.,5.,2.8)*box(d,normalize(vec3(.95,.35,.35)),vec2(.045,.5));
      c+=vec3(2.4,1.3,.5)*box(d,normalize(vec3(.1,.95,-.5)),vec2(.7,.05));
      c+=vec3(.7,.9,2.4)*box(d,normalize(vec3(.1,-.8,.7)),vec2(.5,.09));
      return c; }
    // шёлковые завихрения: складки синусами (дёшево и на телефоне)
    vec4 fire(vec3 p){
      float r=length(p), a=1.5*(1.-r)+uT*.12; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
      vec3 q=p*1.45+vec3(.3,-uT*.05,.7); float f=1.;
      for(int i=0;i<5;i++){ q+=.62/f*sin(q.yzx*f*1.75+vec3(1.7,.4,2.6)*float(i)+uT*.17); f*=1.52; }
      float v=.5+.5*sin(q.x*3.3+q.y*2.4), w=.5+.5*sin(q.z*3.4-q.x*1.6);
      float rib=pow(v,6.5), m=smoothstep(.95,.55,r);
      vec3 hot=mix(vec3(.16,.006,.002),vec3(.85,.10,.006),smoothstep(.04,.5,rib)); hot=mix(hot,vec3(1.9,.62,.09),smoothstep(.4,.95,rib*(.4+.75*w)));
      hot=mix(hot,vec3(.42,.07,.04),.5*w*(1.-rib));
      return vec4(hot,(rib*2.6+.13*w)*m); }
    vec3 pal(float t){ return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67))); }
    void main(){
      vec3 P=vP, V=normalize(P-uCam), N=normalize(mix(vN,vS,.35));
      float e=min(vE.x,min(vE.y,vE.z)), wE=fwidth(e)*.7+.007, seam=smoothstep(wE*1.6,0.,e), bev=smoothstep(.12,0.,e);
      N=normalize(N+(normalize(P)-vS)*bev*1.1);
      float c=max(-dot(V,N),0.), F=.045+.955*pow(1.-c,4.5);
      vec3 refl=env(uRot*reflect(V,N));
      vec3 T=refract(V,N,1./1.42); float L=max(-2.*dot(P,T),.02);
      vec3 col=vec3(0.); float tr=1.; const int S=${STEPS}; float st=L/float(S), j=fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.2)))*43758.5);
      float sr=length(gl_FragCoord.xy-uC)/uR, calm=uCalm*smoothstep(.92,.5,sr);
      for(int i=0;i<S;i++){ vec4 f=fire(P+T*st*(float(i)+j)); float d=1.-exp(-f.a*st*4.6); col+=tr*d*f.rgb*1.05; tr*=1.-d*.9; }
      col*=1.-calm*.95; tr*=1.-calm*.93;
      // дальняя стенка: разный угол преломления для R/G/B — радуга на гранях
      vec3 Q=P+T*L, nb=-normalize(floor(normalize(Q)*4.5+.5)); vec3 o;
      for(int i=0;i<3;i++){ vec3 d=refract(T,normalize(nb-normalize(Q)*1.6),1.30+.055*float(i)); if(dot(d,d)<.01) d=reflect(T,nb); vec3 x=env(uRot*d); if(i==0)o.r=x.r; else if(i==1)o.g=x.g; else o.b=x.b; }
      vec3 tint=mix(vec3(.55,.75,1.25),vec3(1.25,.72,.36),uWarm);
      col+=tr*o*tint*.16;
      float edge=pow(1.-max(-dot(V,normalize(P)),0.),2.2);
      col+=mix(vec3(.25,.5,1.4),vec3(.95,.27,.04),uWarm)*edge*.5;
      col=mix(col,refl*.6,F)+refl*.05*(1.-calm*.8);
      float sh=.35+.65*pow(.5+.5*sin(dot(P,vec3(2.3,3.1,1.7))*2.6-uT*1.6),3.);
      col+=seam*(mix(vec3(.45,.9,1.8),vec3(1.7,.72,.16),uWarm)*sh*(.3+.8*edge)*(1.-calm*.8)+pal(dot(P,vec3(1.3,2.1,.7))+c*1.5)*(.08+.4*edge)*(1.-calm*.85));
      float al=clamp(.8+.2*max(edge,1.-tr)+seam*.3+calm*.2,0.,1.);
      gl_FragColor=vec4(col*al,al);
    }` }));
shell.material.premultipliedAlpha = true; shell.material.blending = THREE.CustomBlending; shell.material.blendSrc = THREE.OneFactor; shell.material.blendDst = THREE.OneMinusSrcAlphaFactor;
shell.renderOrder = 2; ball.add(shell);

const rings = makeRings(); rings.visible = q.get("rings") !== "0"; ball.add(rings);
// ---- золотой снег
const N = +q.get("snow") || 190, sp = new Float32Array(N * 3), sd = new Float32Array(N * 4);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < N * 4; i++) sd[i] = rnd();
const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(sp, 3)); sg.setAttribute("aD", new THREE.BufferAttribute(sd, 4));
const SU = { uK: { value: R / 250 * D / 5 }, uT: { value: 0 }, uCalm: U.uCalm };
const snow = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: SU,
  vertexShader: `attribute vec4 aD; uniform float uK,uT,uCalm; varying float vA,vR,vB; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); float big=step(.86,aD.w); vB=big; vR=aD.x*6.28+uT*(aD.y-.5);
    vA=(.3+.7*pow(.5+.5*sin(uT*(1.+2.*aD.z)+aD.y*40.),2.))*mix(1.,.8,big)*(1.-.9*uCalm*smoothstep(.95,.62,length(position.xy)))*mix(1.,.35,step(position.z,0.)*step(.5,big)); gl_PointSize=uK*(big>.5?19.+9.*aD.z:5.+6.*aD.z)*5./-m.z; gl_Position=projectionMatrix*m; }`,
  fragmentShader: `varying float vA,vR,vB; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=length(p), a;
    if(vB>.5){ float t=atan(p.y,p.x)+vR; float s=6.2832/6.; t=abs(mod(t,s)-s*.5); vec2 z=r*vec2(cos(t),sin(t)); z=r*vec2(cos(s*.5-t),sin(s*.5-t)); float arm=smoothstep(.075,.02,z.y)*step(z.x,.92);
      vec2 u=z-vec2(.52,0.); float br=smoothstep(.06,.015,abs(u.y-u.x*1.1))*step(0.,u.x)*step(u.x,.22); u=z-vec2(.26,0.); br+=smoothstep(.06,.015,abs(u.y-u.x*1.1))*step(0.,u.x)*step(u.x,.17); a=min(arm+br,1.)*1.1; }
    else a=pow(max(1.-r,0.),2.2)*1.7;
    gl_FragColor=vec4(vec3(1.9,1.25,.5)*a*vA,1.); }` }));
snow.renderOrder = 5; snow.frustumCulled = false; ball.add(snow);
// ---- текст
await Promise.all([document.fonts.load('600 120px "Cormorant Garamond"', "МамаMa")]);
const base = document.createElement("canvas"), tc = document.createElement("canvas"); base.width = base.height = tc.width = tc.height = 1024;
const real = CanvasRenderingContext2D.prototype.fillRect;                 // подложку теперь даёт само стекло
const lights = (() => { const g0 = base.getContext("2d"); let first = true; g0.fillRect = function (...a) { if (first) { first = false; return; } real.apply(this, a); };
  const l = drawText(base, q.get("name") || "Мама", q.get("text") || "С Новым годом! Пусть эта сфера греет тебя тёплыми вечерами.", true); delete g0.fillRect; return l; })();
const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace; tt.anisotropy = 8;
const text = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: tt, transparent: true, depthWrite: false, depthTest: false })); text.position.z = .36; text.renderOrder = 6; ball.add(text);
// ---- кадр: слой сферы → свечение → сведение с фоном
const mk = (w, h, s = 0) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: s });
const main = mk(W, H, 4), lv = [2, 4, 8, 16].map((d) => [mk(W / d | 0, H / d | 0), mk(W / d | 0, H / d | 0)]);
const fs = new THREE.Scene(), oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); fs.add(quad); quad.frustumCulled = false;
const vs = `varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const blur = new THREE.ShaderMaterial({ vertexShader: vs, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, b: { value: 0 } }, fragmentShader: `varying vec2 v; uniform sampler2D t; uniform vec2 d; uniform float b; void main(){ vec3 c=vec3(0.); float s=0.; for(int i=-6;i<=6;i++){ float w=exp(-float(i*i)/14.); vec3 x=min(texture2D(t,v+d*float(i)).rgb,vec3(6.)); if(b>.5){ float l=max(x.r,max(x.g,x.b)); x*=smoothstep(.55,1.5,l); } c+=x*w; s+=w; } gl_FragColor=vec4(c/s,1.); }` });
const bgT = q.get("bg") ? await new THREE.TextureLoader().loadAsync(q.get("bg")) : new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); bgT.colorSpace = THREE.SRGBColorSpace; bgT.needsUpdate = true;
const ba = (bgT.image.width / bgT.image.height) / (W / H), fx = q.get("fx") ? +q.get("fx") : .5;
const comp = new THREE.ShaderMaterial({ vertexShader: vs, uniforms: { m: { value: main.texture }, bg: { value: bgT }, k: { value: +q.get("glow") || 1 }, s: { value: new THREE.Vector4(Math.min(1, 1 / ba), Math.min(1, ba), Math.max(0, 1 - 1 / ba) * fx, Math.max(0, 1 - ba) * .5) }, dim: { value: +q.get("dim") || 1 }, ...Object.fromEntries(lv.map((l, i) => ["b" + i, { value: l[1].texture }])) },
  fragmentShader: `varying vec2 v; uniform sampler2D m,bg,b0,b1,b2,b3; uniform float k,dim; uniform vec4 s; void main(){ vec4 c=texture2D(m,v); vec3 g=texture2D(b0,v).rgb*.16+texture2D(b1,v).rgb*.18+texture2D(b2,v).rgb*.24+texture2D(b3,v).rgb*.34; vec3 x=c.rgb; x=mix(x,(x*(1.+x/6.))/(1.+x*.55),.75);
    gl_FragColor=vec4(texture2D(bg,v*s.xy+s.zw).rgb*dim*(1.-clamp(c.a,0.,1.))+x+g*k,1.);
#include <colorspace_fragment>\n }` });
function pass(mat, t) { quad.material = mat; ren.setRenderTarget(t); ren.render(fs, oc); }
window.draw = (t, yaw, pitch = 0, warm = 1) => {
  ball.rotation.set(pitch, yaw, 0); ball.updateMatrixWorld(); cam.updateMatrixWorld();
  U.uCam.value.copy(ball.worldToLocal(cam.position.clone())); U.uRot.value.setFromMatrix4(ball.matrixWorld); U.uT.value = SU.uT.value = t; U.uWarm.value = warm;
  U.uCalm.value = THREE.MathUtils.smoothstep(Math.cos(yaw), .25, .8); text.visible = Math.cos(yaw) > 0;
  for (let i = 0; i < N; i++) { const [a, b, c, d] = sd.subarray(i * 4, i * 4 + 4), an = a * 6.283 + t * (.12 + .2 * c), y = 1 - 2 * ((b + t * (.02 + .03 * d)) % 1), r = Math.sqrt(1 - y * y * .9) * (.25 + .65 * Math.sqrt(c)) * .9; sp.set([Math.cos(an) * r, y * .86, Math.sin(an) * r], i * 3); }
  sg.attributes.position.needsUpdate = true;
  drawLights(tc, base, lights, t); tt.needsUpdate = true;
  rings.children.forEach((p, i) => { const u = p.material.uniforms; u.uK.value = 1; u.uTime.value = t; u.uColor.value.set("#ffc46e"); p.rotation.z = t * (i ? -.07 : .11); });
  ren.setClearColor(0, 0); ren.setRenderTarget(main); ren.clear(); ren.render(scene, cam);
  let src = main.texture; lv.forEach(([a, b], i) => { const w = a.width, h = a.height; blur.uniforms.t.value = src; blur.uniforms.d.value.set(1 / w, 0); blur.uniforms.b.value = i ? 0 : 1; pass(blur, a); blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(0, 1 / h); blur.uniforms.b.value = 0; pass(blur, b); src = b.texture; });
  pass(comp, null); return ren.domElement.toDataURL("image/png").length;
};
window.ready = 1;
