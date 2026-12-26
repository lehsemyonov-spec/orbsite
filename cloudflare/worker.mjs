// Сервер на Cloudflare: записи (аккаунты, сферы, подарки) — в базе D1, части файлов — в KV. Вся работа — в server/core.mjs.
// Обе привязки (DB и FILES в wrangler.jsonc) Cloudflare создаёт сам при первой публикации.
import { createHash } from "node:crypto";
import { handle } from "../server/core.mjs";

// На бесплатном тарифе на запрос даётся 10 мс процессора, долгий отпечаток пароля сюда не помещается. Его считает браузер
// (stretch в cloud.js), а сервер хранит отпечаток уже от этого результата, со своей солью.
const quick = async (pass, salt) => createHash("sha256").update(`${salt}:${pass}`).digest("hex");
const isFile = (k) => k.startsWith("file/");
let ready = null;                                   // таблица заводится один раз на запущенный экземпляр

function store(env) {
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a), end = (p) => p.slice(0, -1) + String.fromCharCode(p.charCodeAt(p.length - 1) + 1);      // все ключи с началом p лежат между p и end(p)
  const db = {
    async get(k, { type }) {
      if (isFile(k)) return env.FILES.get(k, { type });
      const r = await q("SELECT v FROM kv WHERE k = ?", k).first();
      return r ? JSON.parse(r.v) : null;
    },
    async setJSON(k, v, { onlyIfNew } = {}) {
      const r = await q(`INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO ${onlyIfNew ? "NOTHING" : "UPDATE SET v = excluded.v"}`, k, JSON.stringify(v)).run();
      return { modified: r.meta.changes > 0 };
    },
    // KV показывает новый ключ в списке не сразу, поэтому список частей ведёт база
    async set(k, v) { await env.FILES.put(k, v); await q("INSERT OR REPLACE INTO kv (k, v) VALUES (?, '1')", k).run(); },
    async list({ prefix }) { const { results } = await q("SELECT k FROM kv WHERE k >= ? AND k < ?", prefix, end(prefix)).all(); return { blobs: results.map((x) => ({ key: x.k })) }; },
    async many(prefix) { const { results } = await q("SELECT k, v FROM kv WHERE k >= ? AND k < ?", prefix, end(prefix)).all(); return results.map((x) => [x.k, JSON.parse(x.v)]); },
    delete: (k) => db.drop([k]),
    // За один запрос можно обратиться к хранилищам не больше 50 раз. Записи стираются сразу все, а файлы уходят в очередь
    // trash/ и стираются по 25: остаток дочистится при следующих удалениях
    async drop(keys) {
      if (!keys.length) return;
      const list = JSON.stringify(keys), files = keys.filter(isFile);
      await env.DB.batch([
        q("INSERT OR IGNORE INTO kv (k, v) SELECT 'trash/' || value, '1' FROM json_each(?)", JSON.stringify(files)),
        q("DELETE FROM kv WHERE k IN (SELECT value FROM json_each(?))", list),
      ]);
      if (!files.length) return;
      const { results } = await q("SELECT k FROM kv WHERE k >= 'trash/' AND k < 'trash0' LIMIT 25").all();
      await Promise.all(results.map((x) => env.FILES.delete(x.k.slice(6))));
      await q("DELETE FROM kv WHERE k IN (SELECT value FROM json_each(?))", JSON.stringify(results.map((x) => x.k))).run();
    },
  };
  return db;
}

// Safari проигрывает видео, только если сервер отдаёт его по частям, а раздача файлов Cloudflare этого не обещает
async function video(req, env) {
  const h = new Headers(req.headers);
  h.delete("range"); h.delete("if-range");
  const file = await env.ASSETS.fetch(new Request(req.url, { method: req.method, headers: h }));
  if (file.status !== 200) return file;
  const out = new Headers(file.headers), m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  out.set("accept-ranges", "bytes");
  if (!m || (!m[1] && !m[2]) || req.method !== "GET") return new Response(file.body, { headers: out });
  const all = await file.arrayBuffer(), n = all.byteLength, from = m[1] ? +m[1] : Math.max(0, n - m[2]), to = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${n}` } });
  out.set("content-range", `bytes ${from}-${to}/${n}`); out.delete("content-length");
  return new Response(all.slice(from, to + 1), { status: 206, headers: out });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      try { await (ready ||= env.DB.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID")); }
      catch (e) { ready = null; console.error(e); return Response.json({ error: "server" }, { status: 500 }); }
      return handle(req, store(env), quick);
    }
    if (url.pathname.startsWith("/video/")) return video(req, env);
    // главная страница: картинке для мессенджеров нужен полный адрес сайта
    const page = await env.ASSETS.fetch(req);
    if (page.status !== 200) return page;
    return new HTMLRewriter().on('meta[property="og:image"]', { element(e) { e.setAttribute("content", url.origin + "/assets/share.jpg"); } }).transform(page);
  },
};
