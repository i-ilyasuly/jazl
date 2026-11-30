// Сәлемдесу баптауларының ортақ бөлшектері (Figma 09: «Тіл таңдау», «Қала таңдау», «Шарттар»).
// • StepHeader: артқа батырмасы 40×40 (бұрыш 20, surface) + 3 бөлікті прогресс (88×5, бұрыш 3, аралық 6) + «n/3» (13 Semi Bold ink2).
//   1/3-те артқа батырмасы жоқ (Figma), прогресс сол жиектен басталады.
// • Option: карточка 361 ені, бұрыш 16, шегініс 18/16 (не 16), таңдалғаны — 2px ink жиек; оң жақта радио 24×24.
// • Radio: таңдалғаны — ink дөңгелек + ақ белгі; таңдалмағаны — 2px radio жиек.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export function Check({ size = 16, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M4 8.3 6.8 11 12 5.5" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

export function BackButton({ onPress, size = 40 }: { onPress?: () => void; size?: number }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Pressable accessibilityLabel={t('Артқа')} hitSlop={8} onPress={onPress ?? (() => router.back())} style={[s.back, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface }]}>
      <Svg width={24} height={24} viewBox="0 0 24 24"><Path d="M14.5 6 9 12l5.5 6" stroke={c.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
    </Pressable>
  );
}

function Segment({ on }: { on: boolean }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const a = useAnimatedStyle(() => ({ backgroundColor: reduce ? (on ? c.ink : c.track) : withTiming(on ? c.ink : c.track, { duration: 260 }) }), [on, c, reduce]);
  return <Animated.View style={[s.seg, a]} />;
}

export function StepHeader({ step, back = true }: { step: 1 | 2 | 3; back?: boolean }) {
  const { tt } = useT();
  return (
    <View style={s.header} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 3, now: step }}>
      {back ? <BackButton /> : null}
      <View style={s.segs}>{[1, 2, 3].map((i) => <Segment key={i} on={i <= step} />)}</View>
      <Text size={13} weight="semibold" color="ink2">{tt('{0}/3', [step])}</Text>
    </View>
  );
}

export function Radio({ on }: { on: boolean }) {
  const { c, scheme } = useTheme();
  const reduce = useReducedMotion();
  const a = useAnimatedStyle(() => ({ transform: [{ scale: on ? (reduce ? 1 : withSpring(1, { damping: 14, stiffness: 320 })) : 0.6 }], opacity: on ? 1 : 0 }), [on, reduce]);
  return (
    <View style={[s.radio, { borderColor: on ? c.ink : c.radio, backgroundColor: 'transparent' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, s.radioFill, { backgroundColor: c.ink }, a]}>
        <Check color={scheme === 'dark' ? c.bg : c.onAccent} />
      </Animated.View>
    </View>
  );
}

export function Option({ selected, disabled, onPress, children, label }: { selected: boolean; disabled?: boolean; onPress?: () => void; children: ReactNode; label: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: Boolean(disabled) }}
      accessibilityLabel={label}
      disabled={disabled}
      feedback="selection"
      scaleTo={0.985}
      onPress={onPress}
      style={[s.option, { backgroundColor: c.surface, borderColor: selected ? c.ink : 'transparent' }, disabled ? { opacity: 1 } : null]}
    >
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
  back: { alignItems: 'center', justifyContent: 'center' },
  segs: { flex: 1, flexDirection: 'row', gap: 6 },
  seg: { flex: 1, height: 5, borderRadius: 3 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, overflow: 'hidden' },
  radioFill: { alignItems: 'center', justifyContent: 'center', borderRadius: 12, margin: -2 },
  option: { minHeight: 57, borderRadius: 16, borderWidth: 2, paddingHorizontal: 14, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
});
