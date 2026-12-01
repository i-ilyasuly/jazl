// Ұсыныс көлемдері (Figma 04 «Көлем таңдау»): сервердегі sizes; әзірлеу нұсқасында (PREVIEW) бір көлемді ұсынысқа үлгі 2× / 3× көлем.
// Ұсыныс беті мен сыйлау беті (20 G1) бірдей көлем тізімін көруі үшін бір жерде.
import Constants from 'expo-constants';

/** Үлгі көрініс (қалдық, бөліп төлеу, пікірлер): әзірлеуде және сынақ жинағында (eas.json preview → EXPO_PUBLIC_DEMO=1).
 *  Үлгі көлемдер (2× / 3×) — тек әзірлеуде: сервер өзінде жоқ көлемді қабылдамайды. Өндірістік жинақта (production) — тек нақты деректер. */
export const DEMO = __DEV__ || Boolean((Constants.expoConfig?.extra as { demo?: boolean } | undefined)?.demo);
/** Үлгі көлемдер (2× / 3×): әзірлеуде және сынақ APK-да (Патша, 2026-12-01: «дана таңдау ұяшықтары көрінбей тұр»).
 *  Серверде ондай көлем жоқ ұсыныста сатып алу «Бұл көлем әзірге сатылмайды» деп тоқтайды. Өндірісте — тек нақты көлемдер. */
export const PREVIEW = DEMO;
export const round100 = (n: number) => Math.round(n / 100) * 100;

type Raw = { units: number; price: number; regularUnitPrice: number; sizes?: { units: number; price: number }[] | null };
export function sizesOf(raw: Raw | undefined) {
  if (!raw) return [];
  const list = raw.sizes && raw.sizes.length > 1 ? raw.sizes
    : PREVIEW ? [{ units: raw.units, price: raw.price }, { units: raw.units * 2, price: round100(raw.price * 2 * 0.92) }, { units: raw.units * 3, price: round100(raw.price * 3 * 0.87) }]
      : [{ units: raw.units, price: raw.price }];
  return list.map((x) => ({ units: x.units, price: x.price, old: raw.regularUnitPrice * x.units }));
}
