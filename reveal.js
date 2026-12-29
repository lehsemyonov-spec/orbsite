// Подарок глазами получателя: сфера во льду → три удара → тот же ролик, что в открытке → слова и записка.
// Сферу и лёд рисует конструктор (sphere.js: showSaved(..., frozen) и hit), здесь — текст, кнопки и порядок.
import { toYou } from "./you.js";

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const HINT = ["Сфера замёрзла в дороге. Коснись её, чтобы разбить лёд", "Внутри что-то светится. Ещё раз", "Почти. Последний удар"];

// onKept(d) — подарок открыт, поставить его на полку «Мне подарили»; onShelf() — открыть её; onDelete() — убрать с полки
export function createReveal({ reduced, onHit, onKept, onShelf, onDelete, onAnswer, onClose }) {
  const root = $("#reveal"), cold = $("#revealCold"), warm = $("#revealWarm"), btn = $("#revealHit"), hint = $("#revealHint");
  const letter = $("#revealLetter"), keep = $("#revealKeep"), load = $("#revealLoad"), loadText = $("#revealLoadText"), loadSkip = $("#revealLoadSkip"), note = $("#revealNote"), film = $("#revealFilm"), save = $("#revealSave"), del = $("#revealDel"), err = $("#revealErr");
  // mode: new — по ссылке; kept — с полки; preview — смотрит даритель; ready — фото и голос уже приехали
  let builder = null, mode = "new", preview = false, ready = null, turn = 0;
  const place = () => {
    if (root.hidden || !builder) return;
    const s = builder.spot, d = s.r * 2.3;
    Object.assign(btn.style, { left: s.x - d / 2 + "px", top: s.y - d / 2 + "px", width: d + "px", height: d + "px" });
    root.style.setProperty("--under", s.y + s.r * 1.25 + "px");
  };
  window.addEventListener("resize", () => requestAnimationFrame(place));
  btn.addEventListener("click", (e) => {
    const r = btn.getBoundingClientRect(), key = !e.detail;      // с клавиатуры — удар чуть сбоку от середины
    builder.hit(key ? r.left + r.width * 0.42 : e.clientX, key ? r.top + r.height * 0.4 : e.clientY);
  });
  // удар прошёл: n — какой по счёту
  function struck(n, last) {
    onHit(n, last);
    if (navigator.vibrate) navigator.vibrate(last ? [30, 40, 90] : 25);
    if (!last) {
      gsap.fromTo(hint, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 });
      hint.textContent = HINT[n];
      return;
    }
    btn.hidden = true;
    gsap.to(cold, { autoAlpha: 0, duration: 0.35, onComplete: () => { cold.hidden = true; } });
    const my = turn, wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
    (async () => {
      await wait(reduced ? 0.4 : 1.7);
      let late = true;
      await Promise.race([Promise.resolve(ready).catch(() => {}).then(() => { late = false; }), wait(0.3)]);
      if (late && my === turn) {
        // ролик ждёт файлы: без них подарок неполный. Совсем медленная сеть — человек может не ждать
        load.hidden = false; loadSkip.hidden = true;
        const later = setTimeout(() => { if (my === turn) loadSkip.hidden = false; }, 15000);
        await Promise.race([Promise.resolve(ready).catch(() => {}), new Promise((r) => { loadSkip.onclick = r; })]);
        clearTimeout(later);
        load.hidden = true;
      }
      if (my !== turn) return;
      if (mode === "new") toShelf(my);
      if (!reduced) await builder.playGift();
      if (my !== turn || root.hidden) return;
      warm.hidden = false;
      gsap.set(warm, { autoAlpha: 1 });
      gsap.fromTo([...warm.children].filter((x) => !x.hidden), { autoAlpha: 0, y: reduced ? 0 : 16 }, { autoAlpha: 1, y: 0, duration: 0.7, stagger: 0.16, ease: "power2.out" });
      $("#revealT2").focus({ preventScroll: true });
    })();
  }
  // подарок сам встаёт на полку: ничего не потеряется, даже если закрыть страницу
  function toShelf(my) {
    note.textContent = "";
    Promise.resolve(onKept()).then((own) => { if (my === turn) note.textContent = own ? "" : "Подарок уже на твоей полке."; })
      .catch(() => { if (my === turn) { if (!gone) err.textContent = "Не получилось поставить подарок на полку: в браузере нет места или он закрыт для записи. Сохрани ссылку или скачай ролик."; err.hidden = false; } });
  }
  // m — "new" | "kept" | "preview"
  function show(b, d, m, coming) {
    builder = b; mode = m; preview = m === "preview"; ready = coming; turn++; load.hidden = true; gone = false; loadText.textContent = "Достаём то, что внутри…";
    $("#revealT").textContent = d.name ? `${d.name}, ${toYou(d.many)}` : d.many ? "Это вам" : "Это тебе";
    $("#revealFrom").textContent = d.from ? `Подарок. От кого: ${d.from}` : d.many ? "Вам прислали подарок" : "Тебе прислали подарок";
    hint.textContent = HINT[0];
    $("#revealT2").textContent = d.from ? `С теплом, ${d.from}` : "Тепло дошло";
    for (const t of [$("#revealT"), $("#revealT2")]) t.classList.toggle("is-long", t.textContent.length > 26);
    $("#revealPeek").hidden = !preview;
    letter.textContent = d.letter || "";
    letter.hidden = !d.letter;
    keep.textContent = preview ? "Вернуться" : "Моя полка";
    keep.hidden = m === "kept"; note.textContent = ""; del.hidden = m !== "kept"; save.hidden = preview; resetDel(); save.textContent = "Скачать ролик"; film.hidden = false;
    $("#revealAnswer").hidden = preview;
    keep.disabled = false; err.hidden = true;
    const kept = m === "kept";
    cold.hidden = btn.hidden = kept; warm.hidden = !kept; root.hidden = false;
    gsap.killTweensOf([root, cold, warm, hint]);
    gsap.set([cold, hint, warm, ...warm.children], { autoAlpha: 1, y: 0 });
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.9, delay: 0.2, ease: "power1.inOut" });
    letter.scrollTop = 0;
    place();
  }
  keep.addEventListener("click", () => (preview ? onClose() : onShelf()));
  film.addEventListener("click", async () => { film.disabled = true; try { await builder.playGift(); } finally { film.disabled = false; } });
  save.addEventListener("click", async () => {
    err.hidden = true;
    const my = turn, say = (t) => { if (my === turn) save.textContent = t; };
    try { await builder.saveCard((p) => say(`Записываем ${Math.round(p * 100)} % · отменить`)); }
    catch (e) { if (my === turn && e && e.userText) { err.textContent = e.userText; err.hidden = false; } }
    say("Скачать ролик");
  });
  // убрать — в два нажатия
  let delT = 0;
  function resetDel() { clearTimeout(delT); del.dataset.sure = ""; del.textContent = "Убрать с полки"; }
  del.addEventListener("click", () => { if (del.dataset.sure) { resetDel(); onDelete(); return; } del.dataset.sure = "1"; del.textContent = "Точно убрать?"; delT = setTimeout(resetDel, 4000); });
  $("#revealAnswer").addEventListener("click", () => onAnswer());
  function hide() { turn++; root.hidden = true; gsap.killTweensOf([root, cold, warm, hint]); builder = null; }
  // сколько файлов уже приехало
  function progress(p) { loadText.textContent = `Достаём то, что внутри: ${Math.round(p * 100)} %`; }
  let gone = false;
  // файлы подарка не загрузились: говорим об этом, а не показываем пустой ролик молча
  function lost(has) { gone = true; err.textContent = `Не загрузились ${(has || []).map((k) => ({ media: "фото или видео", voice: "голос", music: "музыка" })[k]).join(", ") || "файлы подарка"}. Проверь интернет и открой ссылку ещё раз.`; err.hidden = false; }
  return { show, hide, struck, progress, lost };
}
