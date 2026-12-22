// Жылтыр өтуі (анимация №8, Патша 2026-12-01): элемент экранға шыққанда (mount) үстінен бір рет ақ жолақ қиғаш жүгіріп өтеді.
// every (мс) берілсе — жолақ сол аралықпен қайталанады (Telegram мини-апптағыдай; Патша 2026-12-04: «тек бір рет — аз»).
// Карточкалар тізімде виртуалданғандықтан mount ≈ экранға кіру. Бір рет қана — көзді шаршатпайды. UI-ағында, Reduce Motion — жоқ.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { alpha, fixed } from '@/theme/tokens';

export function Shine({ children, style, delay = 350, color = alpha(fixed.white, 0.75), every }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number; color?: string; every?: number }) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduce || w <= 0) return;
    const run = withTiming(1, { duration: 650, easing: Easing.inOut(Easing.quad) });
    k.set(every ? withDelay(delay, withRepeat(withSequence(withTiming(0, { duration: 0 }), run, withTiming(1, { duration: Math.max(0, every - 650) })), -1)) : withDelay(delay, run));
  }, [w, reduce, delay, k, every]);
  const a = useAnimatedStyle(() => ({ opacity: k.get() > 0 && k.get() < 1 ? 1 : 0, transform: [{ translateX: -30 + k.get() * (w + 60) }, { skewX: '-20deg' }] }));
  return (
    <View style={[style, { overflow: 'hidden' }]} onLayout={(e) => { if (!w) setW(e.nativeEvent.layout.width); }}>
      {children}
      {!reduce && w > 0 ? (
        <Animated.View pointerEvents="none" style={[s.band, a]}>
          <LinearGradient colors={['transparent', color, 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({ band: { position: 'absolute', top: -4, bottom: -4, left: 0, width: 24 } });
