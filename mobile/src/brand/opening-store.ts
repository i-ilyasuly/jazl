// Ашылу қабатының (brand/Opening.tsx) күйі: қабат түбірде, ал қосымшаның дайын болғанын ішкі Shell біледі — екеуі осы арқылы сөйлеседі.
//   gone  — қабат жоқ (кәдімгі күй; қосымша жадта тұрғанда ашылса — бірден осы)
//   hold  — көрініп тұр, қосымша оның астында жүктелуде
//   app   — қосымша дайын: бет ашыла берсін
//   stage — алғаш ашқан адам: қара сахнаға (welcome) орын беріп кетсін
import { useSyncExternalStore } from 'react';

export type OpeningPhase = 'gone' | 'hold' | 'app' | 'stage';
let phase: OpeningPhase = 'gone';
let dark = true;
const subs = new Set<() => void>();
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const opening = {
  get: () => phase,
  set(p: OpeningPhase) { if (p === phase) return; phase = p; subs.forEach((f) => f()); },
  /** Қосымша дайын. Қабат жоқ болса — ештеңе өзгермейді */
  release(to: 'app' | 'stage') { if (phase === 'hold') opening.set(to); },
  isDark: () => dark,
  setDark(v: boolean) { dark = v; },
};
export const useOpening = () => useSyncExternalStore(sub, opening.get, opening.get);
