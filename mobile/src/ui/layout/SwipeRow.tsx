// Солға сырғытып әрекет ету (анимация №4, Патша 2026-12-01): RNGH-тың ресми ReanimatedSwipeable компоненті негізінде.
// Сырғытқанда оң жақтан түсті батырма шығады (белгіше сырғыту мөлшеріне қарай өседі); толық сырғытса не батырманы басса — әрекет орындалады.
// Тізімнен шығу (жиырылу) — шақырушыда Reanimated layout анимациясымен (exiting + LinearTransition).
import { useRef, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '../primitives/Icon';
import type { IconName } from '../primitives/iconData';
import { Pressable } from '../primitives/Pressable';
import { Text } from '../primitives/Text';

const W = 96;

function Action({ progress, label, icon, color, run, radius, left }: { progress: SharedValue<number>; label: string; icon: IconName; color: ColorName; run: () => void; radius: number; left?: boolean }) {
  const { c, scheme } = useTheme();
  // Түнгі режим (Патша, 2026-12-04: пакетті басқанда кішірейгенде артынан АҚ фон көрінеді): 'ink' түнде ақ (#F2F2F2) — енді түнде
  // күңгірт толтыру (fill), жазу ақ. Оған қоса батырма тыныш күйде мүлде көрінбейді — тек сырғыта бастағанда пайда болады.
  const bg = color === 'ink' && scheme === 'dark' ? c.fill : c[color];
  // Duet: accent фонында жазу — dOnAccent (түнде #5B95FF үстінде ақ емес, қою көк — оқылады)
  const fg: ColorName = color === 'accent' ? 'dOnAccent' : 'onAccent';
  const bgStyle = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0, 0.08], [0, 1], Extrapolation.CLAMP) }));
  const a = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(progress.get(), [0, 0.6, 1], [0.5, 0.9, 1], Extrapolation.CLAMP) }], opacity: interpolate(progress.get(), [0, 0.4], [0, 1], Extrapolation.CLAMP) }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={run} feedback="none" scaleTo={0.96} style={[s.action, left ? { marginLeft: 0, marginRight: 8 } : null]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: bg, borderRadius: radius }, bgStyle]} />
      <Animated.View style={[{ alignItems: 'center', gap: 4 }, a]}>
        <Icon name={icon} size={22} color={fg} />
        <Text size={12} weight="semibold" color={fg}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

// side='left' — оңға сырғыту (батырма сол жақта): көлденең беттер (пейджер) ішінде солға сырғыту бет ауыстырумен қақтығыспасын.
// bleed — ішіндегі карточканың көлеңкесі бар: қатар оны қимайды (әйтпесе бұрыштарында сұр төртбұрыш қалады).
// buzz=false — әрекет нәтиже емес (мыс. парақ ашу): діріл жоқ.
export function SwipeRow({ children, label, icon, color = 'red', onAction, radius = 16, testID, side = 'right', buzz = true, bleed }: { children: ReactNode; label: string; icon: IconName; color?: ColorName; onAction: () => void; radius?: number; testID?: string; side?: 'left' | 'right'; buzz?: boolean; bleed?: boolean }) {
  const ref = useRef<SwipeableMethods>(null);
  const fire = (m?: SwipeableMethods | null) => { if (buzz) haptic.success(); m?.close(); onAction(); };
  const render = (progress: SharedValue<number>, _t: SharedValue<number>, m: SwipeableMethods) => <Action progress={progress} label={label} icon={icon} color={color} radius={radius} run={() => fire(m)} left={side === 'left'} />;
  return (
    <ReanimatedSwipeable ref={ref} testID={testID} containerStyle={bleed ? s.bleed : undefined} friction={1.6} rightThreshold={W * 0.6} leftThreshold={W * 0.6} overshootRight={false} overshootLeft={false}
      onSwipeableOpen={() => fire(ref.current)}
      {...(side === 'left' ? { renderLeftActions: render } : { renderRightActions: render })}>
      {children}
    </ReanimatedSwipeable>
  );
}

const s = StyleSheet.create({ bleed: { overflow: 'visible' }, action: { width: W - 8, marginLeft: 8, alignItems: 'center', justifyContent: 'center' } });
