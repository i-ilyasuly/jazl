// Medeo-ның БАРЛЫҚ түсі — осы бір файлда (Патша, 2026-12-22). Түсті тек осы жерде өзгертеміз:
// экрандар (src/theme/tokens.ts арқылы), ашылу экраны мен Android белгішесінің фоны (app.config.js),
// белгіше суреттері (npm run brand:assets) — бәрі осыдан оқиды. Басқа жерге hex/rgba жазуға болмайды (colors.test.ts тексереді).
// CommonJS: app.config.js мен скрипттер де оқи алуы үшін.

// ── 1. Бренд: қосымшаның негізгі түсін ауыстыру үшін осы екі блокты өзгертеміз ──
/** Негізгі түс — қара мен ақ (Патша бекіткен 4-нұсқа «Біріккен», 2026-12-25; бұрын көк К3): батырма, таңдалған күй, сілтеме, шкала, әмиян.
 *  Күндіз — қара батырма, түнде керісінше ақ. night* — түнгі режим. Figma: «11 Түстер» беті, «Duet · Бренд» → «4 · Біріккен» */
const BRAND = {
  main: '#111111', soft: '#ECEEF4', ink: '#111111', on: '#FFFFFF',
  night: '#F4F4F5', nightSoft: '#303036', nightOn: '#0B0B0C',
  walletFrom: '#111111', walletTo: '#3A3A40',
};
/** Көк — негізгі түс емес (Патша, 2026-12-25): тек «ТОП» белгісі (ақылы орын) мен картадағы «мен» нүктесі, суреттер */
const BLUE = { main: '#1D4ED8', soft: '#E6EDFF', on: '#FFFFFF', night: '#7AA2FF', nightSoft: '#16203D', nightOn: '#06142E' };
/** Пакеттің қалған мерзімі: басты беттегі сақина, «Пакеттерім» мен пакет бетіндегі шкала (Патша, 2026-12-25): қалған уақытына қарай жасыл → сары → қызыл. Шектері — packs/api.ts (MID_DAYS, SOON_DAYS) */
const RING = { ok: '#1A9E4B', mid: '#E6A700', low: '#E0281F', nightOk: '#3DD68C', nightMid: '#F5C842', nightLow: '#FF5A5A',
  // Басты беттегі пакет карточкасының фоны — сақинаның ашық реңкі (түнгі қызылы — RED.nightSoft). Үшеуі сұрғылт бетте бірдей байқалады (≈1,1; түнде ≈1,2)
  okSoft: '#D6F1E0', midSoft: '#FBE9B5', lowSoft: '#FEE6E6', nightOkSoft: '#0F2A1B', nightMidSoft: '#2C2510' };
/** Жалғыз қызыл (Патша таңдаған Қ3): жою, қате, «Соңғы N». Суреттердегі ашық қызыл (art.red) бөлек. heart — таңдаулы жүрегі (Патша бекіткен карточка, 2026-12-26) */
const RED = { main: '#D70015', heart: '#E11D48', soft: '#FDECEC', night: '#FF5A5A', nightSoft: '#3A1C1C' };
/** Екінші түс (сары): белгінің өзегі, ★; ink — «0·0·6» белгісінің жазуы (фоны — glassBadge.inst) */
const YELLOW = { main: '#F2BE1E', soft: '#FDF4D6', ink: '#854D0E', night: '#F5C842', nightSoft: '#3A321A' };

// ── 2. Негізгі бейтарап түстер ──
const WHITE = '#FFFFFF';
const STAR = '#F2BE1E'; // бет пен карточканың үстіндегі ★ (рейтинг, пікір, баға қою): бәрі сары (Патша, 2026-12-28)
const GLASS_STAR = '#FFD24A'; // фотодағы мөлдір әйнек белгінің ★ мен сағаты: екі режимде бірдей (Патша, 2026-12-27)
const BLACK = '#000000';
// Жарық режимнің үш қабаты (Патша, 2026-12-26: «ақ фондағы сұр элементтерді енді керісінше жаса»; бұрын бет ақ, карточка #EEEEEE еді):
//   бет — сұрғылт (PAGE) → ұяшық, карточка, іздеу жолы — ақ (CELL) → ақтың ішіндегі бөлік қайта сұрғылт (INNER)
const PAGE = '#F4F5F9';
const CELL = '#FFFFFF';
const INNER = BRAND.soft;
const LINE = '#D9DBE1'; // бөлгіш: сұрғылт бетте де, ақ карточкада да көрінеді (біздің таңдау)
const EDGE = '#E4E7EE'; // ақ чип пен батырманың жіңішке жиегі: ақ пен бет реңкі жақын, жиек пішінін ұстап тұрады
const OFF = '#CDD0D7'; // толмаған шкала, сақина ізі, өшірулі ауыстырғыш (біздің таңдау)
// Түнгі беттің қабаттары (4-нұсқа, 2026-12-25): бет → парақ/төменгі жолақ → карточка → қалқыма
const NIGHT = { page: '#141416', sheet: '#1A1A1D', card: '#202023', float: '#26262A', inset: '#2A2A2E', line: '#323238', tile: '#303036' };

