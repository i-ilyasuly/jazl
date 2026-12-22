// «Бір пакет — алты кофе» (Қара сахна, Патша бекітті 2026-12-22): гүлдің алты желегі — пакеттегі алты кофе.
// taken болғанда оң жақ жоғарғы желек сөнеді де, сол желектің орнынан кофе шығады. Reduce Motion — бірден соңғы күйі.
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import front from '@/brand/front.json';
import { fixed } from '@/theme/tokens';

const CUP = require('../../assets/onboarding/cup.webp');
/** Алынатын желек және кесенің орны (512 торында) */
const TAKEN = 2;
const CUP_AT = { x: 314, y: 80, w: 191, h: 147 };
const FROM = { x: 350, y: 205 }; // желектің ортасы: кесе осы жерден өседі
const VIEW = `0 0 ${front.box} ${front.box}`;

export function PackFlower({ size, taken }: { size: number; taken: boolean }) {
  const reduce = useReducedMotion();
  const petal = useSharedValue(taken ? 0 : 1);
  const cup = useSharedValue(taken ? 1 : 0);
  useEffect(() => {
    if (reduce || !taken) { petal.set(taken ? 0 : 1); cup.set(taken ? 1 : 0); return; }
    petal.set(withTiming(0, { duration: 340 }));
    cup.set(withDelay(200, withSpring(1, { damping: 12, stiffness: 95, mass: 1 })));
  }, [taken, reduce, petal, cup]);
  const k = size / front.box;
  const petalStyle = useAnimatedStyle(() => ({ opacity: petal.get() }));
  const cupStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, cup.get() * 3), transform: [{ scale: Math.max(0.01, cup.get()) }] }));
  const [cx, cy, r] = front.core;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={taken ? 'pack-flower-5' : 'pack-flower-6'}>
      <Svg width={size} height={size} viewBox={VIEW} style={StyleSheet.absoluteFill}>
        {front.petals.map((d, i) => <Path key={d} d={d} fill={i === TAKEN ? fixed.stagePetalOff : fixed.markPetal} />)}
        <Circle cx={cx} cy={cy} r={r} fill={fixed.markCore} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, petalStyle]}>
        <Svg width={size} height={size} viewBox={VIEW}><Path d={front.petals[TAKEN]} fill={fixed.markPetal} /></Svg>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: CUP_AT.x * k, top: CUP_AT.y * k, width: CUP_AT.w * k, height: CUP_AT.h * k, transformOrigin: [(FROM.x - CUP_AT.x) * k, (FROM.y - CUP_AT.y) * k, 0] }, cupStyle]}>
        <Image source={CUP} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityIgnoresInvertColors />
      </Animated.View>
    </View>
  );
}
