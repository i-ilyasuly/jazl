// Ұсыныс көлемдері (Figma 04 «Көлем таңдау»): тек сервердегі sizes (үлгі 2×/3× алынды — демо каталогта нақты көлемдер бар, backend/seed/catalog.json).
// Ұсыныс беті мен сыйлау беті (20 G1) бірдей көлем тізімін көруі үшін бір жерде.

type Raw = { units: number; price: number; regularUnitPrice: number; sizes?: { units: number; price: number }[] | null };
export function sizesOf(raw: Raw | undefined) {
  if (!raw) return [];
  const list = raw.sizes && raw.sizes.length > 1 ? raw.sizes : [{ units: raw.units, price: raw.price }];
  return list.map((x) => ({ units: x.units, price: x.price, old: raw.regularUnitPrice * x.units }));
}
