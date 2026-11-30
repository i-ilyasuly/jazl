// Қауіпсіз «Артқа»: стекте қайтатын бет болмаса (мыс. сілтемемен ашылғанда) — Басты бетке. Құрылғыда «GO_BACK was not handled» болмайды.
import { router } from 'expo-router';

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

