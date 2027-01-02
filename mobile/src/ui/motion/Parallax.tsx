// Параллакс тақырып (Reacticx «Parallax Header» негізінде, MIT, rit3zh/reacticx; Патша, 2026-12-04: «толыққанды ұсыныс бетіне қой»).
// Не істейді:
//  • төмен тартқанда — сурет жоғарғы шетінен бекітулі күйде созылып үлкейеді (iOS — жүйелік серпіліс; Android мен веб — өз «резеңке» тартуымыз,
//    өйткені Android ScrollView теріс offset бермейді: саусақ қозғалысы тек бет ең жоғарыда тұрғанда оқылады);
//  • жоғары айналдырғанда — сурет баяу (0,5×) кетеді, үстінен қараңғылау түседі (тереңдік);
//  • жоғарғы шетте жұмсақ градиент + фото тұрғанда ақ сағат/батарея (ParallaxBar photo) — кез келген суретте оқылады;
//  • батырмалар — Duet тұтас дөңгелектер ($elevated, 44 × k); бет тақырыбы жолақ астына кірген сәтте жоғарғы шетке жұмсақ «scroll edge»
//    градиенті түсіп, ортада атауы шығады (iOS 26 навигация жолағы).
// Reduce Motion: созылу мен параллакс жоқ, жолақ бірден ауысады.
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Platform, StyleSheet, View, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '../primitives/Icon';
import type { IconName } from '../primitives/iconData';
import { Pressable } from '../primitives/Pressable';
import { sc } from '../layout/scale';
import { Text } from '../primitives/Text';
import { alpha, fixed } from '@/theme/tokens';

export const BAR = 52; // жолақтың биіктігі (қауіпсіз аймақтан төмен)
const PULL_MAX = 220; // «резеңке» шегі: саусақ қанша тартса да сурет одан артық созылмайды
const SPRING = { damping: 22, stiffness: 260, mass: 0.9 };
const OWN_PULL = Platform.OS !== 'ios';

export type ParallaxState = {
  y: SharedValue<number>; // айналдыру offset-і (iOS-та тартқанда теріс)
  pull: SharedValue<number>; // Android/веб тартуы (≥ 0)
  onScroll: ReturnType<typeof useAnimatedScrollHandler> | ((e: NativeSyntheticEvent<NativeScrollEvent>) => void);
  touch: Pick<ScrollViewProps, 'onTouchStart' | 'onTouchMove' | 'onTouchEnd' | 'onTouchCancel'>;
  gesture: ReturnType<typeof Gesture.Simultaneous> | null; // Android: тарту ScrollView-мен қатар (PullArea)
  heroStyle: ReturnType<typeof useAnimatedStyle>;
  shadeStyle: ReturnType<typeof useAnimatedStyle>;
  contentStyle: ReturnType<typeof useAnimatedStyle>;
};

