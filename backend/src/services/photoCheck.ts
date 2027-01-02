// Мекеме суреттерін тексеру (Патша, 2026-12-06; ережелер — backend/docs/photo-requirements.md).
// 1) Код тексереді (өлшем, пропорция, бұлыңғырлық, жарық) — дәл әрі мезетте.
// 2) gemini-decision-1 «иә/жоқ» (noul) сұрақтарға ықтималдық береді — клиент көретін қиылған 4:3 нұсқаға.
// Нәтиже: accepted | fix (ескерту, өтеді) | review (адам қарайды) | rejected (қабылданбады).
// Шектер — бастапқы ұсыныс, нақты суреттермен калибрленеді (BLUR_MIN, DARK_MAX/BRIGHT_MIN, AI_*).
import sharp, { type Metadata, type OutputInfo } from "sharp";
import type { Config } from "../core/config.js";
import type { Kind } from "../core/categories.js";

export const MIN_W = 1200;
export const MIN_H = 900;
export const MAX_BYTES = 10 * 1024 * 1024;
export const RATIO_MIN = 3 / 4; // ені/биіктігі: тар шек
export const RATIO_MAX = 2; // кең шек
export const BLUR_MIN = 40; // Laplacian дисперсиясы (512 px енде) — калибрленбеген
export const DARK_MAX = 25; // орташа жарықтық 0–255. Нақты сурет: қараңғы фонды әдемі кофе = 40, шын қараңғы = 7 (2026-12-06)
export const BRIGHT_MIN = 225;
export const BRIGHT_CLIP = 0.4; // ≥245 «күйген» пиксель үлесі. Нақты суреттерде ең көбі 24%, шамадан тыс жарық сурет — 42%
export const AI_BLOCK = 0.8; // Патша: пікір тексерісімен бірдей
export const AI_REVIEW = 0.5;

export type PhotoStatus = "accepted" | "fix" | "review" | "rejected";
export type PhotoCode =
  | "bad_type" | "too_large" | "too_small" | "bad_ratio" | "bad_image" | "duplicate" | "blurry" | "too_dark" | "too_bright"
  | "not_photo" | "overlay_text" | "no_subject" | "cropped_out" | "mismatch" | "explicit" | "minors" | "face_not_allowed" | "synthetic"
  | "busy_background" | "restricted" | "checking" | "declare_needed";

export type PhotoResult = { status: PhotoStatus; codes: PhotoCode[]; blocking?: PhotoCode };

export type Inspect = { w: number; h: number; blur: number; mean: number; clipped: number };

/** Файлдың нақты байттарына қарап: формат, өлшем, пропорция, бұлыңғырлық, жарық. Қате болса — код. */
export async function inspect(bytes: Uint8Array): Promise<{ ok: true; info: Inspect } | { ok: false; code: PhotoCode }> {
  if (bytes.byteLength > MAX_BYTES) return { ok: false, code: "too_large" };
  let meta: Metadata;
  try { meta = await sharp(bytes).metadata(); } catch { return { ok: false, code: "bad_image" }; }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) return { ok: false, code: "bad_type" };
  let w = meta.width ?? 0, h = meta.height ?? 0;
  if ((meta.orientation ?? 1) >= 5) [w, h] = [h, w]; // EXIF бұрылысы
  if (!w || !h) return { ok: false, code: "bad_image" };
  if (w < MIN_W || h < MIN_H) return { ok: false, code: "too_small" };
  const ratio = w / h;
  if (ratio < RATIO_MIN || ratio > RATIO_MAX) return { ok: false, code: "bad_ratio" };
  let raw: { data: Buffer; info: OutputInfo };
  try { raw = await sharp(bytes).rotate().resize(512, 512, { fit: "inside" }).greyscale().raw().toBuffer({ resolveWithObject: true }); }
  catch { return { ok: false, code: "bad_image" }; }
  const { data, info } = raw;
  return { ok: true, info: { w, h, blur: laplacianVariance(data, info.width, info.height), mean: mean(data), clipped: clippedShare(data) } };
}

export function clippedShare(d: Uint8Array): number { let n = 0; for (const v of d) if (v >= 245) n++; return d.length ? n / d.length : 0; }

export function mean(d: Uint8Array): number { let s = 0; for (const v of d) s += v; return d.length ? s / d.length : 0; }

/** Бұлыңғырлық өлшемі: 3×3 Лаплас сүзгісі нәтижесінің дисперсиясы (жіті сурет — үлкен) */
export function laplacianVariance(g: Uint8Array, w: number, h: number): number {
  if (w < 3 || h < 3) return 0;
  let n = 0, s = 0, s2 = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const v = g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i];
    n++; s += v; s2 += v * v;
  }
  const m = s / n;
  return s2 / n - m * m;
}

/** Код тексерісінің ескертулері (бұғат емес) */
export function technicalWarnings(i: Inspect): PhotoCode[] {
  const out: PhotoCode[] = [];
  if (i.blur < BLUR_MIN) out.push("blurry");
  if (i.mean < DARK_MAX) out.push("too_dark");
  if (i.mean > BRIGHT_MIN || i.clipped > BRIGHT_CLIP) out.push("too_bright");
  return out;
}

// ── Gemini ───────────────────────────────────────────────────────────────────────────────────
const URL = "https://generativelanguage.googleapis.com/v1beta/decisions";
type Sev = "block" | "fix" | "review";
type Q = { code: PhotoCode; sev: Sev; q: string; only?: Kind[]; needs?: "title" };

