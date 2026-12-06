// Тізім (Figma 06 «Профиль · Классикалық тізім»): топ — surface, бұрыш 16; жол — 56 биік, шегініс 11/12/11/14, аралық 12;
// белгіше-тақта 32×32 (бұрыш 9.6), атауы 15 Medium, түсініктемесі 12 Regular ink3; бөлгіш 1px line, сол жақтан 58.
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Platform, Pressable as RNPressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, type ColorName } from '@/theme/tokens';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Text } from './Text';

export function ListGroup({ children, title }: { children: ReactNode; title?: string }) {
  const { c } = useTheme();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={{ gap: 10 }}>
      {title ? <Text size={13} weight="semibold" color="ink3" style={{ marginLeft: 6, paddingTop: 6 }}>{title}</Text> : null}
      <View style={{ backgroundColor: c.surface, borderRadius: radius.card, overflow: 'hidden' }}>
        {items.map((el, i) => (
          <Fragment key={el.key ?? i}>
            {i > 0 ? <View style={{ height: 1, marginLeft: 58, backgroundColor: c.line }} /> : null}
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
  iconBg?: ColorName;
  value?: string;
  danger?: boolean;
  onPress?: () => void;
  right?: ReactNode;
  /** Белгіше түсі (әдепкі onAccent; қараңғы тақтада — мыс. «Тақырып» белгішесі) */
  iconColor?: ColorName;
  /** Қызыл сан белгісі (Figma 06 «Хабарландырулар» · 2) */
  badge?: number;
  testID?: string;
};

export function ListRow({ title, subtitle, icon, iconBg = 'ink', value, danger, onPress, right, iconColor = 'onAccent', badge, testID }: RowProps) {
  const { c } = useTheme();
  const body = (
    <View style={[s.row, subtitle ? null : s.rowTall]}>
      {icon ? (
        <View style={[s.tile, { backgroundColor: c[iconBg] }]}><Icon name={icon} size={20} color={iconColor} /></View>
      ) : null}
      <View style={{ flex: 1, gap: 1 }}>
        <Text size={15} weight="medium" color={danger ? 'dangerText' : 'ink'} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text size={12} color="ink3" numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {value ? <Text size={15} weight="semibold" tabular>{value}</Text> : null}
      {badge ? <View style={[s.badge, { backgroundColor: c.danger }]}><Text size={12} weight="bold" color="onAccent">{String(badge)}</Text></View> : null}
      {/* 3.11: «›» — iPhone белгісі; Android (Material) тізімінде болмайды */}
      {right ?? (onPress && Platform.OS !== 'android' ? <Icon name="chev" size={18} color="chev" /> : null)}
    </View>
  );
  return onPress ? (
    // 3.9 (Expo «The Squish Reflex»): толық енді жол сығылмайды — iOS баптауларындағыдай фоны сұрланады, Android-та толқын (ripple)
    <RNPressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      android_ripple={{ color: c.line }} style={({ pressed }) => ({ backgroundColor: pressed && Platform.OS !== 'android' ? c.fill : c.surface })}>{body}</RNPressable>
  ) : body;
}

const s = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 11, paddingBottom: 11, paddingLeft: 14, paddingRight: 12 },
  rowTall: { minHeight: 58, paddingTop: 13, paddingBottom: 13 },
  badge: { minWidth: 22, height: 19, borderRadius: 10, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 32, height: 32, borderRadius: 8.6, alignItems: 'center', justifyContent: 'center' },
});
