// «Мои сферы»: стеллаж. Картинка с восемью потухшими сферами, поверх — огонь в первых N местах,
// по числу сохранённых сфер. Огонь настоящий (crystal.js) и мерцает; нажатие открывает сферу.
import * as THREE from "./vendor/three.module.min.js";
import { glowBlend, makeShell, makeParts, tintMatrix, dress } from "./crystal.js";
import { SHAPES, shapeOf } from "./shapes.js";
import { shellFragments } from "./sphere.js";

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
// места сфер на картинках, px: центры по x, строки (центр сферы, кромка полки), радиус огня
const WIDE = { w: 1536, h: 1024, x: [445, 662.5, 875.5, 1085], y: [[361, 484], [633, 763]], r: 79 };
const TALL = { w: 1024, h: 1536, x: [369, 652.5], y: [[387, 525], [656, 791], [923, 1058], [1190, 1324]], r: 87 };
const PER = 8;
const isNarrow = () => window.matchMedia("(max-width: 760px), (max-aspect-ratio: 4/5)").matches;      // как в styles.css
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c);

// ---------- живые сферы на одном холсте: стеллаж и галерея дизайнов ----------
// places — [{ x, y, r, plank }] в px холста; plank — кромка полки под сферой (нет — без отсвета на дереве)
export function makeLamps(canvas, reduced) {
  let ren;
  try { ren = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" }); } catch (e) { return null; }
  ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, 1, 0, -1, -1000, 1000);
  const cuts = {}, lamps = [], q = new THREE.Quaternion();
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // плавный спад без видимого края
  for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, `rgba(255,255,255,${Math.pow(1 - i / 10, 2.6).toFixed(3)})`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const soft = new THREE.CanvasTexture(c);
  const glow = (col, order) => { const s = new THREE.Sprite(glowBlend(new THREE.SpriteMaterial({ map: soft, color: col, opacity: 0, depthTest: false }))); s.renderOrder = order; scene.add(s); return s; };
  function drop(l) {
    scene.remove(l.shell);
    for (const o of [l.shell, l.parts]) if (o) { o.geometry.dispose(); o.material.dispose(); }
  }
  // стекло нужной формы на место прежнего
  function build(l, i, form) {
    if (l.form === form) return;
    const old = l.shell;
    if (old) drop(l);
    const pieces = cuts[form] || (cuts[form] = shellFragments(34, 2, 0.055, form));
    const shell = l.shell = makeShell(pieces, true, form), u = shell.material.uniforms;
    l.form = form; l.parts = makeParts(form, shell);
    if (l.parts) shell.add(l.parts);
    shell.visible = true;
    // плоские формы и барашек смотрят на зрителя и лишь покачиваются, шар крутится
    shell.rotation.set(SHAPES[form].flat ? 0.05 : 0.12, SHAPES[form].flat ? 0 : i * 1.9 + 0.6, 0);
    if (old) { shell.position.copy(old.position); shell.scale.copy(old.scale); }
    u.uWarm.value = 1; u.uSteps.value = 24;      // сферы маленькие — можно подробнее
    // камера смотрит на каждую сферу прямо, где бы она ни стояла
    shell.onBeforeRender = () => {
      q.copy(shell.quaternion).invert();
      u.uCam.value.set(0, 0, 30).applyQuaternion(q);
      u.uRot.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(shell.quaternion));
      shell.material.uniformsNeedUpdate = true;
    };
    if (l.parts) l.parts.onBeforeRender = () => { shell.onBeforeRender(); l.parts.material.uniformsNeedUpdate = true; };
    scene.add(shell);
  }
  function set(n) {
    while (lamps.length > n) { const l = lamps.pop(); drop(l); scene.remove(l.halo, l.wood); l.halo.material.dispose(); l.wood.material.dispose(); }
    while (lamps.length < n) {
      const i = lamps.length, l = { halo: glow("#ff8a2e", 1), wood: glow("#ffa04a", 2), k: 0, hot: 0, ph: i * 1.37 };
      build(l, i, "sphere");
      lamps.push(l);
    }
  }
  return {
    lamps, set,
    paint(i, color, form) {
      const l = lamps[i], m = tintMatrix(color);
      build(l, i, shapeOf(form));
      dress(l.shell, color);
      l.halo.material.color.set("#ff8a2e").applyMatrix3(m); l.wood.material.color.set("#ffa04a").applyMatrix3(m);
    },
    layout(W, H, places) {
      ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, 3800 / H));      // длинная галерея на телефоне: холст не больше допустимого
      ren.setSize(W, H, false);
      cam.right = W; cam.bottom = -H; cam.updateProjectionMatrix();
      lamps.forEach((l, i) => {
        const p = places[i];
        const f = SHAPES[l.form], k = p.r * (l.form === "sphere" ? 1 : p.plank ? 0.8 : 0.92) * (f.fit || 1);
        l.shell.position.set(p.x - k * (f.shift || 0), -p.y + k * (0.5 * ((f.low || 1) - 1) - (f.drop || 0)), 0); l.shell.scale.setScalar(k);
        l.halo.position.set(p.x, -p.y, -500); l.halo.scale.setScalar(p.r * 5.2);
        l.wood.position.set(p.x, -(p.plank || 1e5) + p.r * 0.1, 500); l.wood.scale.set(p.r * 4.4, p.r * 0.85, 1);
      });
    },
    draw(t, dt) {
      for (const l of lamps) {
        // мерцание: спокойное разгорание и угасание, у каждой сферы своё; под курсором горит ровно и ярче
        const w = reduced ? 0.6 : Math.pow(0.5 + 0.5 * Math.sin(t * 2.1 + l.ph), 1.6), b = w + (1.15 - w) * l.hot, u = l.shell.material.uniforms;
        u.uTime.value = t + l.ph * 9; u.uK.value = l.k; u.uBoost.value = -0.62 + 1.05 * b;
        if (!reduced) { if (SHAPES[l.form].flat) l.shell.rotation.y = 0.42 * Math.sin(t * 0.5 + l.ph); else l.shell.rotation.y += dt * 0.16; }
        l.halo.material.opacity = l.k * (0.12 + 0.5 * b); l.wood.material.opacity = l.k * (0.1 + 0.4 * b);
      }
      ren.render(scene, cam);
    },
    dispose() { set(0); soft.dispose(); ren.dispose(); },
  };
}

