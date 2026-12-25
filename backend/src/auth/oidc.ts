// Apple және Google ID токенін (JWT, RS256) тексеру — сыртқы кітапханасыз, Node crypto арқылы.
// Apple: developer.apple.com/documentation/sign_in_with_apple/sign_in_with_apple_rest_api/verifying_a_user
// Google: developers.google.com/identity/sign-in/ios/backend-auth (JWKS + iss + aud + exp)
// Ашық кілттер (JWKS) 1 сағат кэште сақталады; белгісіз kid келсе — бір рет қайта жүктеледі (кілт ауысқанда).
import { createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";

export type Jwk = { kty?: string; kid?: string; alg?: string; use?: string; n?: string; e?: string; [k: string]: unknown };
export type JwksFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

export const APPLE = { jwks: "https://appleid.apple.com/auth/keys", issuers: ["https://appleid.apple.com"] } as const;
export const GOOGLE = { jwks: "https://www.googleapis.com/oauth2/v3/certs", issuers: ["https://accounts.google.com", "accounts.google.com"] } as const;

/** core.telegram.org/bots/telegram-login (OpenID Connect). Telegram-дағы нөмірлі ID — `id` өрісі (profile рұқсатымен); `sub` — басқа, бөлек сан */
export const TELEGRAM = { jwks: "https://oauth.telegram.org/.well-known/jwks.json", issuers: ["https://oauth.telegram.org"] } as const;

export const defaultFetcher: JwksFetcher = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`jwks ${r.status}`);
  return (await r.json()) as { keys: Jwk[] };
};

export type IdClaims = { iss: string; aud: string | string[]; sub: string; exp: number; iat?: number; nonce?: string; email?: string; email_verified?: boolean | string; is_private_email?: boolean | string; name?: string; given_name?: string; family_name?: string; id?: number | string; preferred_username?: string; picture?: string };
export type VerifyResult = { ok: true; claims: IdClaims } | { ok: false; reason: "malformed" | "alg" | "kid" | "signature" | "issuer" | "audience" | "expired" | "nonce" | "jwks" };

const b64 = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");

export function jwksCache(fetcher: JwksFetcher = defaultFetcher, ttlMs = 3600_000, refetchCooldownMs = 30_000) {
  const cache = new Map<string, { at: number; fetchedAt: number; keys: Jwk[] }>();
  return async function keyFor(url: string, kid: string): Promise<Jwk | null> {
    const hit = cache.get(url);
    const now = Date.now();
    const fresh = hit && now - hit.at < ttlMs;
    if (fresh) {
      const found = hit.keys.find((k) => k.kid === kid);
      if (found) return found;
      // Белгісіз kid жиі келсе, JWKS серверіне қайта-қайта сұрау жібермейміз (DoS қорғанысы)
      if (now - hit.fetchedAt < refetchCooldownMs) return null;
    }
    const keys = (await fetcher(url)).keys ?? [];
    cache.set(url, { at: now, fetchedAt: now, keys });
    return keys.find((k) => k.kid === kid) ?? null;
  };
}
export type KeyFor = ReturnType<typeof jwksCache>;

/** ID токенін тексеру. nonce берілсе не токеннің өзінде nonce болса — екеуі сәйкес болуы керек (өзіне не sha256-сына тең). */
export async function verifyIdToken(token: string, opts: { jwks: string; issuers: readonly string[]; audiences: string[]; nonce?: string; keyFor: KeyFor; now?: number; skewSec?: number }): Promise<VerifyResult> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((p) => !p)) return { ok: false, reason: "malformed" };
  let header: { alg?: string; kid?: string }, claims: IdClaims;
  try { header = JSON.parse(b64(parts[0]).toString("utf8")); claims = JSON.parse(b64(parts[1]).toString("utf8")); } catch { return { ok: false, reason: "malformed" }; }
  if (header.alg !== "RS256") return { ok: false, reason: "alg" };
  if (!header.kid) return { ok: false, reason: "kid" };
  let jwk: Jwk | null;
  try { jwk = await opts.keyFor(opts.jwks, header.kid); } catch { return { ok: false, reason: "jwks" }; }
  if (!jwk || jwk.kty !== "RSA") return { ok: false, reason: "kid" };
  let good = false;
  try { good = cryptoVerify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: "jwk" } as Parameters<typeof createPublicKey>[0]), b64(parts[2])); } catch { good = false; }
  if (!good) return { ok: false, reason: "signature" };
  if (!opts.issuers.includes(claims.iss)) return { ok: false, reason: "issuer" };
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.some((a) => opts.audiences.includes(String(a)))) return { ok: false, reason: "audience" };
  const now = opts.now ?? Math.floor(Date.now() / 1000), skew = opts.skewSec ?? 60;
  if (!(typeof claims.exp === "number" && claims.exp + skew > now)) return { ok: false, reason: "expired" };
  if (typeof claims.iat === "number" && claims.iat - skew > now) return { ok: false, reason: "expired" };
  if (!claims.sub) return { ok: false, reason: "malformed" };
  if (opts.nonce !== undefined || claims.nonce !== undefined) {
    if (!opts.nonce || !claims.nonce || (claims.nonce !== opts.nonce && claims.nonce !== sha256hex(opts.nonce))) return { ok: false, reason: "nonce" };
  }
  return { ok: true, claims };
}

export const truthy = (v: unknown) => v === true || v === "true";
