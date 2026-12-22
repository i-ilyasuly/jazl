// Екіге бөлінген экран (Reacticx «Split View» сабағы; Патша, 2026-12-04): үстінде карта, астында тартылатын тізім панелі.
// Тұтқадан (немесе тақырып жолынан) саусақпен тартып биіктікті өзгертесіз; жібергенде ең жақын нүктеге (snaps) серіппемен жабысады,
// жылдам сілтесе — келесі нүктеге. Тізім ішіндегі айналдыру тартумен таласпайды: жест тек тақырып бөлігінде.
// Басқарылатын: index (snaps ішіндегі орны) + onIndex. hidden — панель төмен жасырылады (мыс. картада мекеме таңдалғанда).
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { alpha, fixed } from '@/theme/tokens';

const SPRING = { damping: 26, stiffness: 260, mass: 0.9 };

export function SplitPanel({ snaps, index, onIndex, bottom, hidden, header, children, height, testID }: {
  snaps: number[]; index: number; onIndex: (i: number) => void; bottom: number; hidden?: boolean;
  header: ReactNode; children: ReactNode; height?: SharedValue<number>; testID?: string;
}) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const own = useSharedValue(snaps[index] ?? snaps[0]);
  const h = height ?? own;
  const start = useSharedValue(0);
  const target = hidden ? 0 : snaps[index] ?? snaps[0];
  useEffect(() => { h.set(reduce ? withTiming(target, { duration: 120 }) : withSpring(target, SPRING)); }, [target, reduce, h]);

  const pan = Gesture.Pan()
    .enabled(!hidden)
    .onBegin(() => { start.set(h.get()); })
    .onUpdate((e) => {
      const lo = snaps[0], hi = snaps[snaps.length - 1];
      let v = start.get() - e.translationY;
      if (v > hi) v = hi + (v - hi) * 0.25; // шектен асса — «резеңке»
      if (v < lo) v = lo - (lo - v) * 0.25;
      h.set(v);
    })
    .onEnd((e) => {
      const v = h.get();
      let k = 0;
      for (let i = 1; i < snaps.length; i++) if (Math.abs(snaps[i] - v) < Math.abs(snaps[k] - v)) k = i;
      if (e.velocityY < -900 && k < snaps.length - 1 && snaps[k] < v + 1) k++; // жоғары сілтеу
      else if (e.velocityY > 900 && k > 0 && snaps[k] > v - 1) k--; // төмен сілтеу
      h.set(withSpring(snaps[k], { ...SPRING, velocity: -e.velocityY }));
      if (k !== index) { scheduleOnRN(haptic.selection); scheduleOnRN(onIndex, k); }
    });

  const st = useAnimatedStyle(() => ({ height: Math.max(0, h.get()) }));
  return (
    <Animated.View testID={testID} style={[s.panel, { backgroundColor: c.surface, bottom }, st]} pointerEvents={hidden ? 'none' : 'auto'}>
      <GestureDetector gesture={pan}>
        <View>
          <View style={s.grab}><View style={[s.handle, { backgroundColor: c.line }]} /></View>
          {header}
        </View>
      </GestureDetector>
      <View style={{ flex: 1 }}>{children}</View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  panel: { position: 'absolute', left: 0, right: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden',
    boxShadow: `0 -4px 36px ${alpha(fixed.black, 0.12)}` },
  grab: { alignItems: 'center', paddingTop: 8, paddingBottom: 6 },
  handle: { width: 40, height: 5, borderRadius: 3 },
});
