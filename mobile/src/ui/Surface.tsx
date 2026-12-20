// Беттер мен блоктар: Screen (фон + қауіпсіз аймақ), Card (surface, бұрыш 16), IconButton (44×44 дөңгелек, Figma «Артқа»).
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, screen, type ColorName } from '@/theme/tokens';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';

export function Screen({ children, scroll, style, contentStyle, bottomInset = 0, ...rest }: { children: ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle>; contentStyle?: StyleProp<ViewStyle>; bottomInset?: number } & ScrollViewProps) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top }, style]}>{children}</View>;
  return (
    <ScrollView showsVerticalScrollIndicator={false}
      style={[{ flex: 1, backgroundColor: c.bg }, style]}
      contentContainerStyle={[{ paddingTop: ins.top, paddingHorizontal: screen.gutter, paddingBottom: ins.bottom + bottomInset }, contentStyle]}
      contentInsetAdjustmentBehavior="never"
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.card, overflow: 'hidden' }, padded ? { padding: 16 } : null, style]}>{children}</View>;
}

export function IconButton({ icon, onPress, label, bg = 'surface', color = 'ink', size = 44, style }: { icon: IconName; onPress?: () => void; label: string; bg?: ColorName; color?: ColorName; size?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} hitSlop={8} style={[s.ib, { width: size, height: size, borderRadius: size / 2, backgroundColor: c[bg] }, style]}>
      <Icon name={icon} size={24} color={color} />
    </Pressable>
  );
}

const s = StyleSheet.create({ ib: { alignItems: 'center', justifyContent: 'center' } });
