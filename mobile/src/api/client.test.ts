import { ApiError, createApi, NetworkError, UpdateRequiredError } from './client';
import { memoryTokenStore, type Tokens } from './tokens';

const T0 = 1_800_000_000_000;
const tok = (n: number, accessLeftMs: number): Tokens => ({
  accessToken: `acc${n}`, accessExpiresAt: new Date(T0 + accessLeftMs).toISOString(),
  refreshToken: `sid.refresh${n}`, refreshExpiresAt: new Date(T0 + 30 * 86400_000).toISOString(),
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function harness(initial: Tokens | null, handler: (url: string, init: RequestInit, calls: { url: string; init: RequestInit }[]) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const store = memoryTokenStore(initial);
  const signedOut: string[] = [];
  const api = createApi({
    base: 'https://api.test', store, platform: 'ios', version: '0.1.0', now: () => T0,
    onSignedOut: (r) => signedOut.push(r),
    fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return handler(url, init, calls); }) as unknown as typeof fetch,
  });
  return { api, calls, store, signedOut };
}

describe('API клиенті', () => {
  it('нұсқа тақырыптары мен Bearer жіберіледі', async () => {
    const h = harness(tok(1, 3600_000), () => json(200, { ok: true, user: { id: 'u' } }));
    await h.api.get('/v1/me');
    const hd = h.calls[0].init.headers as Record<string, string>;
    expect(hd['X-App-Platform']).toBe('ios');
    expect(hd['X-App-Version']).toBe('0.1.0');
    expect(hd.Authorization).toBe('Bearer acc1');
  });

  it('access бітуге жақын — бір ғана refresh, қатар 3 сұрау оны күтеді (single-flight)', async () => {
    let refreshes = 0;
    const h = harness(tok(1, 10_000), async (url) => {
      if (url.endsWith('/v1/auth/refresh')) { refreshes++; await new Promise((r) => setTimeout(r, 10)); return json(200, { ok: true, session: tok(2, 3600_000) }); }
      return json(200, { ok: true });
    });
    await Promise.all([h.api.get('/v1/a'), h.api.get('/v1/b'), h.api.get('/v1/c')]);
    expect(refreshes).toBe(1);
    const auths = h.calls.filter((c) => !c.url.endsWith('/refresh')).map((c) => (c.init.headers as Record<string, string>).Authorization);
    expect(auths).toEqual(['Bearer acc2', 'Bearer acc2', 'Bearer acc2']);
    expect((await h.store.load())?.refreshToken).toBe('sid.refresh2');
  });

  it('401 session → refresh → сұрау қайталанады', async () => {
    let n = 0;
    const h = harness(tok(1, 3600_000), (url, init) => {
      if (url.endsWith('/v1/auth/refresh')) return json(200, { ok: true, session: tok(2, 3600_000) });
      n++;
      return (init.headers as Record<string, string>).Authorization === 'Bearer acc1' ? json(401, { ok: false, error: 'unauthorized', reason: 'session' }) : json(200, { ok: true, v: n });
    });
    await expect(h.api.get('/v1/me')).resolves.toMatchObject({ v: 2 });
  });

  it('refresh revoked/reused — сессия өшеді, onSignedOut', async () => {
    const h = harness(tok(1, 0), (url) => (url.endsWith('/refresh') ? json(401, { ok: false, error: 'refresh_reused' }) : json(200, { ok: true })));
    await expect(h.api.get('/v1/me')).rejects.toBeInstanceOf(ApiError);
    expect(h.signedOut).toEqual(['refresh_reused']);
    expect(await h.store.load()).toBeNull();
  });

  it('refresh 409 race — қоймадағы жаңа токен алынады, сессия өшпейді', async () => {
    const h = harness(tok(1, 0), async (url) => {
      if (url.endsWith('/refresh')) { await h.store.save(tok(3, 3600_000)); return json(409, { ok: false, error: 'refresh_race' }); }
      return json(200, { ok: true });
    });
    await h.api.get('/v1/me');
    expect((h.calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer acc3');
    expect(h.signedOut).toEqual([]);
  });

  it('refresh кезінде желі жоқ — сессия сақталады', async () => {
    const h = harness(tok(1, 0), () => { throw new TypeError('Network request failed'); });
    await expect(h.api.get('/v1/me')).rejects.toBeInstanceOf(NetworkError);
    expect(await h.store.load()).not.toBeNull();
    expect(h.signedOut).toEqual([]);
  });

  it('refresh 429 және 408 — сессия сақталады (onSignedOut шақырылмайды)', async () => {
    for (const status of [429, 408]) {
      const h = harness(tok(1, 0), () => json(status, { ok: false, error: 'too_many_requests' }));
      await expect(h.api.get('/v1/me')).rejects.toMatchObject({ status });
      expect(await h.store.load()).not.toBeNull();
      expect(h.signedOut).toEqual([]);
    }
  });

  it('426 — UpdateRequiredError (дүкен сілтемесімен)', async () => {
    const seen: string[] = [];
    const h = harness(null, () => json(426, { ok: false, error: 'update_required', minVersion: '1.2.0', storeUrl: 'https://apps.apple.com/x' }));
    const api = h.api;
    const p = api.get('/v1/catalog', { auth: false });
    await expect(p).rejects.toBeInstanceOf(UpdateRequiredError);
    await p.catch((e: UpdateRequiredError) => seen.push(e.storeUrl ?? ''));
    expect(seen).toEqual(['https://apps.apple.com/x']);
  });

  it('кірусіз сұрау — Bearer жоқ; сессиясыз кіруді қажет ететін сұрау — 401 no_session (желіге шықпайды)', async () => {
    const h = harness(null, () => json(200, { ok: true }));
    await h.api.get('/v1/catalog', { auth: false });
    expect((h.calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
    await expect(h.api.get('/v1/me')).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
    expect(h.calls).toHaveLength(1);
  });

  it('ok:false жауап — ApiError кодымен', async () => {
    const h = harness(tok(1, 3600_000), () => json(401, { ok: false, error: 'bad_token' }));
    await expect(h.api.post('/v1/auth/google', { idToken: 'bad' }, { auth: false })).rejects.toMatchObject({ status: 401, code: 'bad_token' });
  });
});
