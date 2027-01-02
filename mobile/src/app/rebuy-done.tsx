// 20-R2 — Пакет қайта алынды (Figma 100:126): жасыл ✓ дөңгелегі (96), «Пакет қайта алынды» 26 Bold, «Қалған бірлік жаңа пакетке қосылды»,
// ақ карточка (Пакетте 3 / 3 рет, Мерзімі 28.12 дейін, Төленді 4 000 ₸), «→ Келесі қадам: мекемеде кассадағы QR-ды сканерлеңіз», «Пакеттерге өту».
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { money, useT } from '@/i18n';
import { ddmm } from '@/packs/time';
import { BigButton, Card } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Confetti } from '@/ui/motion/Confetti';
import { Icon } from '@/ui/primitives/Icon';
import { StaggerTitle } from '@/ui/motion/Motion';
import { Text } from '@/ui/primitives/Text';

export default function RebuyDone() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const { id, total = '0', until, paid = '0', word = '', planOnly } = useLocalSearchParams<{ id: string; total?: string; until?: string; paid?: string; word?: string; planOnly?: string }>();
  const row = (k: string, v: string, last?: boolean, big?: boolean) => (
    <View style={[s.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <Text size={14} color="ink2" style={{ flex: 1 }}>{k}</Text>
      <Text size={big ? 17 : 14} weight={big ? 'bold' : 'semibold'}>{v}</Text>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top + 80, paddingBottom: Math.max(ins.bottom, 16) + 10 }} testID="rebuy-done">
      <View style={{ flex: 1, paddingHorizontal: 16, gap: 12 }}>
        <View style={{ alignItems: 'center', gap: 8, paddingBottom: 8 }}>
          <View style={[s.ok, { backgroundColor: c.greenInk }]}><Icon name="gCheck" size={44} color="onAccent" /></View>
          <StaggerTitle size={26} weight="bold" delay={220} style={{ marginTop: 10 }} text={t('Пакет қайта алынды')} />
          <Text size={15} color="ink2" align="center">{t('Қалған бірлік жаңа пакетке қосылды')}</Text>
        </View>
        <Card style={{ paddingHorizontal: 16 }}>
          {row(t('Пакетте'), `${total} / ${total} ${word}`)}
          {until ? row(t('Мерзімі'), tt('{0} дейін', [ddmm(new Date(until))])) : null}
          {row(t('Төленді'), money(Number(paid)), true, true)}
        </Card>
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8 }}>
          <Icon name={planOnly === '1' ? 'calendar' : 'arrow'} size={18} color="ink2" />
          <Text size={13} color="ink2" style={{ flex: 1 }}>
            {planOnly === '1' ? t('Тек алдын ала жоспар бойынша: күн мен уақытты таңдаңыз — мекеме дәл сол уақытқа дайындайды.') : t('Келесі қадам: мекемеде кассадағы QR-ды сканерлеңіз')}
          </Text>
        </View>
      </View>
      <View style={{ paddingHorizontal: 16 }}>
        <BigButton testID="rebuy-to-pack" title={t('Пакеттерге өту')} onPress={() => (id ? router.replace({ pathname: '/pack/[id]', params: { id } }) : router.navigate('/packs'))} />
      </View>
      <Confetti />
    </View>
  );
}

const s = StyleSheet.create({
  ok: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
});
