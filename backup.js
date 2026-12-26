// Копия полки: обычный ZIP без сжатия (фото и видео и так сжаты). Внутри полка.json и папка на каждую сферу с её файлами,
// поэтому снимки и голос можно достать и без сайта. Записанных роликов в копии нет: они собираются заново.
import { saveFile } from "./save.js";

const $ = (s) => document.querySelector(s);
const LIST = "полка.json";
const FIELDS = { name: 40, text: 300, color: 20, form: 20, figure: 20, bg: 20, from: 40, letter: 1000, musicName: 80, musicV: 20, got: 1, many: 1 };
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/webm": "webm", "audio/flac": "flac", "audio/x-flac": "flac", "audio/aac": "aac" };
const plural = (n) => (n % 10 === 1 && n % 100 !== 11 ? "сфера" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? "сферы" : "сфер");
const mb = (n) => (n < 1e5 ? "меньше 0,1 МБ" : `${(n / 1048576).toFixed(n < 1e7 ? 1 : 0).replace(".", ",")} МБ`);
const enc = new TextEncoder();

// ---------- ZIP ----------
const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
async function crc32(blob, tick) {
  let c = ~0;
  for (let i = 0; i < blob.size; i += 4194304) {           // частями, чтобы большое видео не занимало память целиком
    const b = new Uint8Array(await blob.slice(i, i + 4194304).arrayBuffer());
    for (let j = 0; j < b.length; j++) c = CRC[(c ^ b[j]) & 255] ^ (c >>> 8);
    tick(b.length);
  }
  return ~c >>> 0;
}
async function zip(files, tick) {
  const parts = [], dir = [], d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let at = 0, dirSize = 0;
  for (const { name, blob } of files) {
    const n = enc.encode(name), crc = await crc32(blob, tick);
    const head = (central) => {
      const v = new DataView(new ArrayBuffer(central ? 46 : 30)), o = central ? 2 : 0;
      v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
      if (central) v.setUint16(4, 20, true);
      v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true); v.setUint16(10 + o, time, true); v.setUint16(12 + o, date, true);      // 0x800 — имена в UTF-8
      v.setUint32(14 + o, crc, true); v.setUint32(18 + o, blob.size, true); v.setUint32(22 + o, blob.size, true); v.setUint16(26 + o, n.length, true);
      if (central) v.setUint32(42, at, true);
      return v.buffer;
    };
    parts.push(head(false), n, blob); dir.push(head(true), n);
    at += 30 + n.length + blob.size; dirSize += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, dirSize, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end.buffer], { type: "application/zip" });
}
// имя → Blob (срез исходного файла, в память не читается)
async function unzip(file) {
  const bad = () => Object.assign(new Error("zip"), { userText: "Это не копия полки. Выбери файл «Полка Родное…zip»." });
  const from = Math.max(0, file.size - 65600), tail = new DataView(await file.slice(from).arrayBuffer());
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  const n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true), out = new Map();
  if (size > 5e6 || at + size > file.size) throw bad();
  const dir = new DataView(await file.slice(at, at + size).arrayBuffer());
  for (let i = 0, p = 0; i < n; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw bad();
    const how = dir.getUint16(p + 10, true), len = dir.getUint32(p + 20, true), nl = dir.getUint16(p + 28, true), skip = dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true), o = dir.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nl)).normalize("NFC"), h = new DataView(await file.slice(o, o + 30).arrayBuffer());
    if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw bad();
    const start = o + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    let body = file.slice(start, start + len);
    if (body.size !== len) throw bad();
    if (how === 8) body = await new Response(body.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();      // архив распаковали и собрали заново
    else if (how) throw bad();
    out.set(name.split("/").slice(-2).join("/"), body); if (!name.includes("/")) out.set(name, body);
    p += 46 + nl + skip;
  }
  return out;
}

