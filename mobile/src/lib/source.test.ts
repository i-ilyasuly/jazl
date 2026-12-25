// Жарнама көзі (Патша, 2026-12-26): сілтемедегі код сақталып, алғашқы кіруде бір-ақ рет серверге кетеді
const mockStore: Record<string, string> = {};
jest.mock('./prefs', () => ({ prefs: { get: async (k: string) => mockStore[k] ?? null, set: async (k: string, v: string) => { mockStore[k] = v; }, remove: async (k: string) => { delete mockStore[k]; } } }));
const mockReferrer = jest.fn<Promise<string>, []>();
jest.mock('expo-application', () => ({ getInstallReferrerAsync: () => mockReferrer(), nativeApplicationVersion: '1.0.0' }));

import { Platform } from 'react-native';
import { forgetSource, readInstallSource, rememberSource, sourceFromUrl, sourceHeaders } from './source';
import { pathFromUrl } from './start';

beforeEach(() => { for (const k of Object.keys(mockStore)) delete mockStore[k]; mockReferrer.mockReset(); Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true }); });
afterEach(() => { jest.useRealTimers(); });

test('сілтемеден көзді табу', () => {
  expect(sourceFromUrl('https://medeo-api.test/app/ad_tg-chat1')).toBe('ad_tg-chat1');
  expect(sourceFromUrl('medeo://open?start=ad_tg1')).toBe('ad_tg1');
  expect(sourceFromUrl('/app/ad_tg1')).toBe('ad_tg1'); // жүйе сілтемені хостсыз берсе де
  expect(sourceFromUrl('https://medeo-api.test/b/a1b2c3')).toBe('b_a1b2c3');
  expect(sourceFromUrl('medeo://open?start=b_A1B2C3')).toBe('b_A1B2C3');
  for (const u of ['medeo://open?start=home', 'medeo://open?start=pk_0f8c3e8a-1111-4a2b-9c3d-123456789abc', 'https://medeo-api.test/o/latte', 'https://medeo-api.test/gift/ab12cd34ef', 'medeo://open?start=ad_<script>', '']) expect(sourceFromUrl(u)).toBeNull();
  for (const u of ['https://medeo-api.test/app/ad_tg1', '/app/ad_tg1', 'medeo://open?start=ad_tg1']) expect(pathFromUrl(u)).toBe('/'); // жарнама — Басты бетке
  // 47-құжат, №28: жүйе сілтемені хостсыз берсе де, бет табылады
  expect(pathFromUrl('/app/pk_0f8c3e8a-1111-4a2b-9c3d-123456789abc')).toBe('/pack/0f8c3e8a-1111-4a2b-9c3d-123456789abc');
  expect(pathFromUrl('/app/offer_latte?x=1')).toBe('/offer/latte');
});

test('сақталады, жіберіледі, кірген соң ұмытылады', async () => {
  expect(await sourceHeaders()).toBeUndefined();
  void rememberSource('ad_tg1'); // күтпейміз: сілтемемен ашылып, бірден кірген жағдай
  expect(await sourceHeaders()).toEqual({ 'X-Medeo-Source': 'ad_tg1' });
  await forgetSource();
  expect(await sourceHeaders()).toBeUndefined();
});

test('соңғы жарнама саналады; жапсырма жарнаманы ауыстырмайды, керісінше — ауыстырады', async () => {
  await rememberSource('b_A1B2C3'); await rememberSource('ad_tg1'); await rememberSource('b_FFFFFF');
  expect(await sourceHeaders()).toEqual({ 'X-Medeo-Source': 'ad_tg1' });
  await rememberSource('ad_insta2');
  expect(await sourceHeaders()).toEqual({ 'X-Medeo-Source': 'ad_insta2' });
});

test('30 күннен соң ескереді; бүлінген жазба қосымшаны құлатпайды', async () => {
  mockStore.source = JSON.stringify({ s: 'ad_old', at: Date.now() - 31 * 86_400_000 });
  expect(await sourceHeaders()).toBeUndefined();
  mockStore.source = '{қате';
  expect(await sourceHeaders()).toBeUndefined();
});

test('Android: Google Play-дегі код бір рет оқылады, сілтемеден келгенін ауыстырмайды', async () => {
  mockReferrer.mockResolvedValue('ad_blog7');
  await readInstallSource(); await readInstallSource();
  expect(mockReferrer).toHaveBeenCalledTimes(1);
  expect(await sourceHeaders()).toEqual({ 'X-Medeo-Source': 'ad_blog7' });
  delete mockStore.sourceRead; await rememberSource('ad_tg1'); await readInstallSource();
  expect(await sourceHeaders()).toEqual({ 'X-Medeo-Source': 'ad_tg1' });
});

test('Google Play-ден кодсыз орнату, дүкен қатесі, iPhone', async () => {
  mockReferrer.mockResolvedValue('utm_source=google-play&utm_medium=organic'); await readInstallSource();
  expect(await sourceHeaders()).toBeUndefined();
  delete mockStore.sourceRead; mockReferrer.mockRejectedValue(new Error('no play')); await readInstallSource();
  expect(mockStore.sourceRead).toBeUndefined(); // келесі ашылғанда қайталанады
  mockReferrer.mockResolvedValue('%E0%A4%A'); await expect(readInstallSource()).resolves.toBeUndefined();
  delete mockStore.sourceRead; mockReferrer.mockClear(); Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true }); await readInstallSource();
  expect(mockReferrer).not.toHaveBeenCalled();
});
