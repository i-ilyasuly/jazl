// Қалай жұмыс істейді — Duet (Figma 27-блок, 22 бөлім, v1-a 834:15667): тақырып Duet/H2; 3 қадам — нөмір 32 (accent, Body strong dOnAccent),
// астында 2×10 accentSoft жалғаушы (соңғысында жоқ); мәтін бағаны: үсті 4, асты 22 (соңғысында 0), аралық 4 — атауы Duet/H3, мәтіні Duet/Body ink2; жол аралығы 14.
// «Мысал» — successSoft, бұрыш 24, шегініс 16, аралық 12: екі жолақ (8 биік, бұрыш 4, фоны elevated; толуы ink3 / success), қорытынды Body strong success.
// Беттің аралығы 16. Төменде «Ұсыныстарды көру» (негізгі) және «Жиі қойылатын сұрақтар» (мөлдір) → Көмек.
// 2-қадамның мәтіні қосымшадағыдай қалды (клиент кассирдің QR-ын сканерлейді); Figma-да «кассир сканерлейді» деп тұр — есепте Патшаға айтылады.
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { money, useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { BigButton, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

const STEPS: { title: string; text: string }[] = [
  { title: 'Пакетті алдын ала алыңыз', text: '4–12 бірлік, бір төлеммен, жеңілдікпен' },
  { title: 'Кассада сканерлеңіз', text: '«Medeo бойынша» деп айтыңыз — кассир QR көрсетеді, сіз сканерлейсіз. Бірлік пакеттен шегеріледі.' },
  { title: 'Қалғанын бақылаңыз', text: 'Мерзімі өтсе, 3 күн ішінде қайта алсаңыз, қалғаны жаңа пакетке көшеді. Әйтпесе күйеді' },
];
const BONUS_TEXT = 'Мерзімі өтсе, пайдаланылмаған бірліктің құны бонус болып қайтады'; // features.bonus қосулы болса, 3-қадамда
// Мысал (Figma «Мысал»): жеке-жеке 4 × 2 000 ₸, пакетпен 6 000 ₸ — көрнекі сандар
const SINGLE = 8000;
const PACK = 6000;
const UNITS = 4;

export default function How() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const bonusOn = useFeature('bonus');
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const bar = (label: string, sum: number, fill: 'ink3' | 'success') => (
    <View style={{ gap: z(6) }}>
      <View style={s.between}>
        <Text type="body">{label}</Text>
        <Text type="bodyStrong">{money(sum)}</Text>
      </View>
      <View style={{ height: z(8), borderRadius: z(4), backgroundColor: c.elevated, overflow: 'hidden' }}>
        <View style={{ height: '100%', width: `${(sum / SINGLE) * 100}%`, borderRadius: z(4), backgroundColor: c[fill] }} />
      </View>
    </View>
  );
  return (
    <Page title={t('Қалай жұмыс істейді?')} gap={16} testID="how-page" bottom={<>
      <BigButton title={t('Ұсыныстарды көру')} onPress={() => router.navigate('/')} />
      <Button title={t('Жиі қойылатын сұрақтар')} variant="ghost" onPress={() => router.push('/help')} testID="how-faq" />
    </>}>
      <Text type="h2" accessibilityRole="header">{t('Бір рет төлейсіз, бірнеше рет арзанырақ аласыз')}</Text>
      <View>
        {STEPS.map((x, i) => {
          const last = i === STEPS.length - 1;
          return (
            <View key={x.title} style={{ flexDirection: 'row', gap: z(14) }}>
              <View style={{ alignItems: 'center' }}>
                <View style={[s.num, { width: z(32), height: z(32), backgroundColor: c.accent }]}><Text type="bodyStrong" color="dOnAccent">{String(i + 1)}</Text></View>
                {last ? null : <View style={{ width: z(2), height: z(10), backgroundColor: c.rail }} />}
              </View>
              <View style={{ flex: 1, gap: z(4), paddingTop: z(4), paddingBottom: last ? 0 : z(22) }}>
                <Text type="h3">{t(x.title)}</Text>
                <Text type="body" color="ink2">{t(last && bonusOn ? BONUS_TEXT : x.text)}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <View style={{ backgroundColor: c.successSoft, borderRadius: z(24), padding: z(16), gap: z(12) }}>
        <Text type="caption" color="success">{tt('Мысал · «{0}», {1} донер', [t('Тойымды'), UNITS])}</Text>
        {bar(t('Жеке-жеке'), SINGLE, 'ink3')}
        {bar(t('Medeo пакетімен'), PACK, 'success')}
        <Text type="bodyStrong" color="success">{tt('{0} үнем, бір донер {1}', [money(SINGLE - PACK), money(PACK / UNITS)])}</Text>
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  num: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
