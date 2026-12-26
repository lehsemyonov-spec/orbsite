// «Подарить сферу»: записка на листе из конверта. Текст набирается рукописным шрифтом, буквы проступают, как чернила;
// к записке выбирается сфера. Всё нужное лежит в самой ссылке (link.js), получатель разбивает лёд (reveal.js).
import { pack } from "./link.js";

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const INK = 650;                                   // мс, проступание буквы (как в styles.css)

// Под полем лежит его двойник с тем же текстом: в нём новые буквы проступают; сам текст поля прозрачный.
function ink(field) {
  const twin = document.createElement("span"), wrap = document.createElement("span");
  twin.className = "ink__twin"; twin.setAttribute("aria-hidden", "true");
  wrap.className = "ink" + (field.tagName === "TEXTAREA" ? " ink--area" : "");
  field.replaceWith(wrap);
  wrap.append(twin, field);
  let chars = [], born = [], timer = 0;
  const scroll = () => { twin.scrollLeft = field.scrollLeft; twin.scrollTop = field.scrollTop; };
  function draw() {
    const now = performance.now(), out = [];
    let plain = "", young = false;
    chars.forEach((c, i) => {
      const age = now - born[i];
      if (age >= INK || c === "\n") { plain += c; return; }
      young = true;
      if (plain) { out.push(plain); plain = ""; }
      const s = document.createElement("span");
      s.className = "ink__new"; s.textContent = c;
      s.style.animationDelay = -age + "ms";
      out.push(s);
    });
    twin.replaceChildren(...out, plain + "\u200b");
    scroll();
    clearTimeout(timer);
    if (young) timer = setTimeout(draw, INK + 40);
  }
  function update() {
    const next = Array.from(field.value), now = performance.now();
    let a = 0, b = 0;
    while (a < next.length && a < chars.length && next[a] === chars[a]) a++;
    while (b < next.length - a && b < chars.length - a && next[next.length - 1 - b] === chars[chars.length - 1 - b]) b++;
    const fresh = next.length - a - b;             // вставленный текст проступает волной слева направо
    born = [...born.slice(0, a), ...Array.from({ length: fresh }, (_, i) => now + Math.min(i * 12, 700)), ...born.slice(born.length - b)];
    chars = next;
    draw();
    requestAnimationFrame(scroll);
  }
  field.addEventListener("input", update);
  field.addEventListener("scroll", scroll);
  ["keydown", "keyup", "blur", "focus", "pointerup"].forEach((t) => field.addEventListener(t, () => requestAnimationFrame(scroll)));
}

