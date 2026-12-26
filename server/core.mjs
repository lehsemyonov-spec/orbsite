// Сервер «Родного»: аккаунты, полка на всех устройствах и подарки с фото, видео и голосом.
// Общая часть для всех площадок. Запуск и хранилище у каждой свои: netlify/functions/api.mjs (Netlify Blobs) и
// cloudflare/worker.mjs (D1 и KV). db — get, set, setJSON, list, delete, как у Netlify Blobs; many и drop — если площадка умеет
// прочитать или стереть много записей за раз. hash(пароль, соль) — отпечаток пароля; свой, если scrypt площадке не по силам.
//   user/<ник>                      { salt, hash, code, epoch, guests }   guests — гостевые полки, с которых этот человек дарил до входа
//                                   гость (~номер) дарит без регистрации: { guest, epoch }, пароля нет, войти под ним нельзя   пароль и код восстановления — только отпечатками
//   session/<отпечаток ключа>       { nick, epoch, till }
//   try/<ник>                       { n, till }                   неудачные попытки входа
//   sphere/<ник>/<id>               { at, data, files, ready, gifts, next, spare }   next — новая музыка ещё едет, spare — место под прежней
//   file/<ник>/<id>/<вид>/<номер>   часть фото, видео или голоса; у музыки вид с версией: music-<v>
//   gift/<номер подарка>            { nick, id, from, letter, data, files }
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const PART = 3 * 1024 * 1024;                          // функция принимает до 6 МБ за раз, а файл в пути становится на треть больше
const MAX_FILE = 100 * 1024 * 1024, MAX_SHELF = 500 * 1024 * 1024, MAX_SPHERES = 60, MAX_GIFTS = 40;
const DAYS = 180, TRIES = 8, PAUSE = 10 * 60e3;
const KINDS = { media: /^(image|video)\/[\w.+-]{1,40}$/, voice: /^(audio|video)\/[\w.+-]{1,40}(;\s*codecs=[\w.,"]{1,40})?$/, music: /^(audio|video)\/[\w.+-]{1,40}$/ };
const folder = (kind, f) => (f.v ? `${kind}-${f.v}` : kind);
const FIELDS = { name: 40, text: 300, color: 20, form: 20, figure: 20, bg: 20, from: 40, letter: 1000, musicName: 80, musicV: 20, got: 1, many: 1 };
const ABC = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";          // без похожих знаков: код переписывают от руки

const hashPass = promisify(scrypt);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const same = (a, b) => { const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex"); return x.length === y.length && timingSafeEqual(x, y); };
const slow = async (pass, salt) => (await hashPass(pass.normalize("NFKC"), salt, 32)).toString("hex");
const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const newCode = () => Array.from({ length: 12 }, (_, i) => (i && i % 4 === 0 ? "-" : "") + ABC[randomInt(ABC.length)]).join("");
const cut = (v, n) => (typeof v === "string" ? v : "").slice(0, n);

class Stop extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const cookie = (v, age) => ({ "set-cookie": `rodnoe=${v}; Path=/api; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax` });

export async function handle(req, db, hash = slow) {
  try {
    const path = new URL(req.url).pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
    // чужая страница не может добавить этот заголовок, поэтому и не может действовать от имени вошедшего
    if (req.method !== "GET" && req.headers.get("x-rodnoe") !== "1") throw new Stop(403, "origin");
    return await route(db, hash, req, req.method, path);
  } catch (e) {
    if (e instanceof Stop) return json({ error: e.code }, e.status);
    console.error(e);
    return json({ error: "server" }, 500);
  }
}

async function route(db, print, req, method, [what, a, b, c]) {
  const read = (k) => db.get(k, { type: "json" });
  const body = async () => {
    const t = await req.text();
    if (t.length > 20000) throw new Stop(413, "big");
    try { const v = JSON.parse(t); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* ниже */ }
    throw new Stop(400, "body");
  };

  // ---------- вход ----------
  const nickOf = (v) => { const n = String(v || "").toLowerCase(); if (!/^[a-z0-9_]{3,32}$/.test(n)) throw new Stop(400, "nick"); return n; };
  const passOf = (v) => { if (typeof v !== "string" || v.length < 6 || v.length > 100) throw new Stop(400, "pass"); return v; };
  const open = async (nick, epoch, more) => {
    const key = randomBytes(32).toString("base64url");
    await db.setJSON(`session/${sha(key)}`, { nick, epoch, till: Date.now() + DAYS * 864e5 });
    return json({ nick, ...more }, 200, cookie(key, DAYS * 86400));
  };
  const key = /(?:^|;\s*)rodnoe=([\w-]{20,80})/.exec(req.headers.get("cookie") || "");
  const whoami = async () => { const s = key && await read(`session/${sha(key[1])}`), u = s && s.till > Date.now() && await read(`user/${s.nick}`); return u && u.epoch === s.epoch ? { nick: s.nick, user: u } : null; };
  // дарил гостем, а теперь вошёл: запоминаем гостевую полку, чтобы удаление сферы и аккаунта доставало и до неё
  const enter = async (nick, user, more) => {
    const me = await whoami();
    if (me && me.user.guest && !(user.guests || []).includes(me.nick)) await db.setJSON(`user/${nick}`, { ...user, guests: [...(user.guests || []), me.nick].slice(-20) });
    return open(nick, user.epoch, more);
  };
  // проверка пароля или кода; после TRIES ошибок ник отдыхает
  const guarded = async (nick, check) => {
    const t = await read(`try/${nick}`), fresh = t && t.till > Date.now() ? t : { n: 0 };
    if (fresh.n >= TRIES) throw new Stop(429, "wait");
    if (await check()) { if (t) await db.delete(`try/${nick}`); return; }
    await db.setJSON(`try/${nick}`, { n: fresh.n + 1, till: Date.now() + PAUSE });
    throw new Stop(401, "wrong");
  };
  const secret = async (pass) => { const salt = randomBytes(16).toString("hex"), code = newCode(); return { code, user: { salt, hash: await print(pass, salt), code: sha(cleanCode(code)), epoch: randomBytes(6).toString("hex") } }; };

  if (method === "POST" && what === "login") {
    const q = await body(), nick = nickOf(q.nick), u = await read(`user/${nick}`);
    if (!u) throw new Stop(404, "new");
    await guarded(nick, async () => same(await print(cut(q.pass, 100), u.salt), u.hash));
    return enter(nick, u);
  }
  if (method === "POST" && what === "register") {
    const q = await body(), nick = nickOf(q.nick), { code, user } = await secret(passOf(q.pass));
    const r = await db.setJSON(`user/${nick}`, user, { onlyIfNew: true });
    if (r && r.modified === false) throw new Stop(409, "taken");
    return enter(nick, user, { code });
  }
  if (method === "POST" && what === "recover") {
    const q = await body(), nick = nickOf(q.nick), pass = passOf(q.pass), u = await read(`user/${nick}`);
    if (!u) throw new Stop(404, "new");
    await guarded(nick, async () => same(sha(cleanCode(q.code)), u.code));
    const { code, user } = await secret(pass);              // новый epoch закрывает вход на всех прежних устройствах
    user.guests = u.guests || [];
    await db.setJSON(`user/${nick}`, user);
    return enter(nick, user, { code });
  }

  if (method === "POST" && what === "guest") {
    const me = await whoami();
    if (me) return json({ guest: !!me.user.guest });
    const nick = "~" + randomBytes(9).toString("hex"), epoch = randomBytes(6).toString("hex");
    await db.setJSON(`user/${nick}`, { guest: true, epoch });
    return open(nick, epoch, { guest: true, fresh: true });
  }
  if (method === "POST" && what === "logout") {
    if (key) await db.delete(`session/${sha(key[1])}`);
    return json({}, 200, cookie("", 0));
  }

  // ---------- файлы частями ----------
  const sendPart = async (file, nick, id, kind, n) => {
    if (!file || !/^\d{1,2}$/.test(n) || +n >= file.parts) throw new Stop(404, "file");
    const part = await db.get(`file/${nick}/${id}/${folder(kind, file)}/${+n}`, { type: "arrayBuffer" });
    if (!part) throw new Stop(404, "file");
    return new Response(part, { headers: { "content-type": "application/octet-stream", "x-content-type-options": "nosniff", "cache-control": "private, max-age=3600" } });
  };

  // ---------- подарок: открывается по номеру, без входа ----------
  if (method === "GET" && what === "gifts") {
    if (!/^[\w-]{22}$/.test(a || "")) throw new Stop(404, "gift");
    const g = await read(`gift/${a}`);
    if (!g) throw new Stop(404, "gift");
    if (b) return sendPart(Object.hasOwn(g.files, b) ? g.files[b] : null, g.nick, g.id, b, c || "");
    // даритель открыл свою же ссылку: на полку «Мне подарили» её ставить не нужно
    const me = await whoami();
    return json({ ...g.data, from: g.from, letter: g.letter, files: g.files, own: !!me && (me.nick === g.nick || (me.user.guests || []).includes(g.nick)) });
  }

  // ---------- дальше только вошедшим ----------
  const me = await whoami();
  if (!me) throw new Stop(401, "login");
  const nick = me.nick, u = me.user, all = async () => (db.many ? await db.many(`sphere/${nick}/`) : await Promise.all((await db.list({ prefix: `sphere/${nick}/` })).blobs.map(async (x) => [x.key, await read(x.key)]))).filter(([, v]) => v).map(([k, v]) => ({ id: k.split("/")[2], ...v }));
  if (method === "GET" && what === "spheres" && !a) return json({ nick, spheres: (await all()).filter((v) => v.ready).map(({ id, at, data, files }) => ({ id, at, data, files })) });

  const keys = async (prefix) => (await db.list({ prefix })).blobs.map((x) => x.key), drop = async (l) => { if (db.drop) return db.drop(l); for (let i = 0; i < l.length; i += 25) await Promise.all(l.slice(i, i + 25).map((k) => db.delete(k))); };
  // сфера чья-то целиком: её подарки, файлы, описание
  const wipe = async (who, id) => { const v = await read(`sphere/${who}/${id}`); if (!v) return; await drop((v.gifts || []).map((g) => `gift/${g}`)); await drop(await keys(`file/${who}/${id}/`)); await db.delete(`sphere/${who}/${id}`); };
  // весь аккаунт: файлы, сферы, ссылки на подарки, ник. Пароль спрашиваем ещё раз. Пользователь стирается последним:
  // если что-то прервётся, удаление можно повторить
  if (method === "POST" && what === "remove") {
    const q = await body();
    if (u.guest) throw new Stop(400, "guest");
    await guarded(nick, async () => same(await print(cut(q.pass, 100), u.salt), u.hash));
    for (const g of u.guests || []) { for (const k of await keys(`sphere/${g}/`)) await wipe(g, k.split("/")[2]); await db.delete(`user/${g}`); }
    await drop((await all()).flatMap((v) => v.gifts || []).map((g) => `gift/${g}`));
    await drop(await keys(`file/${nick}/`));
    await drop(await keys(`sphere/${nick}/`));
    await drop([`session/${sha(key[1])}`, `try/${nick}`, `user/${nick}`]);
    return json({}, 200, cookie("", 0));
  }

  const id = what === "gifts" ? null : a;
  if (what === "spheres") {
    if (!/^[a-z0-9]{6,30}$/.test(id || "")) throw new Stop(400, "id");
    const k = `sphere/${nick}/${id}`, old = await read(k);
    // описание сферы и список её файлов; сами файлы — следом, частями
    if (method === "PUT" && !b) {
      const q = await body(), files = {}, data = {};
      for (const [f, n] of Object.entries(FIELDS)) data[f] = cut(q.data && q.data[f], n);
      data.createdAt = Number.isFinite(q.data && q.data.createdAt) ? q.data.createdAt : Date.now();
      data.mediaKind = ["image", "video"].includes(q.data && q.data.mediaKind) ? q.data.mediaKind : null;
      const sum = (o) => Object.values(o).reduce((r, x) => r + x.size, 0), known = old ? old.files : {};
      Object.assign(files, known);                           // фото, видео и голос у готовой сферы не меняются, музыка — может
      if (!data.musicV) delete files.music;
      for (const f of Object.keys(KINDS)) {
        const x = q.files && q.files[f];
        if (!x || (known[f] && (f !== "music" || known[f].v === data.musicV))) continue;
        if (old && f !== "music") continue;
        if (!Number.isInteger(x.size) || x.size < 1 || !KINDS[f].test(x.type)) throw new Stop(400, "file");
        if (x.size > MAX_FILE) throw new Stop(413, "big");
        if (f === "music" && !/^[a-z0-9]{4,20}$/.test(data.musicV)) throw new Stop(400, "file");
        files[f] = { size: x.size, type: x.type, parts: Math.ceil(x.size / PART), ...(f === "music" ? { v: data.musicV } : {}) };
      }
      const send = Object.keys(files).filter((f) => files[f] !== known[f] || (old && !old.ready)), at = Number.isFinite(q.at) ? q.at : Date.now();
      let spare = old ? old.spare || 0 : 0;
      if (send.length || !old) {
        const mine = (await all()).filter((v) => v.id !== id);
        if (mine.length >= MAX_SPHERES || mine.reduce((r, v) => r + sum(v.files) + (v.spare || 0), sum(files) + spare) > MAX_SHELF) throw new Stop(413, "full");
      }
      if (known.music && files.music !== known.music) spare += known.music.size;      // прежняя музыка остаётся: на неё могут ссылаться подарки
      const base = { ready: old ? old.ready : !send.length, gifts: old ? old.gifts : [], spare };
      // готовая сфера меняет музыку: до конца загрузки на полке остаётся прежняя версия
      await db.setJSON(k, old && old.ready && send.length ? { ...old, next: { at, data, files, spare } } : { at, data, files, ...base });
      return json({ ready: !send.length, files, send });
    }
    if (method === "DELETE" && !b) for (const g of u.guests || []) await wipe(g, id);      // и то, что дарилось до входа
    if (!old) { if (method === "DELETE") return json({}); throw new Stop(404, "sphere"); }
    const going = old.next || old;
    if (method === "PUT" && Object.hasOwn(going.files, b)) {
      const f = going.files[b], n = +c, part = await req.arrayBuffer();
      if ((old.ready && !(old.next && b === "music")) || !Number.isInteger(n) || n < 0 || n >= f.parts || part.byteLength !== Math.min(PART, f.size - n * PART)) throw new Stop(400, "part");
      await db.set(`file/${nick}/${id}/${folder(b, f)}/${n}`, part);
      return json({});
    }
    if (method === "POST" && b === "ready") {
      const have = new Set((await db.list({ prefix: `file/${nick}/${id}/` })).blobs.map((x) => x.key));
      for (const [f, x] of Object.entries(going.files)) for (let n = 0; n < x.parts; n++) if (!have.has(`file/${nick}/${id}/${folder(f, x)}/${n}`)) throw new Stop(409, "parts");
      const { next, ...now } = old;
      await db.setJSON(k, { ...now, ...next, ready: true });
      return json({});
    }
    if (method === "GET" && b) return sendPart(Object.hasOwn(old.files, b) ? old.files[b] : null, nick, id, b, c || "");
    if (method === "DELETE" && !b) {                         // вместе со сферой уходят её файлы и подарки
      await wipe(nick, id);
      return json({});
    }
  }
  if (method === "POST" && what === "gifts" && !a) {
    const q = await body();
    if (!/^[a-z0-9]{6,30}$/.test(q.id || "")) throw new Stop(400, "id");
    const k = `sphere/${nick}/${q.id}`, v = await read(k);
    if (!v || !v.ready) throw new Stop(404, "sphere");
    if (v.gifts.length >= MAX_GIFTS) throw new Stop(413, "gifts");
    const g = randomBytes(16).toString("base64url");
    await db.setJSON(`gift/${g}`, { nick, id: q.id, from: cut(q.from, FIELDS.from), letter: cut(q.letter, FIELDS.letter), data: v.data, files: v.files });
    await db.setJSON(k, { ...v, gifts: [...v.gifts, g] });
    return json({ gift: g });
  }
  throw new Stop(404, "path");
}
