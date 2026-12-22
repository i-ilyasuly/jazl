// Күнде ашқандағы сәлем (Патша бекітті, 2026-12-22): ашылу экранындағы гүл адамға тіке қарап, қол бұлғап, логоның қалпына оралады.
// Жүйенің ашылу экранымен бір түсті, бір орында: екеуінің арасы білінбейді. Бет осы қабаттың астында жүктеле береді, ештеңе кідірмейді.
// Экранды басса — бірден ашылады. Анимация жүктелмей қалса — 0,4 секундтан кейін онсыз ашылады.
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { fixed } from '@/theme/tokens';
import { Flower } from '@/ui/Flower';
import { Pressable } from '@/ui/Pressable';
import { RestingFlower } from './Logo';

/** Гүлдің торы, dp: scripts/brand-assets.mjs-тегі ашылу экраны суретімен бірдей */
export const OPENING_SIZE = 170;
const LATE_MS = 400;
const END_MS = 2200;

export function Opening({ onShown, onDone }: { onShown: () => void; onDone: () => void }) {
  const [ready, setReady] = useState(false);
  const left = useRef(false);
  const o = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  const leave = useCallback(() => {
    if (left.current) return;
    left.current = true;
    o.set(withTiming(0, { duration: 200 }, (ok) => { if (ok) runOnJS(onDone)(); }));
  }, [o, onDone]);
  const shown = useCallback(() => { setReady(true); onShown(); }, [onShown]);
  useEffect(() => {
    const late = setTimeout(onShown, LATE_MS), end = setTimeout(leave, END_MS);
    return () => { clearTimeout(late); clearTimeout(end); };
  }, [onShown, leave]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: fixed.flowerBg, zIndex: 100 }, style]} testID="opening" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Pressable onPress={leave} style={s.fill}>
        <View style={{ width: OPENING_SIZE, height: OPENING_SIZE }}>
          {ready ? null : <View style={StyleSheet.absoluteFill}><RestingFlower size={OPENING_SIZE} /></View>}
          <Flower bare scene="daily" size={OPENING_SIZE} onReady={shown} onEnd={leave} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({ fill: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
