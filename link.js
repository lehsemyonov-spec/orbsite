// Подарок по ссылке: имя, слова, вид сферы и записка едут в самой ссылке, после «#». Эту часть адреса браузер
// на сервер не отправляет, поэтому подарок видит только тот, у кого есть ссылка. Фото и видео в ссылку не помещаются.
const PRE = "gift-";
const MAX = 12000;                                 // знаков: длиннее наших ссылок не бывает
const LIM = { name: 40, text: 300, from: 40, letter: 1000 };
const cut = (v, n) => (typeof v === "string" ? v : "").slice(0, n);

// в адресе остаются только латиница, цифры и дефис: так ссылку не портят мессенджеры
const toText = (b) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join("")).replace(/=+$/, "").replace(/\+/g, "-0").replace(/\//g, "-1");
const toBytes = (s) => Uint8Array.from(atob(s.replace(/-0/g, "+").replace(/-1/g, "/")), (c) => c.charCodeAt(0));
async function pipe(bytes, stream, max) {
  const r = new Blob([bytes]).stream().pipeThrough(stream).getReader(), out = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    if ((n += value.length) > max) { r.cancel(); throw new Error("big"); }
    out.push(value);
  }
  return new Uint8Array(await new Blob(out).arrayBuffer());
}
export async function pack(d) {
  const raw = new TextEncoder().encode(JSON.stringify([1, d.name, d.text, d.color, d.form, d.figure, d.from, d.letter, d.bg, d.many].map((v) => v || (v === 1 ? 1 : ""))));
  if (!window.CompressionStream) return PRE + "p" + toText(raw);
  return PRE + "z" + toText(await pipe(raw, new CompressionStream("deflate-raw"), 1e5));
}
export const isGift = (hash) => hash.startsWith("#" + PRE);
export async function unpack(hash) {
  const s = hash.slice(1 + PRE.length);
  if (!isGift(hash) || s.length > MAX) throw new Error("link");
  let b = toBytes(s.slice(1));
  if (s[0] === "z") b = await pipe(b, new DecompressionStream("deflate-raw"), 20000);
  const a = JSON.parse(new TextDecoder().decode(b));
  if (!Array.isArray(a) || a[0] !== 1) throw new Error("link");
  const name = cut(a[1], LIM.name).trim(), text = cut(a[2], LIM.text).trim();
  if (!name && !text) throw new Error("link");
  return { name, text, color: cut(a[3], 20), form: cut(a[4], 20), figure: cut(a[5], 20), from: cut(a[6], LIM.from).trim(), letter: cut(a[7], LIM.letter).trim(), bg: cut(a[8], 20) || "none", many: cut(a[9], 1) };
}
