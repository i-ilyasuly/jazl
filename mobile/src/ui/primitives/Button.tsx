// Батырма — Duet (Figma «Duet» беті, Duet/Батырма 740:2035; 00 · Ортақ негіз ережесі): биіктігі 52, толық дөңгелек (999), ішкі шегініс 0/24,
// мәтін Duet/Button (16/20 Semi Bold, −0,2%).
// primary («Негізгі») — бренд түсі (accent) + onAccent мәтін; экранда біреу ғана. secondary («Екінші») — surface фон + ink мәтін.
// plain — фонсыз, мәтін-сілтеме (accentInk, Duet/Body strong; мыс. «Нөмірді өзгерту»). danger — тек жою әрекеті (Duet danger).
// ghost («Мөлдір», Duet 10 растау парағы «Бас тарту») — фонсыз, ink мәтін, бірақ биіктігі мен мәтіні негізгі батырмадай (52, Duet/Button).
// Барлық өлшем бет масштабымен k кішірейеді (TextScale — Figma 393 енге салынған беттер тар телефонда бүтіндей кішірейеді).
// stage — сәлемдесудің қара бетіндегі ақ батырма (Қара сахна, 2026-12-22).
// kaspi — тек Kaspi Pay әрекеттері (Kaspi брендінің ресми қызыл түсі, ақ мәтін — екі тақырыпта да бірдей).
// Жүктелу күйі: басылмайды, айналатын белгі (Figma 08 «Төлеу батырмасы · күйлер» — қайта басу екінші сұрау жасамайды).
import { useContext } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from './Icon';
import { PulsingDots } from '../motion/Motion';
import type { IconName } from './iconData';
import { Pressable } from './Pressable';
import { Text, TextScale } from './Text';
import { brands, fixed } from '@/theme/tokens';

type Variant = 'primary' | 'secondary' | 'danger' | 'plain' | 'ghost' | 'kaspi' | 'stage';
type Props = {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Ені: fill — ата-анасына толық, auto — мазмұнына қарай */
  width?: 'fill' | 'auto';
  /** Биіктігі: l — 52 (әдепкі), m — 48, шегініс 22 (Duet 08 «Пакет таңдау» — төменгі панельде бағамен қатар) */
  size?: 'l' | 'm';
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
};

const KASPI_RED = brands.kaspi;
const V: Record<Variant, { bg: ColorName | null; fg: ColorName; raw?: string }> = {
  primary: { bg: 'accent', fg: 'dOnAccent' },
  secondary: { bg: 'dSurface', fg: 'ink' },
  danger: { bg: 'dDanger', fg: 'dOnAccent' },
  plain: { bg: null, fg: 'accentInk' },
  ghost: { bg: null, fg: 'ink' },
  kaspi: { bg: null, fg: 'onAccent', raw: KASPI_RED },
  stage: { bg: null, fg: 'dBg', raw: fixed.white },
};

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, width = 'fill', size = 'l', style, accessibilityHint, testID }: Props) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  const z = (n: number) => Math.round(n * k * 2) / 2;
  const v = V[variant];
  const busy = Boolean(loading);
  const plain = variant === 'plain';
  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      disabled={disabled}
      accessibilityState={{ disabled: Boolean(disabled), busy }}
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      testID={testID}
      feedback={plain ? 'selection' : 'light'}
      style={[
        plain ? [s.plain, { paddingHorizontal: z(8) }] : [s.base, size === 'm' ? { height: z(48), paddingHorizontal: z(22) } : { height: z(52), paddingHorizontal: z(24) }],
        v.bg ? { backgroundColor: c[v.bg] } : v.raw ? { backgroundColor: v.raw } : null,
        width === 'fill' ? s.fill : null,
        style,
      ]}
    >
      {busy ? (
        <PulsingDots color={c[v.fg]} />
      ) : (
        <View style={[s.row, { gap: z(8) }]}>
          {icon ? <Icon name={icon} size={z(20)} color={v.fg} /> : null}
          <Text type={plain ? 'bodyStrong' : 'button'} color={v.fg} numberOfLines={1}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  base: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  plain: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  fill: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
});
