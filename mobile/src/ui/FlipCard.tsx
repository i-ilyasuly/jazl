// 35-құжат 3.7 (Reacticx «Flip Card»): сыйлық карточкасы — алдында пакет, артында жіберушінің тілек хаты. Бет ашылғанда бір рет
// өзі аударылып хатты көрсетеді, әрі қарай түрткен сайын аударылады (3D, перспектива, ортасында сәл көтеріледі, діріл).
// Reduce Motion — аудару жылдам мөлдірлікпен. Екі бет те экран оқу құралына бірге оқылады.
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';
import { Pressable } from './Pressable';

const SPRING = { damping: 16, stiffness: 120, mass: 0.9 };

export function FlipCard({ front, back, height, autoFlipDelay, style, testID, label }: { front: ReactNode; back: ReactNode; height: number; autoFlipDelay?: number; style?: StyleProp<ViewStyle>; testID?: string; label: string }) {
  const reduce = useReducedMotion();
  const [flipped, setFlipped] = useState(false);
  const p = useSharedValue(0); // 0 — алды, 1 — арты
  useEffect(() => {
    if (autoFlipDelay == null) return;
    const id = setTimeout(() => { setFlipped(true); haptic.selection(); }, autoFlipDelay);
    return () => clearTimeout(id);
  }, [autoFlipDelay]);
  useEffect(() => { p.set(reduce ? withTiming(flipped ? 1 : 0, { duration: 180 }) : withSpring(flipped ? 1 : 0, SPRING)); }, [flipped, reduce, p]);
  const lift = useAnimatedStyle(() => ({ transform: [{ scale: reduce ? 1 : 1 + Math.sin(Math.min(1, Math.max(0, p.get())) * Math.PI) * 0.05 }] }));
  const fr = useAnimatedStyle(() => reduce ? { opacity: 1 - p.get() } : { transform: [{ perspective: 900 }, { rotateY: `${interpolate(p.get(), [0, 1], [0, 180])}deg` }] });
  const bk = useAnimatedStyle(() => reduce ? { opacity: p.get() } : { transform: [{ perspective: 900 }, { rotateY: `${interpolate(p.get(), [0, 1], [180, 360])}deg` }] });
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.98} feedback="selection"
      onPress={() => setFlipped((f) => !f)} style={style}>
      <Animated.View style={[{ height }, lift]}>
        <Animated.View style={[s.face, fr]} pointerEvents={flipped ? 'none' : 'auto'}>{front}</Animated.View>
        <Animated.View style={[s.face, bk]} pointerEvents={flipped ? 'auto' : 'none'}>{back}</Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  face: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backfaceVisibility: 'hidden' },
});

export function FlipHint({ children }: { children: ReactNode }) {
  return <View style={{ position: 'absolute', right: 10, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, opacity: 0.7 }}>{children}</View>;
}
