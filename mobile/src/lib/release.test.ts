// H5 · K2 + S2 (2026-12-06): шығарылым баптауы — production жинағында демо режимі жоқ, сақтық көшірме жабық, биометрия аппаратқа байланған.
/* eslint-disable @typescript-eslint/no-require-imports */
const eas = require('../../eas.json');
const app = require('../../app.json');

describe('Шығарылым баптауы', () => {
  it('production: EXPO_PUBLIC_DEMO жоқ не 0', () => {
    const v = eas.build.production.env?.EXPO_PUBLIC_DEMO;
    expect(v === undefined || v === '0').toBe(true);
  });
  it('production: API — HTTPS', () => {
    expect(eas.build.production.env.EXPO_PUBLIC_API_URL).toMatch(/^https:\/\//);
  });
  it('Android сақтық көшірмесі жабық (S2)', () => {
    expect(app.expo.android.allowBackup).toBe(false);
  });
  it('secure-store: Face ID мәтіні және сақтық көшірмеден тыс (B1, S2)', () => {
    const p = app.expo.plugins.find((x: unknown) => Array.isArray(x) && x[0] === 'expo-secure-store');
    expect(p?.[1]).toMatchObject({ configureAndroidBackup: true });
    expect(String(p?.[1]?.faceIDPermission ?? '')).not.toBe('');
  });
});
