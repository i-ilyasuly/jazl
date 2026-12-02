// P5 — Қалай жұмыс істейді? (Figma 23, 107:234): сәлемдесудегі 3 қадам толық мәтінмен — әр карточка ақ (бұрыш 18, шегініс 16, аралық 14):
// белгіше-тақта 52 (бұрыш 16: күлгін / қызғылт сары / жасыл), нөмір белгісі (soft фон) + атауы 16 Bold, мәтіні 14 ink2;
// төменде «Мысал» (greenSoft) және «Ұсыныстарды көру».
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { BigButton, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Text } from '@/ui/Text';

const STEPS: { icon: IconName; bg: ColorName; soft: ColorName; ink: ColorName; title: string; text: string }[] = [
  { icon: 'bag', bg: 'violet', soft: 'violetSoft', ink: 'violetInk', title: 'Пакетті алдын ала алыңыз', text: '4–12 бірлік, бір төлеммен — жеңілдікпен.' },
  { icon: 'qr', bg: 'orangeInk', soft: 'orangeSoft', ink: 'orangeInk', title: 'Кассада сканерлеңіз', text: '«Medeo бойынша» деп айтыңыз — кассир QR көрсетеді, сіз сканерлейсіз. Бірлік пакеттен шегеріледі.' },
  { icon: 'gClock', bg: 'greenInk', soft: 'greenSoft', ink: 'greenInk', title: 'Қалғанын бақылаңыз', text: 'Мерзімі мен бірліктер әрдайым көз алдыңызда. Мерзімі өтсе, пайдаланылмаған бірліктің құны бонус болып түседі.' },
];

export default function How() {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Page title={t('Қалай жұмыс істейді?')} testID="how-page" bottom={<BigButton title={t('Ұсыныстарды көру')} onPress={() => router.navigate('/')} />}>
      {STEPS.map((x, i) => (
        <View key={x.title} style={[s.card, { backgroundColor: c.surface }]}>
          <View style={[s.tile, { backgroundColor: c[x.bg] }]}><Icon name={x.icon} size={26} color="onAccent" /></View>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[s.num, { backgroundColor: c[x.soft] }]}><Text size={12} weight="semibold" color={x.ink}>{String(i + 1)}</Text></View>
              <Text size={16} weight="bold" style={{ flexShrink: 1 }}>{t(x.title)}</Text>
            </View>
            <Text size={14} color="ink2" lineHeight={20}>{t(x.text)}</Text>
          </View>
        </View>
      ))}
      <View style={[s.example, { backgroundColor: c.greenSoft }]}>
        <Text size={13} weight="semibold" color="greenInk">{t('Мысал')}</Text>
        <Text size={15} weight="semibold" lineHeight={21}>{t('«Тойымды»: 4 донер 8 000 ₸ емес, 6 000 ₸ — бір донер 1 500 ₸.')}</Text>
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, flexDirection: 'row', gap: 14 },
  tile: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  num: { height: 23, minWidth: 24, borderRadius: 12, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  example: { borderRadius: 16, padding: 16, gap: 8 },
});
