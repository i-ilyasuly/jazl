// Medeo API клиенті (нативті қосымша).
// • Әр сұрауда X-App-Platform және X-App-Version — бэкенд ескі нұсқаға 426 update_required қайтарады (backend/src/applinks.ts).
// • Кірген пайдаланушы: «Authorization: Bearer m1…». Access мерзімі бітуге 30 с қалса — алдымен refresh.
// • Refresh бір мезгілде тек біреу (single-flight): бэкенд қатар екі refresh-ке 409 refresh_race береді, ал ескі refresh-ті
//   қайта жіберу — ұрлық белгісі (сессия жабылады). 409 race келсе — қоймадағы жаңа токенді қайта оқимыз.
// • 401 (session) келсе — бір рет refresh жасап, сұрауды қайталаймыз. Refresh сәтсіз (invalid/expired/revoked/reused) — сессия өшеді, onSignedOut.
import type { TokenStore, Tokens } from './tokens';

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: Record<string, unknown> = {}) { super(`${status} ${code}`); }
}
export class NetworkError extends Error { constructor(public cause?: unknown) { super('network'); } }
export class UpdateRequiredError extends ApiError {
  constructor(data: Record<string, unknown>) { super(426, 'update_required', data); }
  get storeUrl() { return (this.data.storeUrl as string | null) ?? null; }
}

export type ApiOptions = {
  base: string;
  store: TokenStore;
  platform: 'ios' | 'android' | 'web';
  version: string;
  fetch?: typeof fetch;
  onSignedOut?: (reason: string) => void;
  onUpdateRequired?: (e: UpdateRequiredError) => void;
  /** сынақ үшін уақыт */
  now?: () => number;
  timeoutMs?: number;
};

type Req = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; auth?: boolean; headers?: Record<string, string>; signal?: AbortSignal };

const SKEW_MS = 30_000;

export function createApi(o: ApiOptions) {
  const f = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  let tokens: Tokens | null | undefined; // undefined — әлі қоймадан оқылмаған
  let refreshing: Promise<Tokens | null> | null = null;

  const load = async () => (tokens === undefined ? (tokens = await o.store.load()) : tokens);

  async function raw(path: string, r: Req, bearer?: string) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20_000);
    r.signal?.addEventListener('abort', () => ctrl.abort());
    try {
      return await f(o.base.replace(/\/$/, '') + path, {
        method: r.method ?? (r.body === undefined ? 'GET' : 'POST'),
        headers: {
          Accept: 'application/json',
          'X-App-Platform': o.platform,
          'X-App-Version': o.version,
          ...(r.body !== undefined ? { 'Content-Type': 'application/json' } : null),
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : null),
          ...r.headers,
        },
        body: r.body === undefined ? undefined : JSON.stringify(r.body),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new NetworkError(e);
    } finally { clearTimeout(timer); }
  }

  async function parse(res: Response) {
    const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.status === 426) { const e = new UpdateRequiredError(j ?? {}); o.onUpdateRequired?.(e); throw e; }
    if (!res.ok || (j && j.ok === false)) throw new ApiError(res.status, String(j?.error ?? `http_${res.status}`), j ?? {});
    return j ?? {};
  }

  async function signOut(reason: string) {
    tokens = null;
    await o.store.clear();
    o.onSignedOut?.(reason);
  }

  /** Бір мезгілде тек бір refresh (single-flight) */
  function refresh(): Promise<Tokens | null> {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const cur = await load();
      if (!cur) return null;
      // Желі қатесі (NetworkError) сессияны өшірмейді — жоғарыға шығады, келесі сұрауда қайта байқалады
      const res = await raw('/v1/auth/refresh', { method: 'POST', body: { refreshToken: cur.refreshToken } });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; session?: Tokens } | null;
      if (res.status === 426) { const e = new UpdateRequiredError((j ?? {}) as Record<string, unknown>); o.onUpdateRequired?.(e); throw e; }
      if (res.ok && j?.session) { tokens = j.session; await o.store.save(j.session); return j.session; }
      if (j?.error === 'refresh_race') {
        // Басқа сұрау (не басқа процесс) жаңартып үлгерді — қоймадағы жаңа жұпты аламыз
        tokens = undefined;
        const fresh = await load();
        return fresh && fresh.refreshToken !== cur.refreshToken ? fresh : null;
      }
      if (res.status >= 500 || res.status === 429 || res.status === 408) throw new ApiError(res.status, j?.error ?? `http_${res.status}`); // сервер/шектеу қатесі — сессияны сақтаймыз
      await signOut(j?.error ?? `http_${res.status}`);
      return null;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  async function validAccess(): Promise<string | null> {
    const t = await load();
    if (!t) return null;
    if (Date.parse(t.accessExpiresAt) - now() > SKEW_MS) return t.accessToken;
    const n = await refresh();
    return n?.accessToken ?? null;
  }

  async function request<T = Record<string, unknown>>(path: string, r: Req = {}): Promise<T> {
    const needAuth = r.auth !== false;
    let bearer = needAuth ? await validAccess() : null;
    if (needAuth && !bearer) throw new ApiError(401, 'unauthorized', { reason: 'no_session' });
    let res = await raw(path, r, bearer ?? undefined);
    if (res.status === 401 && needAuth) {
      const j = (await res.clone().json().catch(() => null)) as { reason?: string } | null;
      if (j?.reason === 'session') {
        const n = await refresh();
        if (!n) throw new ApiError(401, 'unauthorized', { reason: 'session' });
        bearer = n.accessToken;
        res = await raw(path, r, bearer);
      }
    }
    return (await parse(res)) as T;
  }

  return {
    request,
    get: <T = Record<string, unknown>>(path: string, r: Omit<Req, 'method' | 'body'> = {}) => request<T>(path, { ...r, method: 'GET' }),
    post: <T = Record<string, unknown>>(path: string, body?: unknown, r: Omit<Req, 'method' | 'body'> = {}) => request<T>(path, { ...r, method: 'POST', body: body ?? {} }),
    del: <T = Record<string, unknown>>(path: string, body?: unknown, r: Omit<Req, 'method' | 'body'> = {}) => request<T>(path, { ...r, method: 'DELETE', body }),
    /** Кіру сәтті болғанда (phone/verify, google, apple, telegram) — жаңа сессияны сақтау */
    async setSession(t: Tokens) { tokens = t; await o.store.save(t); },
    async hasSession() { return Boolean(await load()); },
    /** Шығу: refresh-ті серверде жабамыз (желі болмаса да жергілікті сессия өшеді) */
    async logout() {
      const t = await load();
      if (t) await raw('/v1/auth/logout', { method: 'POST', body: { refreshToken: t.refreshToken } }).catch(() => null);
      await signOut('logout');
    },
    refresh,
  };
}

export type Api = ReturnType<typeof createApi>;
