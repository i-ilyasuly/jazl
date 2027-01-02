// «Басып ұстап растау» батырмасы (Патша тапқан HoldToConfirm, 2026-11-30 — React Native / Reanimated нұсқасы).
// Қайтарылмайтын әрекеттерге: аккаунтты жою, ақшаны қайтару, картаны жою, тапсырыстан бас тарту.
// • Күйлер: idle → holding (сол жақтан оңға толық бояу, duration мс, сызықты) → confirmed (толық түс + ✓ «Расталды»), resetAfter мс кейін idle.
// • Ерте жіберсе не саусақ батырмадан шығып кетсе — бояу 180 мс-та кері қайтады (cubic-bezier(0.23, 1, 0.32, 1)), әрекет болмайды.
// • Бояу астындағы мәтін ақ, сыртындағы — түсті: екі қабат, үстіңгісі ені бойынша кесіледі (clip-path inset орнына overflow: hidden).
// • Reduce Motion: бояу бірден толады (уақыт бәрібір ұстау керек). Экран оқу құралы: «activate» әрекеті бірден растайды (VoiceOver/TalkBack-та ұстау қиын).
// • Діріл: басқанда жоқ (Патша ережесі) — тек нәтижеде, шақырушы өзі береді.
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import type { IconName } from './iconData';
import { PulsingDots } from '../motion/Motion';
import { Text } from './Text';

type Tone = 'danger' | 'ink';
type Props = {
  title: string;
  onConfirm: () => void;
  confirmedTitle?: string;
  icon?: IconName;
  tone?: Tone;
  duration?: number;
  resetAfter?: number;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

const OUT = Easing.bezier(0.23, 1, 0.32, 1);

export function HoldButton({ title, onConfirm, confirmedTitle, icon, tone = 'danger', duration = 1400, resetAfter = 1800, disabled, busy, testID, style }: Props) {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  const [status, setStatus] = useState<'idle' | 'holding' | 'confirmed'>('idle');
  const [w, setW] = useState(0);
  const p = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reset = useRef<ReturnType<typeof setTimeout> | null>(null);

  const solid = tone === 'danger' ? c.danger : c.ink;
  const soft = tone === 'danger' ? c.redSoft : c.fill;
  const ink = tone === 'danger' ? c.dangerText : c.ink;
  const onSolid = tone === 'danger' ? c.dOnAccent : c.bg; // түнде ашық қызыл үстіне қою жазу

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); if (reset.current) clearTimeout(reset.current); }, []);

  const start = () => {
    if (disabled || busy || status !== 'idle') return;
    if (reset.current) { clearTimeout(reset.current); reset.current = null; }
    setStatus('holding');
    p.set(reduce ? 1 : withTiming(1, { duration, easing: Easing.linear }));
    timer.current = setTimeout(() => {
      timer.current = null;
      setStatus('confirmed');
      onConfirm();
      if (resetAfter > 0) reset.current = setTimeout(() => { setStatus('idle'); p.set(0); reset.current = null; }, resetAfter);
    }, duration);
  };
  const cancel = () => {
    if (!timer.current) return;
    clearTimeout(timer.current); timer.current = null;
    cancelAnimation(p);
    p.set(reduce ? 0 : withTiming(0, { duration: 180, easing: OUT }));
    setStatus('idle');
  };
  // Өшірілсе (мыс. сұрау жүріп жатыр) — ұстау тоқтайды
  useEffect(() => { if (disabled || busy) cancel(); }, [disabled, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const fill = useAnimatedStyle(() => ({ width: p.get() * w }));
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const done = status === 'confirmed';
  const label = (onFill: boolean) => (
    <View style={s.row}>
      {icon ? <Icon name={icon} size={18} color={onFill ? (tone === 'danger' ? 'dOnAccent' : 'bg') : tone === 'danger' ? 'dangerText' : 'ink'} /> : null}
      <Text size={16} weight="semibold" style={{ color: onFill ? onSolid : ink }} numberOfLines={1}>{title}</Text>
    </View>
  );

  return (
    <Pressable
      testID={testID}
      onLayout={onLayout}
      onPressIn={start}
      onPressOut={cancel}
      disabled={disabled}
      pressRetentionOffset={8}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={t('Растау үшін басып ұстап тұрыңыз')}
      accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(busy) || status === 'holding' }}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'activate' && !disabled && !busy && status === 'idle') { setStatus('confirmed'); p.set(1); onConfirm(); } }}
      style={({ pressed }) => [s.btn, { backgroundColor: done ? solid : soft, borderColor: solid, opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed && !done ? 0.98 : 1 }] }, style]}
    >
      {busy ? <PulsingDots color={done ? onSolid : ink} />
        : done ? (
          <View style={s.row}>
            <Icon name="checkBold" size={16} color={tone === 'danger' ? 'onAccent' : 'bg'} />
            <Text size={16} weight="semibold" style={{ color: onSolid }}>{confirmedTitle ?? t('Расталды')}</Text>
          </View>
        ) : (
          <>
            {label(false)}
            <Animated.View style={[s.fill, fill]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={[s.fillInner, { width: w, backgroundColor: solid }]}>{label(true)}</View>
            </Animated.View>
          </>
        )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { height: 52, borderRadius: 16, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  fillInner: { position: 'absolute', left: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
});
