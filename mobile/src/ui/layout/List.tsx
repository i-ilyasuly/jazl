// Тізім — Duet 07 v1-a (Figma 832:7168 «Топ: БАПТАУЛАР»): топ атауы Micro ink3, аралығы 8; тізім — surface, бұрыш 16;
// жол — шегініс 12/14, аралық 12; белгіше-тақта 32 (бұрыш 12, surface2) ішінде бір түсті ink белгіше 19,8 (сызығы 1,8);
// атауы Body ink, түсініктемесі Caption ink2 (аралық 1); оң жақтағы мән Caption ink2; «›» 18 ink3.
// Жолдар арасы — толық енді 1 px line (жолдың үстіңгі шеті). Өлшемдер бет масштабымен k (TextScale) кішірейеді.
import { Children, Fragment, isValidElement, useContext, type ReactNode } from 'react';
import { Platform, Pressable as RNPressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '../primitives/Icon';
import type { IconName } from '../primitives/iconData';
import { Text, TextScale } from '../primitives/Text';

const z = (n: number, k: number) => Math.round(n * k * 2) / 2;

export function ListGroup({ children, title, testID }: { children: ReactNode; title?: string; testID?: string }) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={{ gap: z(8, k) }} testID={testID}>
      {title ? <Text type="micro" color="ink3" accessibilityRole="header">{title}</Text> : null}
      <View style={{ backgroundColor: c.dSurface, borderRadius: z(16, k), overflow: 'hidden' }}>
        {items.map((el, i) => (
          <Fragment key={el.key ?? i}>
            {i > 0 ? <View style={{ height: 1, backgroundColor: c.line }} /> : null}
            {el}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  /** Белгіше тақтасының фоны (Duet: surface2) */
  iconBg?: ColorName;
  /** Оң жақтағы мән (мыс. «Қазақша») */
  value?: string;
  danger?: boolean;
  onPress?: () => void;
  right?: ReactNode;
  /** Белгіше түсі (Duet: ink) */
  iconColor?: ColorName;
  /** Қызыл сан белгісі */
  badge?: number;
  testID?: string;
};

export function ListRow({ title, subtitle, icon, iconBg = 'surface2', value, danger, onPress, right, iconColor = 'ink', badge, testID }: RowProps) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  const body = (
    <View style={[s.row, { gap: z(12, k), paddingVertical: z(12, k), paddingHorizontal: z(14, k) }]}>
      {icon ? (
        <View style={[s.tile, { width: z(32, k), height: z(32, k), borderRadius: z(12, k), backgroundColor: c[iconBg] }]}>
          <Icon name={icon} size={z(19.8, k)} color={danger ? 'dDanger' : iconColor} strokePx={1.8} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 1 }}>
        <Text type="body" color={danger ? 'dDanger' : 'ink'} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text type="caption" color="ink2" numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {value ? <Text type="caption" color="ink2" numberOfLines={1} style={{ flexShrink: 1, maxWidth: '45%' }}>{value}</Text> : null}
      {badge ? <View style={[s.badge, { backgroundColor: c.dDanger, minWidth: z(22, k), height: z(22, k), paddingHorizontal: z(5, k) }]}><Text type="micro" color="dOnAccent">{String(badge)}</Text></View> : null}
      {right ?? (onPress ? <Icon name="chev" size={z(18, k)} color="ink3" /> : null)}
    </View>
  );
  return onPress ? (
    // 3.9: толық енді жол сығылмайды — басқанда фоны сұрланады (iOS), Android-та толқын (ripple)
    <RNPressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
      android_ripple={{ color: c.line }} style={({ pressed }) => ({ backgroundColor: pressed && Platform.OS !== 'android' ? c.surface2 : c.dSurface })}>{body}</RNPressable>
  ) : body;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  tile: { alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
