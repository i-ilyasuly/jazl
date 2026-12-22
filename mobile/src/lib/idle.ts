// Телефон бос па: саусақ тимей тұр ма. Ауыр жұмысты (жасырын беттерді алдын ала салу) адам айналдырып жатқанда бастамау үшін.
let last = 0;
/** Түбірдегі түрту оқиғаларына ілінеді: түртуді ұстамайды, тек уақытын белгілейді */
export const touchWatch = { onTouchStart: () => { last = Date.now(); }, onTouchMove: () => { last = Date.now(); }, onTouchEnd: () => { last = Date.now(); }, onTouchCancel: () => { last = Date.now(); } };

/** Соңғы түртуден quiet мс өтіп, JS ағыны босағанда fn-ді бір рет шақырады. Қайтарғаны — болдырмау */
export function whenIdle(fn: () => void, delay: number, quiet = 1200): () => void {
  let id: ReturnType<typeof setTimeout>;
  const check = () => { const left = last + quiet - Date.now(); if (left > 0) id = setTimeout(check, left); else fn(); };
  id = setTimeout(check, delay);
  return () => clearTimeout(id);
}