const HOLD = 3000;                                 // мс: сколько держать палец на сфере
const HOW = window.matchMedia("(hover: none)").matches ? "Зажми на 3 секунды" : "Правая кнопка мыши", COMMA = HOW[0] === "З" ? ", чтобы" : ":";

// подарок ли это: got — пометка, from и letter есть только у подарков (до пометки они сохранялись без неё)
export const isGot = (v) => !!(v.got || v.from || v.letter);

export function createShelf({ reduced, onOpen, onNew, onBackup, onGift, onDelete, guest, onLogin }) {
  const root = $("#shelf"), canvas = $("#shelfGl"), spots = $("#shelfSpots"), note = $("#shelfNote");
  const pager = $("#shelfPager"), prev = $("#shelfPrev"), next = $("#shelfNext"), pageEl = $("#shelfPage");
  const tabs = [$("#shelfMine"), $("#shelfGot")];
  let all = [], tab = "mine", list = [], page = 0, places = [], shown = false, gl = null, raf = 0, last = 0, busy = false;

  // ---------- места на экране (картинка — object-fit: cover по центру) ----------
  const safe = $("#shelfSafe");                          // «Сферы хранятся только в этом браузере»
  function layout() {
    const M = isNarrow() ? TALL : WIDE, W = window.innerWidth, H = window.innerHeight;
    const k = Math.max(W / M.w, H / M.h), ox = (W - M.w * k) / 2, oy = (H - M.h * k) / 2;
    places = [];
    for (const [cy, py] of M.y) for (const x of M.x) places.push({ x: ox + x * k, y: oy + cy * k, r: M.r * k, plank: oy + py * k });
    [...spots.children].forEach((b, i) => {
      const p = places[i], s = Math.max(48, p.r * 2.3);
      Object.assign(b.style, { left: p.x - s / 2 + "px", top: p.y - s / 2 + "px", width: s + "px", height: s + "px" });
      b.style.setProperty("--name-y", p.plank - p.y + s / 2 + "px");
      b.style.setProperty("--name-w", M.r * k * 2.5 + "px");
    });
    if (gl) gl.layout(W, H, places);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    if (now - last < 1000 / 40) return;                      // для мерцания хватает 40 кадров/с — бережём батарею
    last = now;
    gl.draw(now / 1000, dt);
  }

  // ---------- окошко у сферы: подарить или удалить ----------
  const menu = $("#shelfMenu"), mGift = $("#shelfMenuGift"), mDel = $("#shelfMenuDel"), mName = $("#shelfMenuName");
  let target = null, from = null, held = false, finger = false, sureT = 0, release = null;      // held — палец держали: отпускание сферу не открывает
  function calm() { clearTimeout(sureT); mDel.classList.remove("is-confirm"); mDel.textContent = tab === "got" ? "Убрать с полки" : "Удалить"; }
  function closeMenu(focus) { if (menu.hidden) return; menu.hidden = true; calm(); if (focus && from) from.focus({ preventScroll: true }); target = from = null; }
  function menuAt(b, d) {
    if (busy || !shown) return;
    target = d; from = b;
    calm();
    mName.textContent = d.name || "Без имени";
    mGift.hidden = tab === "got";                            // подаренное дальше не дарим
    menu.hidden = false;
    const r = b.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight, right = r.left + r.width * 0.72;
    menu.style.left = Math.max(10, Math.min(window.innerWidth - w - 10, right)) + "px";
    menu.style.top = Math.max(10, Math.min(window.innerHeight - h - 10, r.top + r.height * 0.4)) + "px";
    (mGift.hidden ? mDel : mGift).focus({ preventScroll: true });
  }
  // палец держат на сфере: вокруг неё замыкается кольцо, замкнулось — открывается окошко
  function hold(b, d, e) {
    if (release) release();
    const x = e.clientX, y = e.clientY, id = e.pointerId;
    b.style.setProperty("--hold", HOLD + "ms");
    b.classList.add("is-held");
    const slow = setTimeout(() => { held = true; }, 500);    // держали заметно дольше касания — это не нажатие
    const t = setTimeout(() => { held = true; release(); if (navigator.vibrate) navigator.vibrate(25); menuAt(b, d); }, HOLD);
    const move = (v) => { if (v.pointerId === id && Math.hypot(v.clientX - x, v.clientY - y) > 14) release(); };
    const end = (v) => { if (v.pointerId === id) release(); };
    release = () => { clearTimeout(t); clearTimeout(slow); b.classList.remove("is-held"); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); release = null; };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  }
  mGift.addEventListener("click", () => { const d = target; if (!d || busy) return; closeMenu(); onGift(d); });
  mDel.addEventListener("click", async () => {
    if (!target) return;
    if (!mDel.classList.contains("is-confirm")) { mDel.classList.add("is-confirm"); mDel.textContent = tab === "got" ? "Точно убрать?" : "Точно удалить?"; sureT = setTimeout(calm, 4000); return; }
    const d = target;
    closeMenu();
    if (await onDelete(d)) { all = all.filter((v) => v.id !== d.id); sort(); fill(true); }
  });
  window.addEventListener("pointerdown", (e) => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); }, true);
  window.addEventListener("resize", () => closeMenu());
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { e.stopImmediatePropagation(); closeMenu(true); } }, true);
  menu.addEventListener("contextmenu", (e) => e.preventDefault());
  menu.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!mGift.hidden) (document.activeElement === mGift ? mDel : mGift).focus(); }
    if (e.key === "Tab") closeMenu(true);
  });

  // ---------- содержимое ----------
  function fill(instant) {
    const pages = Math.max(1, Math.ceil(list.length / PER));
    page = Math.max(0, Math.min(page, pages - 1));
    const part = list.slice(page * PER, page * PER + PER);
    root.classList.toggle("is-empty", !list.length);
    const got = tab === "got", gifts = all.filter(isGot).length;
    tabs.forEach((t, i) => { const on = (i === 1) === got; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; });
    tabs[1].textContent = gifts ? `Мне подарили · ${gifts}` : "Мне подарили";
    // на телефоне над сферами место только на одну строку
    const first = pages > 1 ? `Полка ${page + 1} из ${pages}.` : "Нажми: открыть.";
    if (isNarrow()) note.textContent = got ? (list.length ? `${first} Зажми: убрать` : "Здесь появятся подаренные тебе сферы")
      : list.length ? `${first} Зажми: подарить, удалить` : "Собери первую сферу, и она загорится";
    else if (got) note.textContent = list.length ? `Нажми на сферу, чтобы открыть подарок ещё раз. ${HOW}${COMMA} убрать` : "Здесь появятся сферы, которые тебе подарят по ссылке";
    else note.textContent = list.length
      ? `${list.length} ${plural(list.length, "сфера", "сферы", "сфер")}. Нажми на сферу, чтобы открыть. ${HOW}${COMMA} подарить или удалить`
      : "Здесь пока темно. Собери первую сферу, и она загорится";
    safe.hidden = !list.length || !guest();       // не вошёл: сферы живут только в этом браузере
    spots.replaceChildren(...part.map((d, i) => {
      const b = document.createElement("button"), s = document.createElement("span");
      b.type = "button"; b.className = "shelf__spot";
      b.setAttribute("aria-label", `Открыть сферу: ${d.name || "без имени"}`);
      s.textContent = d.name || "";
      b.append(s);
      const heat = (v) => { const l = gl && gl.lamps[i]; if (l) gsap.to(l, { hot: v, duration: 0.3, overwrite: "auto" }); };
      b.addEventListener("pointerenter", () => heat(1)); b.addEventListener("pointerleave", () => heat(0));
      b.addEventListener("focus", () => heat(1)); b.addEventListener("blur", () => heat(0));
      b.addEventListener("click", (e) => { if (held) { held = false; e.preventDefault(); return; } open(d, i); });
      // правая кнопка мыши (или клавиша меню) — окошко «Подарить / Удалить»; на телефоне — зажать пальцем
      b.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!finger) menuAt(b, d); });
      b.addEventListener("pointerdown", (e) => { held = false; finger = e.pointerType !== "mouse"; if (finger && e.isPrimary) hold(b, d, e); });
      return b;
    }));
    pager.hidden = pages < 2;
    pageEl.textContent = `${page + 1} из ${pages}`;
    prev.disabled = page === 0; next.disabled = page === pages - 1;
    if (gl) {
      gl.set(part.length);
      part.forEach((d, i) => gl.paint(i, d.color, d.form));
      gl.lamps.forEach((l, i) => {                          // загораются по очереди
        gsap.killTweensOf(l);
        l.hot = 0; l.k = instant ? 1 : 0;
        if (!instant) gsap.to(l, { k: 1, duration: 0.9, delay: 0.25 + i * 0.12, ease: "sine.inOut" });
      });
    }
    layout();
  }
  function open(d, i) {
    if (busy || !shown || !menu.hidden) return;
    busy = true;
    const p = places[i];
    root.style.transformOrigin = `${p.x}px ${p.y}px`;
    if (gl && gl.lamps[i]) gsap.to(gl.lamps[i], { hot: 1.6, duration: 0.4, overwrite: "auto" });
    // камера приближается к выбранной сфере
    gsap.to(root, { scale: reduced ? 1 : 2.4, autoAlpha: 0, duration: 0.75, ease: "power2.in", onComplete: () => { hide(); } });
    onOpen(d);
  }
  function turn(d) { closeMenu(); page += d; fill(); }
  function pick(t) { if (busy || t === tab) return; tab = t; page = 0; sort(); fill(); }
  function sort() { list = all.filter((v) => isGot(v) === (tab === "got")).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); }      // новые — первыми
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => pick(i ? "got" : "mine"));
    t.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); pick(i ? "mine" : "got"); tabs[1 - i].focus(); } });
  });
  prev.addEventListener("click", () => turn(-1));
  next.addEventListener("click", () => turn(1));
  $("#shelfNew").addEventListener("click", () => { if (!busy && shown) onNew(); });
  $("#shelfBackup").addEventListener("click", () => { if (!busy && shown) onBackup(); });
  window.addEventListener("resize", () => { if (shown) layout(); });

  // want — какая полка: "mine" | "got"; не сказано — та же, что была, а если своих сфер нет, то с подарками
  $("#shelfLogin").addEventListener("click", () => onLogin());
  function show(items, want) {
    all = items.slice();
    tab = want || (!all.some((v) => !isGot(v)) && all.length ? "got" : tab);
    sort();
    gsap.killTweensOf(root);
    busy = false; shown = true;
    root.hidden = false;
    gsap.set(root, { scale: 1 });
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: "power1.inOut" });
    if (!gl) gl = makeLamps(canvas, reduced);
    root.classList.toggle("no-gl", !gl);                    // без WebGL мерцает простое свечение из CSS
    fill();
    cancelAnimationFrame(raf);
    if (gl) { last = 0; raf = requestAnimationFrame(frame); }
  }
  function hide() {
    if (release) release();
    closeMenu();
    shown = false; busy = false;
    cancelAnimationFrame(raf);
    gsap.killTweensOf(root);
    gsap.set(root, { autoAlpha: 0, scale: 1 });
    root.hidden = true;
    if (gl) { gl.lamps.forEach((l) => gsap.killTweensOf(l)); gl.set(0); }
  }
  // плавно убрать (под ним уже другой экран)
  function fade() { if (!shown) return; busy = true; gsap.to(root, { autoAlpha: 0, duration: 0.5, onComplete: hide }); }
  return { show, hide, fade, get tab() { return tab; } };
}
