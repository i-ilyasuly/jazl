// Қоңырау белгісі (анимация №12, Патша 2026-12-01): оқылмаған хабар саны артса — қоңырау оңға-солға тербеледі (5 рет, сөне),
// қызыл сан белгісі серпіліп (0.4 → 1.15 → 1) жаңа санға ауысады. Бет ашылғанда оқылмаған бар болса — бір рет тербеледі.
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';

export function BellBadge({ count, size = 22 }: { count: number; size?: number }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const rot = useSharedValue(0), pop = useSharedValue(count > 0 ? 1 : 0);
  const prev = useRef(0);
  useEffect(() => {
    const up = count > prev.current;
    prev.current = count;
    if (reduce) { pop.set(count > 0 ? 1 : 0); return; }
    if (count <= 0) { pop.set(withTiming(0, { duration: 160 })); return; }
    pop.set(withSequence(withTiming(0.7, { duration: 60 }), withSpring(1, { damping: 14, stiffness: 320, mass: 0.6 })));
    if (up) rot.set(withSequence(...[16, -14, 10, -7, 4, 0].map((d) => withTiming(d, { duration: 90 }))));
  }, [count, reduce, rot, pop]);
  const bell = useAnimatedStyle(() => ({ transformOrigin: 'top center', transform: [{ rotate: `${rot.get()}deg` }] }));
  const badge = useAnimatedStyle(() => ({ opacity: pop.get() > 0.05 ? 1 : 0, transform: [{ scale: pop.get() }] }));
  return (
    <View>
      <Animated.View style={bell}><Icon name="bell" size={size} /></Animated.View>
      {count > 0 ? (
        <Animated.View style={[s.badge, { backgroundColor: c.dDanger, borderColor: c.cell }, badge]} accessibilityElementsHidden>
          {/* Duet 04: danger фон, elevated 2 px жиек, 12 Bold onAccent */}
          <Text exact size={12} weight="bold" tracking={0} lineHeight={15} color="dOnAccent">{count > 9 ? '9+' : String(count)}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({ badge: { position: 'absolute', top: -6, right: -8, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 2 } });
