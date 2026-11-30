// Нақты бэкендке қарсы тексеру (MEDEO_API_URL берілгенде ғана; бэкенд SMS_PROVIDER=test, NODE_ENV≠production — devCode қайтарады).
// Іске қосу: MEDEO_API_URL=http://localhost:8787 npx jest src/api/live
import { createApi } from './client';
import { memoryTokenStore, type Tokens } from './tokens';

const BASE = process.env.MEDEO_API_URL;
const d = BASE ? describe : describe.skip;

d('API клиенті ↔ нақты бэкенд', () => {
  const store = memoryTokenStore();
  const signedOut: string[] = [];
  const api = createApi({ base: BASE ?? '', store, platform: 'ios', version: '0.1.0', onSignedOut: (r) => signedOut.push(r) });
  const phone = `+7701${String(Date.now()).slice(-7)}`;

  it('конфиг (кірусіз): телефонмен кіру қосулы', async () => {
    const c = await api.get<{ auth: { phone: boolean; otpChannels: string[] } }>(`/v1/app/config?platform=ios&version=0.1.0`, { auth: false });
    expect(c.auth.phone).toBe(true);
  });

  it('телефон → 6 таңбалы код → сессия → /v1/me', async () => {
    const s = await api.post<{ devCode: string; channel: string; resendIn: number }>('/v1/auth/phone/start', { phone }, { auth: false });
    expect(s.devCode).toMatch(/^\d{6}$/);
    const v = await api.post<{ session: Tokens; isNew: boolean }>('/v1/auth/phone/verify', { phone, code: s.devCode, client: { platform: 'ios', device: 'jest', appVersion: '0.1.0' } }, { auth: false });
    expect(v.isNew).toBe(true);
    await api.setSession(v.session);
    const me = await api.get<{ user: { id: string } }>('/v1/me');
    expect(me.user.id).toBeTruthy();
  });

  it('қатар 4 refresh — серверге біреуі ғана барады, сессия тірі қалады', async () => {
    const before = (await store.load())!;
    const res = await Promise.all([api.refresh(), api.refresh(), api.refresh(), api.refresh()]);
    expect(new Set(res.map((r) => r?.refreshToken)).size).toBe(1);
    expect(res[0]?.refreshToken).not.toBe(before.refreshToken);
    await expect(api.get('/v1/me')).resolves.toBeTruthy();
    expect(signedOut).toEqual([]);
  });

  it('алдыңғы refresh 30 с ішінде қайта келсе — 409 race, сессия өшпейді (бэкенд: 30 с-тан кейін — reused, сессия жабылады)', async () => {
    const cur = (await store.load())!;
    await api.refresh(); // жаңа жұп; cur.refreshToken — енді «алдыңғы»
    const r = await fetch(`${BASE}/v1/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: cur.refreshToken }) });
    expect(r.status).toBe(409);
    await expect(api.get('/v1/me')).resolves.toBeTruthy();
  });

  it('шығу — сервердегі сессия жабылады, келесі сұрау 401', async () => {
    await api.logout();
    expect(signedOut).toContain('logout');
    await expect(api.get('/v1/me')).rejects.toMatchObject({ status: 401 });
  });

  it('6 таңбалы кодтың қатесі: bad_code + left', async () => {
    const p2 = `+7702${String(Date.now()).slice(-7)}`;
    await api.post('/v1/auth/phone/start', { phone: p2 }, { auth: false });
    await expect(api.post('/v1/auth/phone/verify', { phone: p2, code: '000000', client: { platform: 'ios' } }, { auth: false }))
      .rejects.toMatchObject({ status: 400, code: 'bad_code' });
  });
});
