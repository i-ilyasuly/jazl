// 20-G2 — Сыйлық жіберілді (Figma 99:183): сыйлық суреті, «Сілтеме дайын» 26 Bold, түсініктеме, «Сыйлық сілтемесі · Тойымды» + «Көшіру»,
// «Мәртебе — Күтілуде · 7 күн» (сары), төменде «Жабу» (ақ) және «Сілтемені жіберу» (қара, бөлісу парағы).
// Нөмір бойынша сыйлықта алушыға хабар да кетеді, сілтеме — қосымша жол. Бірнеше адамға — әр сілтеме жеке жолда.
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, Share, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { Card, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Confetti } from '@/ui/Confetti';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const GIFT = require('../../assets/tiles/b_gift.webp');
export const giftLink = (code: string) => `https://t.me/Mmedeo_bot?startapp=gift_${code}`;

export default function GiftSent() {
  const { c, scheme } = useTheme();
  const { t, tt } = useT();
  const toast = useToast();
  const ins = useSafeAreaInsets();
  const { codes = '', title = '', to } = useLocalSearchParams<{ codes?: string; title?: string; to?: string }>();
  const list = codes.split(',').filter(Boolean);
  const many = list.length > 1;
  const copy = (code: string) => { void Clipboard.setStringAsync(giftLink(code)); toast(t('Сілтеме көшірілді')); };
  const share = () => void Share.share({ message: `${t('Сізге Medeo-да сыйлық бар!')} ${list.map(giftLink).join('\n')}` }).catch(() => undefined);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top + 40 }} testID="gift-sent">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 8, gap: 10, paddingBottom: 20 }}>
        <View style={{ alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 6 }}>
          <Image source={GIFT} style={{ width: 160, height: 160 }} contentFit="contain" />
          <Text size={26} weight="bold" align="center">{t('Сілтеме дайын')}</Text>
          <Text size={15} color="ink2" align="center">{to === 'phone' ? t('Алушыға хабар жіберілді. Сілтемені өзіңіз де жібере аласыз — ол 7 күн ішінде қабылдай алады.')
            : many ? tt('{0} сілтеме дайын. Әрқайсысы 30 күн ішінде қабылданады.', [list.length]) : t('Сілтемені досыңызға жіберіңіз. Ол 7 күн ішінде қабылдай алады.')}</Text>
        </View>
        <Card style={{ paddingHorizontal: 14 }}>
          {list.map((code, i) => (
            <View key={code} style={[s.row, i < list.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
              <Text size={15} weight="medium" style={{ flex: 1 }} numberOfLines={1}>{`${t('Сыйлық сілтемесі')} · ${title}${many ? ` · ${i + 1}` : ''}`}</Text>
              <Pressable testID={`gift-copy-${i}`} onPress={() => copy(code)} style={[s.copy, { backgroundColor: c.fill }]} accessibilityRole="button">
                <Icon name="copy" size={15} />
                <Text size={13} weight="semibold">{t('Көшіру')}</Text>
              </Pressable>
            </View>
          ))}
        </Card>
        <Card style={[s.row, { paddingHorizontal: 14 }]}>
          <Text size={14} color="ink2" style={{ flex: 1 }}>{t('Мәртебе')}</Text>
          <StatusTag tone="yellow" icon="gClock" text={`${t('Күтілуде')} · ${tt('{0} күн', [many ? 30 : 7])}`} />
        </Card>
      </ScrollView>
      <View style={[s.bottom, { paddingBottom: Math.max(ins.bottom, 16) + 10 }]}>
        <Pressable testID="gift-close" onPress={() => router.navigate('/gifts')} style={[s.btn, { backgroundColor: c.surface, paddingHorizontal: 22 }]} accessibilityRole="button">
          <Text size={16} weight="semibold">{t('Жабу')}</Text>
        </Pressable>
        <Pressable testID="gift-share" onPress={share} style={[s.btn, { flex: 1, backgroundColor: c.ink }]} accessibilityRole="button">
          <Icon name="share" size={18} color={scheme === 'dark' ? 'bg' : 'onAccent'} />
          <Text size={16} weight="semibold" color={scheme === 'dark' ? 'bg' : 'onAccent'}>{t('Сілтемені жіберу')}</Text>
        </Pressable>
      </View>
      <Confetti />
    </View>
  );
}

const s = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  copy: { height: 32, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottom: { flexDirection: 'row', gap: 10, paddingTop: 12, paddingHorizontal: 16 },
  btn: { height: 51, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
