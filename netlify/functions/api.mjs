// Сервер на Netlify: запуск и хранилище Netlify Blobs. Вся работа — в server/core.mjs
import { getStore } from "@netlify/blobs";
import { handle } from "../../server/core.mjs";

export const config = { path: "/api/*", rateLimit: { windowLimit: 240, windowSize: 60, aggregateBy: ["ip", "domain"] } };
export default (req) => handle(req, getStore({ name: "rodnoe", consistency: "strong" }));
