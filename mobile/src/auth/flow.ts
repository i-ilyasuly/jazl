// Кіру біткен соң: кіру тобын (Кіру → телефон → код) толық жауып, кіру басталған экранға ораламыз; next берілсе — сонда өтеміз.
// dismissAll() тек (auth) ішкі стегін тазалайды (Кіру бетіне дейін) — сондықтан соңынан back() топтың өзін жабады.
import { router, type Href } from 'expo-router';

export function afterSignIn(next?: string) {
  if (router.canDismiss()) router.dismissAll();
  const validNext = next && next.startsWith('/') && !next.startsWith('//') ? (next as Href) : null;
  // dismissAll күйі келесі кадрда жаңарады — бағытты сол сәтте ауыстырып, экранды қайталамау үшін replace қолданамыз (#29)
  setTimeout(() => {
    if (validNext) router.replace(validNext);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }, 0);
}
