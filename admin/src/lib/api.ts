// Басқару сайтының сервермен байланысы. Кіру: Telegram бот арқылы растау + PIN → «<userId>.<exp>.<sig>» токені (4 сағат).
// Токен тек осы терезенің сеансында (sessionStorage): терезе жабылса, қайта кіру керек. Әр сұрауда: Authorization: adm … және X-Admin-Token.
export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "https://medeo-api-595435045772.europe-west3.run.app";

const KEY = "medeo_admin_token";
const NKEY = "medeo_admin_name";
const ss = { get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* жеке терезе */ } } };

let token = ss.get(KEY) ?? "";
let name = ss.get(NKEY) ?? "";
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const onAuth = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** Токеннің мерзімі (unix секунд), өтіп кетсе — 0 */
export const expOf = (t = token) => { const e = Number(t.split(".")[1]); return e > Date.now() / 1000 ? e : 0; };
export const session = () => (token && expOf() ? token : "");
export const adminName = () => name;
export function signIn(t: string, n?: string) { token = t; ss.set(KEY, t); if (n) { name = n; ss.set(NKEY, n); } emit(); }
export function signOut() { token = ""; ss.set(KEY, null); emit(); }

export class ApiError extends Error {
  constructor(public status: number, public code: string, public body: Record<string, unknown> = {}) { super(code); }
}
type Sys = { kind: "offline" } | null;
let sys: Sys = null;
const sysSubs = new Set<() => void>();
export const onSys = (f: () => void) => { sysSubs.add(f); return () => { sysSubs.delete(f); }; };
export const sysState = () => sys;
const setSys = (s: Sys) => { if (s?.kind !== sys?.kind) { sys = s; sysSubs.forEach((f) => f()); } };

async function raw(path: string, init: RequestInit = {}, auth = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && typeof init.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (auth && token) { const [, e, s] = token.split("."); headers.set("Authorization", "adm " + token); headers.set("X-Admin-Token", `${e}.${s}`); }
  try { const r = await fetch(API_BASE + path, { ...init, headers }); setSys(null); return r; }
  catch { setSys({ kind: "offline" }); throw new ApiError(0, "network"); }
}

/** /v1/admin/* сұрауы. Сеанс бітсе (401 admin_session) — кіру бетіне қайтады. */
export async function A<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await raw("/v1/admin" + path, init);
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (r.status === 401) { signOut(); throw new ApiError(401, "admin_session", body); }
  if (!r.ok || body.ok === false) throw new ApiError(r.status, (body.error as string) ?? "error", body);
  return body as T;
}
export const post = <T = { ok: true },>(path: string, body: object = {}) => A<T>(path, { method: "POST", body: JSON.stringify(body) });
export const put = <T = { ok: true },>(path: string, body: object = {}) => A<T>(path, { method: "PUT", body: JSON.stringify(body) });
export const errCode = (e: unknown) => (e instanceof ApiError ? e.code : "network");
export const errBody = (e: unknown) => (e instanceof ApiError ? e.body : {}) as { left?: number | null; until?: string | null; failed?: string[] };

/** Файл жүктеу (CSV экспорт): токенмен сұрап, браузерде сақтатады */
export async function download(path: string, file: string) {
  const r = await raw("/v1/admin" + path);
  if (r.status === 401) { signOut(); throw new ApiError(401, "admin_session"); }
  if (!r.ok) throw new ApiError(r.status, "error");
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a"); a.href = url; a.download = file; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ── Кіру ──
export interface LinkStart { token: string; url: string; app: string; expiresIn: number }
export async function linkStart(): Promise<LinkStart> {
  const r = await raw("/v1/auth/telegram/link", { method: "POST", body: "{}" }, false);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new ApiError(r.status, j.error ?? "error", j);
  return j;
}
export type LinkState = { status: "pending" } | { status: "expired" } | { status: "ready"; hasPin: boolean; pinLen: number; name: string; lockedUntil: string | null } | { status: "in"; token: string; name: string; upgrade: boolean };
/** Бот растады ма? pin берілсе — кіреді (не PIN орнатады) */
export async function linkCheck(t: string, pin?: string, setup?: boolean): Promise<LinkState> {
  const r = await raw("/admin-web/link", { method: "POST", body: JSON.stringify({ token: t, ...(pin ? { pin } : {}), ...(setup ? { setup } : {}) }) }, false);
  const j = await r.json().catch(() => ({}));
  if (r.status === 202) return { status: "pending" };
  if (r.status === 410) return { status: "expired" };
  if (!r.ok || !j.ok) throw new ApiError(r.status, j.error ?? "error", j);
  if (j.token) return { status: "in", token: j.token, name: j.name ?? "", upgrade: !!j.upgrade };
  return { status: "ready", hasPin: !!j.hasPin, pinLen: j.pinLen ?? 6, name: j.name ?? "", lockedUntil: j.lockedUntil ?? null };
}
