// Бет масштабы (Патша 2026-12-11, «бұл жолы да мобилді нұсқасы үлкейіп кеткен»): Figma 393 енге салынған; Патшаның телефоны 360.
// Карточкалардағы ереже (useCardScale, k = ені / 393 ≤ 1) бүкіл бетке: стильдегі өлшемдер (шегініс, аралық, биіктік, бұрыш…) × k,
// мәтін — TextScale контексі арқылы (ui/Text). Жиек сызығы (borderWidth), мөлдірлік, flex өзгермейді.
import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';

export function usePageScale() {
  const { width } = useWindowDimensions();
  return Math.min(1, width / 393);
}

const KEYS = new Set([
  'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
  'padding', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'paddingHorizontal', 'paddingVertical',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical',
  'gap', 'rowGap', 'columnGap', 'top', 'bottom', 'left', 'right',
  'borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius',
  'fontSize', 'lineHeight',
]);
const half = (n: number) => Math.round(n * 2) / 2;
/** Бір сан × k (0,5-ке дейін дөңгелектеп) */
export const sc = (n: number, k: number) => (k === 1 ? n : half(n * k));

type Styles = Record<string, Record<string, unknown>>;
const cache = new WeakMap<object, Map<number, unknown>>();
/** StyleSheet нысанын k есе масштабтау (әр k үшін бір рет есептеледі) */
export function scaleStyles<T extends Styles>(base: T, k: number): T {
  if (k === 1) return base;
  let m = cache.get(base);
  if (!m) { m = new Map(); cache.set(base, m); }
  const hit = m.get(k);
  if (hit) return hit as T;
  const out: Styles = {};
  for (const [name, st] of Object.entries(base)) {
    const o: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(st)) o[key] = typeof v === 'number' && KEYS.has(key) ? half(v * k) : v;
    out[name] = o;
  }
  const res = StyleSheet.create(out) as T;
  m.set(k, res);
  return res;
}
export function useScaled<T extends Styles>(base: T): T {
  const k = usePageScale();
  return useMemo(() => scaleStyles(base, k), [base, k]);
}