// hero — сурет биіктігі (SharedValue: бет өлшенген соң өзгеруі мүмкін)
export function useParallax(hero: SharedValue<number>): ParallaxState {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  const pull = useSharedValue(0);
  const animated = useAnimatedScrollHandler((e) => { y.set(e.contentOffset.y); });
  // Веб: Reanimated-тің scroll өңдеушісі веб-ScrollView оқиғасын алмайды — қарапайым JS өңдеуші (тек тексеру/веб нұсқа үшін)
  const onScroll = Platform.OS === 'web' ? ((e: NativeSyntheticEvent<NativeScrollEvent>) => { y.set(e.nativeEvent.contentOffset.y); }) : animated;

  // Android «резеңке»: бет ең жоғарыда тұрып төмен тартқанда — 1 − e^(−x/c) қисығымен (басында жеңіл, соңында қатты).
  // Шикі touch оқиғалары (GestureDetector ScrollView-дің scroll оқиғасын бұзады): ScrollView өз айналдыруын жалғастыра береді.
  const start = useRef<number | null>(null);
  // веб TouchEvent-те pageY — touches[0]-де; нативте — nativeEvent-те
  const py = (e: GestureResponderEvent) => (e.nativeEvent as unknown as { touches?: { pageY: number }[] }).touches?.[0]?.pageY ?? e.nativeEvent.pageY;
  // Android: саусақ жылжи бастағанда жүйелік ScrollView сенсорды өзіне алады да, JS-ке «touchcancel» жібереді — шикі оқиғалармен
  // тарту бірден 0-ге түсіп, «қатып қалатын» (Патша, 20.12). Сондықтан Android-та тарту RNGH Pan арқылы, ScrollView-дің өз жесімен қатар оқылады.
  const armed = useSharedValue(false);
  const gesture = useMemo(() => {
  if (Platform.OS !== 'android') return null;
  const native = Gesture.Native();
  const pan = Gesture.Pan().activeOffsetY([-8, 8]).failOffsetX([-16, 16])
    .onBegin(() => { armed.set(!reduce && y.get() <= 0.5); })
    .onUpdate((e) => {
      if (!armed.get()) return;
      const d = e.translationY;
      if (d <= 0) { if (pull.get() !== 0) pull.set(0); if (y.get() > 0.5) armed.set(false); return; }
      pull.set(PULL_MAX * (1 - Math.exp(-d / (PULL_MAX * 1.6))));
    })
    .onFinalize(() => { armed.set(false); if (pull.get() > 0) pull.set(withSpring(0, SPRING)); });
  return Gesture.Simultaneous(native, pan);
  }, [reduce, armed, pull, y]);
  const touch = Platform.OS !== 'web' ? {} : {
    onTouchStart: (e: GestureResponderEvent) => { start.current = OWN_PULL && !reduce && y.get() <= 0.5 ? py(e) : null; },
    onTouchMove: (e: GestureResponderEvent) => {
      if (start.current == null) return;
      const d = py(e) - start.current;
      if (d <= 0) { if (pull.get() !== 0) pull.set(0); if (y.get() > 0.5) start.current = null; return; }
      pull.set(PULL_MAX * (1 - Math.exp(-d / (PULL_MAX * 1.6))));
    },
    onTouchEnd: () => { start.current = null; if (pull.get() > 0) pull.set(withSpring(0, SPRING)); },
    onTouchCancel: () => { start.current = null; if (pull.get() > 0) pull.set(withSpring(0, SPRING)); },
  };

  const heroStyle = useAnimatedStyle(() => {
    if (reduce) return { transform: [] };
    const H = hero.get();
    const sy = y.get();
    const s = Math.max(-sy, pull.get()); // созылу (px)
    if (s > 0) return { transform: [{ translateY: -s / 2 }, { scale: 1 + s / H }] }; // жоғарғы шеті экран басында қалады
    return { transform: [{ translateY: Math.min(sy, H) * 0.5 }] };
  });
  const shadeStyle = useAnimatedStyle(() => ({ opacity: reduce ? 0 : interpolate(y.get(), [0, hero.get()], [0, 0.45], Extrapolation.CLAMP) }));
  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.get() }] }));
  return { y, pull, onScroll, touch, gesture, heroStyle, shadeStyle, contentStyle };
}

// Сурет үстіндегі қабаттар: жоғарғы градиент + айналдырғанда түсетін қараңғылау. Сурет контейнерінің ішіне қойылады.
export function HeroOverlay({ top, shadeStyle }: { top: number; shadeStyle: ReturnType<typeof useAnimatedStyle> }) {
  return (
    <>
      <LinearGradient pointerEvents="none" colors={[alpha(fixed.black, 0.48), alpha(fixed.black, 0)]} style={[StyleSheet.absoluteFill, { bottom: undefined, height: top + 72 }]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fixed.black }, shadeStyle]} />
    </>
  );
}

