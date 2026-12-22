// Галерея фонов открытки. Новый фон — одна строка: файл в assets/walls/ и запись здесь.
//   id    — короткое имя латиницей, больше не менять (записано в сохранённых открытках)
//   src   — картинка 16:9 (1600×900 хватает); thumb — уменьшенная для галереи, если src тяжёлая
//   dim   — насколько притемнить, 0…1, чтобы сфера осталась главной
//   at    — что держать в кадре, если картинка не 16:9 (как object-position)
export const WALLS = [
  { id: "none", name: "Без фона" },                          // чёрный, по умолчанию
  { id: "space", name: "Космос" },                           // живая петля обломков с пульсаром
  { id: "window", name: "Окно", src: "assets/final-bg.webp", dim: 0.35, at: "78% 50%" },
];
export const wallOf = (id) => WALLS.find((w) => w.id === id) || WALLS[0];
// выбор фона: одинаковые плитки у готовой сферы и у сохранённой
export function fillWalls(box) {
  box.append(...WALLS.map((w) => {
    const l = document.createElement("label"), i = document.createElement("input"), s = document.createElement("span"), pic = document.createElement("i");
    i.type = "radio"; i.name = box.id; i.value = w.id; i.dataset.cardBg = ""; i.checked = w === WALLS[0];
    pic.className = "card-bg__" + w.id;
    if (w.src) { pic.style.backgroundImage = `url("${w.thumb || w.src}")`; pic.style.backgroundPosition = w.at || ""; }
    s.append(pic, w.name);
    l.append(i, s);
    return l;
  }));
}
