// Мекеме суреттерін тексеру (Патша, 2026-12-06): код тексерісі + Gemini шешімі (docs/photo-requirements.md)
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { loadConfig } from "../../src/core/config.js";
import { askGemini, decide, inspect, laplacianVariance, technicalWarnings } from "../../src/services/photoCheck.js";
import { PHOTO_MESSAGES } from "../../src/services/photoMessages.js";

const solid = (w: number, h: number, bg = "#808080") => sharp({ create: { width: w, height: h, channels: 3, background: bg } }).png().toBuffer();
/** Жіті сурет: шахмат торы (көп жиек) */
async function sharpPhoto(w = 1600, h = 1200) {
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = ((x >> 3) + (y >> 3)) % 2 ? 230 : 40; const i = (y * w + x) * 3; raw[i] = raw[i + 1] = raw[i + 2] = v; }
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
}

describe("photoCheck.inspect (код тексерісі)", () => {
  it("жарамды сурет өтеді, бұлыңғыр емес", async () => {
    const r = await inspect(await sharpPhoto());
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.info.w).toBe(1600); expect(technicalWarnings(r.info)).toEqual([]); }
  });
  it("кіші өлшем, тар/кең пропорция, сурет емес файл, тым үлкен — нақты себеппен", async () => {
    expect(await inspect(await solid(1000, 800))).toEqual({ ok: false, code: "too_small" });
    expect(await inspect(await solid(1200, 2000))).toEqual({ ok: false, code: "bad_ratio" });
    expect(await inspect(await solid(3000, 1200))).toEqual({ ok: false, code: "bad_ratio" });
    expect(await inspect(new TextEncoder().encode("not an image"))).toEqual({ ok: false, code: "bad_image" });
    expect(await inspect(new Uint8Array(11 * 1024 * 1024))).toEqual({ ok: false, code: "too_large" });
    const gif = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#fff" } }).gif().toBuffer();
    expect(await inspect(gif)).toEqual({ ok: false, code: "bad_type" });
  });
  it("бір түсті сурет «бұлыңғыр», қараңғы/жарық суретке ескерту", async () => {
    const dark = await inspect(await solid(1600, 1200, "#050505")); const bright = await inspect(await solid(1600, 1200, "#fafafa"));
    if (!dark.ok || !bright.ok) throw new Error("inspect");
    expect(technicalWarnings(dark.info)).toEqual(expect.arrayContaining(["blurry", "too_dark"]));
    expect(technicalWarnings(bright.info)).toEqual(expect.arrayContaining(["too_bright"]));
  });
  it("EXIF бұрылысы: тік түсірілген сурет өлшемі ауысады", async () => {
    const img = await sharp(await sharpPhoto(1600, 1200)).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const r = await inspect(img);
    expect(r.ok && [r.info.w, r.info.h]).toEqual([1200, 1600]); // 3:4 — шектің өзінде, рұқсат
  });
  it("laplacianVariance: жіті > бұлыңғыр", () => {
    const flat = new Uint8Array(64 * 64).fill(100); const edge = new Uint8Array(64 * 64).map((_, i) => ((i % 64) < 32 ? 0 : 255));
    expect(laplacianVariance(flat, 64, 64)).toBe(0); expect(laplacianVariance(edge, 64, 64)).toBeGreaterThan(0);
  });
});

