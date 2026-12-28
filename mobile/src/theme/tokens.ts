import colors from './colors';

// Medeo дизайн токендері — Figma «Medeo — мобильді қосымша» (2026-11-30).
// 1) Түстер: «Medeo / Түстер» айнымалылары (Жарық / Қараңғы), 27 токен — Figma атауымен бірдей.
// 2) Қосымша түстер: Figma-да айнымалыға байланбаған, бірақ экрандарда қайталанатын мәндер (санағы: клиент экрандары, жарық/қараңғы).
//    Жаңа түсті осында атымен қосамыз — компонентте hex жазбаймыз.
// 3) Қаріп: Inter (статикалық салмақтар). Жол биіктігі Figma «auto» (Inter) = round(өлшем × 1.21) — Figma мәтін биіктіктерімен тексерілді
//    (13→16, 15→18, 17→21, 20→24, 28→34).
// 4) Қозғалыс: «Анимация және қозғалыс жоспары» 4-бөлім (Патша бекіткен 2026-11-29).
// 5) Duet негізі (Figma «Duet» беті, 00 · Ортақ негіз + 27 · Таңдалған нұсқалар, Патша таңдаған v1): айнымалылар «Duet · Тақырып»
//    (Жарық / Түнгі), «Duet · Бренд» (A · Мұз — әдепкі режим), «Duet · Өлшем». Figma атауы бос болса — дәл сол атпен; ескі токенмен
//    сәйкес келсе — мәні Duet-ке ауысты (ink, ink2, ink3, line); мағынасы басқа болса — «d» белгісімен (dBg, dSurface, dDanger, dOnAccent).

/** Түстердің бәрі colors.js-те — бір жерде. Мұнда тек қайта шығарамыз */
export const palette = colors.theme;
export const { fixed, art, brands, mapNight, logo, glassBadge } = colors;
/** Түстің жартылай мөлдір нұсқасы: alpha(fixed.black, 0.4) → 'rgba(0,0,0,0.4)' */
export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Түске ақ қосу (0 — өзі, 1 — таза ақ): әйнек белгінің жиегі мен ішкі жарығы бір рет, қосымша ашылғанда есептеледі */
export const lighten = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `#${[16, 8, 0].map((b) => { const v = (n >> b) & 255; return Math.round(v + (255 - v) * a).toString(16).padStart(2, '0'); }).join('')}`;
};

/** Ақ карточканың жұмсақ көлеңкесі (Патша бекіткен карточка, 2026-12-26): бет пен карточка реңкі жақын, көлеңке карточканы бөліп тұрады.
 *  Түнде карточка фонынан ашығырақ, көлеңке керек емес. */
export const cardShadow = (scheme: Scheme) => (scheme === 'dark' ? undefined : `0 1px 3px ${alpha(fixed.glassShadow, 0.07)}, 0 6px 18px ${alpha(fixed.glassShadow, 0.07)}`);

export type ColorName = keyof typeof palette.light;
export type Colors = { readonly [K in ColorName]: string };
export type Scheme = 'light' | 'dark';

/** Inter 3.19 статикалық салмақтары (Figma-дағы нұсқа; assets/fonts/): fontFamily атауы = useFonts кілті */
export const fonts = {
  regular: 'Inter-Regular',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
} as const;
export type Weight = keyof typeof fonts;
/** Салмақ ережесі (Патша, 2026-12-04): 20 және одан үлкен мәтін — тақырып не сан, әрқашан Bold (бұрын бір деңгейде SemiBold пен Bold аралас еді);
 *  17 және кіші — берілген салмақ (Regular мәтін, Medium белгі, SemiBold батырма/жол атауы, Bold баға). */
export const weightFor = (size: number, w: Weight): Weight => (size >= 20 && w !== 'regular' ? 'bold' : w);

/** Мәтін шкаласы — 6 өлшем (Патша, 2026-12-02): 12 / 13 / 15 / 17 / 20 / 26; 30+ тек дисплей сандары. Text компоненті басқа өлшемді жақынына тартады (snapSize). */
export const typeScale = [12, 13, 15, 17, 20, 26] as const;
// Дисплей сандары (30+) — 5 өлшем: 30 / 34 / 40 / 48 / 64 (Патша, 2026-12-04: «шрифттерді біркелкі, стандартқа келтір»)
const displayScale = [30, 34, 40, 48, 64] as const;
export function snapSize(n: number): number {
  if (n >= 30) return displayScale.reduce((best, x) => (Math.abs(x - n) < Math.abs(best - n) ? x : best), 30);
  if (n <= 12) return 12;
  if (n === 14) return 13;
  if (n === 16) return 15;
  if (n === 18) return 17;
  if (n >= 19 && n <= 22) return 20;
  if (n >= 23) return 26;
  return n;
}
/** Figma-да қолданылатын өлшемдер (типтер үшін; көрсетілгенде snapSize арқылы шкалаға түседі) */
export const fontSizes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 30, 32, 34, 36, 40, 44, 48, 56, 60, 64] as const;
export type FontSize = (typeof fontSizes)[number];
/** Duet қаріп рөлдері (Figma «Duet/*» мәтін стильдері).
 *  size/lineHeight — нүкте, tracking — % (Figma letterSpacing), weight — Inter салмағы. Мәтін өлшемі қолмен емес, рөлмен беріледі. */
