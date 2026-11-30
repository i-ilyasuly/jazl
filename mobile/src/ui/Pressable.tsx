// Басылатын элемент: motion.press токені (scale 0.97, серіппе) — барлық батырма мен карта бірдей басылады.
// Reduce Motion қосулы болса — масштаб жоқ, тек мөлдірлік. Анимация UI ағынында (Reanimated).
import { Pressable as RNPressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';
import { motion } from '@/theme/tokens';

const APressable = Animated.createAnimatedComponent(RNPressable);

export type PressProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** әдепкі: light. «none» — дірілсіз (мыс. тізімді айналдыру кезінде) */
  feedback?: 'light' | 'selection' | 'medium' | 'none';
  scaleTo?: number;
};

export function Pressable({ style, feedback = 'light', scaleTo = motion.press.scale, onPressIn, onPressOut, onPress, disabled, ...rest }: PressProps) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  const a = useAnimatedStyle(() => (reduce
    ? { opacity: 1 - p.get() * 0.25 }
    : { transform: [{ scale: 1 - (1 - scaleTo) * p.get() }] }));
  return (
    <APressable
      accessibilityRole={rest.accessibilityRole ?? 'button'}
      disabled={disabled}
      onPressIn={(e) => { p.set(reduce ? withTiming(1, { duration: 80 }) : withSpring(1, motion.press.spring)); onPressIn?.(e); }}
      onPressOut={(e) => { p.set(reduce ? withTiming(0, { duration: 120 }) : withSpring(0, motion.press.spring)); onPressOut?.(e); }}
      onPress={(e) => { if (feedback !== 'none') haptic[feedback](); onPress?.(e); }}
      style={[style, a, disabled ? { opacity: 0.45 } : null]}
      {...rest}
    />
  );
}
