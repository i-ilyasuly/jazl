// Таб-бар — «Навигация 4-раунд» (Figma 02 «Навигация — 4-раунд», Патша 2026-12-11):
// • Бір қалқымалы капсула (64 биік, бұрыш 32, ені ≤ 360, шетінен 12): Басты · Таңдаулы · [QR] · Пакеттерім · Профиль.
//   Карта табы алынды — карта басты бет пен санат беттеріндегі «Картада» батырмасынан ашылады.
// • QR — ортада, қара дөңгелек 48 (A нұсқасы). Индикатор 64×46 (Claude пішіні, Патша 2026-12-11) оған ешқашан тимейді:
//   шеті QR-дан кемі 4 нүкте алыс, созылуы QR жағына қарай кесіледі, ал QR үстінде индикатор сөнеді.
// • Басқанда (TAP_MODE = 'fade') индикатор жүгірмейді: ескі орнында сөніп, жаңасында пайда болады — белгішелер де жайлап
//   ағарып/қараяды (Claude-тағыдай). Бұрынғы «жүгіретін» нұсқа сақталды: TAP_MODE = 'run'.
// • Сырғытқанда индикатор саусақтың артынан серіппемен ереді: баяу жүргізсе — дәл астында, жылдам сілтесе — кешігіп қуады
//   және жылдамдығына қарай ұзарады (биіктігі өзгермейді, ені 1,8 есеге дейін) — Claude видеосынан өлшенді (Патша 2026-12-11). Белгішелер мен атау көпіршігі саусақты ҚУМАЙДЫ (Патша 2026-12-11, Claude үлгісі —
//   «threshold / snap»): индикатор келесі слоттың жартысынан өткенде ғана қара күй сол табқа 0,3 с-та ауысады (Material 3 стандарты;
//   саусақ жақындағанда көрші белгіше алдын ала сәл ғана қараяды), саусақ астындағы белгіше ×1,15 үлкейеді, көпіршік те
//   сол табтың үстіне түзу секіреді; кері қайтса — сол шекарадан кері. QR-ға әкелсе — үстінде «QR» көпіршігі, QR батырмасы үлкейіп,
//   белгішесі сәл бұрылады; жіберсе — сканер ашылады. Белгішенің өз қимылы сырғыту кезінде ойнамайды — тек жібергенде (Claude).
// • Сканер ашық кезде де осы навигация тұрады (ScannerTabBar): QR «таңдалған» — сыртында жұқа сақина.
// • Атау көпіршігі: биіктігі 32, жазу 13 semibold, екі жағынан 14. Діріл жоқ (Патша 2026-12-11).
//   Пайда болғанда белгішеден «шығып» келеді: 0,72 → 1 үлкейіп, 10 нүкте төменнен көтеріліп, 170 мс-та айқындалады.
//   Табтан табқа асықпай сырғиды (серіппе, ~0,4 с) — бұрынғыдай жалт етпейді (Claude үлгісі).
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, FadeIn, FadeOut, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue,
  withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

/** Басқандағы ауысу: 'fade' — ескі орнында сөніп, жаңасында пайда болады (Патша 2026-12-11); 'run' — бұрынғы жүгіретін индикатор */
export const TAP_MODE: 'fade' | 'run' = 'fade';

