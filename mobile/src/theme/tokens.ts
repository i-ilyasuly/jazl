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

export const palette = {
  light: {
    bg: '#F4F4F2', surface: '#FFFFFF', ink: '#111111', ink2: '#55555B', ink3: '#6E6E74', line: '#E6E6E2', fill: '#F4F4F2', // ink…line — Duet (бұрын #121211 / #606065 / #636368 / #ECECEA)
    // Duet · Тақырып (жарық) + Бренд A · Мұз. dBg — бет фоны (ақ), dSurface — контейнер (сұр), surface2 — ішкі контейнер, elevated — парақ/қалқыма
    dBg: '#FFFFFF', dSurface: '#F4F4F2', surface2: '#EBEBE7', elevated: '#FFFFFF',
    success: '#0F7A3D', successSoft: '#E3F5EA', warning: '#A04A00', warningSoft: '#FFF1DE', dDanger: '#C1121F', dangerSoft: '#FDE8EA',
    info: '#1D4ED8', infoSoft: '#E6EDFF', accent: '#0A57E6', accentSoft: '#E7EFFF', dOnAccent: '#FFFFFF', accentInk: '#0A3FA8', accentStrong: '#0841B0',
    green: '#22C55E', greenSoft: '#E7F8EE', greenTrack: '#8BDFAA', redTrack: '#F3A1A8', greenInk: '#15803D', greenStrong: '#15803D', onGreen: '#FFFFFF',
    orange: '#F1592A', orangeSoft: '#FFF0E8', orangeInk: '#C2410C',
    violet: '#7C5CF2', violetSoft: '#F0ECFE', violetInk: '#5B3FD6', violetStrong: '#6B46E5',
    blue: '#2457D6', blueSoft: '#E9F0FD',
    yellow: '#F2BE1E', yellowSoft: '#FDF4D6', yellowInk: '#854D0E',
    red: '#D70015', redSoft: '#FDECEC', redStrong: '#D70015',
    // Қосымша (айнымалысыз) түстер
    onAccent: '#FFFFFF', // қара / түсті фондағы мәтін (281 рет)
    black: '#000000', // Apple батырмасы (брендбук)
    segment: '#E9E9E6', // қойындылар (сегмент) жолағы
    track: '#E4E4E0', // прогресс жолағы, бөлгіш
    fillAlt: '#EDEDEA', // екінші деңгейлі фон
    catTile: '#F4F4F2', // басты беттің санат тақтайшасы (Figma 1д · D шешімі: бірыңғай #F4F4F2)
    homeBg: '#FFFFFF', // басты бет фоны (Figma 1д · D шешімі: таза ақ)
    homeContainer: '#F4F4F2', // басты беттің барлық контейнері: іздеу, санат, сақина, карточка (Figma 1д · D шешімі)
    fillWeak: '#F7F7F5', // көлем таңдауы (таңдалмаған)
    danger: '#DC2626', // жою әрекеті (белгіше, батырма)
    dangerText: '#D70015',
    promoBlue: '#2F6BEB', // басты беттегі промо слайд, профильдегі «Тіл» белгішесі
    teal: '#0F766E', // профиль «Қауіпсіздік» белгішесінің фоны
    visa: '#1A1F71', // Visa белгісінің фоны (брендбук; Figma 23 P2)
    amber: '#F59E0B', // профиль «Medeo бонусы» белгішесі (Figma 06)
    tileGrey: '#6B6B70', // профиль «Чектер», «Шарттар» белгішесі (қараңғыда #636368)
    radio: '#D4D4D0', // таңдалмаған радио/белгі жиегі (Figma 09 «Тіл таңдау»)
    telegram: '#0088CC', // Telegram батырмасы (Figma 09/10 ережесі: #2AABEE → #0088CC, 3,9:1)
    googleBorder: '#747775', // Google батырмасының жиегі (Google брендбук; қараңғыда — line)
    telegramBrand: '#2AABEE', // Telegram белгісі мен E4 сақинасы (брендбук)
    chev: '#9A9A9F', // тізімдегі › белгісі
    photoPeach: '#F6EEE4', photoRose: '#FDE9D9', photoSand: '#FFF4D6', // фото жүктелгенше
    hotCard: '#FEF5CA', topCard: '#DEEBFC', // ақылы карточка фоны — Figma 02 «1г · А» (Патша 2026-12-11): «Ыстық» (сары), «ТОП» (көк)
    scrim: 'rgba(0,0,0,0.40)', // төменгі парақ астындағы күңгірт
    glassTint: 'rgba(255,255,255,0.72)', // шыны fallback (blur үстіндегі)
    glassTintThin: 'rgba(255,255,255,0.45)', // нағыз бұлдыр үстіндегі жұқа бояу
    glassFlat: 'rgba(255,255,255,0.94)', // Android жарық: blur-сыз жартылай мөлдір бет
    // Навигация 2-раунд + Яндекс логикасындағы іздеу (Патша, 2026-12-10, Figma 02 «Навигация — 2-раунд»)
    // tabPill — навигация көлеңкесі: Claude-тағыдай бейтарап сұр (6-раунд A, Патша 2026-12-14; бұрын #F0F0EC)
    tabPill: '#F3F3F3', tabOff: '#9A9A9E', searchFill: '#E9E9E5',
    shadow: '#000000',
    // Duet 2 · 15 «Medeo бонусы» әмияны (883:14921): көк градиент (151,7°, 0 → 71,4%), белгі фоны — ақ 18%; түнгіде де дәл осы
    walletFrom: '#0841C3', walletTo: '#308AFF', walletChip: 'rgba(255,255,255,0.18)',
  },
  dark: {
    bg: '#0E0E0F', surface: '#1C1C1E', ink: '#F4F4F5', ink2: '#B8B8BE', ink3: '#8E8E95', line: '#2C2C31', fill: '#2A2A2C', // ink…line — Duet (бұрын #F2F2F2 / #B4B4B8 / #A0A0A5 / #2C2C2E)
    // Duet · Тақырып (түнгі) + Бренд A · Мұз (brandDark, brandSoftDark, onBrandDark)
    dBg: '#0B0B0C', dSurface: '#17171A', surface2: '#222226', elevated: '#1E1E22',
    success: '#3DD68C', successSoft: '#0F2A1B', warning: '#FFB04D', warningSoft: '#33230D', dDanger: '#FF6B6B', dangerSoft: '#3A1416',
    info: '#7AA2FF', infoSoft: '#16203D', accent: '#5B95FF', accentSoft: '#14233F', dOnAccent: '#06142E', accentInk: '#5B95FF', accentStrong: '#5B95FF',
    green: '#30D158', greenSoft: '#15301F', greenTrack: '#217A42', redTrack: '#853232', greenInk: '#30D158', greenStrong: '#30D158', onGreen: '#0E0E0F',
    orange: '#FF7A45', orangeSoft: '#3A2418', orangeInk: '#FF7A45',
    violet: '#9D85FF', violetSoft: '#2A2240', violetInk: '#9D85FF', violetStrong: '#6B46E5',
    blue: '#4C8DFF', blueSoft: '#17253F',
    yellow: '#F5C842', yellowSoft: '#3A321A', yellowInk: '#F5C842',
    red: '#FF5A5A', redSoft: '#3A1C1C', redStrong: '#D70015',
    // Қараңғы қосымша түстер: danger (#EF4444), chev/SMS (#636366), track (#383D3B), scrim — Figma-дан.
    // segment, fillAlt, fillWeak, photo* — Figma қараңғы фреймдерінде айнымалысыз мәні жоқ: токен жүйесінен алынған (line/fill), Патшаға белгіленді.
    onAccent: '#FFFFFF',
    black: '#000000',
    segment: '#2C2C2E',
    track: '#383D3B',
    fillAlt: '#2C2C2E',
    catTile: '#1C1C1E',
    homeBg: '#0E0E0F',
    homeContainer: '#1C1C1E',
    fillWeak: '#222224',
    danger: '#EF4444',
    dangerText: '#FF5A5A',
    promoBlue: '#2F6BEB',
    teal: '#0F766E',
    visa: '#1A1F71',
    amber: '#F59E0B',
    tileGrey: '#636368',
    radio: '#48484A',
    telegram: '#0088CC',
    googleBorder: '#2C2C2E',
    telegramBrand: '#2AABEE',
    chev: '#7C7C80', // контраст аудиті 2026-12-02: беттегі › белгісі ≥ 3:1 (бұрын 2,8)
    photoPeach: '#2A2622', photoRose: '#2E2420', photoSand: '#2E2A1E',
    hotCard: '#3A321A', topCard: '#17253F', // Figma 02/14/18 қараңғы кадрлары (2026-12-12)
    scrim: 'rgba(0,0,0,0.60)',
    glassTint: 'rgba(28,28,30,0.72)',
    glassTintThin: 'rgba(28,28,30,0.45)',
    glassFlat: 'rgba(28,28,30,0.94)',
    tabPill: '#2E2E30', tabOff: '#8A8A8F', searchFill: '#323234',
    shadow: '#000000',
    walletFrom: '#0841C3', walletTo: '#308AFF', walletChip: 'rgba(255,255,255,0.18)',
  },
} as const;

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
export const fontSizes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 30, 32, 34, 36, 40, 44, 48, 56, 64] as const;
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
