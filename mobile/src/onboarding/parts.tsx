// Сәлемдесу баптауларының ортақ бөлшектері — Duet (27-блок, 02 «Тіл және қала таңдау» v1-b, Figma 831:4154 / 831:4202).
// • StepBar: биіктігі 40 қатар — (артқа 40 дөңгелек, тек 2-қадамнан) + 2 бөлікті прогресс (биіктігі 4, толық дөңгелек, аралық 6;
//   өткені accent, қалғаны line) + «1 / 2» (Duet/Caption, ink3), аралық 12.
// • LangSwitch: жолақ 52 (surface, ішкі шегініс 4, аралық 4, толық дөңгелек), сырғымалы белгі 44 (elevated, көлеңке 0/2/8 8%),
//   мәтін Duet/Body strong: таңдалғаны ink, басқасы ink2.
// • CityRow: 68 биік, бұрышы 16, шегініс 0/16, аралық 14. Таңдалғаны — accentSoft фон, атауы Duet/Body L ink, астында «Қазір қолжетімді»
//   (Caption accentInk), оңда 24 дөңгелек белгі (accent + ақ құсбелгі). Ашылмаған қала — surface фон, атауы ink2, оңда «Жуырда»
//   (Micro, info / infoSoft, бұрышы 8, шегініс 4/8).
// • Figma-дағы «✓» мен «➤» — мәтін белгілері; Android-тың қосалқы қаріпі басқаша салатындықтан, мұнда SVG белгіше (Icon).
import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, withSpring, withTiming } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';
import { alpha, fixed } from '@/theme/tokens';

// Кіру беттеріндегі (телефон, код, Telegram) «артқа» — iOS 26 шыны дөңгелегі (35-құжат 1.2), бұрынғыдай.
export function BackButton({ onPress, size = 40 }: { onPress?: () => void; size?: number }) {
  const { t } = useT();
  return <GlassButton icon="back" label={t('Артқа')} onPress={onPress ?? goBack} size={size} iconSize={size >= 44 ? 22 : 20} testID="auth-back" />;
}

export function StepBar({ step, back }: { step: 1 | 2; back?: boolean }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  return (
    <View style={{ height: sc(40, k), flexDirection: 'row', alignItems: 'center', gap: sc(12, k) }} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 2, now: step }}>
      {back ? (
        <Pressable testID="auth-back" accessibilityRole="button" accessibilityLabel={t('Артқа')} onPress={goBack} hitSlop={6}
          style={{ width: sc(40, k), height: sc(40, k), borderRadius: 999, backgroundColor: c.dSurface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="back" size={sc(20, k)} color="ink" />
        </Pressable>
      ) : null}
      <View style={{ flex: 1, flexDirection: 'row', gap: sc(6, k) }}>
        {[1, 2].map((i) => <Segment key={i} on={i <= step} />)}
      </View>
      <Text type="caption" color="ink3">{tt('{0} / {1}', [step, 2])}</Text>
    </View>
  );
}

function Segment({ on }: { on: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const a = useAnimatedStyle(() => ({ backgroundColor: reduce ? (on ? c.accent : c.line) : withTiming(on ? c.accent : c.line, { duration: 260 }) }), [on, c, reduce]);
  return <Animated.View style={[{ flex: 1, height: sc(4, k), borderRadius: 999 }, a]} />;
}

export function LangSwitch<K extends string>({ value, items, onChange }: { value: K; items: { key: K; label: string; testID?: string }[]; onChange: (k: K) => void }) {
  const { c } = useTheme();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const P = sc(4, k), G = sc(4, k);
  const cell = w > 0 ? (w - P * 2 - G * (items.length - 1)) / items.length : 0;
  const idx = Math.max(0, items.findIndex((i) => i.key === value));
  const x = idx * (cell + G);
  const thumb = useAnimatedStyle(() => ({ width: cell, transform: [{ translateX: reduce ? x : withTiming(x, { duration: 200, easing: Easing.out(Easing.cubic) }) }] }), [x, cell, reduce]);
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} accessibilityRole="radiogroup"
      style={{ height: sc(52, k), borderRadius: 999, backgroundColor: c.dSurface, padding: P, flexDirection: 'row', gap: G }}>
      {cell > 0 ? <Animated.View style={[{ position: 'absolute', top: P, bottom: P, left: P, borderRadius: 999, backgroundColor: c.elevated, boxShadow: `0 2px 8px ${alpha(fixed.black, 0.08)}` }, thumb]} /> : null}
      {items.map((it) => (
        <Pressable key={it.key} testID={it.testID} accessibilityRole="radio" accessibilityState={{ selected: it.key === value }} feedback="selection" scaleTo={0.98}
          onPress={() => onChange(it.key)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 999 }}>
          <Text type="bodyStrong" color={it.key === value ? 'ink' : 'ink2'}>{it.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function CityRow({ label, open, selected, onPress, testID }: { label: string; open: boolean; selected: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: selected ? (reduce ? 1 : withSpring(1, { damping: 14, stiffness: 320 })) : 0.6 }], opacity: selected ? 1 : 0 }), [selected, reduce]);
  const box = { height: sc(68, k), borderRadius: sc(16, k), paddingHorizontal: sc(16, k), flexDirection: 'row', alignItems: 'center', gap: sc(14, k), backgroundColor: selected ? c.accentSoft : c.dSurface } as const;
  // Ашылмаған қала — басылмайды, бірақ Figma-дағыдай бозармайды (Pressable disabled 0.45 мөлдірлік берер еді): атауы ink2, «Жуырда» белгісі
  if (!open) return (
    <View testID={testID} accessible accessibilityRole="radio" accessibilityState={{ selected: false, disabled: true }} accessibilityLabel={`${label}, ${t('Жуырда')}`} style={box}>
      <View style={{ flex: 1 }}><Text type="bodyL" color="ink2">{label}</Text></View>
      <View style={{ borderRadius: sc(8, k), paddingVertical: sc(4, k), paddingHorizontal: sc(8, k), backgroundColor: c.infoSoft }}>
        <Text type="micro" color="info">{t('Жуырда')}</Text>
      </View>
    </View>
  );
  return (
    <Pressable testID={testID} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={label}
      feedback="selection" scaleTo={0.985} onPress={onPress} style={box}>
      <View style={{ flex: 1, gap: sc(2, k) }}>
        <Text type="bodyL" color="ink">{label}</Text>
        <Text type="caption" color={selected ? 'accentInk' : 'ink3'}>{t('Қазір қолжетімді')}</Text>
      </View>
      <View style={{ width: sc(24, k), height: sc(24, k), borderRadius: 999, borderWidth: selected ? 0 : 2, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 999, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }, dot]}>
          <Icon name="checkBold" size={sc(14, k)} color="dOnAccent" />
        </Animated.View>
      </View>
    </Pressable>
  );
}
