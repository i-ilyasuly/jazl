// Қосымша мүмкіндіктердің қосқыштары: сервер береді (/v1/app/config → features), Басқарудың «Баптаулар» бетінен қосылады.
// Соңғы мән телефонда сақталады — келесі ашылғанда экран секірмейді. Мән жоқ, ескі (24 сағаттан асқан) не байланыс жоқ болса — өшірулі.
// Экрандар осыны тікелей емес, lib/features.tsx арқылы сұрайды: useFeature('gifts').
import { prefs } from '@/lib/prefs';

export const FEATURES = ['gifts', 'bonus', 'extendPaid', 'extendFree', 'installment'] as const;
export type Feature = (typeof FEATURES)[number];
export type Features = Record<Feature, boolean>;

export const KEEP_MS = 24 * 3_600_000;
const pick = (v: unknown): Features => Object.fromEntries(FEATURES.map((k) => [k, (v as Partial<Features> | null | undefined)?.[k] === true])) as Features;

let value = pick(null);
let known = false; // осы ашылуда анықталды: сервер жауап берді не байланыс жоқ екені белгілі
const subs = new Set<() => void>();
const put = (v: Features, k: boolean) => { value = v; known = k; subs.forEach((f) => f()); };

export const featureStore = {
  get: (k: Feature) => value[k],
  known: () => known,
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  /** Серверден келді */
  set(v: unknown) {
    const next = pick(v);
    put(next, true);
    void prefs.set('features', JSON.stringify({ at: Date.now(), v: next }));
  },
  /** Байланыс жоқ, қате: өшірулі (телефондағы көшірмеге тимейміз) */
  off() { put(pick(null), true); },
  /** Ашылғанда: телефондағы соңғы мән, ескі болмаса */
  async prime() {
    const raw = await prefs.get('features').catch(() => null);
    if (known || !raw) return;
    try {
      const s = JSON.parse(raw) as { at?: number; v?: unknown };
      const age = Date.now() - Number(s.at);
      if (age >= 0 && age < KEEP_MS) put(pick(s.v), false);
    } catch { /* бұзылған жазба — өшірулі */ }
  },
};
