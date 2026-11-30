// Тізім (Figma 06 «Профиль · Классикалық тізім»): топ — surface, бұрыш 16; жол — 56 биік, шегініс 11/12/11/14, аралық 12;
// белгіше-тақта 32×32 (бұрыш 9.6), атауы 15 Medium, түсініктемесі 12 Regular ink3; бөлгіш 1px line, сол жақтан 58.
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, type ColorName } from '@/theme/tokens';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

export function ListGroup({ children, title }: { children: ReactNode; title?: string }) {
  const { c } = useTheme();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={{ gap: 8 }}>
      {title ? <Text size={12} weight="semibold" color="ink3" style={{ marginLeft: 4, letterSpacing: 0.3 }}>{title}</Text> : null}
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
};

export function ListRow({ title, subtitle, icon, iconBg = 'ink', value, danger, onPress, right }: RowProps) {
  const { c } = useTheme();
  const body = (
    <View style={s.row}>
      {icon ? (
        <View style={[s.tile, { backgroundColor: c[iconBg] }]}><Icon name={icon} size={20} color="onAccent" /></View>
      ) : null}
      <View style={{ flex: 1, gap: 1 }}>
        <Text size={15} weight="medium" color={danger ? 'dangerText' : 'ink'} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text size={12} color="ink3" numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {value ? <Text size={15} weight="semibold" tabular>{value}</Text> : null}
      {right ?? (onPress ? <Icon name="chev" size={18} color="chev" /> : null)}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} scaleTo={0.985} feedback="selection" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title} style={{ backgroundColor: c.surface }}>{body}</Pressable>
  ) : body;
}

const s = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 11, paddingBottom: 11, paddingLeft: 14, paddingRight: 12 },
  tile: { width: 32, height: 32, borderRadius: 9.6, alignItems: 'center', justifyContent: 'center' },
});
