import { MID_DAYS, RING_CARD, ringTone, SOON_DAYS } from './api';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));

// Патша, 2026-12-25: басты беттегі сақина қалған уақытына қарай жасыл → сары → қызыл
test('сақина түсі қалған күнге қарай', () => {
  expect([SOON_DAYS, MID_DAYS]).toEqual([3, 7]);
  expect([30, 8].map(ringTone)).toEqual(['ringOk', 'ringOk']);
  expect([7, 4].map(ringTone)).toEqual(['ringMid', 'ringMid']);
  expect([3, 1, 0].map(ringTone)).toEqual(['ringLow', 'ringLow', 'ringLow']);
});

// Патша, 2026-12-26: сары мен жасыл карточка да қызылдағыдай өз түсіне боялады — фоны ашық реңк, күн жазуы сол түстің қоюы
describe('басты беттегі пакет карточкасы сақинасының түсінде', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS файл
  const { theme } = require('../theme/colors') as { theme: Record<'light' | 'dark', Record<string, string>> };
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  it.each(['light', 'dark'] as const)('%s: үш фон үш түрлі, сұр емес, жазуы оқылады, сақинаның ізі көрінеді', (scheme) => {
    const c = theme[scheme], cards = Object.values(RING_CARD);
    expect(new Set([...cards.map((x) => c[x.bg]), c.dSurface]).size).toBe(4);
    for (const x of cards) {
      expect(ratio(c[x.bg], c.dBg)).toBeGreaterThan(1.09); // сұрғылт беттен ақ карточка да осынша (1,09) ерекшеленеді, қалғанын реңкі ажыратады
      expect(ratio(c[x.ink], c[x.bg])).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.ink, c[x.bg])).toBeGreaterThanOrEqual(7);
      expect(ratio(c.off, c[x.bg])).toBeGreaterThan(1.15);
    }
  });
});
