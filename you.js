// Обращение: «это для тебя» или «это для вас». «Вы» — когда сфера нескольким людям или тому, с кем на «вы».
// many(name) — догадка по имени; человек может её поправить (createYou). В сфере хранится many: "1" | "".
const GROUP = new Set(("семья семье семейка семейство друзья друзьям ребята ребятам родители родителям коллеги коллегам команда команде дети детям детишки детки мальчики девочки девчонки мальчишки девчата парни подруги подружки братья сестры соседи все всем класс классу группа группе одноклассники однокурсники однокурсникам одногруппники гости любимые дорогие родные близкие близким родственники родня наши близнецы двойняшки молодожены супруги бабушки дедушки внуки внучата тети дяди учителя преподаватели воспитатели врачи сотрудники партнеры клиенты").split(" "));
export function many(name) {
  const s = String(name || "").toLowerCase().replace(/ё/g, "е"), w = s.split(/[^а-яa-z-]+/).filter(Boolean);
  if (/[,&+]/.test(s.replace(/[,\s]+$/, "")) || w.slice(1, -1).includes("и")) return true;            // «Мама и папа», «Аня, Петя»
  if (w.some((x) => GROUP.has(x)) || w.some((x) => /(овы|евы|ские|цкие)$/.test(x) && x.length > 4)) return true;      // «Семья», «Ивановы»
  return w.length > 1 && w.slice(1).some((x) => /(вич|ьич|мич|тич|ныч|вна|ична|инична)$/.test(x));      // «Мария Ивановна» — обычно на «вы»
}
export const forYou = (m) => (m ? "это для вас!" : "это для тебя!");
export const toYou = (m) => (m ? "это вам" : "это тебе");

// переключатель под полем имени: box — куда, input — поле. value — выбранное; set(m) — задать, null — угадывать по имени
export function createYou({ box, input, id }) {
  box.innerHTML = `<span class="you__name"></span><span class="you__pick" role="radiogroup" aria-label="Обращение в ролике">${["", "1"].map((v) => `<label><input type="radio" name="${id}" value="${v}"><span>${forYou(v)}</span></label>`).join("")}</span>`;
  const name = box.querySelector(".you__name"), radios = [...box.querySelectorAll("input")];
  let own = false;                                   // человек выбрал сам — больше не угадываем
  const put = (m) => { radios[0].checked = !m; radios[1].checked = !!m; };
  function draw() { const n = input.value.trim(); name.textContent = n ? `${n},` : "В ролике:"; if (!own) put(many(n)); }
  radios.forEach((r) => r.addEventListener("change", () => { own = true; }));
  input.addEventListener("input", draw);
  draw();
  return { get value() { return radios[1].checked ? "1" : ""; }, set(m) { own = m != null && !!m !== many(input.value); draw(); if (m != null) put(m); } };
}
