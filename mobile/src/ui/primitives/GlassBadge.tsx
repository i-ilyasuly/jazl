// Жазылым карточкасының әйнек белгілері (Патша, 2026-12-27; Figma «Glass/…» стильдері, 01 бет «Жазылым карточкасы»).
//  • PhotoGlass — фотоның үстінде (★, 👥, «қалды»): мөлдір реңк, жарық жиек, ақ жазу. Реңкі барлық фотода БІРДЕЙ: ашық фотода да қоюлатпаймыз (Патша).
//  • SoftGlass — карточканың ақ бөлігінде (ТОП, Ыстық, −N%, 0·0·N, «Ең көп алынады»): жиек градиенті, оның ішінде бет градиенті.
//
// ЖЫЛДАМДЫҚ (Патша, 2026-12-27: «қатпауы керек»): белгі бір рет салынады, тізім жылжығанда дайын күйінде жылжиды. Сондықтан мұнда:
//  – тірі әйнек (expo-glass-effect) пен бұлдыр (expo-blur) ЖОҚ, iOS 26-да да: олар астындағы сурет жылжыған сайын қайта салынады;
//  – ішкі (inset) boxShadow жоқ: жиек пен жарық градиентпен берілген. Көлеңке біреу ғана, түнде ол да жоқ;
//  – түстер қосымша ашылғанда бір рет есептеледі, рендерде есептеу жоқ.
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { alpha, glassBadge, lighten, type Scheme } from '@/theme/tokens';
import { Shine } from '../motion/Shine';

export type GlassHue = 'top' | 'hot' | 'off' | 'inst' | 'plain';
const HUES: GlassHue[] = ['top', 'hot', 'off', 'inst', 'plain'];
/** Жиектің жуандығы. Белгінің өлшемі өзгермеуі үшін шегіністен осыны аламыз (OfferCard.tsx) */
export const RIM = 0.75;

type Four = readonly [string, string, string, string];
const look = (scheme: Scheme, h: GlassHue) => {
  const g = glassBadge[scheme];
  const [from, to, shadow] = g[h];
  const [a, b, c, d] = g.rim;
  return {
    rim: [lighten(from, a), lighten(from, b), lighten(to, c), lighten(to, d)] as Four,
    face: [lighten(from, g.light[0]), from, to, lighten(to, g.light[1])] as Four,
    shadow: scheme === 'dark' ? undefined : { boxShadow: `0 1.5px 4px ${alpha(shadow, 0.5)}` },
  };
};
const all = (scheme: Scheme) => Object.fromEntries(HUES.map((h) => [h, look(scheme, h)])) as Record<GlassHue, ReturnType<typeof look>>;
const LOOK = { light: all('light'), dark: all('dark') };
const RIM_AT = [0, 0.35, 0.65, 1] as const;
const FACE_AT = [0, 0.1, 0.9, 1] as const;
const TL = { x: 0, y: 0 }, BR = { x: 1, y: 1 };

/** Мөлдір әйнектегі ақ жазу: жұқа көлеңкесі әріпті фотодан ажыратады */
export const photoInk: TextStyle = { color: glassBadge.photo.ink, textShadowColor: glassBadge.photo.textShadow, textShadowOffset: { width: 0, height: 0.5 }, textShadowRadius: 3 };

export function PhotoGlass({ children, style, radius, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius: number; accessibilityLabel?: string }) {
  return <View testID="glass-photo" style={[s.photo, { borderRadius: radius }, style]} accessibilityLabel={accessibilityLabel}>{children}</View>;
}

/** shine — бір рет жүгіріп өтетін жылтыр (жеңілдік). Көлеңкесі сыртқы қабатта: Shine мазмұнын кеседі */
export function SoftGlass({ hue, children, style, radius, shine }: { hue: GlassHue; children: ReactNode; style?: StyleProp<ViewStyle>; radius: number; shine?: boolean }) {
  const { scheme } = useTheme();
  const g = LOOK[scheme][hue];
  const r = { borderRadius: radius };
  const badge = (
    <LinearGradient colors={g.rim} locations={RIM_AT} start={TL} end={BR} style={[r, s.rim]}>
      <LinearGradient colors={g.face} locations={FACE_AT} style={[style, { borderRadius: radius - RIM }]}>{children}</LinearGradient>
    </LinearGradient>
  );
  return <View testID={`glass-${hue}`} style={[r, g.shadow]}>{shine ? <Shine style={r}>{badge}</Shine> : badge}</View>;
}

const s = StyleSheet.create({
  rim: { padding: RIM },
  // Жарық сол жақ үстінен түседі: үсті мен сол жағы жарығырақ
  photo: {
    backgroundColor: glassBadge.photo.fill, borderWidth: RIM,
    borderTopColor: glassBadge.photo.rimA, borderLeftColor: glassBadge.photo.rimA, borderRightColor: glassBadge.photo.rimB, borderBottomColor: glassBadge.photo.rimB,
  },
});
