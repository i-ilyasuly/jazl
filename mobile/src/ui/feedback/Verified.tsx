// 35-құжат 3.8 (Reacticx «Verified Shine»): Medeo-ның 4,3★ ережесінен өткен мекемеге көк мөр ✓ белгісі. Үстінен әр 4 с сайын
// жарық жолағы қиғаш өтеді (бір өту ≈ 0,7 с) — көзге «тірі» сапа белгісі, бірақ мазаламайды. Басса — не білдіретіні тостпен.
// Reduce Motion — жылтырсыз. Шек бэкендтегі admitMinRating-пен бірдей (settings.ts, 4,3).
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { useToast } from './Feedback';
import { Pressable } from '../primitives/Pressable';
import { alpha, fixed } from '@/theme/tokens';

export const VERIFIED_MIN_RATING = 4.3;
export const isVerified = (rating: number | null | undefined) => rating != null && rating >= VERIFIED_MIN_RATING;

const SEAL = 'M12.00 1.40 L14.30 3.40 L17.30 2.82 L18.29 5.71 L21.18 6.70 L20.60 9.70 L22.60 12.00 L20.60 14.30 L21.18 17.30 L18.29 18.29 L17.30 21.18 L14.30 20.60 L12.00 22.60 L9.70 20.60 L6.70 21.18 L5.71 18.29 L2.82 17.30 L3.40 14.30 L1.40 12.00 L3.40 9.70 L2.82 6.70 L5.71 5.71 L6.70 2.82 L9.70 3.40 Z';

export function VerifiedBadge({ size = 18, testID }: { size?: number; testID?: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const toast = useToast();
  const reduce = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    k.set(withDelay(600, withRepeat(withSequence(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), withDelay(3300, withTiming(0, { duration: 0 }))), -1, false)));
    return () => cancelAnimation(k);
  }, [reduce, k]);
  const band = useAnimatedStyle(() => ({ opacity: k.get() > 0 && k.get() < 1 ? 1 : 0, transform: [{ translateX: -size + k.get() * size * 2 }, { rotate: '20deg' }] }));
  const label = t('Тексерілген мекеме: бағасы 4,3★ және жоғары');
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} scaleTo={0.9} feedback="selection" onPress={() => toast(label, 'info')}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d={SEAL} fill={c.accent} stroke={c.accent} strokeWidth={1.2} strokeLinejoin="round" />
          <Path d="M7.6 12.3 10.6 15.2 16.6 9" stroke={c.dOnAccent} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
        {reduce ? null : (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: -size * 0.3, bottom: -size * 0.3, width: size * 0.45 }, band]}>
            <LinearGradient colors={[alpha(fixed.white, 0), alpha(fixed.white, 0.75), alpha(fixed.white, 0)]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
          </Animated.View>
        )}
      </View>
    </Pressable>
  );
}
