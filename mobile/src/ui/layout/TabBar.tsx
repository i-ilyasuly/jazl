// Таб-бар — «Навигация 6-раунд, A нұсқасы» (Figma 02 «Навигация — 6-раунд», 733:3538; компонент 667:2239; Патша таңдады 2026-12-14).
// • Бір қалқымалы капсула (64 биік, бұрыш 32, ені ≤ 360, шетінен 12): Басты · Таңдаулы · QR · Пакеттерім · Профиль.
//   Карта табы жоқ — карта басты бет пен санат беттеріндегі «Картада» батырмасынан ашылады.
// • Көлеңке (белсенді таб астындағы сұр «таблетка») — Claude-тың дәл өлшемі мен түсі: 61×43, толық стадион, жарықта #F3F3F3
//   (Патшаның суретінен пиксельмен өлшенді: 1 dp = 1,77 px). Duet (27-блок, 04): көлеңке — surface (#F4F4F2 / #17171A),
//   капсула — elevated + line жиек, белгішелер ink / ink3.
// • QR — басқалар сияқты қарапайым белгіше (қара дөңгелек алынды, Патша 2026-12-14): сұр, сканер ашық кезде қара және астында көлеңке.
//   Көлеңке QR үстінен басқа ұялар сияқты өтеді. QR таб емес: басса не үстінде жіберсе — сканер ашылады.
// • Профиль — кірген клиенттің өз суреті (Патша, 2026-12-26): дөңгелек AVA, көрінетін өлшемі көрші белгішелермен тең. Telegram-мен кірсе Telegram-дағы,
//   Google-мен кірсе Google-дағы суреті (сервер соңғы кірген жолдың суретін береді). Суреті жоқ, жүктелмесе не қонақ болса — бұрынғы белгіше.
//   Таңдалғанда айналасында ink сақина (белгішенің қара күйінің орнына).
// • Жүрек белгішесі ×1,25 (icon-data: tabHeart/tabHeartOn) — көзге Басты мен Пакеттерімге теңеседі.
// • Басқанда (TAP_MODE = 'fade') көлеңке жүгірмейді: ескі орнында сөніп, жаңасында пайда болады; белгішелер 220 мс-та ағарып/қараяды.
// • Сырғытқанда (Патша «Иә», 2026-12-14):
//   – белсенді табтың толған қара белгішесі ОРНЫНДА қалады; көлеңке саусақпен бөлек жүреді. Белсенді таб тек саусақ жіберілгенде
//     ауысады (0,3 с, Material 3 қисығы). Көлеңке астындағы белгіше ×1,15 үлкейіп, сызығы 30% қараяды (толмайды);
//   – жеңіл жабысқақ ауысу (Патша 2026-12-14, APK-дан кейін: «қатты бәсеңдет»): саусақ ұя ортасынан алға шыққанда алдыңғы шеті
//     сәл ғана созылады (0,15 × қашықтық, ең көбі +5; бұрын 0,45 және +14), кері шеті созылмайды. Ұя шекарасынан 1 нүкте асқанда-ақ
//     (бұрын 4) көлеңке келесі ұяға өтеді. Өтуі тербелмейді: кризистік сөндірілген серіппе (HOP) — асып кетпей, бір қозғалыспен
//     тоқтайды (бұрын SNAP ~11 нүкте асып барып қайтатын — «діріл»). QR үстіне келгенде бұралмайды;
//   – жылдам сілтеу (5-раунд, Claude видеосынан): 300 → 1400 нүкте/с жылдамдықта көлеңке қозғалыс бағытына +80%-ке дейін созылып,
//     сәл ағарады; саусақ тоқтаса — 0,3 с-та қалпына келеді;
//   – шеттен созылу: шеткі ұядан әрі тартса, көлеңке сол жаққа резеңкедей созылады: 6 × (1 − e^(−d/20)), биіктігі 43 → 41;
//     капсула шетіне 3,5 нүктеден жақын бармайды; жібергенде серпіліп қайтады;
//   – сырғытқанда көлеңке үлкеймейді (61×43). Басып тұрғанда ғана ені +10%, биіктігі +5%.
// • Атау көпіршігі: биіктігі 32, жазу 13 semibold, екі жағынан 14. Пайда болғанда белгішеден «шығып» келеді (0,72 → 1, 10 нүкте
//   төменнен, 170 мс), табтан табқа асықпай сырғиды (~0,4 с). Діріл жоқ (Патша 2026-12-11).
// • Сканер ашық кезде де осы навигация тұрады (ScannerTabBar): көлеңке QR астында, QR белгішесі қара.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '../primitives/Icon';
import type { IconName } from '../primitives/iconData';
import { Pressable } from '../primitives/Pressable';
import { usePhoto } from '../primitives/usePhoto';
import { Text } from '../primitives/Text';

