// Галерея: все дизайны из COLORS живьём, на одном холсте, в выбранной форме (shapes.js). Нажатие — выбор обоих.
import { COLORS } from "./crystal.js";
import { FORMS, shapeOf } from "./shapes.js";
import { makeLamps } from "./shelf.js";

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const CALM = 0.68;                               // насколько ярко горят сферы без наведения
const PAD = 56;                                  // px: холст шире сетки, чтобы свечение не обрезалось (как в styles.css)

export function createDesigns({ reduced }) {
  const root = $("#designs"), grid = $("#designsGrid"), canvas = $("#designsGl"), hint = $("#designsHint");
  const ids = Object.keys(COLORS);
  let gl = null, raf = 0, last = 0, form = "sphere", onPick = null, onClose = null;

  const cards = ids.map((id, i) => {
    const c = COLORS[id], b = document.createElement("button"), text = [["b", c.name], ["span", c.about]];
    b.type = "button"; b.className = "design";
    const slot = document.createElement("i"); slot.className = "design__slot orb orb--" + id;
    b.append(slot, ...text.map(([t, v]) => Object.assign(document.createElement(t), { textContent: v })));
    if (c.trial) b.append(Object.assign(document.createElement("em"), { textContent: "Пробный" }));
    const heat = (v) => { const l = gl && gl.lamps[i]; if (l) gsap.to(l, { hot: v, duration: 0.3, overwrite: "auto" }); };
    b.addEventListener("pointerenter", () => heat(1)); b.addEventListener("pointerleave", () => heat(CALM));
    b.addEventListener("focus", () => heat(1)); b.addEventListener("blur", () => heat(CALM));
    b.addEventListener("click", () => { const f = onPick; root.close(); if (f) f(id, form); });
    grid.append(b);
    return { b, slot, i };
  });
  const forms = FORMS.map(([id, f]) => {
    const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span");
    i.type = "radio"; i.name = "designsForm"; i.value = id;
    s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${f.icon}</svg>`;
    s.append(f.name);
    i.addEventListener("change", () => { form = id; paint(); });
    l.append(i, s);
    return l;
  });
  $("#designsForms").append(...forms);
  function paint() {
    if (!gl) return;
    ids.forEach((id, i) => gl.paint(i, id, form));
    layout();
  }
  function layout() {
    if (!gl || !root.open) return;
    const g = grid.getBoundingClientRect();
    gl.layout(g.width + PAD * 2, g.height + PAD * 2, cards.map(({ slot }) => { const r = slot.getBoundingClientRect(); return { x: r.left - g.left + r.width / 2 + PAD, y: r.top - g.top + r.height / 2 + PAD, r: r.width * 0.37 }; }));
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 1000 / 40) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // рисуем только то, что на экране: дизайнов много
    const h = window.innerHeight;
    cards.forEach(({ slot }, i) => { const r = slot.getBoundingClientRect(), l = gl.lamps[i]; l.shell.visible = l.halo.visible = r.bottom > -60 && r.top < h + 60; });
    gl.draw(now / 1000, dt);
  }
  root.addEventListener("close", () => {
    cancelAnimationFrame(raf);
    if (gl) { gl.lamps.forEach((l) => gsap.killTweensOf(l)); gl.set(0); }
    onPick = null;
    if (onClose) onClose();
  });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });
  $("#designsClose").addEventListener("click", () => root.close());
  window.addEventListener("resize", layout);

  // current — что выбрано сейчас; text — подсказка под заголовком
  function open({ current, form: now, text, pick, closed }) {
    form = shapeOf(now);
    forms.forEach((l) => { l.firstChild.checked = l.firstChild.value === form; });
    onPick = pick; onClose = closed || null;
    hint.textContent = text;
    cards.forEach(({ b }, i) => { if (ids[i] === current) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    root.showModal();
    root.scrollTop = 0;
    if (!gl) gl = makeLamps(canvas, reduced);
    root.classList.toggle("no-gl", !gl);                    // без WebGL остаются картинки
    if (!gl) return;
    gl.set(ids.length);
    ids.forEach((id, i) => { gl.paint(i, id, form); const l = gl.lamps[i]; l.k = 0; l.hot = CALM; gsap.to(l, { k: 1, duration: 0.7, delay: 0.1 + i * 0.09, ease: "sine.inOut" }); });
    layout();
    last = 0;
    raf = requestAnimationFrame(frame);
  }
  return { open };
}