describe("photoCheck.decide (Gemini шешімі)", () => {
  const ctx = { kind: "hair" as const, cover: true, hasTitle: true };
  it("Gemini өшірулі — тек код ескертулері", () => {
    expect(decide([], null, ctx, false)).toEqual({ status: "accepted", codes: [] });
    expect(decide(["blurry"], null, ctx, false)).toEqual({ status: "fix", codes: ["blurry"] });
  });
  it("Gemini жауап бермесе — адам кезегі (мекемеге кедергі жоқ)", () => {
    expect(decide([], null, ctx, true)).toMatchObject({ status: "review", codes: ["checking"] });
  });
  it("бұғат ережесі P ≥ 0,8 — қабылданбайды; 0,5–0,8 — адам қарайды", () => {
    expect(decide([], { overlay_text: 0.9 }, ctx, true)).toEqual({ status: "rejected", codes: ["overlay_text"], blocking: "overlay_text" });
    expect(decide([], { overlay_text: 0.6 }, ctx, true).status).toBe("review");
    expect(decide([], { overlay_text: 0.2, explicit: 0.1 }, ctx, true).status).toBe("accepted");
  });
  it("кәмелетке толмағандар: 0,8+ — қабылданбайды, 0,5+ — адам", () => {
    expect(decide([], { minors: 0.85 }, ctx, true)).toMatchObject({ status: "rejected", blocking: "minors" });
    expect(decide([], { minors: 0.6 }, ctx, true)).toMatchObject({ status: "review", codes: ["minors"] });
  });
  it("«Түзет» ережелері өтуді тоқтатпайды; ЖИ күдігі өздігінен бұғаттамайды", () => {
    expect(decide([], { no_subject: 0.9, busy_background: 0.85 }, ctx, true)).toEqual({ status: "fix", codes: ["no_subject", "busy_background"] });
    expect(decide([], { synthetic: 0.99 }, ctx, true)).toEqual({ status: "review", codes: ["synthetic"] });
  });
  it("мұқаба емес суретте no_subject ескерілмейді; тағамда ғана жүз ескертуі", () => {
    expect(decide([], { no_subject: 0.9 }, { ...ctx, cover: false }, true).status).toBe("accepted");
    expect(decide([], { face_not_allowed: 0.9 }, ctx, true).status).toBe("accepted"); // шаштараз — адамға рұқсат
    expect(decide([], { face_not_allowed: 0.9 }, { ...ctx, kind: "coffee" }, true)).toEqual({ status: "fix", codes: ["face_not_allowed"] });
  });
});

describe("photoCheck.askGemini", () => {
  const cfg = loadConfig({ DATABASE_URL: "postgres://x", BOT_TOKEN: "123456:TEST-token-not-real", NODE_ENV: "test", GEMINI_API_KEY: "AIza-test-key-not-real-000000" });
  it("суретті base64 блокпен, ережелерді noul сұрақтарымен жібереді", async () => {
    let body: { model: string; input: { type: string; mime_type?: string }[]; questions: Record<string, { type: string }> } | null = null;
    const f = (async (_u: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return new Response(JSON.stringify({ answers: { overlay_text: { type: "noul", noul: 0.03, confidence: 0.97 }, explicit: { type: "noul", noul: 0.01, confidence: 0.99 } } }), { status: 200 }); }) as unknown as typeof fetch;
    const p = await askGemini(cfg, new Uint8Array([1, 2, 3]), { kind: "coffee", cover: false, title: "Латте" }, f);
    expect(body!.model).toBe("gemini-decision-1");
    expect(body!.input.find((x) => x.type === "image")).toMatchObject({ mime_type: "image/webp" });
    expect(Object.keys(body!.questions)).toEqual(expect.arrayContaining(["not_photo", "overlay_text", "face_not_allowed", "mismatch"]));
    expect(Object.keys(body!.questions)).not.toContain("no_subject"); // мұқаба емес
    expect(Object.values(body!.questions).every((q) => q.type === "noul")).toBe(true);
    expect(p).toEqual({ overlay_text: 0.03, explicit: 0.01 });
  });
  it("кілт жоқ — null; қате/HTTP 500 — null (мекемеге кедергі жоқ)", async () => {
    const off = loadConfig({ DATABASE_URL: "postgres://x", BOT_TOKEN: "123456:TEST-token-not-real", NODE_ENV: "test" });
    expect(await askGemini(off, new Uint8Array(), { kind: "food", cover: true })).toBeNull();
    const bad = (async () => new Response("boom", { status: 500 })) as unknown as typeof fetch;
    expect(await askGemini(cfg, new Uint8Array(), { kind: "food", cover: true }, bad)).toBeNull();
  });
});

describe("photoMessages", () => {
  it("әр кодта қазақша және орысша хабар бар", () => {
    for (const [code, m] of Object.entries(PHOTO_MESSAGES)) { expect(m.kk.length, code).toBeGreaterThan(10); expect(m.ru.length, code).toBeGreaterThan(10); }
    expect(Object.keys(PHOTO_MESSAGES)).toHaveLength(22);
  });
});