/** Басқандағы ауысу: 'fade' — ескі орнында сөніп, жаңасында пайда болады (Патша 2026-12-11); 'run' — жүгіретін көлеңке */
export const TAP_MODE: 'fade' | 'run' = 'fade';

type Kind = 'home' | 'fav' | 'cards' | 'profile' | 'qr';
const TABS: Record<string, { label: string; kind: Kind; icon: IconName; iconOn: IconName; href: string }> = {
  index: { label: 'Басты', kind: 'home', icon: 'tabHome', iconOn: 'tabHomeOn', href: '/' },
  favorites: { label: 'Таңдаулы', kind: 'fav', icon: 'tabHeart', iconOn: 'tabHeartOn', href: '/favorites' },
  packs: { label: 'Пакеттерім', kind: 'cards', icon: 'tabCards', iconOn: 'tabCardsOn', href: '/packs' },
  profile: { label: 'Профиль', kind: 'profile', icon: 'tabProfile', iconOn: 'tabProfileOn', href: '/profile' },
};
/** Таб-бар реті (сканер экранындағы көшірмесі де осыны қолданады) */
export const TAB_ORDER = ['index', 'favorites', 'packs', 'profile'] as const;
const EDGE = 12, PAD = 8, MAX_W = 360, PILL_W = 61, PILL_H = 43, ICON = 22, SCAN = 2;
/** Профильдегі сурет: дөңгелектің өлшемі, таңдалғандағы сақинаның қалыңдығы мен суретке дейінгі саңылауы */
const AVA = 22, RING = 1.75, RING_GAP = 1.75;
export const TAB_BAR_HEIGHT = 64;
/** Экран астынан таб-бардың үстіңгі шетіне дейін (тізімдердің астыңғы шегінісі, «Картада» батырмасы үшін) */
export const tabBarSpace = (bottomInset: number) => Math.max(bottomInset, 12) + TAB_BAR_HEIGHT;
const SNAP = { damping: 14, stiffness: 300, mass: 0.7 }; // басқандағы пайда болу (grow): сәл серпіледі
// Сырғытқанда көлеңкенің келесі ұяға өтуі: кризистік сөндіру (ζ ≈ 1) — асып кетпейді, дірілдемейді (Патша 2026-12-14)
const HOP = { stiffness: 420, damping: 42, mass: 1 };
const JELLY = { damping: 22, stiffness: 260 }; // созылудың қайтуы: тербелмей жайлап
const PULL = { stiffness: 700, damping: 45, mass: 0.6 }; // созылудың саусаққа ілесуі (білінбейтін жұмсақтық)
// Атау көпіршігінің табтан табқа сырғуы: кризистік сөндірілген серіппе — асықпай бастап, ~0,4 с-та тоқтайды (Claude)
const GLIDE = { stiffness: 180, damping: 27, mass: 1 };
const STICK = 0.15, STICK_MAX = 5; // жеңіл жабысқақ созылу: 0,15 × қашықтық, ең көбі +5 (бұрын 0,45 / +14 — ажырауы қиын еді)
const HYST = 1; // ұя шекарасынан осыншама асқанда өтеді (бұрын 4); 1 — шекарада алды-артқа секіріп кетпеуі үшін
const FLING_LO = 300, FLING_HI = 1400, STRETCH_MAX = 0.8; // жылдам сілтеу: нүкте/с → ені +80%-ке дейін
const OVER_MAX = 6, OVER_K = 20, OVER_SQUEEZE = 2; // шеттен созылу: 6 × (1 − e^(−d/20)), биіктігі −2
const EDGE_MIN = 2.5; // көлеңке капсула ішкі шетінен осыдан жақын бармайды (жиегімен бірге 3,5)
const TAB_H = 48; // басу аймағы (көлеңкеден тәуелсіз)
const BOUNCE = { damping: 9, stiffness: 260, mass: 0.6 }; // белгіше қимылы: тербеліп барып тоқтайды
const POP = { damping: 10, stiffness: 320, mass: 0.6 }; // QR белгішесін басқандағы қимыл
const PREVIEW = 0.3; // сырғытқанда көлеңке астындағы белгіше сызығының қараюы
const HOVER_GROW = 0.15; // сырғытқанда көлеңке астындағы белгішенің үлкеюі
// Белсенді таб ауысқандағы қараю: Material 3 стандарты — 300 мс, «standard» қисығы (0.2, 0, 0, 1) (Патша 2026-12-11)
const SEL_EASE = Easing.bezier(0.2, 0, 0, 1);

