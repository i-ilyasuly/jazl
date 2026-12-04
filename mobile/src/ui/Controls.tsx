// Басқару элементтері:
// • Segmented (Figma 05 «Қойындылар»): жолақ segment түсті, бұрыш 16, шегініс 4; таңдалғаны — surface, бұрыш 12, көлеңке; мәтін 14 (Semi Bold / Medium ink2).
//   Таңдау ауысқанда фон серіппемен сырғиды (motion.screen — секірмейтін).
// • Chip (Figma 14 «Іздеу»): 35 биік, бұрыш 18, шегініс 9/10/9/14, мәтін 14 Semi Bold.
// • Field (Figma 10 «Өріс»): 60 биік, бұрыш 16, шегініс 16; белсенді — 2px ink жиек, қате — 2px red.
import { forwardRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View, type LayoutChangeEvent, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts, lineHeightFor, snapSize } from '@/theme/tokens';
import { Pressable } from './Pressable';
import { Text } from './Text';

/** progress — сырғытылатын беттердің үлесі (0…n−1): берілсе, таңдау фоны саусақпен бірге жүреді (Пакеттерім, Патша 2026-12-01) */
export function Segmented<T extends string>({ items, value, onChange, progress }: { items: { key: T; label: string }[]; value: T; onChange: (k: T) => void; progress?: SharedValue<number> }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const idx = Math.max(0, items.findIndex((i) => i.key === value));
  const seg = w > 0 ? (w - 8 - 4 * (items.length - 1)) / items.length : 0;
  const thumb = useAnimatedStyle(() => {
    if (progress) return { width: seg, transform: [{ translateX: progress.get() * (seg + 4) }] };
    const x = idx * (seg + 4);
    return { width: seg, transform: [{ translateX: reduce ? withTiming(x, { duration: 150 }) : withSpring(x, { damping: 28, stiffness: 320 }) }] };
  }, [idx, seg, reduce, progress]);
  return (
    <View accessibilityRole="tablist" onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={[sg.track, { backgroundColor: c.segment }]}>
      {seg > 0 ? <Animated.View style={[sg.thumb, { backgroundColor: c.surface }, thumb]} /> : null}
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} accessibilityRole="tab" accessibilityState={{ selected: on }} feedback="selection" scaleTo={0.98} onPress={() => onChange(it.key)} style={sg.item}>
            <Text size={14} weight={on ? 'semibold' : 'medium'} color={on ? 'ink' : 'ink2'} numberOfLines={1}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const sg = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: 16, padding: 4, gap: 4 },
  thumb: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: 12, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  item: { flex: 1, height: 35, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

export function Chip({ label, selected, onPress, right }: { label: string; selected?: boolean; onPress?: () => void; right?: ReactNode }) {
  const { c, scheme } = useTheme();
  const bg = selected ? c.ink : c.surface;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(selected) }} onPress={onPress} feedback="selection" style={[ch.chip, { backgroundColor: bg }]}>
      <Text size={14} weight="semibold" style={{ color: selected ? (scheme === 'dark' ? c.bg : c.onAccent) : c.ink }}>{label}</Text>
      {right}
    </Pressable>
  );
}
const ch = StyleSheet.create({ chip: { height: 35, borderRadius: 18, paddingLeft: 14, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 6 } });

type FieldProps = TextInputProps & { left?: ReactNode; error?: boolean; size?: 20 | 17 | 15 };
export const Field = forwardRef<React.ComponentRef<typeof TextInput>, FieldProps>(function Field({ left, error, size = 20, style, onFocus, onBlur, ...rest }, ref) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const [focus, setFocus] = useState(false);
  const border = error ? c.red : focus ? c.ink : 'transparent';
  const a = useAnimatedStyle(() => ({ borderColor: reduce ? border : withTiming(border, { duration: 150 }) }), [border, reduce]);
  return (
    <Animated.View style={[fl.box, { backgroundColor: c.surface }, a]}>
      {left}
      <TextInput
        ref={ref}
        placeholderTextColor={c.ink3}
        selectionColor={c.blue}
        cursorColor={c.blue}
        onFocus={(e) => { setFocus(true); onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); onBlur?.(e); }}
        style={[{ flex: 1, minWidth: 0, color: c.ink, fontFamily: fonts.semibold, fontSize: snapSize(size), lineHeight: lineHeightFor(snapSize(size)), padding: 0 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null, style]}
        {...rest}
      />
    </Animated.View>
  );
});
const fl = StyleSheet.create({ box: { height: 60, borderRadius: 16, borderWidth: 2, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 } });
