// Duet қосқышы (27-блок, 05 «Төлем парағы» және профиль баптаулары): жолақ 51×31, толық дөңгелек;
// қосулы — accent, өшірулі — line; домалақ 27, ақ, шеті 2, көлеңкесі 0/2/4 15%. Бәрі бет масштабымен k.
// RN Switch-тің Android-тағы өлшемі мен түсі Figma-ға сәйкес келмейді, сондықтан өзіміз саламыз.
import { useContext, useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { haptic } from '@/lib/haptics';
import { Pressable } from './Pressable';
import { sc } from '../layout/scale';
import { TextScale } from './Text';
import { alpha, fixed } from '@/theme/tokens';

export function Toggle({ value, onChange, disabled, testID, label }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean; testID?: string; label?: string }) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  const reduce = useReducedMotion();
  const W = sc(51, k), H = sc(31, k), T = sc(27, k), P = sc(2, k);
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => { x.set(reduce ? (value ? 1 : 0) : withTiming(value ? 1 : 0, { duration: 180, easing: Easing.out(Easing.cubic) })); }, [value, reduce, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * (W - T - P * 2) }] }));
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} disabled={disabled} scaleTo={1}
      hitSlop={8} onPress={() => { haptic.selection(); onChange(!value); }} style={{ opacity: disabled ? 0.5 : 1 }}>
      <View style={{ width: W, height: H, borderRadius: 999, backgroundColor: value ? c.accent : c.off, padding: P, justifyContent: 'center' }}>
        <Animated.View style={[{ width: T, height: T, borderRadius: 999, backgroundColor: value ? c.dOnAccent : fixed.white, boxShadow: `0 2px 4px ${alpha(fixed.black, 0.15)}` }, thumb]} />
      </View>
    </Pressable>
  );
}
