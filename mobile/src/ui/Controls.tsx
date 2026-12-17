// Басқару элементтері:
// • Segmented — Duet (27-блок, 06 «Қойындылар»): жолақ $surface2, толық дөңгелек, шегініс 4, аралық 4, биіктігі 46;
//   таңдалғаны — $surface, толық дөңгелек, көлеңке 0/1/3 6%; мәтін Duet/Body strong ink (таңдалған) / Duet/Body ink2. Бәрі бет масштабымен k.
//   Таңдау ауысқанда фон серіппемен сырғиды (motion.screen — секірмейтін).
// • Chip (Figma 14 «Іздеу»): 35 биік, бұрыш 18, шегініс 9/10/9/14, мәтін 14 Semi Bold.
// • Field (Figma 10 «Өріс»): 60 биік, бұрыш 16, шегініс 16; белсенді — 2px ink жиек, қате — 2px red.
import { forwardRef, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View, type LayoutChangeEvent, type TextInputProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, lineHeightFor, snapSize, type ColorName } from '@/theme/tokens';
import { Pressable } from './Pressable';
import { sc } from './scale';
import { Text, TextScale } from './Text';

/** progress — сырғытылатын беттердің үлесі (0…n−1): берілсе, таңдау фоны саусақпен бірге жүреді (Пакеттерім, Патша 2026-12-01).
 *  Reacticx «Segmented Control» сабағы (2026-12-04): таңдау пішінін саусақпен сүйреп ауыстыруға болады — ұстағанда сәл кішірейеді (0,95),
 *  әр бөліктен өткенде жеңіл діріл (selection haptic), жібергенде ең жақын бөлікке серіппемен жабысады. */
