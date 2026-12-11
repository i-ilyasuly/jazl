// Ұсыныс көлемдері (Figma 04 «Көлем таңдау»): сервердегі sizes. Ұсыныс беті мен сыйлау беті (20 G1) бірдей тізімді көреді.
// demo = true (тек ұсыныс беті, Патша 2026-12-04: «жасанды түрде көрсете бер»): серверде бір ғана көлем болса — 2× және 3× үлгі көлемдер
// қосылады (бірлік бағасы −5% / −10%). Олар demo белгісімен келеді: төлеу сұралмайды (сервер тек өз көлемдерін қабылдайды).

type Raw = { units: number; price: number; regularUnitPrice: number; sizes?: { units: number; price: number }[] | null };
export type OfferSize = { units: number; price: number; old: number; demo?: boolean };
const round10 = (n: number) => Math.round(n / 10) * 10;
export function sizesOf(raw: Raw | undefined, demo = false): OfferSize[] {
  if (!raw) return [];
  const real = raw.sizes && raw.sizes.length > 1;
  const list: OfferSize[] = (real ? raw.sizes! : [{ units: raw.units, price: raw.price }]).map((x) => ({ units: x.units, price: x.price, old: raw.regularUnitPrice * x.units }));
  if (real || !demo) return list;
  const unit = raw.price / raw.units;
  return [...list, ...[[2, 0.95], [3, 0.9]].map(([k, f]) => {
    const units = raw.units * k;
    return { units, price: round10(unit * units * f), old: raw.regularUnitPrice * units, demo: true };
  })];
}
