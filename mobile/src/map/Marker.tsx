// Мекеме белгісі (Figma 21-A «Белгі»): ақ капсула — мекеме суреті (26, дөңгелек; логотип жоқ — бірінші ұсыныс фотосы, ол да жоқ — санат суреті) + ұсыныс саны; таңдалғаны — ink фон, атауы жазылады.
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { TILE_ART } from '@/home/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui/Text';
import { photoBg } from '@/catalog/OfferCard';
import type { Pin } from './types';

export function PinView({ p, on }: { p: Pin; on: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[s.pin, { backgroundColor: on ? c.ink : c.surface }]}>
      <View style={[s.art, { backgroundColor: c[photoBg[p.kind]] }]}>
        {p.photo ? <Image source={{ uri: p.photo }} style={{ width: 26, height: 26 }} contentFit="cover" /> : <Image source={TILE_ART[p.kind]} style={{ width: 22, height: 22 }} contentFit="contain" />}
      </View>
      <Text size={13} weight="bold" style={{ color: on ? c.bg : c.ink }} numberOfLines={1}>{on ? p.name : String(p.offers)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pin: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, borderRadius: 17, paddingLeft: 4, paddingRight: 10, maxWidth: 180,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  art: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