export const roles = {
  display: { size: 40, lineHeight: 44, weight: 'bold', tracking: -2 },
  h1: { size: 30, lineHeight: 36, weight: 'bold', tracking: -1.5 },
  h2: { size: 24, lineHeight: 30, weight: 'semibold', tracking: -1 },
  h3: { size: 20, lineHeight: 26, weight: 'semibold', tracking: -0.5 },
  bodyL: { size: 17, lineHeight: 24, weight: 'medium', tracking: -0.2 },
  body: { size: 15, lineHeight: 22, weight: 'regular', tracking: 0 },
  bodyStrong: { size: 15, lineHeight: 22, weight: 'semibold', tracking: 0 },
  caption: { size: 13, lineHeight: 18, weight: 'medium', tracking: 0 },
  micro: { size: 12, lineHeight: 16, weight: 'semibold', tracking: 0.2 },
  price: { size: 24, lineHeight: 28, weight: 'bold', tracking: -1 },
  button: { size: 16, lineHeight: 20, weight: 'semibold', tracking: -0.2 },
} as const satisfies Record<string, { size: number; lineHeight: number; weight: Weight; tracking: number }>;
export type Role = keyof typeof roles;
/** Duet · Өлшем: радиус (sm 8 — белгі, md 12 — өріс, lg 16 — карточка, xl 24 — парақ, full — батырма) */
export const dRadius = { sm: 8, md: 12, lg: 16, xl: 24, full: 999 } as const;

/** Figma Inter «auto» жол биіктігі */
export const lineHeightFor = (size: number) => Math.round(size * 1.21);
/** Әріп аралығы Figma-дағыдай (Патша, 2026-12-11): мәтін (12–20) −0,6%, тақырып пен дисплей сандары (26+) −2,5% — өлшемге пропорционал */
export const trackingFor = (size: number, rendered = size) => Math.round(rendered * (size >= 26 ? -0.025 : -0.006) * 100) / 100;

/** Бұрыштар — 3 деңгей (Патша, 2026-12-02): кіші элемент 8, блок/батырма 12, парақ/үлкен карточка 16. Шеңбер мен таблетка — өлшемнің жартысы. */
/** Басты беттің ортақ бұрышы (Патша, 2026-12-28): санат ұяшығы, ауыспалы блок және барлық жердегі жазылым карточкасы. Осы сан өзгерсе, бәрі бірге өзгереді. */
export const TILE_R = 18;
export const radius = { xs: 4, sm: 8, md: 12, lg: 12, xl: 12, card: 16, cardLg: 16, sheetRow: 16, chip: 20, panel: 16, sheet: 16, pill: 999 } as const;

/** 4-торы бойынша аралықтар; экран жиегі — 16 (кей беттерде 24) */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: 28, 8: 32, 10: 40, 12: 48 } as const;
export const screen = { width: 393, gutter: 16, gutterWide: 24 } as const;

/** Қозғалыс токендері (ms; серіппе — Reanimated withSpring параметрлері) */
export const motion = {
  press: { scale: 0.97, spring: { stiffness: 500, damping: 30, mass: 1 } },
  enter: { duration: 220, easing: [0.2, 0, 0, 1] as const, translateY: 8 },
  exit: { duration: 160, easing: [0.4, 0, 1, 1] as const },
  stagger: { step: 30, max: 6 },
  screen: { dampingRatio: 1, duration: 350 },
  number: { duration: 600 },
  celebrate: { duration: 1000, bounce: 0.2 },
  skeleton: { period: 1500 },
  reduce: { duration: 150 },
} as const;

/** Көлеңкелер (Figma эффектілері) */
export const shadows = {
  tabBar: { offsetY: 8, blur: 24, opacity: 0.06 },
  fab: { offsetY: 8, blur: 20, opacity: 0.18 },
  card: { offsetY: 2, blur: 8, opacity: 0.04 },
} as const;
