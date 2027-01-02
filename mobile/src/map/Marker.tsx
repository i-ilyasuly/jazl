// Мекеме белгісі (Duet 2 · 19, Figma 883:17377 / 883:17379): баға капсуласы — «6 000 ₸» (мекеменің ең арзан пакеті).
// Таңдалғаны — көк фон, ақ мәтін (15/22 жартылай қалың); қалғаны — ақ қалқыма, 13/18. Бағасы жоқ мекемеде — атауы.
import { StyleSheet, View } from 'react-native';

import { money } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui/primitives/Text';
import type { Pin } from './types';
import { fixed } from '@/theme/tokens';

export function PinView({ p, on }: { p: Pin; on: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[s.pin, { backgroundColor: on ? c.accent : c.elevated }]}>
      <Text type={on ? 'bodyStrong' : 'caption'} style={{ color: on ? c.dOnAccent : c.ink }} numberOfLines={1}>{p.fromPrice != null ? money(p.fromPrice) : p.name}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pin: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, maxWidth: 180,
    shadowColor: fixed.black, shadowOpacity: 0.12, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
});