/** Таб нөмірі → капсуладағы ұя (ортаңғы 2-ұя — QR) */
const slotOf = (i: number) => (i >= SCAN ? i + 1 : i);

type ViewProps = {
  names: string[]; // табтар (route name)
  active: number; // таңдалған таб; −1 — ешқайсысы (мыс. сканер ашық)
  scanOn?: boolean; // сканер ашық — QR «таңдалған»
  onTab: (i: number) => void;
  onScan: () => void;
};

/** Expo Router табтарына көпір */
export function TabBar({ state, emitter, navigateToTab, onScan }: BottomTabBarProps & { onScan: () => void }) {
  const routes = state.routes.filter((r) => TABS[r.name]);
  const active = routes.findIndex((r) => r.key === state.routes[state.index]?.key);
  const onTab = (i: number) => {
    const r = routes[i];
    if (!r) return;
    const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
    if (i !== active && !e.defaultPrevented) navigateToTab(r.key);
  };
  return <TabBarView names={routes.map((r) => r.name)} active={active} onTab={onTab} onScan={onScan} />;
}

/** Сканер экранындағы навигация: QR таңдалған; басқа таб басылса — сканер жабылып, сол табқа өтеміз */
export function ScannerTabBar() {
  const onTab = (i: number) => {
    const href = TABS[TAB_ORDER[i]].href;
    if (router.canDismiss()) router.dismiss();
    router.navigate(href as never);
  };
  return <TabBarView names={[...TAB_ORDER]} active={-1} scanOn onTab={onTab} onScan={() => undefined} />;
}

