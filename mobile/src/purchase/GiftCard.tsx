// Duet 2 · 18 сыйлық карточкасы (Figma 883:16739 «Сілтеме дайын», 883:16853 «Алушы көретін бет»): көк ($accent), бұрыш 24, шегініс 16, аралық 12;
// үстінде кімге/кімнен (Caption, onaccent 85%), фото 52 бұрыш 14 + атауы (H3) + «мекеме · 30 күн» (Caption 85%), құттықтау — ақ ($elevated) өріс, бұрыш 16.
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

/** GET /v1/gifts/:code — жіберуші көретін бөлігі */
export type GiftInfo = { code: string; status: string; title: string; titleRu: string | null; titleEn?: string | null; offerSlug: string; venue: string; units: number; validDays: number; photo: string | null;
  from: string | null; message: string | null; expiresAt: string; mine: boolean; openedAt: string | null; thanked: boolean; toName: string | null; anonymous: boolean; forMe: boolean };

export function GiftCard({ top, title, sub, photo, photoBg = 'surface2', message, testID }: { top: string; title: string; sub: string; photo: string | null; photoBg?: ColorName; message: string | null; testID?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const on = { color: c.dOnAccent };
  return (
    <View testID={testID} style={{ backgroundColor: c.accent, borderRadius: z(24), padding: z(16), gap: z(12), overflow: 'hidden' }}>
      <Text type="caption" style={[on, { opacity: 0.85 }]} numberOfLines={1}>{top}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
        <View style={{ width: z(52), height: z(52), borderRadius: z(14), overflow: 'hidden', backgroundColor: c[photoBg], alignItems: 'center', justifyContent: 'center' }}>
          {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Icon name="gGift" size={z(22)} color="ink2" />}
        </View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="h3" style={on} numberOfLines={1}>{title}</Text>
          <Text type="caption" style={[on, { opacity: 0.85 }]} numberOfLines={1}>{sub}</Text>
        </View>
      </View>
      {message ? (
        <View style={{ backgroundColor: c.elevated, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12) }}>
          <Text type="body">{`«${message}»`}</Text>
        </View>
      ) : null}
    </View>
  );
}
