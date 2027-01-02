// Таңдаулы жүрегі (анимация №2, Патша 2026-12-01): қосылғанда жүрек серпіліп (0.55 → 1.25 → 1, пружина),
// айналасына 8 ұсақ бөлшек шашырайды (дөңгелек + сызықша кезектесіп) және жұқа сақина кеңейеді. Алып тастағанда — жай ғана сәл кішірейіп оралады.
// Тек өзгеріс кезінде (бірінші көрсетуде анимация жоқ). Барлығы UI-ағында, Reduce Motion — тек белгі ауысады.
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '../primitives/Icon';
import { art } from '@/theme/tokens';

const PARTS = 8;
const PCOL = [art.red, art.yellow, art.violet, art.orange];

function Particle({ i, t, size }: { i: number; t: SharedValue<number>; size: number }) {
  const ang = (i / PARTS) * Math.PI * 2 - Math.PI / 2;
  const dist = size * 0.95;
  const dot = i % 2 === 0;
  const deg = dot ? 0 : (ang * 180) / Math.PI + 90;
  const a = useAnimatedStyle(() => {
    const k = t.get();
    const r = dist * (0.35 + 0.65 * k);
    return { opacity: k <= 0 || k >= 1 ? 0 : k < 0.6 ? 1 : (1 - k) / 0.4, transform: [{ translateX: Math.cos(ang) * r }, { translateY: Math.sin(ang) * r }, { rotate: `${deg}deg` }, { scale: 1 - k * 0.6 }] };
  });
  return <Animated.View pointerEvents="none" style={[s.p, dot ? { width: 5, height: 5, borderRadius: 3 } : { width: 3, height: 7, borderRadius: 2 }, { backgroundColor: PCOL[i % PCOL.length] }, a]} />;
}

/** Сызығы Figma icon/heart-тағыдай 1,8 нүкте — белгіше өлшеміне қарамай (22-де де, 28-де де бірдей жуандық) */
/** offOpacity — таңдалмаған жүректің мөлдірлігі. photo — жүрек дөңгелексіз, тікелей фотоның үстінде (Патша, 2026-12-26): сызығы ақ, іші жартылай қою,
 *  таңдалса қызыл — ашық фотода да, күңгірт фотода да көрінеді */
export function HeartPop({ on, size, offColor = 'ink', offOpacity = 1, photo }: { on: boolean; size: number; offColor?: ColorName; offOpacity?: number; photo?: boolean }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const sc = useSharedValue(1);
  const burst = useSharedValue(0);
  const prev = useRef(on);
  useEffect(() => {
    if (prev.current === on) return;
    prev.current = on;
    if (reduce) return;
    if (on) {
      sc.set(withSequence(withTiming(0.75, { duration: 70 }), withSpring(1, { damping: 12, stiffness: 320, mass: 0.6 })));
      burst.set(0);
      burst.set(withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
    } else sc.set(withSequence(withTiming(0.8, { duration: 80 }), withSpring(1, { damping: 14, stiffness: 300 })));
  }, [on, reduce, sc, burst]);
  const ia = useAnimatedStyle(() => ({ transform: [{ scale: sc.get() }] }));
  const ring = useAnimatedStyle(() => {
    const k = burst.get();
    return { opacity: k <= 0 || k >= 1 ? 0 : (1 - k) * 0.7, transform: [{ scale: 0.4 + k * 1.1 }] };
  });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[s.ring, { width: size * 1.6, height: size * 1.6, borderRadius: size, borderColor: c.red }, ring]} />
      {Array.from({ length: PARTS }, (_, i) => <Particle key={i} i={i} t={burst} size={size} />)}
      {photo ? (
        <Animated.View style={[ia, { width: size, height: size }]}>
          <View style={[StyleSheet.absoluteFill, { opacity: on ? 1 : 0.45 }]}><Icon name="heartFill" size={size} color={on ? 'heart' : 'black'} /></View>
          <View style={StyleSheet.absoluteFill}><Icon name="heart" size={size} color="onAccent" strokePx={2} /></View>
        </Animated.View>
      ) : (
        <Animated.View style={[ia, { opacity: on ? 1 : offOpacity }]}><Icon name={on ? 'heartFill' : 'heart'} size={size} color={on ? 'heart' : offColor} strokePx={1.8} /></Animated.View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 1.5 },
  p: { position: 'absolute' },
});