// onLook(sphere) — показать подарок глазами получателя; share() — отправка через сервер или null, если человек не вошёл;
// server — у сайта есть сервер
export function createGift({ reduced, onNew, onLook, share, server }) {
  const root = $("#gift"), sheet = $("#giftSheet"), form = $("#giftForm"), box = $("#giftLinkBox");
  const from = $("#giftFrom"), text = $("#giftText"), count = $("#giftCount"), picker = $("#giftSpheres"), none = $("#giftNone");
  const linkBtn = $("#giftLink"), linkNote = $("#giftLinkNote"), linkCopy = $("#giftLinkCopy"), linkShare = $("#giftLinkShare");
  const framed = window.self !== window.top;          // страница внутри чужой (предпросмотр): её адрес никому не отправить
  let list = [], chosen = null, shown = false;
  if (!reduced) [from, text].forEach(ink);

  function fill() {
    picker.replaceChildren(...list.map((d) => {
      const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span"), name = document.createElement("b");
      i.type = "radio"; i.name = "giftSphere"; i.checked = d === chosen;
      i.addEventListener("change", () => { chosen = d; });
      name.textContent = d.name || "Без имени";
      const orb = document.createElement("i");
      orb.className = "orb orb--" + (d.color || "amber");
      s.append(orb, name);
      l.append(i, s);
      return l;
    }));
    picker.hidden = !list.length;
    none.hidden = !!list.length;
    linkBtn.disabled = !list.length;
  }
  text.addEventListener("input", () => { count.textContent = text.value.length > 800 ? `${text.value.length} / 1000` : ""; });
  // ---------- ссылка ----------
  const gift = () => ({ name: chosen.name, text: chosen.text, color: chosen.color, form: chosen.form, figure: chosen.figure, bg: chosen.bg || "none", from: from.value.trim(), letter: text.value.trim() });
  const inside = () => !!(chosen.mediaKind || chosen.mediaBlob || chosen.voiceBlob || chosen.musicBlob || chosen.far);
  let link = "", made = "", job = 0;                  // link — готовая ссылка, made — для чего она сделана
  // ссылка готовится до нажатия «Скопировать»: в буфер обмена браузер пускает только сразу после нажатия
  async function makeLink() {
    const my = ++job, send = share(), g = gift(), want = JSON.stringify([chosen.id, chosen.at, !!send, g]), head = location.href.split("#")[0] + "#";
    const say = (t) => { if (my === job) linkNote.textContent = t; }, media = inside();
    if (want === made) return;
    link = made = "";
    lock(true);
    let note = "", url = "";
    if (send && media) {
      say("Готовим ссылку…");
      try {
        const r = await send(chosen, g.from, g.letter, (p) => say(`Отправляем файлы на сервер: ${Math.round(p * 100)} %`));
        url = head + "gift-s" + r.gift;
        if (r.big.length) note = `Слишком большой файл не поместился (${r.big.join(", ")}): сфера придёт без него.`;
      } catch (e) { note = e.code === "offline" ? "Нет связи, поэтому ссылка пока без фото и голоса." : e.code === "full" ? "На твоей полке закончилось место, поэтому ссылка будет без фото и голоса." : "Сервер не ответил, поэтому ссылка пока без фото и голоса."; }
    } else if (media) note = server ? "Чтобы по ссылке пришли фото, видео, голос и своя музыка, войди под своим ником: кнопка «Войти» на главном экране." : "Фото, видео, голос и своя музыка в ссылку не помещаются: сфера придёт без них. Они есть в видеооткрытке, её можно отправить отдельно.";
    if (!url) url = head + await pack(g);
    if (my !== job) return;
    link = url; if (!note || !send) made = want;
    say(note);
    lock(false);
  }
  const lock = (on) => { linkCopy.disabled = linkShare.disabled = on; };
  form.addEventListener("submit", (e) => { e.preventDefault(); openLink(); });
  function openLink() {
    if (!chosen) return;
    linkCopy.hidden = framed;
    linkShare.hidden = framed || !(navigator.share && window.matchMedia("(pointer: coarse)").matches);
    linkNote.textContent = framed ? "Это предпросмотр сайта. Отправить ссылку можно будет, когда сайт переедет на свой адрес." : "";
    if (!framed) makeLink().catch(() => { linkNote.textContent = "Не получилось сделать ссылку. Попробуй ещё раз."; });
    form.inert = true;
    box.hidden = false;
    if (reduced) gsap.set(box, { autoAlpha: 1 });
    else gsap.fromTo(box, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power2.out" });
    (framed ? $("#giftLinkLook") : linkCopy).focus({ preventScroll: true });
  }
  function closeLink() {
    if (box.hidden) return false;
    job++; lock(false);
    box.hidden = true;
    form.inert = false;
    linkBtn.focus({ preventScroll: true });
    return true;
  }
  linkCopy.addEventListener("click", async () => { linkNote.textContent = link && await copy(link) ? "Ссылка скопирована. Отправь её в любой мессенджер" : "Не получилось скопировать"; });
  linkShare.addEventListener("click", async () => {
    try { await navigator.share({ title: "Сфера для тебя", text: chosen.name ? `${chosen.name}, это тебе` : "Сфера для тебя", url: link }); }
    catch (e) { if (!e || e.name !== "AbortError") linkNote.textContent = "Поделиться не вышло. Скопируй ссылку"; }
  });
  $("#giftLinkLook").addEventListener("click", () => onLook({ ...gift(), ...(share() || framed ? { mediaKind: chosen.mediaKind, mediaBlob: chosen.mediaBlob, voiceBlob: chosen.voiceBlob, musicBlob: chosen.musicBlob, musicName: chosen.musicName } : {}) }));
  $("#giftLinkEdit").addEventListener("click", closeLink);
  async function copy(t) {
    try { await navigator.clipboard.writeText(t); return true; }
    catch (e) {
      const a = Object.assign(document.createElement("textarea"), { value: t });
      a.style.cssText = "position:fixed;opacity:0";
      box.append(a); a.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (x) { /* нельзя */ }
      a.remove();
      return ok;
    }
  }
  $("#giftNew").addEventListener("click", () => { if (shown) onNew(); });

  // ---------- показать / убрать ----------
  // pick — какую сферу выбрать: id или "new" (последняя); нет — как в прошлый раз
  function show(items, pick) {
    list = items.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    chosen = (pick === "new" && list[0]) || list.find((d) => d.id === pick) || list.find((d) => chosen && d.id === chosen.id) || list[0] || null;
    shown = true;
    box.hidden = true;
    form.inert = false;
    fill();
    gsap.killTweensOf([root, sheet]);
    root.hidden = false;
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: "power1.inOut" });
    if (reduced) gsap.set(sheet, { y: 0 });
    else gsap.fromTo(sheet, { y: 90 }, { y: 0, duration: 0.9, ease: "power3.out", delay: 0.1 });      // лист выходит из конверта
    if (window.matchMedia("(pointer: fine)").matches) gsap.delayedCall(0.6, () => { if (shown && box.hidden) text.focus({ preventScroll: true }); });
  }
  function hide() {                                // набранный текст остаётся: можно сходить за сферой и вернуться
    shown = false;
    gsap.killTweensOf([root, sheet]);
    gsap.set(root, { autoAlpha: 0 });
    root.hidden = true;
  }
  function fade() { if (shown) gsap.to(root, { autoAlpha: 0, duration: 0.5, onComplete: hide }); }
  return { show, hide, fade, openLink, closeLink };
}