// ── 3. Жарық / түнгі тақырып. Кілт атаулары Figma айнымалыларымен бірдей ──
const theme = {
  light: {
    bg: PAGE, surface: CELL, ink: '#111111', ink2: '#55555B', ink3: '#6A6A70', line: LINE, fill: CELL, // ink…line — Duet (бұрын #121211 / #606065 / #636368 / #ECECEA)
    // Duet · Тақырып (жарық): dBg — бет, dSurface — карточка, sheet — парақ пен төменгі жолақ (бет түсі). Қай түсті алу астында не тұрғанына байланысты:
    //   беттің не парақтың үстінде → dSurface (карточка), cell (чип, дөңгелек батырма, іздеу), fill / well (белгіше, аватар, қойынды жолағы): ақ;
    //   ақ карточканың ішінде → surface2, accentSoft, inset (белгіше асты, ішкі батырма, жолақ): сұрғылт;
    //   таңдалған нұсқа → picked: ақ + қара жиек (не толық қара — accent / ink);
    //   фото, карта, мазмұн үстінде қалқып тұрса → elevated (дөңгелек батырма, мәзір капсуласы), panel (мәзір, шыны орнына): ақ;
    //   түсті жолақтың (ескерту) үстінде, картаның жолы → paper: ақ
    dBg: PAGE, dSurface: CELL, sheet: PAGE, surface2: INNER, elevated: WHITE, panel: WHITE, well: CELL, thumb: INNER, // thumb — қойынды ауыстырғыштың таңдалған бөлігі
    cell: CELL, cellLine: EDGE, inset: INNER, picked: WHITE, paper: WHITE,
    rail: LINE, // қадамдарды қосатын сызық, қазір толып жатқан шкаланың ізі
    off: OFF,
    flowerOff: '#6A6A70', // «Гүл» белгісінің дөңгелегі: растаудың уақыты біткенде (ink3)
    success: '#0F7A3D', successSoft: '#E3F5EA', warning: '#A04A00', warningSoft: '#FFF1DE', dDanger: RED.main, dangerSoft: RED.soft,
    accent: BRAND.main, accentSoft: BRAND.soft, dOnAccent: BRAND.on, accentInk: BRAND.ink, 
    successOnAccent: '#3DD68C', // таңдалған (қара) өлшемдегі «−31%»
    promoTop: BLUE.main, promoTopSoft: BLUE.soft, onPromoTop: BLUE.on, // «ТОП» — ақылы орын: белгісі ашық көк фонда қою көк жазу (promoTopSoft + promoTop, Патша, 2026-12-26)
    ringOk: RING.ok, ringMid: RING.mid, ringLow: RING.low, ringOkSoft: RING.okSoft, ringMidSoft: RING.midSoft, ringLowSoft: RING.lowSoft,
    banner: CELL, // басты беттегі ауыспалы блок («Қалай жұмыс істейді?»): бейтарап фон, жазуы ink
    bannerRail: OFF, // «Қалай жұмыс істейді?» блогындағы қосушы сызық пен сақинаның бос бөлігі: banner үстінде екі режимде де көрінеді
    // «Болат» слайды (Патша, 2026-12-27): жарық режимде ақ, түнгі режимде қара; жиегі тек түнде көрінеді
    steel: CELL, steelEdge: CELL, steelSub: '#55555B',
    photoTile: '#FFF1DE', // тағам мен кофе фотосының асты
    green: '#22C55E', greenSoft: '#E7F8EE', greenTrack: '#8BDFAA', redTrack: '#F3A1A8', greenInk: '#15803D', greenStrong: '#15803D', onGreen: WHITE,
    orange: '#F1592A', orangeSoft: '#FFF0E8', orangeInk: '#C2410C', hotInk: '#B33C0B', // hotInk — «Ыстық» әйнек белгісінің жазуы: градиентте анық оқылуы үшін сәл қоюлау
    violet: '#7C5CF2', violetSoft: '#F0ECFE', violetInk: '#5B3FD6', violetStrong: '#6B46E5',
    yellow: YELLOW.main, yellowSoft: YELLOW.soft, yellowInk: YELLOW.ink, star: STAR, glassStar: GLASS_STAR,
    red: RED.main, redSoft: RED.soft, heart: RED.heart,
    // Қосымша (айнымалысыз) түстер
    onAccent: WHITE, // қара / түсті фондағы мәтін (281 рет)
    black: BLACK, // Apple батырмасы (брендбук)
    segment: CELL, // қойындылар (сегмент) жолағы
    track: OFF, // прогресс жолағы, бөлгіш
    fillAlt: '#E6E9F0', // жүктелу қаңқасы: ақ карточка орнында тұрады, бетте де, карточкада да көрінеді
    fillWeak: '#F7F7F5', // көлем таңдауы (таңдалмаған)
    danger: RED.main, // жою әрекеті (белгіше, батырма)
    dangerText: RED.main,
    // басты беттегі промо слайд, профильдегі «Тіл» белгішесі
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
    hotCard: '#FEF5CA', // ақылы карточка фоны — Figma 02 «1г · А» (Патша 2026-12-11): «Ыстық» (сары), «ТОП» (көк)
    scrim: 'rgba(0,0,0,0.40)', // төменгі парақ астындағы күңгірт
    glassTint: 'rgba(255,255,255,0.72)', // шыны fallback (blur үстіндегі)
    glassTintThin: 'rgba(255,255,255,0.45)', // нағыз бұлдыр үстіндегі жұқа бояу
    glassFlat: 'rgba(255,255,255,0.94)', // Android жарық: blur-сыз жартылай мөлдір бет
    // Навигация 2-раунд + Яндекс логикасындағы іздеу (Патша, 2026-12-10, Figma 02 «Навигация — 2-раунд»)
    // tabPill — навигация көлеңкесі: Claude-тағыдай бейтарап сұр (6-раунд A, Патша 2026-12-14; бұрын #F0F0EC)
    tabPill: '#F3F3F3', tabOff: '#9A9A9E', searchFill: '#E9E9E5',
    shadow: BLACK,
    // «Medeo бонусы» әмияны (883:14921): градиент 151,7°, 0 → 71,4%, белгі фоны — ақ 18%; түнгіде де дәл осы
    walletFrom: BRAND.walletFrom, walletTo: BRAND.walletTo, walletChip: 'rgba(255,255,255,0.18)',
  },
  dark: {
    bg: NIGHT.page, surface: NIGHT.card, ink: '#F4F4F5', ink2: '#B8B8BE', ink3: '#94949B', line: NIGHT.line, fill: NIGHT.inset, // ink…line — Duet (бұрын #F2F2F2 / #B4B4B8 / #A0A0A5 / #2C2C2E)
    // Duet · Тақырып (түнгі), 4-нұсқа: беті көмір сұры, карточкасы сәл ашығырақ
    dBg: NIGHT.page, dSurface: NIGHT.card, sheet: NIGHT.sheet, surface2: NIGHT.inset, elevated: NIGHT.float, panel: NIGHT.card, well: NIGHT.tile, thumb: '#46464C',
    cell: NIGHT.float, cellLine: NIGHT.line, inset: NIGHT.page, picked: BRAND.nightSoft, paper: NIGHT.page, rail: NIGHT.tile, off: NIGHT.line, flowerOff: NIGHT.line,
    success: '#3DD68C', successSoft: '#0F2A1B', warning: '#FFB04D', warningSoft: '#33230D', dDanger: RED.night, dangerSoft: RED.nightSoft,
    accent: BRAND.night, accentSoft: BRAND.nightSoft, dOnAccent: BRAND.nightOn, accentInk: BRAND.night, 
    successOnAccent: '#0F7A3D',
    promoTop: BLUE.night, promoTopSoft: BLUE.nightSoft, onPromoTop: BLUE.nightOn,
    ringOk: RING.nightOk, ringMid: RING.nightMid, ringLow: RING.nightLow, ringOkSoft: RING.nightOkSoft, ringMidSoft: RING.nightMidSoft, ringLowSoft: RED.nightSoft,
    banner: NIGHT.tile,
    bannerRail: '#5A5A63',
    steel: BLACK, steelEdge: NIGHT.line, steelSub: '#C6C6CC',
    photoTile: NIGHT.tile, // бұрын қоңыр (warningSoft) — көмір сұрының үстінде лас көрінетін
    green: '#30D158', greenSoft: '#15301F', greenTrack: '#217A42', redTrack: '#853232', greenInk: '#30D158', greenStrong: '#30D158', onGreen: '#0E0E0F',
    orange: '#FF7A45', orangeSoft: '#3A2418', orangeInk: '#FF7A45', hotInk: '#FF7A45',
    violet: '#9D85FF', violetSoft: '#2A2240', violetInk: '#9D85FF', violetStrong: '#6B46E5',
    yellow: YELLOW.night, yellowSoft: YELLOW.nightSoft, yellowInk: YELLOW.night, star: GLASS_STAR, glassStar: GLASS_STAR,
    red: RED.night, redSoft: RED.nightSoft, heart: RED.night,
    // Қараңғы қосымша түстер: danger (#EF4444), chev/SMS (#636366), track (#383D3B), scrim — Figma-дан.
    // segment, fillAlt, fillWeak, photo* — Figma қараңғы фреймдерінде айнымалысыз мәні жоқ: токен жүйесінен алынған (line/fill), Патшаға белгіленді.
    onAccent: WHITE,
    black: BLACK,
    segment: '#2C2C2E',
    track: '#383D3B',
    fillAlt: '#2C2C2E',
    fillWeak: '#222224',
    danger: RED.night,
    dangerText: RED.night,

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
    hotCard: '#3A321A', // Figma 02/14/18 қараңғы кадрлары (2026-12-12)
    scrim: 'rgba(0,0,0,0.60)',
    glassTint: 'rgba(28,28,30,0.72)',
    glassTintThin: 'rgba(28,28,30,0.45)',
    glassFlat: 'rgba(28,28,30,0.94)',
    tabPill: '#2E2E30', tabOff: '#8A8A8F', searchFill: '#323234',
    shadow: BLACK,
    walletFrom: BRAND.walletFrom, walletTo: BRAND.walletTo, walletChip: 'rgba(255,255,255,0.18)',
  },
};

