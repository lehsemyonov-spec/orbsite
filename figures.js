// Фигурка на одной из сторон внутри сферы. Новая фигурка — одна строка: рисунок на чисто чёрном фоне 1024×1024
// в assets/figures/ и запись здесь (чёрное не светится, поэтому рисунок горит прямо в огне).
//   thumb — картинка для меню (tools/build-thumbs.py); движение фигурки, если оно есть, — acts.js
//   id — короткое имя латиницей, больше не менять (записано в сохранённых сферах и в ссылках-подарках)
export const FIGURES = [
  { id: "ram", name: "Баран", src: "assets/ram.webp", thumb: "assets/figures/thumb/ram.webp" },
  { id: "cat", name: "Кот", src: "assets/figures/cat.webp", thumb: "assets/figures/thumb/cat.webp" },
  { id: "house", name: "Домик", src: "assets/figures/house.webp", thumb: "assets/figures/thumb/house.webp" },
  { id: "bird", name: "Снегирь", src: "assets/figures/bird.webp", thumb: "assets/figures/thumb/bird.webp" },
  { id: "snowman", name: "Снеговик", src: "assets/figures/snowman.webp", thumb: "assets/figures/thumb/snowman.webp" },      // эти пять рисует tools/build-figures.cjs
  { id: "deer", name: "Олень", src: "assets/figures/deer.webp", thumb: "assets/figures/thumb/deer.webp" },
  { id: "bear", name: "Мишка", src: "assets/figures/bear.webp", thumb: "assets/figures/thumb/bear.webp" },
  { id: "bell", name: "Колокол", src: "assets/figures/bell.webp", thumb: "assets/figures/thumb/bell.webp" },
  { id: "rocket", name: "Ракета", src: "assets/figures/rocket.webp", thumb: "assets/figures/thumb/rocket.webp" },
  { id: "none", name: "Без неё", icon: '<path d="M6 12h12"/>' },
];
export const figureOf = (id) => FIGURES.find((f) => f.id === id) || FIGURES[0];
