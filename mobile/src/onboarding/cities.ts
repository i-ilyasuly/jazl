// Қалалар (кілт — мекемелердің city мәні бэкендте, мыс. «karaganda»). Әзірге тек Қарағанды ашық.
// Координата — қала орталығы; «Орнымды анықтау» ең жақын қаланы табу үшін ғана (телефонда есептеледі, серверге жіберілмейді).
import type { LatLng } from '@/catalog/model';

export const CITIES = [
  { key: 'karaganda', label: 'Қарағанды', open: true, at: { lat: 49.8047, lng: 73.1094 } },
  { key: 'astana', label: 'Астана', open: false, at: { lat: 51.1694, lng: 71.4491 } },
  { key: 'almaty', label: 'Алматы', open: false, at: { lat: 43.2389, lng: 76.8897 } },
] as const;

export type City = (typeof CITIES)[number];

/** Ең жақын қала (сфералық қашықтық, км — салыстыру үшін ғана) */
export function nearestCity(p: LatLng): City {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dist = (a: LatLng) => {
    const dLat = rad(a.lat - p.lat), dLng = rad(a.lng - p.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(p.lat)) * Math.cos(rad(a.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  };
  return CITIES.reduce<City>((best, x) => (dist(x.at) < dist(best.at) ? x : best), CITIES[0]);
}