// ── 4. Тақырыпқа тәуелсіз түстер (екі режимде бірдей) ──
const fixed = {
  white: WHITE,
  black: BLACK,
  nearBlack: '#121211', // сары белгі үстіндегі жазу
  ink: '#141414', // қою жартылай мөлдір күңгірт
  dim: '#121211',
  cameraBg: '#0F0F12', // камерасыз сканер
  scanOk: '#30D158', // сканер ұстағанда, тірі растау нүктесі
  stageInk: BRAND.main, // әрқашан қара беттегі ақ батырманың жазуы
  scanLine: WHITE, scanGlow: WHITE, // сканер сызығы мен жарығы: камера әрқашан күңгірт, сондықтан екі режимде де ақ
  walletInk: WHITE, // бонус әмиянындағы жазу: градиенті екі режимде де қара
  paidGreen: '#15803D', // «Төленді» экраны
  liveOld: '#6B6B70',
  liveOldDot: '#BDBDC2',
  venueLogoBg: '#C2410C', // логотипі жоқ мекеменің белгісі
  soonInk: '#D9480F',
  miniMapBg: '#E8EEE6',
  glassShadow: '#0D142E',
  previewLight: PAGE, // тақырып таңдау үлгісі: әр үлгідегі батырма — сол режимнің өз түсімен
  previewLightBar: CELL,
  previewDark: NIGHT.page,
  previewDarkBar: NIGHT.tile,
  previewBtn: BRAND.main,
  previewDarkBtn: BRAND.night,
  // Ашылу беті (brand/Opening.tsx, Патша 2026-12-22): түнде — қара бет, ақ түймедақ; күндіз — ақ бет, қара түймедақ. *Big — артындағы үлкен гүл
  markBig: '#202024', // белгішенің артындағы үлкен гүл («Гүл ішіндегі гүл», Б2)
  openNight: BLACK, openNightBig: '#17171A', openDay: WHITE, openDayBig: '#F1F1EE', markPetalDay: '#111111',
  flowerBg: BLACK, markPetal: '#E4E4E4', markCore: YELLOW.main, // «Гүл» сахналарының дөңгелегі (желектері ақшыл, ашық бетте көрінбей қалмауы үшін)
  stageGlass: 'rgba(18,20,26,0.58)', stageLine: 'rgba(255,255,255,0.14)', stageTrack: 'rgba(255,255,255,0.28)', stagePill: '#222226', stageSoft: 'rgba(255,255,255,0.78)', // сәлемдесу: фото үстіндегі карточка, жиегі, толмаған жолақ, екінші мәтін
  flowerOk: '#0F7A3D', // «Дайын!» — кассир үшін жасыл: екі режимде де қою (түнгі ашық жасылда ақ желек көрінбейді)
};

