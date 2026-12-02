// Биометрия PIN орнына (сервер: /v1/me/pin/bio → құпия; /v1/me/pin/verify { bio } → 10 минуттық PIN токені).
// Құпия тек құрылғыда — SecureStore (Keychain / Keystore). PIN енгізілгеннен кейін (биометрия қосулы болса) құпия алынады;
// келесі жолы pin_required болса — алдымен саусақ/бет, сәтсіз болса PIN парағы. Сервер құпияны қабылдамаса (bio_off) — құпия жойылады.
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { api, ApiError, onSignedOut } from '@/api';
import { prefs } from '@/lib/prefs';
import { pinHeaders, setPinToken } from './api';

const KEY = 'medeo.bio';
const web = Platform.OS === 'web';
let mem: string | null = null; // веб/тест: жадта

async function read(): Promise<string | null> {
  if (web) return mem;
  try { return await SecureStore.getItemAsync(KEY); } catch { return null; }
}
async function write(v: string) {
  if (web) { mem = v; return; }
  try { await SecureStore.setItemAsync(KEY, v, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }); } catch { /* сақталмаса — PIN-мен жалғасады */ }
}
export async function dropBio() {
  mem = null;
  if (!web) { try { await SecureStore.deleteItemAsync(KEY); } catch { /* жоқ */ } }
}

/** Құрылғыда биометрия бар, тіркелген және баптауда өшірілмеген */
export async function bioAvailable(): Promise<boolean> {
  if ((await prefs.get('bio')) === '0') return false;
  try { return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync()); } catch { return false; }
}

/** Жарамды PIN токені болғанда (PIN енгізілген соң) — серверден биометрия құпиясын алып сақтау */
export async function enrollBio(): Promise<void> {
  if (!(await bioAvailable()) || !pinHeaders()['X-Pin-Token']) return;
  try { const r = await api.post<{ bio: string }>('/v1/me/pin/bio', {}, { headers: pinHeaders() }); await write(r.bio); } catch { /* келесі PIN енгізгенде қайталанады */ }
}

/** 'ok' — PIN токені алынды; 'cancel' — клиент бас тартты; 'none' — биометрия жоқ/өшірулі (PIN парағына көшу) */
export async function tryBio(promptMessage: string, cancelLabel: string): Promise<'ok' | 'cancel' | 'none'> {
  const secret = await read();
  if (!secret || !(await bioAvailable())) return 'none';
  const r = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel, disableDeviceFallback: true }).catch(() => ({ success: false as const, error: 'unknown' }));
  if (!r.success) return r.error === 'user_cancel' || r.error === 'app_cancel' || r.error === 'system_cancel' ? 'cancel' : 'none';
  try {
    const v = await api.post<{ pinToken: string }>('/v1/me/pin/verify', { bio: secret });
    setPinToken(v.pinToken);
    return 'ok';
  } catch (e) {
    if (e instanceof ApiError && e.code === 'bio_off') await dropBio();
    return 'none';
  }
}

export const hasBioSecret = async () => Boolean(await read());

// Шыққанда (не сессия жойылғанда) құрылғыдағы құпия да өшеді
onSignedOut(() => { void dropBio(); });
