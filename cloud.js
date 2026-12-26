// Полка на сервере (netlify/functions/api.mjs). Сферы по-прежнему живут в браузере, а сервер хранит их вторую копию:
// сайт открывается сразу и работает без сети, на другом устройстве полка собирается с сервера.
// Записи в браузере: at — когда сферу меняли, sync — какая её версия уже на сервере, far — файлы, которые ещё не скачаны.
const PART = 3 * 1024 * 1024, MAX_FILE = 100 * 1024 * 1024;
const FIELDS = ["name", "text", "color", "form", "figure", "bg", "from", "letter", "mediaKind", "createdAt", "musicName", "musicV", "got", "many"];
const BLOBS = { media: "mediaBlob", voice: "voiceBlob", music: "musicBlob" };
const NAME = { media: "видео", voice: "голос", music: "музыка" };

export async function call(method, path, body) {
  let r;
  const raw = body instanceof Blob;
  try {
    r = await fetch("/api/" + path, {
      method, credentials: "same-origin", headers: { "x-rodnoe": "1", ...(body && !raw ? { "content-type": "application/json" } : raw ? { "content-type": "application/octet-stream" } : {}) },
      body: raw ? body : body && JSON.stringify(body),
    });
  } catch (e) { throw Object.assign(new Error("offline"), { code: "offline" }); }
  if (!r.ok) { let c = "server"; try { c = (await r.json()).error || c; } catch (e) { /* ответ не наш */ } throw Object.assign(new Error(c), { code: c, status: r.status }); }
  return /json/.test(r.headers.get("content-type") || "") ? r.json() : r.arrayBuffer();
}

