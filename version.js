// Отпечаток кода, который рисует ролик. Он записан в каждой сохранённой открытке: код поменялся — отпечаток другой,
// и старая запись больше не отдаётся, открытка собирается заново. Вручную номер версии менять не нужно.
const FILES = ["film", "acts", "crystal", "shapes", "walls", "night", "figures", "sphere", "record", "voice", "music"];
let rev = null;
export const revReady = Promise.all(FILES.map((f) => fetch(new URL(`./${f}.js`, import.meta.url)).then((r) => (r.ok ? r.text() : null)).catch(() => null))).then((all) => {
  if (all.includes(null)) return null;                 // не всё загрузилось — судить не о чем, верим тому, что записано
  let h = 5381;
  for (const s of all) for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
  return (rev = h.toString(36));
});
export const revNow = () => rev;
export const isFresh = (card) => !!card && (!rev || card.rev === rev);