// ── 4а. Жазылым карточкасының әйнек белгілері (Патша, 2026-12-27) ──
// Мәндері Figma «Glass/…» стильдерімен бірдей (01 бет, «Жазылым карточкасы» бөлімі). Бір түсті осы жерден өзгертсек, барлық карточка өзгереді.
// hue — [үсті, асты, көлеңкесі]: ақ бөліктегі белгінің градиенті. Жазуы градиенттің ең астында да ≥ 4,5 оқылады (Патша, 2026-12-27; colors.test.ts).
// rim — жиегіндегі ақ жарықтың күші: сол жақ үстінен оң жақ астына; light — беттің үстіңгі, астыңғы шетіндегі ішкі жарық.
const glassBadge = {
  light: {
    top: ['#EEF3FF', '#CFDDFF', '#CFDDFF'], hot: ['#FFF3EC', '#FFDDCC', '#FFD9C6'], off: ['#E9F8EF', '#D6F2E0', '#C3EBD2'], inst: ['#FFF7DF', '#FBE3A0', '#FBE3A0'], plain: ['#F6F7FA', '#DFE3EC', '#DFE3EC'],
    rim: [1, 0.75, 0.4, 0.9], light: [0.6, 0.3],
  },
  dark: {
    top: ['#16203D', '#273769', '#273769'], hot: ['#3A2418', '#522F1D', '#522F1D'], off: ['#0F2A1B', '#1D5233', '#1D5233'], inst: ['#2C2510', '#5A4A17', '#5A4A17'], plain: ['#26262A', '#3C3C44', '#3C3C44'],
    rim: [0.38, 0.14, 0.07, 0.3], light: [0.1, 0.05],
  },
  // Фотодағы белгі (★, 👥, «қалды») — мөлдір әйнек. Фотоның ашық-күңгіртіне қарамай БІРДЕЙ: ашық фотода қоюлатпаймыз (Патша, 2026-12-27)
  photo: { fill: 'rgba(11,13,20,0.20)', ink: WHITE, rimA: 'rgba(255,255,255,0.80)', rimB: 'rgba(255,255,255,0.55)', textShadow: 'rgba(0,0,0,0.55)' },
};

