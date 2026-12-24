// Фигурка на одной из сторон внутри сферы. Новая фигурка — одна строка: рисунок на чисто чёрном фоне 1024×1024
// в assets/figures/ и запись здесь (чёрное не светится, поэтому рисунок горит прямо в огне).
// Фигурка — рассказчик открытки: есть голос — говорит им, нет — передаёт своё пожелание (wish, загорается под ней).
//   thumb — маленькая картинка для меню, её делает tools/build-thumbs.py
//   id — короткое имя латиницей, больше не менять (записано в сохранённых сферах и в ссылках-подарках)
export const FIGURES = [
  { id: "ram", name: "Баран", wish: "Удачи на весь год", src: "assets/ram.webp", thumb: "assets/figures/thumb/ram.webp" },
  { id: "cat", name: "Кот", wish: "Уюта в доме", src: "assets/figures/cat.webp", thumb: "assets/figures/thumb/cat.webp" },
  { id: "house", name: "Домик", wish: "Мира в семье", src: "assets/figures/house.webp", thumb: "assets/figures/thumb/house.webp" },
  { id: "bird", name: "Снегирь", wish: "Тепла в холода", src: "assets/figures/bird.webp", thumb: "assets/figures/thumb/bird.webp" },
  { id: "snowman", name: "Снеговик", wish: "Радости, как в детстве", src: "assets/figures/snowman.webp", thumb: "assets/figures/thumb/snowman.webp" },      // эти пять рисует tools/build-figures.cjs
  { id: "deer", name: "Олень", wish: "Чудес и волшебства", src: "assets/figures/deer.webp", thumb: "assets/figures/thumb/deer.webp" },
  { id: "bear", name: "Мишка", wish: "Крепкого здоровья", src: "assets/figures/bear.webp", thumb: "assets/figures/thumb/bear.webp" },
  { id: "bell", name: "Колокол", wish: "Добрых вестей", src: "assets/figures/bell.webp", thumb: "assets/figures/thumb/bell.webp" },
  { id: "rocket", name: "Ракета", wish: "Больших побед", src: "assets/figures/rocket.webp", thumb: "assets/figures/thumb/rocket.webp" },
  { id: "none", name: "Без неё", icon: '<path d="M6 12h12"/>' },
];
export const figureOf = (id) => FIGURES.find((f) => f.id === id) || FIGURES[0];
