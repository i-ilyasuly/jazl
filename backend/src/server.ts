import { serve } from "@hono/node-server";
import { loadConfig } from "./core/config.js";
import { createDb } from "./db/client.js";
import { createApp } from "./app.js";
import { hideDemo } from "./db/demo.js";

const cfg = loadConfig();
if (cfg.NODE_ENV === "production" && !cfg.APP_SECRET) console.warn("[SECURITY] APP_SECRET is not set in production; falling back to BOT_TOKEN");
const { db, pool } = createDb(cfg);
// Нақты төлем режимінде ойдан алынған мекемелер сатылмайды: сервер сұрау қабылдамай тұрып жасырылады
if (cfg.PAYMENTS_MODE === "live") { const n = await hideDemo(db); if (n) console.log(`demo: ${n} үлгі мекеме жасырылды`); }
const server = serve({ fetch: createApp(cfg, db).fetch, port: cfg.PORT }, (i) => console.log(`medeo-api :${i.port}`));
// Cloud Run тоқтатқанда қосылымдарды ұқыпты жабу
process.on("SIGTERM", () => { server.close(); void pool.end(); });
