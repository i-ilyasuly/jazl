// Параллакс тақырып (Reacticx «Parallax Header» негізінде, MIT, rit3zh/reacticx; Патша, 2026-12-04: «толыққанды ұсыныс бетіне қой»).
// Не істейді:
//  • төмен тартқанда — сурет жоғарғы шетінен бекітулі күйде созылып үлкейеді (iOS — жүйелік серпіліс; Android мен веб — өз «резеңке» тартуымыз,
//    өйткені Android ScrollView теріс offset бермейді: саусақ қозғалысы тек бет ең жоғарыда тұрғанда оқылады);
//  • жоғары айналдырғанда — сурет баяу (0,5×) кетеді, үстінен қараңғылау түседі (тереңдік);
//  • жоғарғы шетте жұмсақ градиент — сағат/батарея жолағы кез келген суретте оқылады;
//  • бет тақырыбы жолақтың астына кірген сәтте дөңгелек батырмалар еріп, орнына әйнек (blur) жолақ шығады: артқа · атауы · әрекет
//    (Reacticx-тегі TopNavBar ↔ OverflowHeader алмасуы, iOS-тың «үлкен тақырып» сезімі).
// Reduce Motion: созылу мен параллакс жоқ, жолақ бірден ауысады.
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Glass } from './Glass';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

export const BAR = 52; // жолақтың биіктігі (қауіпсіз аймақтан төмен)
const PULL_MAX = 220; // «резеңке» шегі: саусақ қанша тартса да сурет одан артық созылмайды
const SPRING = { damping: 22, stiffness: 260, mass: 0.9 };
const OWN_PULL = Platform.OS !== 'ios';

export type ParallaxState = {
  y: SharedValue<number>; // айналдыру offset-і (iOS-та тартқанда теріс)
  pull: SharedValue<number>; // Android/веб тартуы (≥ 0)
  onScroll: ReturnType<typeof useAnimatedScrollHandler> | ((e: NativeSyntheticEvent<NativeScrollEvent>) => void);
  touch: Pick<ScrollViewProps, 'onTouchStart' | 'onTouchMove' | 'onTouchEnd' | 'onTouchCancel'>;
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
  const touch = {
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
  return { y, pull, onScroll, touch, heroStyle, shadeStyle, contentStyle };
}

// Сурет үстіндегі қабаттар: жоғарғы градиент + айналдырғанда түсетін қараңғылау. Сурет контейнерінің ішіне қойылады.
export function HeroOverlay({ top, shadeStyle }: { top: number; shadeStyle: ReturnType<typeof useAnimatedStyle> }) {
  return (
    <>
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.32)', 'rgba(0,0,0,0)']} style={[StyleSheet.absoluteFill, { bottom: undefined, height: top + 72 }]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, shadeStyle]} />
    </>
  );
}

// Жоғарғы жолақ: [артқа] · атауы (+ қосымша) · [әрекет]. from — жолақ шыға бастайтын offset (әдетте бет тақырыбы жолақ астына кіретін жер).
export function ParallaxBar({ y, from, top, title, extra, onBack, action, idPrefix }: {
  y: SharedValue<number>; from: SharedValue<number> | number; top: number; title: string; extra?: string;
  onBack: () => void; action?: { icon: IconName; label: string; onPress: () => void; testID?: string } | null; idPrefix?: string;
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
  const barSt = useAnimatedStyle(() => ({ opacity: pv.get() }));
  const titleSt = useAnimatedStyle(() => ({ opacity: pv.get(), transform: [{ translateY: (1 - pv.get()) * 10 }] }));
  const discSt = useAnimatedStyle(() => ({ opacity: 1 - pv.get() })); // дөңгелек фон ериді — белгіше жолақта қалады
  const btn = (icon: IconName, label: string, onPress: () => void, id?: string) => (
    <Pressable testID={id} accessibilityLabel={label} onPress={onPress} style={s.btn} hitSlop={6}>
      <Animated.View style={[StyleSheet.absoluteFill, s.disc, { backgroundColor: c.surface }, discSt]} />
      <View><Icon name={icon} size={22} /></View>
    </Pressable>
  );
  return (
    <View style={[s.wrap, { height: top + BAR }]} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, barSt]}>
        <Glass radius={0} style={StyleSheet.absoluteFill} />
        <View style={[s.hair, { backgroundColor: c.line }]} />
      </Animated.View>
      <View style={[s.row, { paddingTop: top }]} pointerEvents="box-none">
        {btn('back', t('Артқа'), onBack, idPrefix ? `${idPrefix}-back` : undefined)}
        <Animated.View style={[s.mid, titleSt]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text size={15} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</Text>
          {extra ? <Text size={15} weight="bold">{extra}</Text> : null}
        </Animated.View>
        {action ? btn(action.icon, action.label, action.onPress, action.testID) : <View style={{ width: 44 }} />}
      </View>
    </View>
  );
}

// Айналдыратын бет: Android/веб тартуы үшін мазмұн сол «резеңкемен» бірге төмен түседі
export function ParallaxContent({ style, children }: { style: ReturnType<typeof useAnimatedStyle>; children: ReactNode }) {
  return <Animated.View style={style}>{children}</Animated.View>;
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 },
  mid: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  disc: { borderRadius: 22, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  hair: { position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
});
