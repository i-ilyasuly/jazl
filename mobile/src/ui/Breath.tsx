// «Тыныс алатын» жарық (анимация №4, Патша 2026-12-01): кассирге көрсетілетін код/QR артында жұмсақ жасыл нұр
// 2,4 с циклмен ақырын кеңейіп-тарылады — экран «тірі», код белсенді екені көрінеді. UI-ағында, Reduce Motion — тұрақты әлсіз нұр.
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';

export function Breath({ children, radius = 22, style, on = true }: { children: ReactNode; radius?: number; style?: StyleProp<ViewStyle>; on?: boolean }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (!on || reduce) { cancelAnimation(k); k.set(0.4); return; }
    k.set(withRepeat(withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(k);
  }, [on, reduce, k]);
  const halo = useAnimatedStyle(() => ({ opacity: 0.18 + k.get() * 0.32, transform: [{ scaleX: 1 + k.get() * 0.04 }, { scaleY: 1 + k.get() * 0.08 }] }));
  return (
    <View style={style}>
      {on ? <Animated.View pointerEvents="none" entering={FadeIn.duration(400)} style={[StyleSheet.absoluteFill, { borderRadius: radius + 6, margin: -6, backgroundColor: c.green, shadowColor: c.green, shadowOpacity: 0.8, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } }, halo]} /> : null}
      {children}
    </View>
  );
}
