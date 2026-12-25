// «Подарить сферу»: письмо на листе из конверта. Кому, тема и текст набираются рукописным шрифтом,
// буквы проступают, как чернила; к письму выбирается сфера. Сервера нет: открывается почта человека
// с готовым письмом, видеооткрытку он прикрепляет сам (на телефоне — «Поделиться», видео уже внутри).
// «Подарить ссылкой» — без видео: всё нужное лежит в самой ссылке (link.js), получатель разбивает лёд (reveal.js).
import { saveFile } from "./save.js";
import { pack } from "./link.js";
import { isFresh } from "./version.js";

const gsap = window.gsap;
const $ = (s) => document.querySelector(s);
const INK = 650;                                   // мс, проступание буквы (как в styles.css)
const SUBJECT = "Сфера для тебя";                  // если тему не заполнили
const LONG = 1900;                                 // Windows обрезает более длинные ссылки mailto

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

// prepare(sphere, onProgress) — видеооткрытка сферы: сохранённая или новая запись
// onCancel() — прервать запись, начатую в prepare; onLook(sphere) — показать подарок глазами получателя
export function createGift({ reduced, prepare, onCancel, onNew, onLook }) {
  const root = $("#gift"), sheet = $("#giftSheet"), form = $("#giftForm"), done = $("#giftDone");
  const to = $("#giftTo"), subject = $("#giftSubject"), text = $("#giftText"), count = $("#giftCount");
  const picker = $("#giftSpheres"), none = $("#giftNone"), send = $("#giftSend"), err = $("#giftErr");
  const shareBtn = $("#giftShare"), saveBtn = $("#giftSave"), mail = $("#giftMail"), copyBtn = $("#giftCopy"), note = $("#giftNote");
  let list = [], chosen = null, card = null, shown = false, job = 0, busy = false, noteT = 0;
  if (!reduced) [to, subject, text].forEach(ink);

  // открытка годится, если сферу после записи не изменили
  const look = (d) => [d.color || "amber", d.form || "sphere", d.figure || "ram"].join();
  const ready = (d) => (d && isFresh(d.card) && look(d.card) === look(d) ? d.card : null);
  const showErr = (t) => { err.textContent = t || ""; err.hidden = !t; };
  const say = (t) => { note.textContent = t; clearTimeout(noteT); };
  const letter = () => ({ to: to.value.trim(), subject: subject.value.trim() || SUBJECT, text: text.value.trim() });
  const file = () => new File([card.blob], card.name, { type: card.type });
  const canShare = () => { try { return !!(window.matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file()] })); } catch (e) { return false; } };

  function fill() {
    picker.replaceChildren(...list.map((d) => {
      const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span"), name = document.createElement("b");
      i.type = "radio"; i.name = "giftSphere"; i.checked = d === chosen;
      i.addEventListener("change", () => { chosen = d; card = ready(d); showErr(""); });
      name.textContent = d.name || "Без имени";
      const orb = document.createElement("i");
      orb.className = "orb orb--" + (d.color || "amber");
      s.append(orb, name);
      l.append(i, s);
      return l;
    }));
    picker.hidden = !list.length;
    none.hidden = !!list.length;
    setBusy(false);
  }
  function setBusy(on, p = 0) {
    busy = on;
    send.disabled = !list.length;                 // во время записи эта же кнопка её прерывает
    linkBtn.disabled = on || !list.length;
    send.classList.toggle("is-recording", on);
    send.style.setProperty("--p", (p * 100).toFixed(1) + "%");
    send.textContent = on ? `Готовим ${Math.round(p * 100)} % · отменить` : "Отправить письмом";
    picker.querySelectorAll("input").forEach((i) => { i.disabled = on; });
  }
  text.addEventListener("input", () => { count.textContent = text.value.length > 800 ? `${text.value.length} / 1000` : ""; });
  to.addEventListener("input", () => showErr(""));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) { job++; setBusy(false); onCancel(); return; }
    if (!chosen) return;
    if (to.value.trim() && !/^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(to.value.trim())) { showErr("Проверь адрес: он должен быть вида имя@почта.ру"); to.focus(); return; }
    showErr("");
    const my = ++job, d = chosen;
    if (!card) {
      setBusy(true);
      try { card = await prepare(d, (p) => { if (job === my) setBusy(true, p); }); }
      catch (x) {
        if (job !== my) return;
        setBusy(false);
        showErr((x && x.userText) || "Не получилось собрать открытку. Попробуй ещё раз.");
        return;
      }
      if (job !== my) { card = null; return; }
      d.card = card;
      setBusy(false);
    }
    openDone();
  });

  // ---------- письмо готово ----------
  function mailLink(l, withText) {
    const q = [`subject=${encodeURIComponent(l.subject)}`];
    if (withText && l.text) q.push(`body=${encodeURIComponent(l.text.replace(/\r?\n/g, "\r\n"))}`);
    return `mailto:${encodeURIComponent(l.to).replace(/%40/g, "@")}?${q.join("&")}`;
  }
  // ---------- подарок по ссылке ----------
  const linkBtn = $("#giftLink"), linkBox = $("#giftLinkBox"), from = $("#giftFrom"), linkNote = $("#giftLinkNote"), linkCopy = $("#giftLinkCopy"), linkShare = $("#giftLinkShare");
  const framed = window.self !== window.top;          // страница внутри чужой (предпросмотр): её адрес никому не отправить
  const gift = () => ({ name: chosen.name, text: chosen.text, color: chosen.color, form: chosen.form, figure: chosen.figure, from: from.value.trim(), letter: text.value.trim() });
  const makeLink = async () => location.href.split("#")[0] + "#" + await pack(gift());
  linkBtn.addEventListener("click", () => {
    if (busy || !chosen) return;
    linkCopy.hidden = framed;
    linkShare.hidden = framed || !(navigator.share && window.matchMedia("(pointer: coarse)").matches);
    linkNote.textContent = framed ? "Это предпросмотр сайта. Отправить ссылку можно будет, когда сайт переедет на свой адрес."
      : chosen.mediaKind || chosen.voiceBlob ? "Фото, видео и голос в ссылку не помещаются: сфера придёт без них. Они есть в видеооткрытке." : "";
    openBox(linkBox, framed ? $("#giftLinkLook") : linkCopy);
  });
  linkCopy.addEventListener("click", async () => { linkNote.textContent = await copy(await makeLink(), linkBox) ? "Ссылка скопирована. Отправь её в любой мессенджер" : "Не получилось скопировать"; });
  linkShare.addEventListener("click", async () => {
    try { await navigator.share({ title: SUBJECT, text: chosen.name ? `${chosen.name}, это тебе` : SUBJECT, url: await makeLink() }); }
    catch (e) { if (!e || e.name !== "AbortError") linkNote.textContent = "Поделиться не вышло. Скопируй ссылку"; }
  });
  $("#giftLinkLook").addEventListener("click", () => onLook(gift()));
  $("#giftLinkEdit").addEventListener("click", closeDone);
  function openBox(box, focus) {
    form.inert = true;
    box.hidden = false;
    if (reduced) gsap.set(box, { autoAlpha: 1 });
    else gsap.fromTo(box, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power2.out" });
    focus.focus({ preventScroll: true });
  }

  let longText = false;
  function openDone() {
    const l = letter(), share = canShare();
    longText = !!l.text && mailLink(l, true).length > LONG && !window.matchMedia("(pointer: coarse)").matches;
    mail.href = mailLink(l, !longText);
    $("#giftDoneTo").textContent = l.to ? `Для: ${l.to}` : "";
    shareBtn.parentElement.hidden = !share;
    done.querySelector(".gift__why").hidden = share;
    say("");
    openBox(done, share ? shareBtn : saveBtn);
  }
  function closeDone() {
    if (done.hidden && linkBox.hidden) return false;
    const back = done.hidden ? linkBtn : send;
    done.hidden = linkBox.hidden = true;
    form.inert = false;
    back.focus({ preventScroll: true });
    return true;
  }
  $("#giftEdit").addEventListener("click", closeDone);
  async function copy(t, box = done) {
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
  shareBtn.addEventListener("click", async () => {
    const l = letter();
    try { await navigator.share({ files: [file()], title: l.subject, text: l.text || l.subject }); say("Готово. Тепло уже в пути"); }
    catch (e) { if (!e || e.name !== "AbortError") say("Поделиться не вышло. Скачай открытку и отправь её письмом"); }
  });
  saveBtn.addEventListener("click", async () => {
    try { if (await saveFile(card)) say(`Файл «${card.name}» — прикрепи его к письму`); }
    catch (e) { say(e.userText || "Не получилось сохранить файл"); }
  });
  mail.addEventListener("click", () => {
    if (!longText) return;                         // длинный текст в ссылку не помещается — отдаём через буфер
    copy(letter().text).then((ok) => say(ok ? "Текст длинный, поэтому он скопирован: вставь его в письмо" : "Текст длинный: скопируй его отсюда и вставь в письмо"));
  });
  copyBtn.addEventListener("click", async () => {
    const l = letter();
    say(await copy([l.to && `Кому: ${l.to}`, `Тема: ${l.subject}`, "", l.text].filter((x, i) => x || i === 2).join("\n").trim()) ? "Письмо скопировано: вставь его в любую почту" : "Не получилось скопировать");
  });
  $("#giftNew").addEventListener("click", () => { if (shown && !busy) onNew(); });

  // ---------- показать / убрать ----------
  // pick — какую сферу выбрать: id или "new" (последняя); нет — как в прошлый раз
  function show(items, pick) {
    list = items.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    chosen = (pick === "new" && list[0]) || list.find((d) => d.id === pick) || list.find((d) => chosen && d.id === chosen.id) || list[0] || null;
    card = ready(chosen);
    job++;
    shown = true;
    showErr("");
    done.hidden = linkBox.hidden = true;
    form.inert = false;
    fill();
    gsap.killTweensOf([root, sheet]);
    root.hidden = false;
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: "power1.inOut" });
    if (reduced) gsap.set(sheet, { y: 0 });
    else gsap.fromTo(sheet, { y: 90 }, { y: 0, duration: 0.9, ease: "power3.out", delay: 0.1 });      // лист выходит из конверта
    if (window.matchMedia("(pointer: fine)").matches) gsap.delayedCall(0.6, () => { if (shown && done.hidden && linkBox.hidden) to.focus({ preventScroll: true }); });
  }
  function hide() {                                // набранный текст остаётся: можно сходить за сферой и вернуться
    shown = false; job++;
    gsap.killTweensOf([root, sheet]);
    gsap.set(root, { autoAlpha: 0 });
    root.hidden = true;
  }
  function fade() { if (shown) { job++; gsap.to(root, { autoAlpha: 0, duration: 0.5, onComplete: hide }); } }
  return { show, hide, fade, closeDone, openLink: () => linkBtn.click(), get linkOpen() { return shown && !linkBox.hidden; } };
}