const tries = async (f, n = 3) => { for (let i = 1; ; i++) { try { return await f(); } catch (e) { if (i >= n || (e.status && e.status < 500 && e.status !== 429)) throw e; await new Promise((r) => setTimeout(r, 900 * i)); } } };
// На Cloudflare серверу не хватает времени на долгий отпечаток пароля, поэтому его считает браузер, и сам пароль туда не уходит.
// На Netlify пароль растягивает сервер (scrypt), здесь он возвращается как есть
export async function secret(nick, pass) {
  if (document.documentElement.dataset.server !== "cf") return pass;
  const enc = new TextEncoder(), key = await crypto.subtle.importKey("raw", enc.encode(pass.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const b = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("rodnoe:" + nick), iterations: 300000 }, key, 256);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
// файлы сферы или подарка целиком: { mediaBlob, voiceBlob }
async function fetchFiles(base, files, onProgress = () => {}) {
  const out = {}, total = Object.values(files || {}).reduce((s, f) => s + f.size, 0) || 1;
  let done = 0;
  await Promise.all(Object.entries(files || {}).map(async ([kind, f]) => {
    if (!BLOBS[kind]) return;
    const parts = [];
    // по три части сразу, каждой — до трёх попыток: на мобильной сети одна сорвётся, а остальное не пропадёт
    let next = 0;
    const one = async () => { while (next < f.parts) { const n = next++; parts[n] = await tries(() => call("GET", `${base}/${kind}/${n}`)); onProgress((done += parts[n].byteLength) / total); } };
    await Promise.all([one(), one(), one()]);
    out[BLOBS[kind]] = new Blob(parts, { type: f.type });
  }));
  return out;
}
// подарок по номеру: описание сразу, files — обещание файлов; ход загрузки — в progress(доля)
export async function openGift(id, progress) {
  const { files, ...data } = await call("GET", "gifts/" + id);
  return { ...data, has: Object.keys(files || {}), files: fetchFiles("gifts/" + id, files, progress).then((b) => ({ mediaKind: b.mediaBlob ? data.mediaKind : null, ...b })) };
}

// store — хранилище в браузере (main.js): mine, write, erase; onChange(полка изменилась), onLost() — вход больше не действует
export function createCloud({ store, onChange, onLost, onState }) {
  const TOMB = () => "rodnoe-deleted:" + nick;             // удалённое здесь, о чём сервер ещё не знает
  const tombs = () => { try { return JSON.parse(localStorage.getItem(TOMB()) || "[]"); } catch (e) { return []; } };
  const setTombs = (l) => { try { localStorage.setItem(TOMB(), JSON.stringify(l)); } catch (e) { /* хранилище закрыто */ } };
  let nick = "", job = null, again = false, timer = 0, state = "", left = [];
  const tell = (s) => { state = s; onState(); };
  const pushing = new Map();
  let guest = false;                     // дарят без входа: сфера уходит на сервер под гостевым номером, полку не трогаем

  // отправить сферу; onProgress — доля от 0 до 1. Файлы больше предела остаются на устройстве
  function push(v, onProgress = () => {}) {
    if (!pushing.has(v.id)) pushing.set(v.id, send(v, onProgress).finally(() => pushing.delete(v.id)));
    return pushing.get(v.id);
  }
  async function send(v, onProgress) {
    const data = {}, files = {}, at = v.at || v.createdAt || 1, big = [], owner = nick;
    for (const f of FIELDS) data[f] = v[f] ?? null;
    for (const [kind, key] of Object.entries(BLOBS)) {
      const b = v[key];
      if (!b) continue;
      if (b.size > MAX_FILE) big.push(kind); else files[kind] = { size: b.size, type: b.type || (kind !== "media" ? "audio/mpeg" : v.mediaKind === "video" ? "video/mp4" : "image/jpeg") };
    }
    const r = await call("PUT", "spheres/" + v.id, { at, data, files });
    if (!r.ready) {
      const go = r.send.map((k) => [k, r.files[k]]), total = go.reduce((s, [, f]) => s + f.size, 0);
      let sent = 0;
      for (const [kind, f] of go) for (let n = 0; n < f.parts; n++) {
        const part = v[BLOBS[kind]].slice(n * PART, (n + 1) * PART);
        await tries(() => call("PUT", `spheres/${v.id}/${kind}/${n}`, part));
        onProgress((sent += part.size) / total);
      }
      await call("POST", `spheres/${v.id}/ready`);
    }
    if (!owner && guest) await store.write(v.id, { shared: at, big: big.length ? big : null });
    else if (nick === owner) await store.write(v.id, { sync: at, big: big.length ? big : null });
  }

  async function run() {
    const me = nick, stop = () => { if (nick !== me) throw Object.assign(new Error("left"), { code: "left" }); };
    let changed = false;
    for (const id of tombs()) { await call("DELETE", "spheres/" + id); stop(); setTombs(tombs().filter((x) => x !== id)); }
    const far = new Map((await call("GET", "spheres")).spheres.map((s) => [s.id, s]));
    stop();
    const here = await store.mine(), gone = new Set(tombs());
    left = [];
    for (const v of here) {
      const s = far.get(v.id);
      far.delete(v.id);
      if (!s && v.sync) { await store.erase(v.id); changed = true; continue; }        // удалили на другом устройстве
      const at = v.at || v.createdAt || 1;
      if (s && s.at > at) {
        // на другом устройстве сменили музыку — её файл нужно скачать заново
        const fresh = (s.data.musicV || "") !== (v.musicV || ""), far = { ...(v.far || {}) };
        delete far.music;
        if (s.files.music && (fresh || !v.musicBlob)) far.music = s.files.music;
        await store.write(v.id, { ...s.data, mediaKind: v.mediaKind, at: s.at, sync: s.at, ...(fresh ? { musicBlob: null, card: null, cardTall: null } : {}), far: Object.keys(far).length ? far : null });
        changed = true;
      }
      else if (!s || at > (v.sync || 0)) {
        try { await push(v); }
        catch (e) { if (["full", "big", "file"].includes(e.code)) left.push(v.name || "Без имени"); else throw e; }
      }
      stop();
    }
    for (const s of far.values()) {
      if (gone.has(s.id)) continue;
      await store.write(s.id, { ...s.data, id: s.id, at: s.at, sync: s.at, mediaBlob: null, voiceBlob: null, musicBlob: null, card: null, cardTall: null, far: Object.keys(s.files).length ? s.files : null }, true);
      changed = true; stop();
    }
    return changed;
  }
  function sync() {
    clearTimeout(timer);
    if (!nick) return Promise.resolve();
    if (job) { again = true; return job; }
    tell("busy");
    job = (async () => {
      try { do { again = false; if (await run()) onChange(); } while (again && nick); tell("ok"); }
      catch (e) {
        if (e.code === "left") { /* вышли */ }
        else if (e.status === 401) { nick = ""; tell(""); onLost(); }
        else tell(e.code === "offline" ? "offline" : "error");
      } finally { job = null; }
    })();
    return job;
  }
  const soon = () => { if (!nick) return; clearTimeout(timer); timer = setTimeout(sync, 1500); };
  window.addEventListener("online", soon);

  return {
    get on() { return !!nick; },
    start(n) { nick = n; return sync(); },
    stop() { nick = ""; clearTimeout(timer); tell(""); },
    sync, soon,
    removed(id) { if (nick) { setTombs([...tombs(), id]); soon(); } },
    // на чужом компьютере после выхода ничего не остаётся: стираем то, что целиком есть на сервере
    async forget() { for (const v of await store.mine()) if (v.sync && v.sync >= (v.at || v.createdAt || 1) && !v.big) await store.erase(v.id); },
    // аккаунт удалён: сферы, которые целиком есть в этом браузере, остаются на полке без ника, остальных больше нет
    async release() { for (const v of await store.mine()) if (v.far) await store.erase(v.id); else await store.write(v.id, { owner: "", sync: null, big: null }); try { localStorage.removeItem(TOMB()); } catch (e) { /* хранилище закрыто */ } },
    // сфера с другого устройства: докачать её файлы
    async fill(v) {
      if (!v.far) return v;
      const b = await fetchFiles("spheres/" + v.id, v.far), f = { ...b, far: null, mediaKind: b.mediaBlob || v.mediaBlob ? v.mediaKind : null };
      await store.write(v.id, f).catch(() => {});
      return { ...v, ...f };
    },
    // подарок с фото и голосом: сфера уже на сервере или отправляется сейчас. Возвращает { gift, big }
    async gift(id, from, letter, onProgress) {
      const read = async () => { const v = (await store.mine()).find((x) => x.id === id); if (!v) throw new Error("sphere"); return v; };
      let v = await read();
      const old = () => (nick ? !v.sync || (v.at || 0) > v.sync : !v.shared || (v.at || 0) > v.shared);
      if (!nick) { guest = true; const g = await tries(() => call("POST", "guest")); if (g.fresh && v.shared) { await store.write(id, { shared: null }); v = await read(); } }
      // дважды: если сферу меняли, пока уходила прежняя версия, в подарок должна попасть последняя
      for (let i = 0; i < 2 && old(); i++) { await push(v, onProgress); v = await read(); }
      return { gift: (await tries(() => call("POST", "gifts", { id, from, letter }))).gift, big: (v.big || []).map((k) => (k === "media" && v.mediaKind === "image" ? "фото" : NAME[k])) };
    },
    get text() {
      if (left.length) return `На сервер не поместились: ${left.join(", ")}. Они есть только в этом браузере.`;
      return { busy: "Сохраняем сферы на сервере…", ok: "Все сферы сохранены на сервере.", offline: "Нет связи. Сферы сохранятся, когда интернет вернётся.", error: "Сервер сейчас не отвечает. Попробуем ещё раз позже." }[state] || "";
    },
  };
}
