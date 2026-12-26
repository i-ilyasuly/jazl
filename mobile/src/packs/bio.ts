// Биометрия PIN орнына (сервер: /v1/me/pin/bio → құпия; /v1/me/pin/verify { bio } → 3 минуттық PIN токені).
// Құпия тек құрылғыда — SecureStore (Keychain / Keystore). PIN енгізілгеннен кейін (биометрия қосулы болса) құпия алынады;
// келесі жолы pin_required болса — алдымен саусақ/бет, сәтсіз болса PIN парағы. Сервер құпияны қабылдамаса (bio_off) — құпия жойылады.
// H5 · B1 (2026-12-06): құпия `requireAuthentication` арқылы Keychain/Keystore-да биометрияға АППАРАТТЫҚ байланған — оны оқудың
// жалғыз жолы — жүйелік саусақ/бет терезесі (root/Frida-мен JS тексерісін айналып өту мүмкін емес). Жаңа саусақ қосылса — кілт жарамсыз, PIN сұралады.
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { api, ApiError, onSignedOut } from '@/api';
import { prefs } from '@/lib/prefs';
import { pinHeaders, setPinToken } from './api';

const KEY = 'medeo.bio2'; // B1: аппаратқа байланған нұсқа
const OLD_KEY = 'medeo.bio'; // байланбаған ескі нұсқа — бірінші іске қосуда өшіріледі, клиент келесі PIN енгізгенде қайта тіркеледі
const web = Platform.OS === 'web';
let mem: string | null = null; // веб/тест: жадта

if (!web) void SecureStore.deleteItemAsync(OLD_KEY).catch(() => undefined);
const OPTS = (authenticationPrompt?: string): SecureStore.SecureStoreOptions => ({ keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY, requireAuthentication: true, authenticationPrompt });
const cancelled = (e: unknown) => /cancel/i.test(String((e as Error)?.message ?? e));

function newBioSecret(): string {
  if (typeof Crypto.getRandomBytes === 'function') {
    return Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Crypto.randomUUID()}${Crypto.randomUUID()}`.replace(/-/g, '');
}

/** Оқу жүйелік биометрия терезесін ашады. 'cancel' — клиент жапты; null — құпия жоқ не кілт жарамсыз болған */
async function read(prompt: string): Promise<string | null | 'cancel'> {
  if (web) return mem;
  try { return await SecureStore.getItemAsync(KEY, OPTS(prompt)); } catch (e) { return cancelled(e) ? 'cancel' : null; }
}
async function writeSecret(v: string): Promise<boolean> {
  if (web) { mem = v; return true; }
  try { await SecureStore.setItemAsync(KEY, v, OPTS()); return true; } catch { return false; }
}
async function clearSecret(): Promise<void> {
  mem = null;
  if (!web) { try { await SecureStore.deleteItemAsync(KEY, OPTS()); } catch { /* жоқ */ } }
}
export async function dropBio() {
  await prefs.remove('bioSet');
  await clearSecret();
}

/** Құрылғыда биометрия бар, тіркелген және баптауда өшірілмеген */
export async function bioAvailable(): Promise<boolean> {
  if ((await prefs.get('bio')) === '0') return false;
  try { return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync()); } catch { return false; }
}

/** Жарамды PIN токені болғанда — алдымен SecureStore-ға сақтап, сәтті болса ғана серверге тіркейміз (#24) */
export async function enrollBio(): Promise<boolean> {
  if (!(await bioAvailable()) || !pinHeaders()['X-Pin-Token']) return false;
  const secret = newBioSecret();
  if (!(await writeSecret(secret))) return false;
  try {
    await api.post<{ bio: string }>('/v1/me/pin/bio', { bio: secret }, { headers: pinHeaders() });
    await prefs.set('bioSet', '1');
    return true;
  } catch {
    await clearSecret();
    return false;
  }
}

let lastLockUntil: string | undefined;
export const takeBioLockUntil = () => { const v = lastLockUntil; lastLockUntil = undefined; return v; };

/** 'ok' — PIN токені алынды; 'cancel' — клиент бас тартты; 'locked' — PIN уақытша бұғатталды (биометрия өшірілмейді); 'none' — биометрия жоқ/өшірулі */
export async function tryBio(promptMessage: string, cancelLabel: string): Promise<'ok' | 'cancel' | 'locked' | 'none'> {
  void cancelLabel; // жүйелік терезенің өз «Бас тарту» батырмасы бар
  lastLockUntil = undefined;
  if (!(await hasBioSecret()) || !(await bioAvailable())) return 'none';
  const secret = await read(promptMessage); // мұнда ОЖ саусақ/бетті сұрайды
  if (secret === 'cancel') return 'cancel';
  if (!secret) { await dropBio(); return 'none'; } // жаңа саусақ қосылған не кілт жойылған → PIN, кейін қайта тіркеледі
  try {
    const v = await api.post<{ pinToken: string }>('/v1/me/pin/verify', { bio: secret });
    setPinToken(v.pinToken);
    return 'ok';
  } catch (e) {
    if (e instanceof ApiError && e.code === 'locked') {
      lastLockUntil = typeof e.data?.until === 'string' ? e.data.until : undefined;
      return 'locked';
    }
    if (e instanceof ApiError && e.code === 'bio_off') await dropBio();
    return 'none';
  }
}

/** Құпия тіркелген бе (оқымай — биометрия терезесін ашпай) */
export const hasBioSecret = async () => (await prefs.get('bioSet')) === '1';

// Шыққанда (не сессия жойылғанда) құрылғыдағы құпия да өшеді
onSignedOut(() => { void dropBio(); });
