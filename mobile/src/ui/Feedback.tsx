// Кері байланыс: Toast (жоғарыдан түседі, 2.5 с, жоғары сырғытып жабуға болады) және Skeleton (1.2 с жылтыр; Reduce Motion — жай сұр).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, FadeIn, makeMutable, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { motion, alpha, fixed } from '@/theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

type ToastKind = 'success' | 'info' | 'error';
type ToastMsg = { id: number; text: string; kind: ToastKind };
const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

// 35-құжат 3.2 (Reacticx «Toast»): хабарлар бір-бірінің үстіне жиналады — ең жаңасы алдында, ескілері артында сәл кішірейіп,
// төмен шығып тұрады (ең көбі 3). Әрқайсысы өз уақытында (2,5 с) кетеді; жоғары не жанға сырғытса — бірден жабылады.
const MAX = 3;
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ToastMsg[]>([]);
  const n = useRef(0);
  const show = useCallback((text: string, kind: ToastKind = 'success') => {
    n.current += 1;
    const id = n.current;
    // Бірдей мәтін қайталанса — үйілмейді, ескісі жаңарады
    setList((l) => [{ id, text, kind }, ...l.filter((m) => m.text !== text)].slice(0, MAX));
    if (kind === 'success') haptic.success(); else if (kind === 'error') haptic.error();
  }, []);
  const drop = useCallback((id: number) => setList((l) => l.filter((m) => m.id !== id)), []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {list.map((m, i) => <ToastView key={m.id} msg={m} index={i} onDone={() => drop(m.id)} />).reverse()}
    </ToastCtx.Provider>
  );
}

function ToastView({ msg, index, onDone }: { msg: ToastMsg; index: number; onDone: () => void }) {
  const { c, scheme } = useTheme();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  // iOS жүйелік хабарындай жай шығу (Патша, 2026-12-04: «тым қатты анимацияланып кетіпті»): серіппесіз, секірусіз —
  // 12 px жоғарыдан + мөлдірліктен, 220 мс ease-out; кетуі — 160 мс солу және сәл жоғары.
  const y = useSharedValue(reduce ? 0 : -12);
  const x = useSharedValue(0);
  const o = useSharedValue(0);
  const depth = useSharedValue(index);
  useEffect(() => { depth.set(reduce ? index : withTiming(index, { duration: 220, easing: Easing.out(Easing.cubic) })); }, [index, reduce, depth]);
  const hide = useCallback(() => {
    o.set(withTiming(0, { duration: 160 }, (d) => { if (d) scheduleOnRN(onDone); }));
    if (!reduce) y.set(withTiming(-8, { duration: 160 }));
  }, [onDone, o, y, reduce]);
  useEffect(() => {
    o.set(withTiming(1, { duration: reduce ? 150 : 220 }));
    if (!reduce) y.set(withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }));
    const tm = setTimeout(hide, 2500);
    return () => clearTimeout(tm);
  }, [hide, o, y, reduce]);
  const pan = Gesture.Pan()
    .onUpdate((e) => { y.set(Math.min(0, e.translationY)); x.set(Math.abs(e.translationX) > Math.abs(e.translationY) ? e.translationX : 0); })
    .onEnd((e) => {
      if (Math.abs(e.translationX) > 80 || Math.abs(e.velocityX) > 800) { x.set(withTiming(Math.sign(e.translationX || 1) * 420, { duration: 180 })); scheduleOnRN(hide); }
      else if (e.translationY < -20) scheduleOnRN(hide);
      else { y.set(withTiming(0, { duration: 160 })); x.set(withTiming(0, { duration: 160 })); }
    });
  const a = useAnimatedStyle(() => {
    const d = depth.get();
    return {
      transform: [{ translateY: y.get() + d * 9 }, { translateX: x.get() }, { scale: 1 - d * 0.05 }],
      opacity: o.get() * (1 - d * 0.28) * (1 - Math.min(1, Math.abs(x.get()) / 300)),
    };
  });
  const bg = scheme === 'dark' ? c.surface : c.ink;
  const fg = scheme === 'dark' ? 'ink' : 'bg';
  return (
    <GestureDetector gesture={pan}>
      <Animated.View accessibilityLiveRegion={index === 0 ? 'polite' : 'none'} accessibilityRole="alert" importantForAccessibility={index === 0 ? 'auto' : 'no-hide-descendants'}
        style={[t.wrap, { top: ins.top + 8, backgroundColor: bg, zIndex: 100 - index }, a]}>
        {msg.kind === 'success' ? <Icon name="check" size={20} /> : null}
        <Text size={15} weight="semibold" color={fg} style={{ flexShrink: 1 }} numberOfLines={index === 0 ? undefined : 1}>{msg.text}</Text>
      </Animated.View>
    </GestureDetector>
  );
}
const t = StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center', maxWidth: 361, minHeight: 48, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 8, boxShadow: `0 6px 32px ${alpha(fixed.black, 0.15)}` },
});

// Жылтыр (shimmer): ашық жолақ солдан оңға жүгіреді. Барлық скелетон бір ортақ сағатпен — синхронды (iOS/Facebook стилі).
// Анимация UI-ағында (Reanimated), JS-ке жүк жоқ. Reduce Motion — жай сұр.
const shimmerClock = makeMutable(0);
let shimmerUsers = 0;
function useShimmerClock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    if (shimmerUsers++ === 0) { shimmerClock.value = 0; shimmerClock.value = withRepeat(withTiming(1, { duration: motion.skeleton.period, easing: Easing.linear }), -1, false); }
    return () => { if (--shimmerUsers === 0) cancelAnimation(shimmerClock); };
  }, [on]);
}

// Reacticx «Shimmer» сабағы (Патша, 2026-12-04): жолақ қиғаш (18°), 5 нүктелі жұмсақ градиент (шеттері біртіндеп сөнеді), біркелкі жылдамдық.
export function Skeleton({ width = '100%', height, radius = 12, style }: { width?: DimensionValue; height: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { c, scheme } = useTheme();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  useShimmerClock(!reduce);
  const band = Math.max(90, Math.min(260, w * 0.55));
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: -band * 1.4 + shimmerClock.value * (w + band * 2.8) }, { rotate: '18deg' }] }));
  const hi = scheme === 'dark' ? [0.03, 0.09] : [0.28, 0.72];
  const col = (o: number) => alpha(fixed.white, o);
  return (
    <Animated.View entering={FadeIn.duration(150)} accessibilityElementsHidden onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ width, height, borderRadius: radius, backgroundColor: c.fillAlt, overflow: 'hidden' }, style]}>
      {!reduce && w > 0 ? (
        <Animated.View style={[{ position: 'absolute', top: -height, height: height * 3, left: 0, width: band }, a]}>
          <LinearGradient colors={['transparent', col(hi[0]), col(hi[1]), col(hi[0]), 'transparent']} locations={[0, 0.3, 0.5, 0.7, 1]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export function Spacer({ h = 0, w = 0 }: { h?: number; w?: number }) { return <View style={{ height: h, width: w }} />; }
