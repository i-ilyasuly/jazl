// Бос бет суреттерінің ақырын тербелуі (анимация №11, Патша 2026-12-01): ±3° бұрылып, ±4 px жоғары-төмен «қалқиды», 3,2 с цикл.
// Бос бет «өлі» көрінбесін; көзге батпайтындай баяу. UI-ағында, Reduce Motion — қозғалыссыз.
import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

export function Sway({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    k.set(withRepeat(withTiming(1, { duration: 3200, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(k);
  }, [reduce, k]);
  const a = useAnimatedStyle(() => {
    const t = k.get() * Math.PI * 2;
    return { transform: [{ translateY: Math.sin(t) * 4 }, { rotate: `${Math.sin(t + 0.8) * 3}deg` }] };
  });
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}
