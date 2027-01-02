// Ортақ тексеру көмекшілері (Санат 2 қауіпсіздік аудиті: AUD-011, AUD-015, AUD-017).
import { z } from "zod";
import type { Config } from "./config.js";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | undefined): v is string => typeof v === "string" && UUID_RE.test(v);

/** Құжат байтының қолтаңбасын (magic bytes) Content-Type-пен салыстыру (AUD-011) */
export function docMagicOk(mime: string, bytes: Uint8Array): boolean {
  if (mime === "application/pdf") {
    return bytes.byteLength >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d; // %PDF-
  }
  if (mime === "image/jpeg") {
    return bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === "image/png") {
    return bytes.byteLength >= 8
      && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
      && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  return false;
}

/** Ұсыныс пен мекеме суреттерінің URL-ын тексеру (AUD-015, А нұсқасы):
 *  - javascript:, data:, credential-ы бар URL және өндірісте http: бәрінде жабық.
 *  - MEDIA_BUCKET қосылғанда — тек Medeo GCS бакеті (және PUBLIC_URL/media/) қабылданады.
 *  - Бакетсіз тест/dev ортасында кез келген https: (және dev/test-те localhost /media/) рұқсат. */
export function isAllowedMediaUrl(cfg: Pick<Config, "NODE_ENV" | "MEDIA_BUCKET" | "PUBLIC_URL">, raw: string): boolean {
  if (!raw || raw.length > 500 || /[\s"'<>]/.test(raw)) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.username || u.password) return false;
  // Жолды айналып өтуді болдырмау (.. сегменттері)
  let decoded = u.pathname;
  try { decoded = decodeURIComponent(u.pathname); } catch { return false; }
  if (decoded.split("/").some((seg) => seg === "..")) return false;

  if (cfg.NODE_ENV !== "production" && u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1") && decoded.startsWith("/media/")) {
    return true;
  }
  if (u.protocol !== "https:") return false;
  if (cfg.MEDIA_BUCKET) {
    const bucketPrefix = `/${cfg.MEDIA_BUCKET}/`;
    if (u.origin === "https://storage.googleapis.com" && decoded.startsWith(bucketPrefix) && decoded.length > bucketPrefix.length) {
      return true;
    }
    if (cfg.PUBLIC_URL) {
      try {
        const pub = new URL(cfg.PUBLIC_URL);
        if (pub.protocol === "https:" && u.origin === pub.origin) {
          const pubPath = pub.pathname.replace(/\/+$/, "");
          const mediaPrefix = `${pubPath}/media/`;
          if (decoded.startsWith(mediaPrefix) && decoded.length > mediaPrefix.length) return true;
        }
      } catch { /* жарамсыз PUBLIC_URL — елемейміз */ }
    }
    return false;
  }
  return true;
}

export const mediaUrlSchema = (cfg: Pick<Config, "NODE_ENV" | "MEDIA_BUCKET" | "PUBLIC_URL">) =>
  z.string().max(500).refine((s) => isAllowedMediaUrl(cfg, s), { message: "bad_media_url" });
