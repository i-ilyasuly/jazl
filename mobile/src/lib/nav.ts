// Қауіпсіз «Артқа»: стекте қайтатын бет болмаса (мыс. сілтемемен ашылғанда) — Басты бетке. Құрылғыда «GO_BACK was not handled» болмайды.
import { router } from 'expo-router';

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Басқанда (саусақ тиген сәтте) келесі бетті алдын ала салу — саусақ көтерілгенде бет дайын тұрады (Expo Router prefetch).
 *  Интернеттегі кеңес (Патша, 2026-11-30: «найзағайдай»): навигацияны onPressIn-ге жақындату, ауыр жұмысты басуға дейін бастау. */
export function warm(href: Parameters<typeof router.prefetch>[0]) {
  try { router.prefetch(href); } catch { /* prefetch қолжетімсіз болса — кәдімгі push */ }
}
