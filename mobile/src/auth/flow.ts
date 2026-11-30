// Кіру біткен соң: кіру тобын (Кіру → телефон → код) толық жауып, кіру басталған экранға ораламыз; next берілсе — сонда өтеміз.
// dismissAll() тек (auth) ішкі стегін тазалайды (Кіру бетіне дейін) — сондықтан соңынан back() топтың өзін жабады.
import { router, type Href } from 'expo-router';

export function afterSignIn(next?: string) {
  if (router.canDismiss()) router.dismissAll();
  if (router.canGoBack()) router.back();
  else router.replace('/');
  if (next && next.startsWith('/') && !next.startsWith('//')) router.push(next as Href);
}