// Жоғарғы жолақ (iOS 26 сияқты, Патша 2026-12-04 «дәл айфондікіндей», 35-құжат 1.2–1.3): батырмалар ӘРҚАШАН шыны дөңгелек
// (суреттің үстінде де, мазмұнның үстінде де — Apple-дің өз қосымшаларындағыдай); тұтас жолақ жоқ. Бет тақырыбы жолақ астына
// кірген сәтте жоғарғы шетке «scroll edge» түседі — фон түсінен мөлдірге ауысатын жұмсақ градиент (мазмұн батырмалардың астында
// оқылмай қалмас үшін) және ортада атауы жоғары жылжып шығады.
// Шыны батырмалар ешқашан opacity арқылы жасырылмайды (iOS 26 қатесі, ui/Glass) — градиент пен атау ғана мөлдірленеді.
// Duet (27-блок, 05 «Ұсыныс беті» 832:6373, 08 «Мекеме беті» 834:4863): батырмалар — тұтас $elevated дөңгелектер 44 (шыны емес),
// қауіпсіз аймақтан 4 төмен, шетінен 16; оң жақтағы әрекеттер бөлек дөңгелектер, арасы gap (ұсыныс — 8, мекеме — 4). Бәрі бет масштабымен k.
type BarAction = { icon: IconName; label: string; onPress: () => void; testID?: string; render?: ReactNode; selected?: boolean };
/** Фото экранның басында тұрғанда телефонның сағаты мен батареясы ақ: қара фотода қара белгілер көрінбейтін (Патшаның скриншоты, 2026-12-26).
 *  Бет жолақтың астына кіргенде — тақырыптың өз түсі (түбірдегі StatusBar). Бет фокуста болмаса — ештеңе өзгертпейді. */
function PhotoStatusBar({ y, from }: { y: SharedValue<number>; from: SharedValue<number> | number }) {
  const [over, setOver] = useState(true);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useAnimatedReaction(() => y.get() <= (typeof from === 'number' ? from : from.get()) + 20, (v, prev) => { if (v !== prev) scheduleOnRN(setOver, v); }, [from]);
  return over && focused ? <StatusBar style="light" /> : null;
}

