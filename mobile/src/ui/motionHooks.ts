// Ортақ анимация көмекшілері (Патша, 2026-12-01).
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

/** Қате шайқалуы (анимация №7): өріс оңға-солға 4 рет тербеліп орнына келеді (кіру бетіндегі код өрісімен бірдей). */
export function useShake() {
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const run = () => { if (!reduce) x.set(withSequence(withTiming(-10, { duration: 50 }), withTiming(9, { duration: 60 }), withTiming(-6, { duration: 55 }), withTiming(3, { duration: 50 }), withTiming(0, { duration: 45 }))); };
  return { style, run };
}