type Kind = 'home' | 'fav' | 'cards' | 'profile';
const TABS: Record<string, { label: string; kind: Kind; icon: IconName; iconOn: IconName; href: string }> = {
  index: { label: 'Басты', kind: 'home', icon: 'tabHome', iconOn: 'tabHomeOn', href: '/' },
  favorites: { label: 'Таңдаулы', kind: 'fav', icon: 'tabHeart', iconOn: 'tabHeartOn', href: '/favorites' },
  packs: { label: 'Пакеттерім', kind: 'cards', icon: 'tabCards', iconOn: 'tabCardsOn', href: '/packs' },
  profile: { label: 'Профиль', kind: 'profile', icon: 'tabProfile', iconOn: 'tabProfileOn', href: '/profile' },
};
/** Таб-бар реті (сканер экранындағы көшірмесі де осыны қолданады) */
export const TAB_ORDER = ['index', 'favorites', 'packs', 'profile'] as const;
const EDGE = 12, PAD = 8, MAX_W = 360, PILL_W = 64, PILL_H = 46, ICON = 22, SCAN = 2, QR_D = 48, GAP = 4;
export const TAB_BAR_HEIGHT = 64;
/** Экран астынан таб-бардың үстіңгі шетіне дейін (тізімдердің астыңғы шегінісі, «Картада» батырмасы үшін) */
export const tabBarSpace = (bottomInset: number) => Math.max(bottomInset, 12) + TAB_BAR_HEIGHT;
const SNAP = { damping: 14, stiffness: 300, mass: 0.7 }; // индикатор: сәл серпіліп отырады
const JELLY = { damping: 22, stiffness: 260 }; // ұзаруы: тербелмей жайлап қайтады
// Сырғытқанда индикатор саусақты осы серіппемен қуады: кешігуі ≈ 50 мс × жылдамдық (баяуда білінбейді, жылдам сілтесе 1–2 таб артта)
const FOLLOW = { stiffness: 900, damping: 48, mass: 1 };
// Атау көпіршігінің табтан табқа сырғуы: кризистік сөндірілген серіппе — асықпай бастап, ~0,4 с-та тоқтайды (Claude)
const GLIDE = { stiffness: 180, damping: 27, mass: 1 };
const STRETCH_MAX = 0.8; // жылдам сырғытқанда ені +80%-ке дейін
const PILL_INSET = 6; // индикатор капсула ішкі шетіне осыдан жақын бармайды
const TAB_H = 48; // басу аймағы (индикатордан тәуелсіз)
const BOUNCE = { damping: 9, stiffness: 260, mass: 0.6 }; // белгіше қимылы: тербеліп барып тоқтайды
const POP = { damping: 10, stiffness: 320, mass: 0.6 }; // QR батырмасы
const PREVIEW = 0.3; // сырғытқанда көрші белгішенің алдын ала қараюы (ең көбі)
const HOVER_GROW = 0.15; // сырғытқанда саусақ астындағы белгішенің үлкеюі

