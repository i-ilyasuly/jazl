// 35-құжат 3.5 (Reacticx «Gradient Avatar»): суреті жоқ клиентке — атынан шығатын тұрақты екі түсті градиент (әр адамда өзі,
// бірақ әр ашқанда бірдей) + бас әріптер. Градиент өте баяу айналады (24 с) — аватар «тірі», бірақ көз тартпайды.
// Reduce Motion — қозғалыссыз. Сурет болса — сурет.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Icon } from './Icon';
import { Text } from './Text';

// Қосымшаның жұмсақ түстерімен үйлесетін жұптар (ақ әріп барлығында оқылады)
const PAIRS: [string, string][] = [
  ['#7B61FF', '#C86DD7'], ['#2F80ED', '#56CCF2'], ['#11998E', '#38EF7D'], ['#F2994A', '#F2C94C'],
  ['#EB5757', '#F78CA0'], ['#5B5BD6', '#4FC3F7'], ['#00897B', '#7CB342'], ['#8E2DE2', '#4A00E0'],
];
function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
export function initials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}

export function GradientAvatar({ name, seed, photo, size = 88, anonymous }: { name: string; seed?: string; photo?: string | null; size?: number; anonymous?: boolean }) {
  const reduce = useReducedMotion();
  const r = useSharedValue(0);
  const [a, b] = PAIRS[hash(seed || name) % PAIRS.length];
  useEffect(() => {
    if (reduce || photo) return;
    r.set(withRepeat(withTiming(360, { duration: 24000, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(r);
  }, [reduce, photo, r]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get()}deg` }] }));
  const big = size * 1.6;
  const ini = initials(name);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }} accessibilityRole="image" accessibilityLabel={name}>
      {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
        <>
          <Animated.View style={[{ position: 'absolute', width: big, height: big, left: (size - big) / 2, top: (size - big) / 2 }, spin]}>
            <LinearGradient colors={[a, b, a]} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          {/* Жоғарғы жұмсақ жарық — көлем береді */}
          <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0.28)', 'rgba(255,255,255,0)']} locations={[0, 0.6]} style={StyleSheet.absoluteFill} />
          {anonymous || !ini ? <Icon name="profile" size={size * 0.45} color="onAccent" />
            : <Text size={ini.length > 1 ? 32 : 36} weight="bold" color="onAccent" style={{ fontSize: size * (ini.length > 1 ? 0.36 : 0.41) }}>{ini}</Text>}
        </>
      )}
    </View>
  );
}