export function TabBarView({ names, active, scanOn, onTab, onScan }: ViewProps) {
  const { c } = useTheme();
  const { t } = useT();
  const { status, user } = useAuth();
  const { width } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const capW = Math.min(MAX_W, width - 2 * EDGE);
  const capLeft = (width - capW) / 2;
  const slot = (capW - 2 * PAD - 2) / 5; // 2 — жиек
  const n = names.length;
  const innerW = capW - 2; // капсула іші (жиексіз)
  const slots = [0, 1, 2, 3, 4].map((k) => PAD + k * slot + slot / 2); // 5 ұяның ортасы: табтар + ортада QR
  const last = slots.length - 1;
  // Көлеңкенің тыныш орны: сканер ашық — QR, әйтпесе белсенді таб; −1 — жасырын
  const rest = scanOn ? SCAN : active >= 0 ? slotOf(active) : -1;
  const at = useSharedValue(rest); // көлеңке қазір тұрған ұя
  const px = useSharedValue(slots[Math.max(0, rest)]); // көлеңке ортасы
  const vis = useSharedValue(rest >= 0 ? 1 : 0);
  const gx = useSharedValue(0); // сөніп бара жатқан «елес» көлеңке (fade)
  const gop = useSharedValue(0);
  const grow = useSharedValue(1); // пайда болғанда 0,86 → 1
  const lift = useSharedValue(0); // басып тұру: ені +10%, биіктігі +5%
  const pull = useSharedValue(0); // жабысқақ / шеттен созылу: + оңға, − солға (нүкте)
  const squeeze = useSharedValue(0); // шеттен созылғанда биіктіктің қысылуы (0..1)
  const fling = useSharedValue(0); // жылдам сілтеу: −1..1 (таңба — бағыт)
  const qs = useSharedValue(1); // QR белгішесінің басқандағы масштабы
  const qrot = useSharedValue(0); // QR белгішесінің бұрылуы (°)
  const dragging = useSharedValue(false);
  const drag = useSharedValue(0); // 1 — сырғыту (көлеңке астындағы белгіше үлкейіп, сызығы қараяды)
  const anchor = useSharedValue(-1); // сырғыту кезінде көлеңке жабысқан ұя
  const fx = useSharedValue(0); // саусақтың орны (капсула ішінде, шектелмеген)
  const dir = useSharedValue(0); // саусақтың соңғы қозғалыс бағыты: −1 / 0 / 1
  // Сырғыту болды: саусақ басталған табтың «басу» оқиғасы елеусіз қалады (әйтпесе жібергенде бастапқы табқа қайтып кетеді).
  // Келесі нағыз басуда (сырғыту жүріп жатпаса) өшеді. Вебте «басу» сырғыту басталғаннан кейін де келеді — сондықтан тек сол кезде.
  const swallow = useSharedValue(false);
  // Белсенді белгі көлеңкеден бөлек: sel — қара (толған) белгіше тұрған ұя; ауысқанда prevSel ағарып, sel қараяды (selT 0 → 1)
  const sel = useSharedValue(rest);
  const prevSel = useSharedValue(-1);
  const selT = useSharedValue(1);
  const bx = useSharedValue(slots[Math.max(0, rest)]); // атау көпіршігінің ортасы
  const [tip, setTip] = useState(-1); // атауы көрсетіліп тұрған: −1 — жоқ, 4 — QR
  const [focus, setFocus] = useState(active); // қимылын ойнайтын белгіше
  const [tick, setTick] = useState(0); // әр өсу — focus белгішесі қимылын бір рет ойнайды (тек басқанда / жібергенде)
  const held = useRef(-1); // ұзақ басылған таб: жібергенде сол бетке өтеміз
  const [seen, setSeen] = useState(active); // бет ауысса — қимыл жаңа бетте (рендер кезінде түзетеміз, эффектісіз)
  if (seen !== active) { setSeen(active); if (active >= 0 && focus !== active) { setFocus(active); setTick((v) => v + 1); } }

  /** Белсенді (қара) белгіні k ұясына ауыстыру: ескісі ағарып, жаңасы қараяды */
  const select = (k: number, duration: number) => {
    'worklet';
    if (sel.get() === k) return;
    prevSel.set(sel.get());
    sel.set(k);
    selT.set(0);
    selT.set(withTiming(1, { duration, easing: SEL_EASE }));
  };
  const run = (k: number) => {
    at.set(k);
    px.set(reduce ? withTiming(slots[k], { duration: 120 }) : withSpring(slots[k], HOP));
    vis.set(withTiming(1, { duration: 120 }));
  };
  // Ескі орнында сөніп, жаңасында пайда болу (Claude): екеуі бір уақытта — елес сөнеді, жаңасы өседі
  const fade = (k: number) => {
    const from = at.get();
    at.set(k);
    if (from >= 0 && vis.get() > 0.01) { gx.set(px.get()); gop.set(vis.get()); gop.set(withTiming(0, { duration: reduce ? 80 : 220, easing: Easing.out(Easing.quad) })); }
    px.set(slots[k]);
    vis.set(0);
    vis.set(withTiming(1, { duration: reduce ? 80 : 200, easing: Easing.out(Easing.quad) }));
    grow.set(reduce ? 1 : 0.86);
    if (!reduce) grow.set(withSpring(1, SNAP));
  };
  const hide = () => { at.set(-1); vis.set(withTiming(0, { duration: 160 })); };
  const moveTo = (k: number) => { if (k < 0) hide(); else if (TAP_MODE === 'fade') fade(k); else run(k); };
  // Сырттан ауысса (мыс. «Ұсыныстарды көру» → Басты) — көлеңке де, қара белгі де сол бетке
  useEffect(() => {
    if (dragging.get()) return;
    if (at.get() !== rest) moveTo(rest);
    select(rest, reduce ? 80 : 220); // −1 — қара белгі де сөнеді
  }, [rest]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (at.get() >= 0) px.set(slots[at.get()]); }, [slot]); // eslint-disable-line react-hooks/exhaustive-deps

  const press = (v: number) => { lift.set(withTiming(v, { duration: v ? 120 : 180 })); };
  const goTo = (i: number) => {
    setTip(-1);
    if (i < 0 || i >= n) return;
    setFocus(i); setTick((v) => v + 1); // қимыл тек осында: басқанда немесе саусақ жіберілгенде (Claude)
    onTab(i);
  };
  const tapTab = (i: number) => {
    const k = slotOf(i);
    if (at.get() !== k) moveTo(k);
    select(k, reduce ? 80 : 220);
    goTo(i);
  };
  const qrPop = () => {
    if (reduce) return;
    qs.set(withSequence(withTiming(1.12, { duration: 90 }), withSpring(1, POP)));
    qrot.set(withSequence(withTiming(-10, { duration: 90 }), withSpring(0, POP)));
  };
  const openScan = () => { setTip(-1); if (!scanOn) onScan(); };
  // Сырғытқанда тек атау көпіршігі ауысады; белгіше қимылы ОЙНАМАЙДЫ — ол саусақ жіберілгенде ғана (Claude үлгісі)
  const onHover = (k: number) => { setTip(k === SCAN ? 4 : k > SCAN ? k - 1 : k); };
  function dropOn(i: number) { goTo(i); }
  function dropOnScan() { openScan(); moveTo(rest); }
  function backToRest() { if (at.get() !== rest) moveTo(rest); }

  // Сырғыту UI-ағында (worklet): ішінде тек сандар, JS-ке — scheduleOnRN арқылы.
  const nearest = (x: number) => {
    'worklet';
    let best = 0, d = Infinity;
    for (let k = 0; k < slots.length; k++) { const v = Math.abs(slots[k] - x); if (v < d) { d = v; best = k; } }
    return best;
  };
  const tabOfSlot = (k: number) => { 'worklet'; return k > SCAN ? k - 1 : k; };
  /** Жабысқақ және шеттен созылу: саусақ көлеңке жабысқан ұяның ортасынан қаншалық әрі кетті */
  const stretchTo = (x: number, a: number) => {
    'worklet';
    if (reduce) return;
    const off = x - slots[a];
    let target = 0, sq = 0;
    if ((a === 0 && off < 0) || (a === last && off > 0)) {
      const r = OVER_MAX * (1 - Math.exp(-Math.abs(off) / OVER_K)); // шеттен: резеңке
      target = Math.sign(off) * r; sq = r / OVER_MAX;
    } else if (dir.get() !== 0 && Math.sign(off) === dir.get()) {
      target = Math.sign(off) * Math.min(STICK_MAX, STICK * Math.abs(off)); // ұядан алға шығып барады — алдыңғы шеті созылады
    }
    pull.set(withSpring(target, PULL));
    squeeze.set(withSpring(sq, PULL));
  };
  const pan = Gesture.Pan().activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onStart((e) => {
      dragging.set(true);
      swallow.set(true);
      lift.set(withTiming(0, { duration: 120 })); // сырғытқанда көлеңке үлкеймейді
      const x = e.x - 1; // 1 — капсула жиегі
      fx.set(x); dir.set(0);
      const a = nearest(x);
      // Көлеңке басқа ұяда болса — ескі орнында сөніп, саусақ астындағы ұяда пайда болады
      if (at.get() !== a) {
        if (at.get() >= 0 && vis.get() > 0.01) { gx.set(px.get()); gop.set(vis.get()); gop.set(withTiming(0, { duration: 180 })); }
        px.set(slots[a]);
      }
      at.set(a); anchor.set(a);
      vis.set(withTiming(1, { duration: 120 }));
      drag.set(withTiming(1, { duration: 120 }));
      bx.set(slots[a]);
      scheduleOnRN(onHover, a);
    })
    .onUpdate((e) => {
      const x = e.x - 1;
      const dx = x - fx.get();
      if (Math.abs(dx) > 0.5) dir.set(dx > 0 ? 1 : -1);
      fx.set(x);
      const cur = anchor.get();
      let a = cur;
      if (Math.abs(x - slots[cur]) > slot / 2 + HYST) a = nearest(x); // ұя шекарасынан асты — үзіледі
      if (a !== cur) {
        anchor.set(a); at.set(a);
        px.set(reduce ? slots[a] : withSpring(slots[a], HOP)); // келесі ұяға тербелмей өтеді
        bx.set(reduce ? slots[a] : withSpring(slots[a], GLIDE)); // көпіршік асықпай сырғиды
        scheduleOnRN(onHover, a);
      }
      stretchTo(x, a);
      // Жылдам сілтеу: жылдамдыққа қарай созылады; саусақ тоқтаса (жаңа оқиға келмесе) өзі қалпына келеді
      if (!reduce) {
        const f = Math.max(0, Math.min(1, (Math.abs(e.velocityX) - FLING_LO) / (FLING_HI - FLING_LO))) * Math.sign(e.velocityX);
        fling.set(withSequence(withTiming(f, { duration: 60 }), withDelay(90, withTiming(0, { duration: 240 }))));
      }
    })
    .onEnd(() => {
      const a = anchor.get(); // таңдау — саусақ қай ұяда жіберілсе, сол
      if (a === SCAN) {
        if (!scanOn) scheduleOnRN(dropOnScan); // QR-да жіберді: сканер ашылады, көлеңке белсенді табқа оралады
      } else {
        px.set(reduce ? slots[a] : withSpring(slots[a], HOP));
        select(a, reduce ? 80 : 300); // белсенді таб тек енді ауысады
        scheduleOnRN(dropOn, tabOfSlot(a));
      }
    })
    .onFinalize((_e, ok) => {
      dragging.set(false);
      anchor.set(-1);
      drag.set(withTiming(0, { duration: 260 }));
      pull.set(withSpring(0, JELLY));
      squeeze.set(withSpring(0, JELLY));
      fling.set(withSpring(0, JELLY));
      scheduleOnRN(setTip, -1);
      if (!ok) scheduleOnRN(backToRest);
    });

  // Көлеңке: негізі 61×43; басып тұрғанда ені +10%, биіктігі +5%; сырғытқанда алдыңғы шеті созылады (жабысқақ / жылдам сілтеу),
  // шеткі ұядан әрі тартса — сол жаққа резеңкедей созылып, сәл жалпаяды. Капсула шетіне 3,5 нүктеден жақын бармайды.
  const pillSt = useAnimatedStyle(() => {
    const l = lift.get(), g = grow.get(), x = px.get(), pl = pull.get(), fl = fling.get();
    const w = PILL_W * (1 + l * 0.1) * g;
    const h = (PILL_H * (1 + l * 0.05) - OVER_SQUEEZE * squeeze.get()) * g;
    const fw = PILL_W * STRETCH_MAX;
    const left = Math.max(EDGE_MIN, x - w / 2 - Math.max(Math.max(0, -pl), Math.max(0, -fl) * fw));
    const right = Math.min(innerW - EDGE_MIN, x + w / 2 + Math.max(Math.max(0, pl), Math.max(0, fl) * fw));
    return {
      opacity: vis.get() * (1 - 0.2 * Math.abs(fl)),
      width: Math.max(0, right - left),
      height: h,
      transform: [{ translateX: left }, { translateY: (PILL_H - h) / 2 }],
    };
  });
  const ghost = useAnimatedStyle(() => ({ opacity: gop.get(), transform: [{ translateX: gx.get() - PILL_W / 2 }] }));
  const qrSt = useAnimatedStyle(() => ({ transform: [{ scale: qs.get() }, { rotate: `${qrot.get()}deg` }] }));

  const icon = (k: number, kind: Kind, ic: IconName, icOn: IconName, play: boolean) => (
    <TabIcon idx={k} cx={slots[k]} slot={slot} px={px} drag={drag} sel={sel} prevSel={prevSel} selT={selT}
      play={play} tick={tick} kind={kind} icon={ic} iconOn={icOn} photo={kind === 'profile' && status === 'signedIn' ? user?.photoUrl : null} />
  );
  const tabBtn = (i: number) => {
    const name = names[i];
    const meta = name ? TABS[name] : undefined;
    if (!meta) return null;
    const k = slotOf(i);
    return (
      <Pressable
        key={name}
        testID={`tab-${name}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: i === active }}
        accessibilityLabel={t(meta.label)}
        scaleTo={0.94}
        delayLongPress={350}
        onPressIn={() => { if (dragging.get()) return; swallow.set(false); if (TAP_MODE === 'run') { run(k); press(1); } else if (at.get() === k) press(1); }}
        // Сырғыту басталып кетсе — ұзақ басу да, басу да есептелмейді: таңдауды саусақ жіберілген ұя шешеді
        onLongPress={() => { if (dragging.get() || swallow.get()) return; held.current = i; bx.set(slots[k]); setTip(i); }}
        onPressOut={() => { if (!dragging.get()) press(0); if (held.current === i) { held.current = -1; if (!dragging.get() && !swallow.get()) tapTab(i); } }}
        onPress={() => { if (!swallow.get()) tapTab(i); }}
        style={[s.tab, { width: slot }]}
      >
        {icon(k, meta.kind, meta.icon, meta.iconOn, focus === i)}
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(ins.bottom, 12) }]}>
      {/* Duet 04: капсула elevated + line жиек, көлеңке 0/8/12 · 10% (жарықта да, түнде де); көлеңке-пилюля — surface; белгішелер ink / ink3 */}
      <View style={[s.shadow, { shadowOpacity: 0.1, shadowColor: c.shadow }]}>
        <GestureDetector gesture={pan}>
          <View style={[s.capsule, { width: capW, backgroundColor: c.elevated, borderColor: c.line }]}>
            <Animated.View style={[s.pill, { width: PILL_W, backgroundColor: c.accentSoft }, ghost]} />
            <Animated.View style={[s.pill, { backgroundColor: c.accentSoft }, pillSt]} />
            {tabBtn(0)}
            {tabBtn(1)}
            {/* QR — басқалар сияқты қарапайым белгіше (Патша 2026-12-14). Сканер ашық — қара, астында көлеңке */}
            <Pressable testID="tab-scan" accessibilityRole="button" accessibilityState={{ selected: !!scanOn }} accessibilityLabel={t('Сканер')}
              onPressIn={() => { if (!dragging.get()) swallow.set(false); }}
              onPress={() => { if (swallow.get()) return; qrPop(); openScan(); }} delayLongPress={350} scaleTo={0.94}
              onLongPress={() => { if (dragging.get() || swallow.get()) return; bx.set(slots[SCAN]); setTip(4); }}
              onPressOut={() => { if (!dragging.get() && !swallow.get()) setTip((v) => (v === 4 ? -1 : v)); }}
              style={[s.tab, { width: slot }]}>
              <Animated.View style={qrSt}>{icon(SCAN, 'qr', 'qr', 'qr', false)}</Animated.View>
            </Pressable>
            {tabBtn(2)}
            {tabBtn(3)}
            {tip >= 0 && (tip === 4 || names[tip]) ? (
              <Bubble label={tip === 4 ? 'QR' : t(TABS[names[tip]].label)} x={bx} fixedX={slots[SCAN]}
                lo={EDGE - capLeft} hi={width - EDGE - capLeft} />
            ) : null}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

// Атау көпіршігі: капсуладан 12 жоғары, ортасы көлеңкенің үстінде. Ені жазуына қарай серіппемен өзгереді.
// Пайда болуы (Claude видеосынан, Патша 2026-12-11): белгішеден «шығып» келгендей — 0,72 өлшемнен, 10 нүкте төменнен,
// мөлдірден басталып, 170 мс-та (баяулай тоқтайтын қисық) толық орнына келеді. Бұрын бірден «БАЦ» етіп шығатын.
const APPEAR = { duration: 170, easing: Easing.out(Easing.cubic) };
function Bubble({ label, x, fixedX, lo, hi }: { label: string; x?: SharedValue<number>; fixedX: number; lo: number; hi: number }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const w = useSharedValue(0);
  const appear = useSharedValue(reduce ? 1 : 0);
  useEffect(() => { if (!reduce) appear.set(withTiming(1, APPEAR)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [textW, setTextW] = useState(0);
  const onMeasure = (e: LayoutChangeEvent) => {
    const tw = Math.ceil(e.nativeEvent.layout.width);
    setTextW(tw);
    const bw = tw + 28;
    w.set(w.get() === 0 || reduce ? bw : withSpring(bw, { damping: 26, stiffness: 320, mass: 0.6 }));
  };
  const st = useAnimatedStyle(() => {
    const bw = w.get();
    const cx = x ? x.get() : fixedX;
    const half = bw / 2;
    const center = Math.min(hi - half, Math.max(lo + half, cx));
    const p = appear.get();
    return {
      width: bw,
      opacity: Math.min(1, p * 1.25),
      transform: [{ translateX: center - half }, { translateY: (1 - p) * 10 }, { scale: 0.72 + 0.28 * p }],
    };
  });
  return (
    <View pointerEvents="none" style={s.tipAnchor}>
      {/* Өлшеу үшін көрінбейтін жазу */}
      <View style={s.measure}><Text size={13} weight="semibold" numberOfLines={1} onLayout={onMeasure}>{label}</Text></View>
      <Animated.View exiting={FadeOut.duration(150)} style={[s.bubble, { backgroundColor: c.ink, transformOrigin: 'center bottom' }, st]}>
        <Animated.View key={label} entering={reduce ? undefined : FadeIn.duration(160)} style={{ width: textW + 4 }}>
          <Text size={13} weight="semibold" color="bg" numberOfLines={1} align="center">{label}</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

// Таб белгішесі: төрт қабат — сұр сызық, қара сызық (сырғытқанда көлеңке астында 30%), толған сұр, толған қара.
// Қара (толған) күй көлеңкеге ЕМЕС, белсенді белгіге (sel) қарайды — сондықтан сырғытқанда белсенді белгіше орнында қалады.
function TabIcon({ idx, cx, slot, px, drag, sel, prevSel, selT, play, tick, kind, icon, iconOn, photo: uri }: {
  idx: number; cx: number; slot: number; px: SharedValue<number>; drag: SharedValue<number>;
  sel: SharedValue<number>; prevSel: SharedValue<number>; selT: SharedValue<number>;
  play: boolean; tick: number; kind: Kind; icon: IconName; iconOn: IconName; photo?: string | null;
}) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const { photo, onError } = usePhoto(uri); // жүктелмеген сурет — белгішеге қайтамыз
  const a = useSharedValue(0); // қимыл: 0 — тыныш
  // Қимыл tick өскенде ғана (басу / саусақты жіберу); сырғыту кезінде focus өзгермейді — қимыл жоқ
  useEffect(() => {
    if (tick === 0 || !play || reduce) return;
    const e = Easing.out(Easing.quad);
    if (kind === 'home') a.set(withSequence(withTiming(-0.16, { duration: 90, easing: e }), withSpring(0, BOUNCE)));
    else if (kind === 'fav') a.set(withSequence(withTiming(0.25, { duration: 110, easing: e }), withSpring(0, BOUNCE))); // жүрек «соғады»
    else if (kind === 'cards') a.set(withSequence(withTiming(1, { duration: 120, easing: e }), withSpring(0, BOUNCE)));
    else if (kind === 'profile') a.set(withSequence(withTiming(-14, { duration: 100, easing: e }), withSpring(0, { ...BOUNCE, damping: 6 })));
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Барлық shared value стиль worklet-інің ӨЗІНДЕ оқылады (ішкі функцияда оқылса, Reanimated тәуелділікті көрмей, стиль жаңармайды)
  const near = (xv: number) => { 'worklet'; return Math.max(0, Math.min(1, 1 - Math.abs(xv - cx) / slot)); };
  const onK = (s0: number, p0: number, t0: number) => { 'worklet'; return s0 === idx ? (p0 === idx ? 1 : t0) : p0 === idx ? 1 - t0 : 0; };
  // Сырғытқанда көлеңке астындағы белгіше сәл үлкейеді (×1,15); жібергенде орнына қайтып, сосын өз қимылын ойнайды
  const move = useAnimatedStyle(() => {
    const v = a.get();
    const z = 1 + HOVER_GROW * near(px.get()) * drag.get();
    if (kind === 'home') return { transform: [{ scale: z }, { translateY: -v * 10 }, { scaleY: 1 + v }, { scaleX: 1 - v * 0.5 }] };
    if (kind === 'fav') return { transform: [{ scale: z * (1 + v) }] };
    if (kind === 'cards') return { transform: [{ scale: z }, { translateX: v * 2.5 }, { translateY: -v * 2.5 }] };
    if (kind === 'profile') return { transform: [{ scale: z }, { rotate: `${v}deg` }] };
    return { transform: [{ scale: z }] };
  });
  const line = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, onK(sel.get(), prevSel.get(), selT.get()) * 2.5) }));
  const lineInk = useAnimatedStyle(() => {
    const k = onK(sel.get(), prevSel.get(), selT.get());
    return { opacity: PREVIEW * near(px.get()) * drag.get() * (1 - Math.min(1, k * 2.5)) };
  });
  const grey = useAnimatedStyle(() => ({ opacity: Math.min(1, onK(sel.get(), prevSel.get(), selT.get()) * 2.5) }));
  const ink = useAnimatedStyle(() => { const k = onK(sel.get(), prevSel.get(), selT.get()); return { opacity: k * k * (3 - 2 * k) }; });
  if (photo) {
    return (
      <Animated.View testID="tab-photo" style={[s.ava, move]}>
        <Animated.View style={[s.ring, { borderColor: c.ink }, lineInk]} />
        <Animated.View style={[s.ring, { borderColor: c.ink }, ink]} />
        <View style={[s.face, { backgroundColor: c.accentSoft }]}>
          <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} onError={onError} accessible={false} />
        </View>
      </Animated.View>
    );
  }
  return (
    <Animated.View style={[{ width: ICON, height: ICON }, move]}>
      <Animated.View style={[StyleSheet.absoluteFill, line]}><Icon name={icon} size={ICON} color="ink3" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, lineInk]}><Icon name={icon} size={ICON} color="ink" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, grey]}><Icon name={iconOn} size={ICON} color="ink3" on="dSurface" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, ink]}><Icon name={iconOn} size={ICON} color="ink" on="dSurface" /></Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  shadow: { borderRadius: 32, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  capsule: { height: TAB_BAR_HEIGHT, borderRadius: 32, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD },
  pill: { position: 'absolute', left: 0, top: (TAB_BAR_HEIGHT - 2 - PILL_H) / 2, height: PILL_H, borderRadius: PILL_H / 2 },
  ava: { width: AVA, height: AVA },
  face: { width: AVA, height: AVA, borderRadius: AVA / 2, overflow: 'hidden' },
  ring: { position: 'absolute', left: -(RING + RING_GAP), top: -(RING + RING_GAP), width: AVA + 2 * (RING + RING_GAP), height: AVA + 2 * (RING + RING_GAP), borderRadius: AVA, borderWidth: RING },
  tab: { height: TAB_H, alignItems: 'center', justifyContent: 'center' },
  tipAnchor: { position: 'absolute', left: 0, right: 0, bottom: TAB_BAR_HEIGHT + 12, height: 32 },
  measure: { position: 'absolute', left: 0, top: 0, opacity: 0, flexDirection: 'row', width: 400 },
  bubble: { position: 'absolute', left: 0, top: 0, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