// ---------- полка ↔ файл ----------
const size = (v) => (v.mediaBlob ? v.mediaBlob.size : 0) + (v.voiceBlob ? v.voiceBlob.size : 0) + (v.musicBlob ? v.musicBlob.size : 0);
async function pack(list, onProgress) {
  const files = [], spheres = [], total = list.reduce((s, v) => s + size(v), 0) || 1;
  list.forEach((v, i) => {
    const dir = `${String(i + 1).padStart(2, "0")} ${(v.name || "Без имени").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40).replace(/[. ]+$/, "") || "Сфера"}`.normalize("NFC"), s = { id: v.id, createdAt: v.createdAt, at: v.at || null, mediaKind: v.mediaBlob ? v.mediaKind : null };
    for (const f of Object.keys(FIELDS)) s[f] = v[f] || "";
    const add = (key, blob, title) => { if (!blob) return; const type = (blob.type || "").split(";")[0], name = `${dir}/${title}.${EXT[type] || "bin"}`; s[key] = { file: name, type: blob.type }; files.push({ name, blob }); };
    add("media", v.mediaBlob, v.mediaKind === "video" ? "видео" : "фото");
    add("voice", v.voiceBlob, "голос");
    add("music", v.musicBlob, "музыка");
    spheres.push(s);
  });
  let done = 0;
  return zip([{ name: LIST, blob: new Blob([JSON.stringify({ rodnoe: 1, saved: new Date().toISOString(), spheres }, null, 1)]) }, ...files], (n) => onProgress(Math.min(1, (done += n) / total)));
}
async function unpack(file) {
  const files = await unzip(file), bad = Object.assign(new Error("list"), { userText: "В этом архиве нет полки. Выбери файл «Полка Родное…zip»." });
  let j = null;
  try { j = JSON.parse(await [...files].find(([n]) => n.split("/").pop() === LIST)[1].text()); } catch (e) { throw bad; }
  if (!j || j.rodnoe !== 1 || !Array.isArray(j.spheres)) throw bad;
  let lost = 0;
  const list = j.spheres.slice(0, 1000).filter((s) => s && typeof s === "object").map((s) => {
    const v = { id: /^[a-z0-9]{6,30}$/.test(s.id) ? s.id : null, createdAt: Number.isFinite(s.createdAt) ? s.createdAt : Date.now(), at: Number.isFinite(s.at) ? s.at : Date.now(), mediaKind: null, mediaBlob: null, voiceBlob: null, card: null };
    for (const [f, n] of Object.entries(FIELDS)) v[f] = (typeof s[f] === "string" ? s[f] : "").slice(0, n);
    const take = (x, re) => { if (!x || typeof x.file !== "string") return null; const b = files.get(x.file.normalize("NFC")), type = String(x.type || ""); if (!b || !re.test(type)) { lost++; return null; } return b.slice(0, b.size, type); };
    if (["image", "video"].includes(s.mediaKind) && (v.mediaBlob = take(s.media, /^(image|video)\//))) v.mediaKind = s.mediaKind;
    v.voiceBlob = take(s.voice, /^(audio|video)\//);
    v.musicBlob = take(s.music, /^(audio|video)\//);
    return v;
  });
  return { list, lost };
}

// окно «Копия полки». store — хранилище (main.js); fill(сфера) — докачать её файлы с сервера; onAdded() — полка пополнилась
export function createBackup({ store, fill, onAdded }) {
  const box = $("#backup"), info = $("#backupInfo"), save = $("#backupSave"), pick = $("#backupFile"), open = $("#backupOpen"), note = $("#backupNote");
  let busy = false;
  const say = (t) => { note.textContent = t; };
  const lock = (on) => { busy = on; save.disabled = pick.disabled = on; open.classList.toggle("is-off", on); };
  async function count() {
    const l = await store.mine().catch(() => []);
    save.hidden = !l.length;
    info.textContent = l.length ? `Сейчас на полке ${l.length} ${plural(l.length)}, копия займёт ${mb(l.reduce((s, v) => s + size(v) + Object.values(v.far || {}).reduce((r, f) => r + f.size, 0), 0))}.` : "Сейчас полка пуста. Если у тебя есть копия, открой её здесь.";
  }
  save.addEventListener("click", async () => {
    if (busy) return;
    lock(true); say("Собираем копию…");
    try {
      const list = [];
      let miss = 0;
      for (const v of (await store.mine()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))) { try { list.push(await fill(v)); } catch (e) { list.push(v); miss++; } }
      const blob = await pack(list, (p) => say(`Собираем копию: ${Math.round(p * 100)} %`)), d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (!await saveFile({ name: `Полка Родное ${day}.zip`, blob })) say("Копия не сохранена.");
      else say(miss ? `Копия готова, но у ${miss} ${miss === 1 ? "сферы" : "сфер"} не загрузились фото или голос. Проверь интернет и сделай её ещё раз.` : "Копия готова. Храни файл там, где не потеряешь: на компьютере, в облаке или в «Избранном» в Telegram.");
    } catch (e) { say(e.userText || "Не получилось собрать копию. Попробуй ещё раз."); }
    finally { lock(false); }
  });
  pick.addEventListener("change", async () => {
    const file = pick.files[0];
    pick.value = "";
    if (!file || busy) return;
    lock(true); say("Открываем копию…");
    let added = 0;
    try {
      const { list, lost } = await unpack(file), have = new Set((await store.mine()).map((v) => v.id));
      let same = 0;
      for (const v of list) {
        if (v.id && have.has(v.id)) { same++; continue; }       // то, что уже стоит на полке, не трогаем
        if (!v.id || await store.has(v.id)) v.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        await store.write(v.id, v, true); have.add(v.id); added++;
      }
      say([added ? `Вернулось на полку: ${added} ${plural(added)}.` : list.length ? "" : "В копии нет ни одной сферы.", same ? `${added ? "Ещё " : ""}${same} ${plural(same)} уже ${same % 10 === 1 && same % 100 !== 11 ? "стоит" : "стоят"} на полке.` : "", lost ? `Не нашлось файлов в архиве: ${lost}.` : ""].filter(Boolean).join(" "));
    } catch (e) { say(`${e.userText || "Не получилось открыть копию: возможно, в браузере закончилось место."}${added ? ` Успели вернуться: ${added} ${plural(added)}.` : ""}`); }
    finally { lock(false); if (added) onAdded(); count(); }
  });
  $("#backupClose").addEventListener("click", () => box.close());
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); });
  return { open() { say(""); count(); box.showModal(); } };
}
