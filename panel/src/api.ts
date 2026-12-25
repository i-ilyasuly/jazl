// Сервермен байланыс: Bearer сессия (телефон коды не Telegram арқылы кіру), 401 болса — бір рет жаңарту, техникалық жұмыс (503).
export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "https://medeo-api-595435045772.europe-west3.run.app";

export interface Tokens { accessToken: string; accessExpiresAt: string; refreshToken: string; refreshExpiresAt: string }
export interface User { id: string; firstName: string; lastName: string | null; username: string | null; photoUrl: string | null; lang?: string; phone?: string | null }

const KEY = "medeo_panel_session";
const UKEY = "medeo_panel_user";
const read = <T,>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } };
const write = (k: string, v: unknown) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* жеке терезе */ } };

let tokens: Tokens | null = read<Tokens>(KEY);
let user: User | null = read<User>(UKEY);
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const onAuth = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const session = () => tokens;
export const me = () => user;
export function signIn(t: Tokens, u: User) { tokens = t; user = u; write(KEY, t); write(UKEY, u); emit(); }
export function signOut() {
  const rt = tokens?.refreshToken;
  tokens = null; user = null; write(KEY, null); write(UKEY, null); emit();
  if (rt) void fetch(API_BASE + "/v1/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: rt }) }).catch(() => {});
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, public body: Record<string, unknown> = {}) { super(code); }
}
/** Жүйелік күй: техникалық жұмыс, желі жоқ, сессия аяқталды — бүкіл бетке көрсетіледі */
type Sys = { kind: "maintenance"; text?: string } | { kind: "offline" } | null;
let sys: Sys = null;
const sysSubs = new Set<() => void>();
export const onSys = (f: () => void) => { sysSubs.add(f); return () => { sysSubs.delete(f); }; };
export const sysState = () => sys;
function setSys(s: Sys) { if (JSON.stringify(s) !== JSON.stringify(sys)) { sys = s; sysSubs.forEach((f) => f()); } }

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!tokens) return false;
  refreshing ??= (async () => {
    try {
      const r = await fetch(API_BASE + "/v1/auth/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: tokens!.refreshToken }) });
      if (r.status === 409) { await new Promise((x) => setTimeout(x, 400)); tokens = read<Tokens>(KEY); return !!tokens; } // басқа таб жаңартып үлгерді
      if (!r.ok) return false;
      const j = (await r.json()) as { session: Tokens };
      tokens = j.session; write(KEY, tokens); return true;
    } catch { return false; } finally { setTimeout(() => { refreshing = null; }, 0); }
  })();
  return refreshing;
}

let onForbiddenFn: (() => void) | null = null;
let lastForbAt = 0;
export const onForbidden = (f: (() => void) | null) => { onForbiddenFn = f; };

export async function api<T>(path: string, init: RequestInit & { raw?: boolean } = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (tokens) headers.set("Authorization", "Bearer " + tokens.accessToken);
  let r: Response;
  try { r = await fetch(API_BASE + path, { ...init, headers }); }
  catch { setSys({ kind: "offline" }); throw new ApiError(0, "network"); }
  if (sys?.kind === "offline") setSys(null);
  if (r.status === 401 && retry && tokens) {
    if (await refresh()) return api<T>(path, init, false);
    signOut(); throw new ApiError(401, "session_expired");
  }
  if (init.raw && r.ok) return r as unknown as T;
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (r.status === 503 && body.error === "maintenance") { setSys({ kind: "maintenance", text: body.text as string | undefined }); throw new ApiError(503, "maintenance", body); }
  if (sys?.kind === "maintenance") setSys(null);
  if (r.status === 403 && path.startsWith("/v1/venue/") && (body.error === "forbidden" || body.error === "not_staff")) {
    const now = Date.now();
    if (now - lastForbAt > 2000) { lastForbAt = now; onForbiddenFn?.(); }
  }
  if (!r.ok || body.ok === false) throw new ApiError(r.status, (body.error as string) ?? "error", body);
  return body as T;
}
export const post = <T,>(path: string, body: object = {}) => api<T>(path, { method: "POST", body: JSON.stringify(body) });
export const put = <T,>(path: string, body: object = {}) => api<T>(path, { method: "PUT", body: JSON.stringify(body) });
export const errCode = (e: unknown) => (e instanceof ApiError ? e.code : "network");

export const client = { platform: "web" as const, device: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 80) : undefined, appVersion: "panel-1" };