// ── 5. Суреттер мен анимациялар (конфетти, сыйлық, санат белгішелері, аватар) ──
const art = {
  yellow: YELLOW.main, yellowDeep: '#E0A800',
  red: '#FF5A5A', redDeep: RED.main,
  green: '#22C55E', leaf: '#5E9F35', bread: '#C2884E',
  violet: '#7C5CF2', blue: BLUE.main, blueBadge: BLUE.main,
  orange: '#FF8A3D', flame: '#F1592A', teal: '#2EC5CE',
  avatars: [
    ['#7B61FF', '#C86DD7'], ['#2F80ED', '#56CCF2'], ['#11998E', '#38EF7D'], ['#F2994A', '#F2C94C'],
    ['#EB5757', '#F78CA0'], ['#5B5BD6', '#4FC3F7'], ['#00897B', '#7CB342'], ['#8E2DE2', '#4A00E0'],
  ],
};

// ── 6. Бөтен брендтер (брендбук): өзгертпейміз ──
const brands = {
  telegram: '#2AABEE', kaspi: '#F14635', halyk: '#00896B', visa: '#1A1F71',
  mcRed: '#EB001B', mcYellow: '#F79E1B', mcOrange: '#FF5F00', mcInk: '#141413',
  googleBlue: '#4285F4', googleGreen: '#34A853', googleYellow: '#FBBC05', googleRed: '#EA4335',
};

// ── 7. Android түнгі картасы ──
const mapNight = {
  ground: '#17171A', label: '#94949B', admin: '#323238', park: '#18231D', road: '#2A2A2E', roadStroke: '#1F1F23',
  highway: '#3A3A40', transit: '#222226', water: '#10181F', waterLabel: '#5B6670',
};

// ── 8. Белгі, ашылу экраны, жүйелік хабарлама ──
const logo = {
  bg: BLACK, petal: '#E4E4E4', petalDay: '#111111', big: '#202024', core: YELLOW.main, // қара фондағы қиғаш түймедақ (Патша, 2026-12-22; бұрын көк фон, ақ желек)
  notification: '#121211',
};

module.exports = { theme, fixed, glassBadge, art, brands, mapNight, logo };