export function ParallaxBar({ y, from, top, title, extra, onBack, action, actions, idPrefix, k = 1, gap = 8, iconSize = 22, photo }: {
  y: SharedValue<number>; from: SharedValue<number> | number; top: number; title: string; extra?: string;
  onBack: () => void; action?: BarAction | null; actions?: BarAction[]; idPrefix?: string; k?: number; gap?: number; iconSize?: number; photo?: boolean;
}) {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  const fromV = typeof from === 'number' ? null : from;
  // Бір прогресс мәні (0…1); стильдер тікелей соны оқиды (ішкі worklet-функция арқылы оқылса, веб mapper тәуелділікті көрмейді)
  const pv = useDerivedValue(() => {
    const f = fromV ? fromV.get() : (from as number);
    return reduce ? (y.get() > f + 20 ? 1 : 0) : interpolate(y.get(), [f, f + 40], [0, 1], Extrapolation.CLAMP);
  });
  const edgeSt = useAnimatedStyle(() => ({ opacity: pv.get() }));
  // Дөңгелектер ертерек ауысады: ақ парақ фотоның орнына батырмалардың астына кірген сәтте (атаудан шамамен 80–40 бұрын)
  const circleSt = useAnimatedStyle(() => {
    const f = fromV ? fromV.get() : (from as number);
    return { opacity: reduce ? (y.get() > f - 60 ? 1 : 0) : interpolate(y.get(), [f - 80, f - 40], [0, 1], Extrapolation.CLAMP) };
  });
  const titleSt = useAnimatedStyle(() => ({ opacity: pv.get(), transform: [{ translateY: (1 - pv.get()) * 10 }] }));
  const list = actions ?? (action ? [action] : []);
  // «Scroll edge»: жолақтың өзі (сағат жолағы + батырмалар қатары) толық фон түсінде, мөлдірленуі тек жолақтың АСТЫНДА басталады.
  // Бұрын түс биіктіктің 62%-ында-ақ мөлдірлене бастайтын — атау мен батырмалар қатарының төменгі жартысынан мазмұн
  // («Pay in installments» сияқты) көрініп тұратын (Патшаның скриншоты, 2026-12-24).
  const solid = top + sc(BAR, k), fade = sc(24, k);
  return (
    <View style={[s.wrap, { height: solid }]} pointerEvents="box-none">
      {photo ? <PhotoStatusBar y={y} from={from} /> : null}
      <Animated.View pointerEvents="none" style={[s.edge, { height: solid + fade }, edgeSt]}>
        <LinearGradient colors={[c.dBg, c.dBg, withAlpha(c.dBg, 0)]} locations={[0, solid / (solid + fade), 1]} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View style={[s.row, { paddingTop: top, paddingHorizontal: sc(16, k), gap: sc(8, k) }]} pointerEvents="box-none">
        <View style={s.side}>
          <Circle k={k} iconSize={iconSize} onPage={circleSt} a={{ icon: 'back', label: t('Артқа'), onPress: onBack, testID: idPrefix ? `${idPrefix}-back` : undefined }} />
        </View>
        <Animated.View style={[s.mid, titleSt]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text type="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</Text>
          {extra ? <Text type="bodyStrong">{extra}</Text> : null}
        </Animated.View>
        <View style={[s.side, { justifyContent: 'flex-end', gap: sc(gap, k) }]}>
          {list.length ? list.map((a) => <Circle key={a.icon} k={k} iconSize={iconSize} onPage={circleSt} a={a} />) : <View style={{ width: sc(44, k) }} />}
        </View>
      </View>
    </View>
  );
}

/** onPage — беттегі қабаттың мөлдірлігі: фото үстінде elevated, бет үстінде cell (күндіз екеуі де ақ, түнде реңкі бөлек) */
function Circle({ a, k, iconSize, onPage }: { a: BarAction; k: number; iconSize: number; onPage: ReturnType<typeof useAnimatedStyle> }) {
  const { c } = useTheme();
  const d = sc(44, k);
  return (
    <Pressable testID={a.testID} accessibilityLabel={a.label} accessibilityState={a.selected != null ? { selected: a.selected } : undefined} onPress={a.onPress} hitSlop={6} scaleTo={0.92}
      style={{ width: d, height: d, borderRadius: 999, backgroundColor: c.elevated, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 999, backgroundColor: c.cell }, onPage]} />
      <View>{a.render ?? <Icon name={a.icon} size={sc(iconSize, k)} color="ink" />}</View>
    </Pressable>
  );
}

// #RRGGBB / rgba(...) → бірдей түс, басқа мөлдірлікпен (градиенттің соңы фонның өз түсінде мөлдір болсын — сұр «кір» жолақ шықпасын)
function withAlpha(col: string, a: number) {
  if (col.startsWith('#') && col.length === 7) {
    const n = parseInt(col.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const m = col.match(/rgba?\(([^)]+)\)/);
  if (m) { const [r, g, b] = m[1].split(',').map((x) => x.trim()); return `rgba(${r},${g},${b},${a})`; }
  return 'transparent';
}

// ScrollView-ді орайды: Android-та тарту жесі ScrollView-мен қатар жұмыс істейді; басқа жерде — өзгеріссіз
export function PullArea({ px, children }: { px: ParallaxState; children: ReactNode }) {
  return px.gesture ? <GestureDetector gesture={px.gesture}>{children}</GestureDetector> : <>{children}</>;
}

// Айналдыратын бет: Android/веб тартуы үшін мазмұн сол «резеңкемен» бірге төмен түседі
export function ParallaxContent({ style, children }: { style: ReturnType<typeof useAnimatedStyle>; children: ReactNode }) {
  return <Animated.View style={style}>{children}</Animated.View>;
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  mid: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  edge: { position: 'absolute', top: 0, left: 0, right: 0 },
  side: { flexDirection: 'row' },
});