/** Таб нөмірі → капсуладағы орын (ортаңғы 2-орын — QR) */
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
  const { c, scheme } = useTheme();
  const { t } = useT();
  const { width } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const capW = Math.min(MAX_W, width - 2 * EDGE);
  const capLeft = (width - capW) / 2;
  const slot = (capW - 2 * PAD - 2) / 5; // 2 — жиек
  const n = names.length;
  const xOf = (i: number) => PAD + slotOf(Math.max(0, i)) * slot + slot / 2; // таб ортасы
  const scanX = PAD + SCAN * slot + slot / 2;
  const innerW = capW - 2; // капсула іші (жиексіз)
  const at = useSharedValue(active); // индикатор қазір тұрған таб
  const px = useSharedValue(xOf(active));
  const vis = useSharedValue(active >= 0 ? 1 : 0); // негізгі индикатордың көрінуі
  const gx = useSharedValue(0); // сөніп бара жатқан «елес» индикатор (fade)
  const gop = useSharedValue(0);
  const grow = useSharedValue(1); // пайда болғанда 0,86 → 1
  const lift = useSharedValue(0);
  const stretch = useSharedValue(0);
  const qs = useSharedValue(1); // QR масштабы
  const qrot = useSharedValue(0); // QR белгішесінің бұрылуы (°)
  const dragging = useSharedValue(false);
  // Сырғыту кезіндегі «секіретін» таңдау: hx — белгішелер мен көпіршік қарайтын слот ортасы (шекарадан өткенде 0,15 с-та ауысады),
  // snapMix — 1: белгішелер hx-ке қарайды (сырғыту), 0: индикатордың өзіне (басу, сөніп-пайда болу). Жібергенде 0-ге жайлап қайтады.
  const hx = useSharedValue(xOf(active));
  const snapMix = useSharedValue(0);
  // QR-ға жақындағанда индикатор сөнеді (0 — QR үстінде, 1 — көрші табта); белгішелердің қоюлығы да соған еседі
  const offQr = useDerivedValue(() => Math.max(0, Math.min(1, (Math.abs(px.get() - scanX) - QR_D / 2) / (slot / 2))));
  const hover = useSharedValue(-1); // сырғыту кезіндегі слот (0..4, 2 — QR)
  const fx = useSharedValue(0); // саусақтың нақты орны (индикатор оны серіппемен қуады; таңдау осыған қарай)
  const bx = useSharedValue(xOf(active)); // атау көпіршігінің ортасы (табтан табқа GLIDE серіппесімен сырғиды)
  const [tip, setTip] = useState(-1); // атауы көрсетіліп тұрған: −1 — жоқ, 4 — QR
  const [focus, setFocus] = useState(active); // қимылын ойнайтын белгіше
  const [tick, setTick] = useState(0); // әр өсу — focus белгішесі қимылын бір рет ойнайды (тек басқанда / жібергенде)
  const held = useRef(-1); // ұзақ басылған таб: жібергенде сол бетке өтеміз
  const [seen, setSeen] = useState(active); // бет ауысса — қимыл жаңа бетте (рендер кезінде түзетеміз, эффектісіз)
  if (seen !== active) { setSeen(active); if (active >= 0 && focus !== active) { setFocus(active); setTick((v) => v + 1); } }

  const run = (i: number) => {
    at.set(i);
    px.set(reduce ? withTiming(xOf(i), { duration: 120 }) : withSpring(xOf(i), SNAP));
    vis.set(withTiming(1, { duration: 120 }));
  };
  // Ескі орнында сөніп, жаңасында пайда болу (Claude): екеуі бір уақытта — елес сөнеді, жаңасы өседі
  const fade = (i: number) => {
    const from = at.get();
    at.set(i);
    if (from >= 0 && vis.get() > 0.01) { gx.set(px.get()); gop.set(vis.get() * offQr.get()); /* QR үстінде елес болмайды */ gop.set(withTiming(0, { duration: reduce ? 80 : 220, easing: Easing.out(Easing.quad) })); }
    px.set(xOf(i));
    vis.set(0);
    vis.set(withTiming(1, { duration: reduce ? 80 : 200, easing: Easing.out(Easing.quad) }));
    grow.set(reduce ? 1 : 0.86);
    if (!reduce) grow.set(withSpring(1, SNAP));
  };
  const hide = () => { at.set(-1); vis.set(withTiming(0, { duration: 160 })); };
  const moveTo = (i: number) => { if (i < 0) hide(); else if (TAP_MODE === 'fade') fade(i); else run(i); };
  // Сырттан ауысса (мыс. «Ұсыныстарды көру» → Басты) — сол бетке; басқанда бұрын қозғалған болсақ — ештеңе істемейміз
  useEffect(() => { if (!dragging.get() && at.get() !== active) moveTo(active); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (at.get() >= 0) px.set(xOf(at.get())); }, [slot]); // eslint-disable-line react-hooks/exhaustive-deps

  const press = (v: number) => { lift.set(withTiming(v, { duration: v ? 120 : 180 })); };
  const goTo = (i: number) => {
    setTip(-1);
    if (i < 0 || i >= n) return;
    setFocus(i); setTick((v) => v + 1); // қимыл тек осында: басқанда немесе саусақ жіберілгенде (Claude)
    onTab(i);
  };
  const tapTab = (i: number) => { if (at.get() !== i) moveTo(i); goTo(i); };
  const qrPop = () => {
    if (reduce) return;
    qs.set(withSequence(withTiming(1.12, { duration: 90 }), withSpring(1, POP)));
    qrot.set(withSequence(withTiming(-10, { duration: 90 }), withSpring(0, POP)));
  };
  const openScan = () => { setTip(-1); if (!scanOn) onScan(); };
  // Шекарадан өткенде қара күйдің ауысуы: Material 3 стандарты — 300 мс, «standard» қисығы (0.2, 0, 0, 1).
  // Бұрын 150 мс еді — сұр бастап толық қараюы тым жылдам көрінді (Патша 2026-12-11).
  const HOP = { duration: 300, easing: Easing.bezier(0.2, 0, 0, 1) };
  // Сырғытқанда тек атау көпіршігі ауысады; белгіше қимылы ОЙНАМАЙДЫ — ол саусақ жіберілгенде ғана (Claude үлгісі)
  const onHover = (sl: number) => {
    if (sl === SCAN) { setTip(4); return; }
    setTip(sl > SCAN ? sl - 1 : sl);
  };

  // Ұзаруы: индикатор саусақтан қаншалық қалып қойса, соншалық ұзарады (тек ені, биіктігі тұрақты — Claude). Кешігу ≈ 0,053 с × жылдамдық:
  // ~300 нүкте/с-қа дейін (кешігу 16-ға дейін) ұзармайды, ~1400 нүкте/с-та +80%. Саусақ кенет тоқтаса да индикатор жеткен сайын қысқарады.
  useAnimatedReaction(() => (dragging.get() ? Math.abs(fx.get() - px.get()) : -1), (lag) => {
    if (reduce || lag < 0) return;
    stretch.set(Math.min(STRETCH_MAX, Math.max(0, lag - 16) / 75));
  });

  // Сырғыту UI-ағында (worklet): ішінде тек сандар, JS-ке — scheduleOnRN арқылы. 5 слот: табтар + ортада QR.
  const slots = [0, 1, 2, 3, 4].map((k) => PAD + k * slot + slot / 2);
  const minX = slots[0], maxX = slots[4];
  const nearest = (x: number) => {
    'worklet';
    let best = 0, d = Infinity;
    for (let k = 0; k < slots.length; k++) { const v = Math.abs(slots[k] - x); if (v < d) { d = v; best = k; } }
    return best;
  };
  const tabOfSlot = (sl: number) => { 'worklet'; return sl > SCAN ? sl - 1 : sl; };
  const pan = Gesture.Pan().activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onStart((e) => {
      dragging.set(true);
      lift.set(withTiming(1, { duration: 120 }));
      const x = Math.min(maxX, Math.max(minX, e.x - 1)); // 1 — капсула жиегі
      // Саусақ басқа жерде болса — индикатор ескі орнында сөніп, саусақ астында пайда болады
      if (Math.abs(x - px.get()) > 4) { gx.set(px.get()); gop.set(vis.get() * offQr.get()); gop.set(withTiming(0, { duration: 180 })); }
      px.set(x); fx.set(x);
      vis.set(withTiming(1, { duration: 120 }));
      const sl = nearest(x); hover.set(sl);
      hx.set(slots[sl]); bx.set(slots[sl]); snapMix.set(1); // бірден: әйтпесе бастапқы сәтте көрші белгіше сұрғылт жыпылықтайды
      if (sl === SCAN) { qs.set(withSpring(1.12, POP)); qrot.set(withSequence(withTiming(-8, { duration: 90 }), withSpring(0, POP))); }
      scheduleOnRN(onHover, sl);
    })
    .onUpdate((e) => {
      const x = Math.min(maxX, Math.max(minX, e.x - 1));
      fx.set(x);
      // Индикатор саусақты серіппемен қуады: жылдам сілтесе кешігеді, баяуда астында тұрады; жылдамдыққа қарай ұзарады
      px.set(reduce ? x : withSpring(x, FOLLOW));
      const sl = nearest(x);
      if (sl !== hover.get()) {
        if (sl === SCAN) { qs.set(withSpring(1.12, POP)); qrot.set(withSequence(withTiming(-8, { duration: 90 }), withSpring(0, POP))); }
        else if (hover.get() === SCAN) qs.set(withSpring(1, POP));
        hover.set(sl);
        hx.set(reduce ? slots[sl] : withTiming(slots[sl], HOP)); // шекарадан өтті — қара күй жаңа табқа ауысады
        bx.set(reduce ? slots[sl] : withSpring(slots[sl], GLIDE)); // көпіршік асықпай сырғиды
        scheduleOnRN(onHover, sl);
      }
    })
    .onEnd(() => {
      const sl = nearest(fx.get()); // таңдау — саусақ қай жерде жіберілсе, сол (индикатор кешігіп келе жатса да)
      if (sl === SCAN) {
        // QR-да жіберді: сканер ашылады, индикатор бұрынғы табына оралады
        qs.set(withSpring(1, POP));
        scheduleOnRN(dropOnScan);
      } else {
        px.set(withSpring(slots[sl], SNAP));
        scheduleOnRN(dropOn, tabOfSlot(sl));
      }
    })
    .onFinalize(() => {
      dragging.set(false);
      hover.set(-1);
      snapMix.set(withTiming(0, { duration: 260 })); // индикатор слотқа отырғанда екі есеп бірдей — ауысу білінбейді
      lift.set(withTiming(0, { duration: 180 }));
      stretch.set(withSpring(0, JELLY));
      scheduleOnRN(setTip, -1);
    });
  function dropOn(i: number) { at.set(i); goTo(i); }
  function dropOnScan() { openScan(); moveTo(active); }

  // Индикатор: ені мен орны QR-ға қарай кесіледі (QR шетінен GAP-тен жақын бармайды), QR үстінде сөнеді.
  // Басқанда ені +10%, биіктігі +5%; сырғытқанда тек ені ұзарады, ұзарған сайын сәл ағарады (Claude)
  const pill = useAnimatedStyle(() => {
    const l = lift.get(), j = stretch.get(), g = grow.get(), x = px.get();
    const w = PILL_W * (1 + l * 0.1 + j) * g;
    const h = PILL_H * (1 + l * 0.05) * g;
    let left = x - w / 2, right = x + w / 2;
    const r = (QR_D / 2) * qs.get() + GAP;
    if (x < scanX) right = Math.min(right, scanX - r); else left = Math.max(left, scanX + r);
    left = Math.max(left, PILL_INSET); right = Math.min(right, innerW - PILL_INSET); // ұзарғанда капсула шетінен шықпайды
    return {
      opacity: vis.get() * offQr.get() * (1 - 0.2 * j),
      width: Math.max(0, right - left),
      height: h,
      transform: [{ translateX: left }, { translateY: (PILL_H - h) / 2 }],
    };
  });
  const ghost = useAnimatedStyle(() => ({ opacity: gop.get(), transform: [{ translateX: gx.get() - PILL_W / 2 }] }));
  const qrSt = useAnimatedStyle(() => ({ transform: [{ scale: qs.get() }] }));
  const qrIconSt = useAnimatedStyle(() => ({ transform: [{ rotate: `${qrot.get()}deg` }] }));
  const dark = scheme === 'dark';

  const tabBtn = (i: number) => {
    const name = names[i];
    const meta = name ? TABS[name] : undefined;
    if (!meta) return null;
    return (
      <Pressable
        key={name}
        testID={`tab-${name}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: i === active }}
        accessibilityLabel={t(meta.label)}
        scaleTo={0.94}
        delayLongPress={350}
        onPressIn={() => { if (TAP_MODE === 'run') { run(i); press(1); } else if (at.get() === i) press(1); }}
        onLongPress={() => { held.current = i; hx.set(xOf(i)); bx.set(xOf(i)); setTip(i); }}
        onPressOut={() => { if (!dragging.get()) press(0); if (held.current === i) { held.current = -1; tapTab(i); } }}
        onPress={() => tapTab(i)}
        style={[s.tab, { width: slot }]}
      >
        <TabIcon x={px} vis={vis} offQr={offQr} gx={gx} gop={gop} lift={lift} hx={hx} mix={snapMix} cx={xOf(i)} slot={slot} play={focus === i} tick={tick} kind={meta.kind} icon={meta.icon} iconOn={meta.iconOn} />
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(ins.bottom, 12) }]}>
      <View style={[s.shadow, { shadowOpacity: dark ? 0.5 : 0.1, shadowColor: c.shadow }]}>
        <GestureDetector gesture={pan}>
          <View style={[s.capsule, { width: capW, backgroundColor: c.surface, borderColor: c.line }]}>
            <Animated.View style={[s.pill, { width: PILL_W, backgroundColor: c.tabPill }, ghost]} />
            <Animated.View style={[s.pill, { backgroundColor: c.tabPill }, pill]} />
            {tabBtn(0)}
            {tabBtn(1)}
            {/* QR — ортада, басты әрекет: қара дөңгелек 48. Сканер ашық — сыртында сақина */}
            <Pressable testID="tab-scan" accessibilityRole="button" accessibilityState={{ selected: !!scanOn }} accessibilityLabel={t('Сканер')}
              onPress={() => { qrPop(); openScan(); }} delayLongPress={350} scaleTo={0.94}
              onLongPress={() => setTip(4)} onPressOut={() => setTip((v) => (v === 4 ? -1 : v))}
              style={[s.tab, { width: slot }]}>
              {scanOn ? <View pointerEvents="none" style={[s.ring, { borderColor: c.ink }]} /> : null}
              <Animated.View style={[s.scan, { backgroundColor: c.ink }, qrSt]}>
                <Animated.View style={qrIconSt}><Icon name="qr" size={22} color="bg" /></Animated.View>
              </Animated.View>
            </Pressable>
            {tabBtn(2)}
            {tabBtn(3)}
            {tip >= 0 && (tip === 4 || names[tip]) ? (
              <Bubble label={tip === 4 ? 'QR' : t(TABS[names[tip]].label)} x={tip === 4 ? undefined : bx} fixedX={scanX}
                lo={EDGE - capLeft} hi={width - EDGE - capLeft} />
            ) : null}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

// Атау көпіршігі: капсуладан 12 жоғары, ортасы индикатордың үстінде. Ені жазуына қарай серіппемен өзгереді.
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
    w.set(w.get() === 0 || reduce ? bw : withSpring(bw, { damping: 18, stiffness: 320, mass: 0.6 }));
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

// Таб белгішесі: үш қабат — сұр сызық, толған сұр, толған қара. Қоюлығы (k) — негізгі индикатордың жақындығы × көрінуі
// және сөніп бара жатқан елестің жақындығы × мөлдірлігі (қайсысы үлкен). Сондықтан басқанда ескі белгіше жайлап ағарады.
function TabIcon({ x, vis, offQr, gx, gop, lift, hx, mix, cx, slot, play, tick, kind, icon, iconOn }: {
  x: SharedValue<number>; vis: SharedValue<number>; offQr: SharedValue<number>; gx: SharedValue<number>; gop: SharedValue<number>; lift: SharedValue<number>;
  hx: SharedValue<number>; mix: SharedValue<number>;
  cx: number; slot: number; play: boolean; tick: number; kind: Kind; icon: IconName; iconOn: IconName;
}) {
  const reduce = useReducedMotion();
  const a = useSharedValue(0); // қимыл: 0 — тыныш
  // Қимыл tick өскенде ғана (басу / саусақты жіберу); сырғыту кезінде focus өзгермейді — қимыл жоқ
  useEffect(() => {
    if (tick === 0 || !play || reduce) return;
    const e = Easing.out(Easing.quad);
    if (kind === 'home') a.set(withSequence(withTiming(-0.16, { duration: 90, easing: e }), withSpring(0, BOUNCE)));
    else if (kind === 'fav') a.set(withSequence(withTiming(0.25, { duration: 110, easing: e }), withSpring(0, BOUNCE))); // жүрек «соғады»
    else if (kind === 'cards') a.set(withSequence(withTiming(1, { duration: 120, easing: e }), withSpring(0, BOUNCE)));
    else a.set(withSequence(withTiming(-14, { duration: 100, easing: e }), withSpring(0, { ...BOUNCE, damping: 6 })));
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Shared value-ларды стиль worklet-інің өзінде оқимыз — сонда ғана индикатор жылжығанда стиль қайта есептеледі
  const near = (xv: number, wk: number) => { 'worklet'; return Math.max(0, Math.min(1, 1 - Math.abs(xv - cx) / (slot * (1 + 0.45 * wk)))); };
  // Қоюлық: барлық shared value стиль worklet-інің ӨЗІНДЕ оқылады (ішкі функцияда оқылса, Reanimated тәуелділікті көрмей, стиль жаңармайды)
  // Сырғытқанда (m → 1) қоюлық индикатордың нақты орнына емес, «секіретін» hx-ке қарайды — белгіше саусақты қумайды
  // Сырғытқанда: саусақ жақындаған сайын белгіше сәл ғана (≤ 30%) қараяды, шекарадан өткенде hx арқылы 300 мс-та толық қараяды
  const kOf = (xv: number, l: number, v: number, q: number, g: number, go: number, h: number, m: number) => {
    'worklet';
    const free = Math.max(near(xv, l) * v * q, near(g, 0) * go);
    return m <= 0 ? free : free * (1 - m) + Math.max(near(h, 0), PREVIEW * near(xv, 0) * q) * m;
  };
  // Сырғытқанда саусақ тұрған таб белгішесі сәл үлкейеді (×1,15); жібергенде орнына қайтып, сосын өз қимылын ойнайды
  const move = useAnimatedStyle(() => {
    const v = a.get();
    const z = 1 + HOVER_GROW * near(hx.get(), 0) * mix.get() * lift.get();
    if (kind === 'home') return { transform: [{ scale: z }, { translateY: -v * 10 }, { scaleY: 1 + v }, { scaleX: 1 - v * 0.5 }] };
    if (kind === 'fav') return { transform: [{ scale: z * (1 + v) }] };
    if (kind === 'cards') return { transform: [{ scale: z }, { translateX: v * 2.5 }, { translateY: -v * 2.5 }] };
    return { transform: [{ scale: z }, { rotate: `${v}deg` }] };
  });
  const line = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, kOf(x.get(), lift.get(), vis.get(), offQr.get(), gx.get(), gop.get(), hx.get(), mix.get()) * 2.5) }));
  const grey = useAnimatedStyle(() => ({ opacity: Math.min(1, kOf(x.get(), lift.get(), vis.get(), offQr.get(), gx.get(), gop.get(), hx.get(), mix.get()) * 2.5) }));
  const ink = useAnimatedStyle(() => { const k = kOf(x.get(), lift.get(), vis.get(), offQr.get(), gx.get(), gop.get(), hx.get(), mix.get()); return { opacity: k * k * (3 - 2 * k) }; });
  return (
    <Animated.View style={[{ width: ICON, height: ICON }, move]}>
      <Animated.View style={[StyleSheet.absoluteFill, line]}><Icon name={icon} size={ICON} color="tabOff" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, grey]}><Icon name={iconOn} size={ICON} color="tabOff" on="tabPill" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, ink]}><Icon name={iconOn} size={ICON} color="ink" on="tabPill" /></Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  shadow: { borderRadius: 32, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  capsule: { height: TAB_BAR_HEIGHT, borderRadius: 32, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD },
  pill: { position: 'absolute', left: 0, top: (TAB_BAR_HEIGHT - 2 - PILL_H) / 2, height: PILL_H, borderRadius: PILL_H / 2 },
  tab: { height: TAB_H, alignItems: 'center', justifyContent: 'center' },
  scan: { width: QR_D, height: QR_D, borderRadius: QR_D / 2, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: QR_D + 8, height: QR_D + 8, borderRadius: (QR_D + 8) / 2, borderWidth: 2 },
  tipAnchor: { position: 'absolute', left: 0, right: 0, bottom: TAB_BAR_HEIGHT + 12, height: 32 },
  measure: { position: 'absolute', left: 0, top: 0, opacity: 0, flexDirection: 'row', width: 400 },
  bubble: { position: 'absolute', left: 0, top: 0, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
