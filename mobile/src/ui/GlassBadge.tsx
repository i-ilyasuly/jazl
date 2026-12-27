// Жазылым карточкасының әйнек белгілері (Патша, 2026-12-27; Figma «Glass/…» стильдері, 01 бет «Жазылым карточкасы»).
//  • PhotoGlass — фотоның үстінде (★, 👥, «қалды»): мөлдір әйнек, жазуы ақ. Реңкі барлық фотода БІРДЕЙ: ашық фотода да қоюлатпаймыз (Патша).
//    iOS 26+ — нағыз Apple әйнегі (clear), жиегін жүйе салады. Android, ескі iPhone, веб — сол реңк пен жарық жиек; жиектегі сыну жоқ,
//    бұлдыр да қоспаймыз: карточка сайын екі бұлдыр тізімді баяулатады, ал бұл өлшемде айырмасы білінбейді.
//    Реңк әйнектің астында әрқашан салынады: әйнек қандай да бір себеппен шықпай қалса да, ақ жазу жалаң фотода қалмайды.
//  • SoftGlass — карточканың ақ бөлігінде (ТОП, Ыстық, −N%, 0·0·N, «Ең көп алынады»): градиент + ішкі жарық + жиек + сол түстің көлеңкесі.
//    Астында сындыратын сурет жоқ, сондықтан барлық телефонда бірдей сурет (ішкі жарық пен жиектің жылтыры — Android 10-нан бастап).
import { GlassView } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { alpha, glassBadge, type Scheme } from '@/theme/tokens';
import { liquid, useReduceTransparency } from './Glass';
import { Shine } from './Shine';

export type GlassHue = 'top' | 'hot' | 'off' | 'inst' | 'plain';
const HUES: GlassHue[] = ['top', 'hot', 'off', 'inst', 'plain'];
const RIM = 0.75;

// Жарық сол жақ үстінен түседі: жиегі сол жақ үсті мен оң жақ астында жарқырайды, қалған жері бәсең
const rim = (x: { rimA: string; rimB: string; rim: string }) => `inset ${RIM}px ${RIM}px 0 0 ${x.rimA}, inset -${RIM}px -${RIM}px 0 0 ${x.rimB}, inset 0 0 0 ${RIM}px ${x.rim}`;
const soft = (scheme: Scheme) => {
  const g = glassBadge[scheme];
  return { light: { boxShadow: `${rim(g)}, inset 0 1px 1.5px ${g.hi}, inset 0 -1px 3px ${g.lo}` } as ViewStyle,
    drop: Object.fromEntries(HUES.map((h) => [h, scheme === 'dark' ? undefined : `0 1.5px 4px ${alpha(g[h][1], 0.5)}`])) as Record<GlassHue, string | undefined> };
};
const SOFT = { light: soft('light'), dark: soft('dark') };
const PHOTO: ViewStyle = { boxShadow: rim(glassBadge.photo) };

/** Мөлдір әйнектегі ақ жазу: жұқа көлеңкесі әріпті фотодан ажыратады */
export const photoInk: TextStyle = { color: glassBadge.photo.ink, textShadowColor: glassBadge.photo.textShadow, textShadowOffset: { width: 0, height: 0.5 }, textShadowRadius: 3 };

/** still — көшірме (контекст мәзірі): мөлдірден шығады, сондықтан нативті әйнек қойылмайды */
export function PhotoGlass({ children, style, radius, still, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius: number; still?: boolean; accessibilityLabel?: string }) {
  const solid = useReduceTransparency();
  const r = { borderRadius: radius };
  const native = liquid && !solid && !still;
  return (
    <View testID="glass-photo" style={r} accessibilityLabel={accessibilityLabel}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, r, { backgroundColor: glassBadge.photo.fill }]} />
      {native ? <GlassView pointerEvents="none" glassEffectStyle="clear" style={[StyleSheet.absoluteFill, r, s.clip]} />
        : <View pointerEvents="none" style={[StyleSheet.absoluteFill, r, PHOTO]} />}
      <View style={style}>{children}</View>
    </View>
  );
}

/** shine — бір рет жүгіріп өтетін жылтыр (жеңілдік). Көлеңкесі сыртқы қабатта: Shine мазмұнын кеседі */
export function SoftGlass({ hue, children, style, radius, shine }: { hue: GlassHue; children: ReactNode; style?: StyleProp<ViewStyle>; radius: number; shine?: boolean }) {
  const { scheme } = useTheme();
  const g = SOFT[scheme];
  const r = { borderRadius: radius };
  const [from, to] = glassBadge[scheme][hue];
  const inner = (
    <>
      <LinearGradient pointerEvents="none" colors={[from, to]} style={[StyleSheet.absoluteFill, r]} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, r, g.light]} />
      {children}
    </>
  );
  return (
    <View testID={`glass-${hue}`} style={[r, { boxShadow: g.drop[hue] }]}>
      {shine ? <Shine style={[style, r]}>{inner}</Shine> : <View style={[style, r]}>{inner}</View>}
    </View>
  );
}

const s = StyleSheet.create({ clip: { overflow: 'hidden' } });
