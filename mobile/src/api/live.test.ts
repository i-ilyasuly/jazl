// Нақты бэкендке қарсы тексеру (MEDEO_API_URL берілгенде ғана).
// Іске қосу: MEDEO_API_URL=http://localhost:8787 npx jest src/api/live
import { createApi } from './client';
import { memoryTokenStore } from './tokens';

const BASE = process.env.MEDEO_API_URL;
const d = BASE ? describe : describe.skip;

d('API клиенті ↔ нақты бэкенд', () => {
  const store = memoryTokenStore();
  const api = createApi({ base: BASE ?? '', store, platform: 'android', version: '1.0.0' });

  it('конфиг (кірусіз): телефонмен кіру өшірулі, Telegram қосулы', async () => {
    const c = await api.get<{ auth: { phone: boolean; telegram: boolean } }>('/v1/app/config?platform=android&version=1.0.0', { auth: false });
    expect(c.auth.phone).toBe(false);
    expect(c.auth.telegram).toBe(true);
  });

  it('Telegram бот растауын бастау және pending күйі', async () => {
    const s = await api.post<{ ok: boolean; token: string; url: string; expiresIn: number }>('/v1/auth/telegram/link', {}, { auth: false });
    expect(s.ok).toBe(true);
    expect(s.url).toContain('login_');
    await expect(api.post('/v1/auth/telegram/link/poll', { token: s.token, client: { platform: 'android', device: 'jest', appVersion: '1.0.0' } }, { auth: false }))
      .rejects.toMatchObject({ status: 202, code: 'pending' });
  });
});
