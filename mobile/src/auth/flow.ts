// Кіру біткен соң: кіру тобын (Кіру → телефон → код) толық жауып, кіру басталған экранға ораламыз; next берілсе — сонда өтеміз.
// dismissAll() тек (auth) ішкі стегін тазалайды (Кіру бетіне дейін) — сондықтан соңынан back() топтың өзін жабады.
import { router, type Href } from 'expo-router';

export function afterSignIn(next?: string) {
  if (router.canDismiss()) router.dismissAll();
  // dismissAll күйі келесі кадрда жаңарады — canGoBack-ті сонда сұраймыз (әйтпесе ескі күй бойынша GO_BACK бос кетеді)
  setTimeout(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
    if (next && next.startsWith('/') && !next.startsWith('//')) router.push(next as Href);
  }, 0);
}
