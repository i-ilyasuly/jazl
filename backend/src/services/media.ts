// Суреттер (ұсыныс фотосы, мекеме логотипі мен мұқабасы). Патша (2026-11-17): Google Cloud Storage — арзан әрі жобамен бір жерде.
// Әр сурет серверде WebP-ке сығылады (сапасы 80, ең үлкені 1600 px) — 3 МБ фото ~150 КБ болып сақталады, трафик аз.
// Сақтау: MEDIA_BUCKET (Cloud Run, бакет жария оқуға ашық) немесе MEDIA_DIR (жергілікті әзірлеу/тест — /media арқылы беріледі).
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { Hono } from "hono";
import sharp from "sharp";
import type { Config } from "../core/config.js";
import type { Kind } from "../core/categories.js";
import { MAX_BYTES as PHOTO_MAX_BYTES, askGemini, decide, inspect, technicalWarnings, type PhotoCode, type PhotoResult } from "./photoCheck.js";

export type MediaKind = "offer" | "logo" | "cover" | "gallery";
const SIZES: Record<MediaKind, { w: number; h: number; fit: "cover" | "inside" }> = {
  offer: { w: 1600, h: 1200, fit: "cover" }, // 4:3 (Figma «Негізгі фото»)
  logo: { w: 512, h: 512, fit: "cover" },
  cover: { w: 1600, h: 640, fit: "cover" },
  gallery: { w: 1600, h: 1200, fit: "inside" },
};
export const MAX_BYTES = PHOTO_MAX_BYTES; // 10 МБ (Патша, 2026-12-06): телефон суреттері 5 МБ-тан асады
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export class MediaError extends Error { constructor(public code: string, public status: 400 | 413 | 415 | 422 | 503 = 400, public codes: PhotoCode[] = []) { super(code); } }
const STATUS: Partial<Record<PhotoCode, 400 | 413 | 415 | 422>> = { bad_type: 415, too_large: 413, bad_image: 400 };
/** Жазылым суретін жүктеу контексті: мекеме түрі, мұқаба ма (1-сурет), ұсыныс атауы мен санаты (бар болса) */
export type OfferPhotoCtx = { kind: Kind; cover: boolean; title?: string; category?: string; existing: string[] };
export type OfferPhoto = { url: string; result: PhotoResult };

export function mediaStore(cfg: Config) {
  const enabled = Boolean(cfg.MEDIA_BUCKET || cfg.MEDIA_DIR);
  async function render(bytes: Uint8Array, kind: MediaKind): Promise<Buffer> {
    const sz = SIZES[kind];
    try { return await sharp(bytes).rotate().resize(sz.w, sz.h, { fit: sz.fit, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(); }
    catch { throw new MediaError("bad_image", 400); }
  }
  async function save(out: Buffer, name: string): Promise<string> {
    if (cfg.MEDIA_BUCKET) {
      const { Storage } = await import("@google-cloud/storage");
      await new Storage().bucket(cfg.MEDIA_BUCKET).file(name).save(out, { contentType: "image/webp", resumable: false, metadata: { cacheControl: "public, max-age=31536000, immutable" } });
      return `https://storage.googleapis.com/${cfg.MEDIA_BUCKET}/${name}`;
    }
    const path = join(cfg.MEDIA_DIR!, name);
    await mkdir(join(path, ".."), { recursive: true }); await writeFile(path, out);
    return `${cfg.PUBLIC_URL ?? ""}/media/${name}`;
  }
  return {
    enabled,
    async put(bytes: Uint8Array, contentType: string, kind: MediaKind, prefix: string): Promise<string> {
      if (!enabled) throw new MediaError("storage_disabled", 503);
      if (!TYPES.has(contentType)) throw new MediaError("bad_type", 415);
      if (bytes.byteLength > MAX_BYTES) throw new MediaError("too_large", 413);
      return save(await render(bytes, kind), `${prefix}/${kind}-${randomUUID()}.webp`);
    },
    /** Жазылым суреті: тексеріп (код + Gemini), содан кейін сақтайды. Қабылданбаса MediaError (codes ішінде себеп). */
    async putOffer(bytes: Uint8Array, contentType: string, prefix: string, ctx: OfferPhotoCtx, fetchFn: typeof fetch = fetch, onReview?: (url: string, codes: PhotoCode[]) => Promise<void>): Promise<OfferPhoto> {
      if (!enabled) throw new MediaError("storage_disabled", 503);
      if (!TYPES.has(contentType)) throw new MediaError("bad_type", 415, ["bad_type"]);
      const ins = await inspect(bytes);
      if (!ins.ok) throw new MediaError(ins.code, STATUS[ins.code] ?? 422, [ins.code]);
      const out = await render(bytes, "offer");
      const name = `${prefix}/offer-${createHash("sha256").update(out).digest("hex").slice(0, 24)}.webp`;
      if (ctx.existing.some((u) => u.endsWith(`/${name.split("/").pop()}`))) throw new MediaError("duplicate", 422, ["duplicate"]);
      // Клиент көретін қиылған 4:3 нұсқаны тексереміз (бастапқы файл емес)
      const p = await askGemini(cfg, out, ctx, fetchFn);
      const result = decide(technicalWarnings(ins.info), p, { kind: ctx.kind, cover: ctx.cover, hasTitle: Boolean(ctx.title) }, Boolean(cfg.GEMINI_API_KEY));
      // Калибрлеу үшін (жеке дерексіз): шешім мен ықтималдықтар журналға түседі, /logs арқылы көруге болады
      console.log(JSON.stringify({ photoCheck: { status: result.status, codes: result.codes, p, blur: Math.round(ins.info.blur), mean: Math.round(ins.info.mean), clipped: Math.round(ins.info.clipped * 100) / 100, kind: ctx.kind, cover: ctx.cover } }));
      if (result.status === "rejected") throw new MediaError(result.blocking!, 422, [result.blocking!]);
      const url = await save(out, name);
      if (result.status === "review" && onReview) await onReview(url, result.codes).catch((e) => console.error("photo review queue", (e as Error).message));
      return { url, result };
    },
  };
}

/** Жергілікті әзірлеуде MEDIA_DIR ішіндегі суреттерді береді (бұлтта бакет өзі береді) */
export function localMediaRoutes(cfg: Config) {
  const r = new Hono();
  r.get("/*", async (c) => {
    if (!cfg.MEDIA_DIR) return c.notFound();
    const base = resolve(cfg.MEDIA_DIR);
    let rel = c.req.path.replace(/^\/media\//, "");
    try { rel = decodeURIComponent(rel); } catch { return c.notFound(); }
    const full = resolve(base, rel);
    if (!full.startsWith(base + sep)) return c.notFound();
    try { return c.body(new Uint8Array(await readFile(full)), 200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000" }); }
    catch { return c.notFound(); }
  });
  return r;
}
