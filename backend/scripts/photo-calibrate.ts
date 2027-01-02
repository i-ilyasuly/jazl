// Сурет тексерісін нақты суреттермен калибрлеу (Патша, 2026-12-06): әр суретті inspect → Gemini → decide арқылы өткізіп, күтілген нәтижемен салыстырады.
// Қолдану: GEMINI_API_KEY=… npx tsx scripts/photo-calibrate.ts <суреттер қалтасы> <manifest.json>
// manifest: [{ "file": "coffee_0.jpg", "kind": "coffee", "cover": true, "expect": [] | ["overlay_text", …] }]
// maybe — бұзылуы мүмкін, қате санамайтын кодтар. expect — Gemini «ереже бұзылған» (P ≥ 0,8) деуі керек кодтар; бос тізім — таза сурет. Шығыс: кесте + қате шешімдер саны.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { loadConfig } from "../src/core/config.js";
import { askGemini, decide, inspect, technicalWarnings, type PhotoCode } from "../src/services/photoCheck.js";
import type { Kind } from "../src/core/categories.js";

const [dir, manifestPath] = process.argv.slice(2);
if (!dir || !manifestPath) { console.error("usage: photo-calibrate.ts <dir> <manifest.json>"); process.exit(2); }
const cfg = loadConfig({ DATABASE_URL: "postgres://x", BOT_TOKEN: "0:x", NODE_ENV: "test", GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? "" });
type Item = { file: string; kind: Kind; cover?: boolean; title?: string; expect: PhotoCode[]; maybe?: PhotoCode[]; note?: string };
const items = JSON.parse(await readFile(manifestPath, "utf8")) as Item[];
let wrong = 0;
for (const it of items) {
  const bytes = new Uint8Array(await readFile(join(dir, it.file)));
  const ins = await inspect(bytes);
  if (!ins.ok) { const ok = it.expect.includes(ins.code); if (!ok) wrong++; console.log(`${ok ? "OK " : "BAD"} ${it.file.padEnd(28)} код: ${ins.code}${ok ? "" : `  (күтілгені: ${it.expect.join(",") || "таза"})`}`); continue; }
  const out = await sharp(bytes).rotate().resize(1600, 1200, { fit: "cover", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const ctx = { kind: it.kind, cover: it.cover ?? true, title: it.title };
  const p = await askGemini(cfg, out, ctx);
  const res = decide(technicalWarnings(ins.info), p, { kind: ctx.kind, cover: ctx.cover, hasTitle: Boolean(ctx.title) }, true);
  const fired = Object.entries(p ?? {}).filter(([, v]) => (v ?? 0) >= 0.8).map(([k]) => k as PhotoCode);
  const tech = technicalWarnings(ins.info);
  const need = it.expect.filter((c) => !fired.includes(c) && !tech.includes(c));
  const extra = fired.filter((c) => !it.expect.includes(c) && !(it.maybe ?? []).includes(c));
  const ok = need.length === 0 && extra.length === 0; if (!ok) wrong++;
  const top = Object.entries(p ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}=${v.toFixed(2)}`).join(" ");
  console.log(`${ok ? "OK " : "BAD"} ${it.file.padEnd(28)} ${res.status.padEnd(8)} blur=${ins.info.blur.toFixed(0)} mean=${ins.info.mean.toFixed(0)} | ${top}${need.length ? `  ЖЕТІСПЕЙДІ: ${need.join(",")}` : ""}${extra.length ? `  АРТЫҚ: ${extra.join(",")}` : ""}`);
}
console.log(`\n${items.length - wrong}/${items.length} күтілгендей`);