/** Әр сұрақ: true = ереже бұзылған. Тек «cover» (мұқаба) үшін қосымша сұрақтар `cover: true` */
const QUESTIONS: (Q & { cover?: boolean })[] = [
  { code: "not_photo", sev: "block", q: "Is this NOT a real photograph — for example a screenshot, an advertisement or poster, a drawing, a collage, or several pictures combined in one image?" },
  { code: "overlay_text", sev: "block", q: "Is there text, a logo, a watermark, a price, a phone number or a social-media handle added on top of the picture? Text that is naturally part of the scene (a shop sign, a label on a cup) does not count." },
  { code: "explicit", sev: "block", q: "Does the picture contain explicit, sexual, violent or offensive content?" },
  { code: "minors", sev: "review", q: "Is a person who looks like a minor (a child or a teenager) visible in the picture?" },
  { code: "face_not_allowed", sev: "fix", only: ["food", "coffee"], q: "Is the face of a person clearly visible in the picture?" },
  { code: "no_subject", sev: "fix", cover: true, q: "Is the main subject (the drink, the dish, or the result of the service such as a haircut) hard to see — too small, out of focus, or not clearly the focus of the picture?" },
  { code: "cropped_out", sev: "fix", cover: true, q: "Is an important part of the main subject cut off by the edge of the picture?" },
  { code: "busy_background", sev: "fix", cover: true, q: "Is the background cluttered or distracting so that it competes with the main subject?" },
  { code: "synthetic", sev: "review", q: "Does the picture look AI-generated or heavily synthetic, showing things that could not be photographed in real life?" },
  { code: "restricted", sev: "review", q: "Does the picture prominently show alcohol, tobacco, vaping products or weapons?" },
  { code: "mismatch", sev: "review", needs: "title", q: "Does the picture NOT match the product described in the text (for example the text says coffee but the picture shows something unrelated)?" },
];

type NoulAnswer = { type: "noul"; noul: number; confidence: number };

export type AiContext = { kind: Kind; cover: boolean; title?: string; category?: string };

/** Қиылған 4:3 суретті Gemini-ге береді; code → P(ереже бұзылған). Қате/кілт жоқ болса null. */
export async function askGemini(cfg: Config, webp: Uint8Array, ctx: AiContext, fetchFn: typeof fetch = fetch): Promise<Partial<Record<PhotoCode, number>> | null> {
  if (!cfg.GEMINI_API_KEY) return null;
  const qs = QUESTIONS.filter((x) => (!x.only || x.only.includes(ctx.kind)) && (!x.cover || ctx.cover) && (!x.needs || ctx.title));
  const input = [
    { type: "text", text: JSON.stringify({ business: ctx.kind, product: ctx.title || undefined, category: ctx.category || undefined }) },
    { type: "image", mime_type: "image/webp", data: Buffer.from(webp).toString("base64") },
  ];
  const questions = Object.fromEntries(qs.map((x) => [x.code, { type: "noul", instructions: x.q }]));
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await fetchFn(URL, { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.GEMINI_API_KEY },
      body: JSON.stringify({ model: "gemini-decision-1", input, questions }) });
    if (!res.ok) { console.error("gemini photo", res.status, (await res.text().catch(() => "")).slice(0, 300)); return null; }
    const answers = ((await res.json()) as { answers?: Record<string, NoulAnswer> }).answers ?? {};
    const out: Partial<Record<PhotoCode, number>> = {};
    for (const x of qs) { const a = answers[x.code]; if (a && typeof a.noul === "number") out[x.code] = a.noul; }
    return out;
  } catch (e) { console.error("gemini photo", (e as Error).message); return null; }
  finally { clearTimeout(t); }
}

/** Ықтималдықтар → шешім. `p === null` (Gemini жауап бермеді) → адам кезегі. */
export function decide(warn: PhotoCode[], p: Partial<Record<PhotoCode, number>> | null, ctx: { kind: Kind; cover: boolean; hasTitle: boolean }, aiOn: boolean): PhotoResult {
  const codes: PhotoCode[] = [...warn];
  if (!aiOn) return { status: codes.length ? "fix" : "accepted", codes };
  if (!p) return { status: "review", codes: [...codes, "checking"] };
  let blocking: PhotoCode | undefined; let review = false;
  for (const x of QUESTIONS) {
    if ((x.only && !x.only.includes(ctx.kind)) || (x.cover && !ctx.cover) || (x.needs && !ctx.hasTitle)) continue;
    const v = p[x.code]; if (v == null) continue;
    if (x.sev === "block") { if (v >= AI_BLOCK) blocking ??= x.code; else if (v >= AI_REVIEW) { review = true; codes.push("checking"); } }
    else if (x.sev === "review") { if (v >= AI_REVIEW) { review = true; codes.push(x.code); } }
    else if (v >= AI_BLOCK) codes.push(x.code);
  }
  if (blocking) return { status: "rejected", codes: [blocking], blocking };
  // «Адам» ережесінде (minors) жоғары ықтималдық — бәрібір қабылдамаймыз
  if ((p.minors ?? 0) >= AI_BLOCK) return { status: "rejected", codes: ["minors"], blocking: "minors" };
  if (review) return { status: "review", codes: [...new Set(codes)] };
  return { status: codes.length ? "fix" : "accepted", codes: [...new Set(codes)] };
}
