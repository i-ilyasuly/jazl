// Іздеу кеңесі (Патша, 2026-12-30): Басты беттегі іздеу жолағында сөздер 3,2 секунд сайын жұмсақ ауысып отырады;
// іздеу беті ашылғанда дәл сол сәтте көрініп тұрған кеңесті алады (сөз секірмейді).
// Қимылды азайту (Reduce Motion) қосулы болса не бет көрінбей тұрса — ауыспайды.
import { useEffect, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

export const SEARCH_HINTS = [
  'Донер, кофе, шаштараз…',
  'Тауық донері, лаваш…',
  'Американо, латте…',
  'Шаштараз, барбершоп…',
] as const;

export const SEARCH_HINT_MS = 3200;

let currentIdx = 0;

/** Қазіргі іздеу кеңесі (қазақша кілт — t() арқылы аударылады). */
export const searchHint = (): string => SEARCH_HINTS[currentIdx] ?? SEARCH_HINTS[0];

/** Тесттер арасында бастапқы индекске қайтару */
export const resetSearchHint = () => { currentIdx = 0; };

/** Басты беттегі іздеу жолағында сөздерді ретімен ауыстырады */
export function useRotatingSearchHint(active = true): { hint: string; index: number; moved: boolean } {
  const reduce = useReducedMotion();
  const [{ index, moved }, setState] = useState({ index: currentIdx, moved: false });

  useEffect(() => {
    if (!active || reduce) return;
    const id = setInterval(() => {
      setState((prev) => {
        const next = (prev.index + 1) % SEARCH_HINTS.length;
        currentIdx = next;
        return { index: next, moved: true };
      });
    }, SEARCH_HINT_MS);
    return () => clearInterval(id);
  }, [active, reduce]);

  return { hint: SEARCH_HINTS[index] ?? SEARCH_HINTS[0], index, moved };
}
