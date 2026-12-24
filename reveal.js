// Подарок глазами получателя: сфера во льду → три удара → тепло, слова и письмо.
// Сферу и лёд рисует конструктор (sphere.js: showSaved(..., frozen) и hit), здесь — текст, кнопки и порядок.
const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const HINT = ["Сфера замёрзла в дороге. Коснись её, чтобы разбить лёд", "Внутри что-то светится. Ещё раз", "Почти. Последний удар"];

export function createReveal({ reduced, onHit, onKeep, onAnswer, onClose }) {
  const root = $("#reveal"), cold = $("#revealCold"), warm = $("#revealWarm"), btn = $("#revealHit"), hint = $("#revealHint");
  const letter = $("#revealLetter"), keep = $("#revealKeep"), err = $("#revealErr");
  let builder = null, preview = false;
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
    gsap.delayedCall(reduced ? 0.4 : 1.7, () => {
      if (root.hidden) return;
      warm.hidden = false;
      gsap.set(warm, { autoAlpha: 1 });
      gsap.fromTo([...warm.children].filter((x) => !x.hidden), { autoAlpha: 0, y: reduced ? 0 : 16 }, { autoAlpha: 1, y: 0, duration: 0.7, stagger: 0.16, ease: "power2.out" });
      $("#revealT2").focus({ preventScroll: true });
    });
  }
  function show(b, d, isPreview) {
    builder = b; preview = isPreview;
    $("#revealT").textContent = d.name ? `${d.name}, это тебе` : "Это тебе";
    $("#revealFrom").textContent = d.from ? `Подарок. От кого: ${d.from}` : "Тебе прислали подарок";
    hint.textContent = HINT[0];
    $("#revealT2").textContent = d.from ? `С теплом, ${d.from}` : "Тепло дошло";
    $("#revealPeek").hidden = !preview;
    letter.textContent = d.letter || "";
    letter.hidden = !d.letter;
    keep.textContent = preview ? "Вернуться к письму" : "Поставить на мою полку";
    $("#revealAnswer").hidden = preview;
    keep.disabled = false; err.hidden = true;
    cold.hidden = false; warm.hidden = true; btn.hidden = false; root.hidden = false;
    gsap.killTweensOf([root, cold, warm, hint]);
    gsap.set([cold, hint], { autoAlpha: 1 });
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.9, delay: 0.2, ease: "power1.inOut" });
    letter.scrollTop = 0;
    place();
  }
  keep.addEventListener("click", async () => {
    if (preview) return onClose();
    keep.disabled = true;
    try { await onKeep(); } catch (e) { keep.disabled = false; err.textContent = "Не получилось сохранить: в браузере нет места или он закрыт для записи."; err.hidden = false; }
  });
  $("#revealAnswer").addEventListener("click", () => onAnswer());
  function hide() { root.hidden = true; gsap.killTweensOf([root, cold, warm, hint]); builder = null; }
  return { show, hide, struck };
}
