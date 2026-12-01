// Солға сырғытып әрекет ету (анимация №4, Патша 2026-12-01): RNGH-тың ресми ReanimatedSwipeable компоненті негізінде.
// Сырғытқанда оң жақтан түсті батырма шығады (белгіше сырғыту мөлшеріне қарай өседі); толық сырғытса не батырманы басса — әрекет орындалады.
// Тізімнен шығу (жиырылу) — шақырушыда Reanimated layout анимациясымен (exiting + LinearTransition).
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

const W = 96;

function Action({ progress, label, icon, color, run, radius }: { progress: SharedValue<number>; label: string; icon: IconName; color: ColorName; run: () => void; radius: number }) {
  const { c } = useTheme();
  const a = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(progress.get(), [0, 0.6, 1], [0.5, 0.9, 1], Extrapolation.CLAMP) }], opacity: interpolate(progress.get(), [0, 0.4], [0, 1], Extrapolation.CLAMP) }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={run} feedback="none" scaleTo={0.96} style={[s.action, { backgroundColor: c[color], borderRadius: radius }]}>
      <Animated.View style={[{ alignItems: 'center', gap: 4 }, a]}>
        <Icon name={icon} size={22} color="onAccent" />
        <Text size={12} weight="semibold" style={{ color: '#FFFFFF' }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function SwipeRow({ children, label, icon, color = 'red', onAction, radius = 16, testID }: { children: ReactNode; label: string; icon: IconName; color?: ColorName; onAction: () => void; radius?: number; testID?: string }) {
  const fire = (m?: SwipeableMethods) => { haptic.success(); m?.close(); onAction(); };
  return (
    <ReanimatedSwipeable testID={testID} friction={1.6} rightThreshold={W * 0.6} overshootRight={false}
      onSwipeableOpen={() => fire()}
      renderRightActions={(progress, _t, m) => <Action progress={progress} label={label} icon={icon} color={color} radius={radius} run={() => fire(m)} />}>
      {children}
    </ReanimatedSwipeable>
  );
}

const s = StyleSheet.create({ action: { width: W - 8, marginLeft: 8, alignItems: 'center', justifyContent: 'center' } });
