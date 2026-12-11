// H5 · K6 (2026-12-06): қосымшадағы қателер Басқарудың «Қосымша қателері» картасына барады (/v1/events, kind=error).
// Сыртқы қызмет (Sentry т.б.) жоқ — дерек біздің серверден шықпайды. Жеке дерек жіберілмейді: тек қате мәтіні, стектің басы,
// нұсқа мен платформа (сервер сілтемелердің параметрлерін де өшіреді). Бір қате бір іске қосуда бір рет қана жіберіледі.
// Қосымшаны құлататын қате бірден жетпеуі мүмкін — ол телефонда сақталып, келесі ашылғанда жіберіледі.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { track } from './track';

const KEY = 'medeo.pendingError';
const seen = new Set<string>();
const ver = Constants.expoConfig?.version ?? '?';

type Payload = { msg: string; stack: string; ver: string; platform: string; fatal: boolean };
const payload = (e: unknown, fatal: boolean): Payload => {
  const err = e instanceof Error ? e : new Error(String(e));
  return { msg: `${err.name}: ${err.message}`.slice(0, 300), stack: String(err.stack ?? '').slice(0, 1200), ver, platform: Platform.OS, fatal };
};

export function reportError(e: unknown, fatal = false) {
  const p = payload(e, fatal);
  if (seen.has(p.msg)) return;
  seen.add(p.msg);
  track('error', fatal ? 'fatal' : undefined, p);
}

/** Бір рет, қосымша ашылғанда: жаһандық тыңдаушы + алдыңғы жолы құлағандағы сақталған қате */
export function installErrorReporting() {
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
  const prev = g.ErrorUtils?.getGlobalHandler();
  g.ErrorUtils?.setGlobalHandler((e, fatal) => {
    if (fatal) void AsyncStorage.setItem(KEY, JSON.stringify(payload(e, true))).catch(() => undefined);
    else reportError(e);
    prev?.(e, fatal);
  });
  void AsyncStorage.getItem(KEY).then((v) => {
    if (!v) return;
    void AsyncStorage.removeItem(KEY);
    try { const p = JSON.parse(v) as Payload; track('error', 'fatal', p); } catch { /* бұзылған */ }
  }).catch(() => undefined);
}
