// Пилот көрсеткіштері (мини-қосымшадағы track.ts порты, Патша 2026-12-01 №19): сервердегі /v1/events-ке аз-аздан жібереміз.
// search — іздеу сұрауы және табылған саны (n): Басқарудағы «Не іздейді / не таппады» есебі осыдан. view — ұсынысты көрді, buy_start — сатып алу парағы.
// Тек кірген клиент (сервер талабы); кірмеген болса — үнсіз тасталады (api жергілікті 401 береді, сессияға әсері жоқ). Жеке дерек жоқ.
import { AppState } from 'react-native';

import { api } from '@/api';

type Ev = { k: 'open' | 'view' | 'buy_start' | 'search' | 'share' | 'gift_start' | 'scan' | 'error'; ref?: string; m?: Record<string, string | number | boolean> };
const queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

function flush() {
  timer = undefined;
  if (!queue.length) return;
  const events = queue.splice(0, 20);
  void api.post('/v1/events', { events }).catch(() => undefined);
  if (queue.length) timer = setTimeout(flush, 1000);
}

/** H5 · V4 (2026-12-06): іздеу мәтініндегі телефон нөмірі (9+ цифр; мекеме атауындағы қысқа сандар — «Кофейня 58353» — қалады, 2026-12-11) мен email серверге жіберілмейді */
export const maskPii = (s: string) => s.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]').replace(/\+?\d[\d\s()-]{3,}\d/g, (x) => (x.replace(/\D/g, '').length >= 9 ? '[phone]' : x));

export function track(k: Ev['k'], ref?: string, m?: Ev['m']) {
  if (__DEV__) return;
  const r = ref && k === 'search' ? maskPii(ref) : ref;
  queue.push({ k, ...(r ? { ref: r.slice(0, 80) } : {}), ...(m ? { m } : {}) });
  if (timer === undefined) timer = setTimeout(flush, 5000);
}

AppState.addEventListener('change', (s) => { if (s !== 'active' && queue.length) { if (timer) clearTimeout(timer); flush(); } });