/** track — жолақ түсі: әдетте Duet $surface2. */
// variant 'ink' — Duet 16 (Таңдаулы қойындылары): $elevated жолақ, бұрыш 12, таңдалғаны қара (ink) + $elevated жазу, 13 Semi Bold, биіктік 36.
// variant 'box' — Duet 2 · 18 (Сыйлық жасау, 883:16658): жолақ бұрышы 16 (түсі track, әдетте $surface), таңдалғаны $elevated бұрышы 12, көлеңкесіз, биіктігі 38.
// variant 'rect' — Duet 21 (Сатып алу тарихы, 834:14818): жолақ $surface2 бұрышы 12, таңдалғаны $elevated бұрышы 9 (көлеңкесіз), мәтіні pill-дегідей.
export function Segmented<T extends string>({ items, value, onChange, progress, track = 'surface2', variant = 'pill' }: { items: { key: T; label: string }[]; value: T; onChange: (k: T) => void; progress?: SharedValue<number>; track?: ColorName; variant?: 'pill' | 'ink' | 'rect' | 'box' }) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  const P = sc(4, k); // шегініс те, аралық та 4
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const idx = Math.max(0, items.findIndex((i) => i.key === value));
  const n = items.length;
  const seg = w > 0 ? (w - P * 2 - P * (n - 1)) / n : 0;
  const step = seg + P;
  const drag = useSharedValue(-1); // < 0 — сүйреу жоқ
  const press = useSharedValue(0);
  const hover = useSharedValue(idx);
  const pick = (k: number) => { const it = items[k]; if (it && it.key !== value) onChange(it.key); };
  const pan = Gesture.Pan()
    .enabled(seg > 0)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onBegin(() => { press.set(withSpring(1, { damping: 20, stiffness: 400 })); })
    .onStart(() => { hover.set(idx); })
    .onUpdate((e) => {
      const x = Math.min(Math.max(e.x - P - seg / 2, 0), (n - 1) * step);
      drag.set(x);
      const k = Math.round(x / step);
      if (k !== hover.get()) { hover.set(k); scheduleOnRN(haptic.selection); }
    })
    .onEnd(() => { scheduleOnRN(pick, hover.get()); })
    .onFinalize(() => {
      press.set(withSpring(0, { damping: 20, stiffness: 400 }));
      drag.set(-1); // жібергенде пішін саусақ тұрған жерден жаңа орнына серіппемен сырғиды (withSpring ағымдағы мәннен бастайды)
    });
  // Таңдау фонының орны бір жерде (sv) — фон да, жазулардың түсі де (2.4) осыдан оқиды.
  const sv = useSharedValue(idx * step);
  useEffect(() => {
    const x = idx * step;
    sv.set(reduce || seg === 0 ? withTiming(x, { duration: seg === 0 ? 0 : 150 }) : withSpring(x, { damping: 34, stiffness: 300 }));
  }, [idx, step, seg, reduce, sv]);
  const pos = useDerivedValue(() => {
    const d = drag.get();
    if (d >= 0) return d;
    if (progress) return progress.get() * step;
    return sv.get();
  }, [step, progress]);
  // Сығылу ені бойынша (Патша, 2026-12-04: сыйлау бетіндегі «Телефон / @username» индикаторы «қатты анимацияланады»):
  // 2 қойындыда фон ≈170 px, 5% сығылу әр шетінен ≈8 px еді. Енді ең көбі ≈6 px барлық енінде, серіппе асып кетпейді.
  const squeeze = seg > 0 ? Math.min(0.04, 6 / seg) : 0;
  const ink = variant === 'ink';
  const rect = variant === 'rect';
  const box = variant === 'box';
  const R = ink || rect ? { borderRadius: sc(12, k) } : box ? { borderRadius: sc(16, k) } : null;
  const thumb = useAnimatedStyle(() => {
    const sc = 1 - press.get() * squeeze;
    return { width: seg, transform: [{ translateX: pos.get() }, { scale: sc }] };
  }, [seg, squeeze]);
  return (
    <GestureDetector gesture={pan}>
      <View accessibilityRole="tablist" onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={[sg.track, { backgroundColor: c[track], padding: P, gap: P }, R]}>
        {seg > 0 ? <Animated.View style={[sg.thumb, { backgroundColor: ink ? c.ink : rect || box ? c.elevated : c.dSurface, top: P, bottom: P, left: P }, ink || box ? { borderRadius: sc(12, k) } : rect ? { borderRadius: sc(9, k) } : sg.thumbShadow, thumb]} /> : null}
        {items.map((it, i) => {
          const on = it.key === value;
          return (
            <Pressable key={it.key} accessibilityRole="tab" accessibilityState={{ selected: on }} feedback="selection" scaleTo={1} onPress={() => onChange(it.key)} style={[sg.item, { height: sc(ink ? 36 : 38, k) }, R]}>
              {seg > 0 ? <SegLabel pos={pos} x={i * step} w={step} label={it.label} ink={ink} />
                : ink ? <Text exact size={13} weight="semibold" color={on ? 'elevated' : 'ink2'} numberOfLines={1}>{it.label}</Text>
                : <Text type={on ? 'bodyStrong' : 'body'} color={on ? 'ink' : 'ink2'} numberOfLines={1}>{it.label}</Text>}
            </Pressable>
          );
        })}
      </View>
    </GestureDetector>
  );
}
// 2.4 «masked tab label»: таңдау фоны жазудың үстіне жылжыған сайын жазу ink2 → ink (Semi Bold) біртіндеп ауысады —
// iOS-тағыдай түс фонмен бірге «ағып» өтеді, секірмейді. Екі қабат, мөлдірлігі фонның қашықтығымен (UI-ағында).
function SegLabel({ pos, x, w, label, ink }: { pos: SharedValue<number>; x: number; w: number; label: string; ink?: boolean }) {
  const top = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.abs(pos.get() - x) / w) }), [x, w]);
  const base = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.abs(pos.get() - x) / w) }), [x, w]);
  return (
    <View>
      <Animated.View style={base}>{ink ? <Text exact size={13} weight="semibold" color="ink2" numberOfLines={1}>{label}</Text> : <Text type="body" color="ink2" numberOfLines={1}>{label}</Text>}</Animated.View>
      <Animated.View pointerEvents="none" style={[sg.labelTop, top]}>{ink ? <Text exact size={13} weight="semibold" color="elevated" numberOfLines={1}>{label}</Text> : <Text type="bodyStrong" color="ink" numberOfLines={1}>{label}</Text>}</Animated.View>
    </View>
  );
}
const sg = StyleSheet.create({
  labelTop: { position: 'absolute', left: -8, right: -8, top: 0, alignItems: 'center' },
  track: { flexDirection: 'row', borderRadius: 999 },
  thumb: { position: 'absolute', borderRadius: 999 },
  thumbShadow: { boxShadow: '0 1px 3px rgba(0,0,0,0.06)' },
  item: { flex: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});

// 2.7 (Reacticx «Animated Chip»): таңдалғанда қара фон серіппемен «толып» шығады (0,6 → 1 масштаб + мөлдірлік), жазу түсі
// ақырын ауысады, чиптің өзі сәл серпіледі. Таңдау алынса — фон жұмсақ сөнеді. Екі қабат (фон мен жазу), UI-ағында.
// outline — ақ беттегі чип (D шешімі, Патша 2026-12-14): ақ + жұқа жиек line (таңдалғанда — ink), әйтпесе ақ бетте ақ чип көрінбейді.
// duet — Duet 16 (Таңдаулы сұрыптау чиптері): биіктік 32, бұрыш 16, шегініс 14, 13 Semi Bold, фоны $elevated (жиексіз), таңдалғаны ink + $elevated жазу; Figma × k.
export function Chip({ label, selected, onPress, right, outline, duet, testID }: { label: string; selected?: boolean; onPress?: () => void; right?: ReactNode; outline?: boolean; duet?: boolean; testID?: string }) {
  const { c, scheme } = useTheme();
  const k = useContext(TextScale);
  const reduce = useReducedMotion();
  const on = Boolean(selected);
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    p.set(reduce ? withTiming(on ? 1 : 0, { duration: 120 }) : on ? withSpring(1, { damping: 22, stiffness: 300, mass: 0.7 }) : withTiming(0, { duration: 180 }));
  }, [on, reduce, p]);
  const fill = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get()), transform: [{ scale: 0.6 + Math.min(1.05, p.get()) * 0.4 }] }));
  const inkTxt = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - p.get()) }));
  const onTxt = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get()) }));
  const onColor = duet ? c.elevated : scheme === 'dark' ? c.bg : c.onAccent;
  const D = duet ? { height: sc(32, k), borderRadius: sc(16, k), paddingLeft: sc(14, k), paddingRight: sc(14, k) } : null;
  const label2 = (color: string) => (duet ? <Text exact size={13} weight="semibold" style={{ color }}>{label}</Text> : <Text size={14} weight="semibold" style={{ color }}>{label}</Text>);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} feedback="selection" style={[ch.chip, { backgroundColor: duet ? c.elevated : c.surface }, outline ? { borderWidth: 1, borderColor: on ? c.ink : c.line } : null, D]}>
      <Animated.View pointerEvents="none" style={[ch.fill, { backgroundColor: c.ink }, D ? { borderRadius: D.borderRadius } : null, fill]} />
      <View>
        <Animated.View style={inkTxt}>{label2(c.ink)}</Animated.View>
        <Animated.View pointerEvents="none" style={[ch.txtTop, onTxt]}>{label2(onColor)}</Animated.View>
      </View>
      {right}
    </Pressable>
  );
}
const ch = StyleSheet.create({
  chip: { height: 35, borderRadius: 18, paddingLeft: 14, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 18 },
  txtTop: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
});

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
