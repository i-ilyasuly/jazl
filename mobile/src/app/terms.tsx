// Шарттар — Duet (Figma 27-блок, 22 бөлім, v1-a 834:15768): «Қысқаша, басты үш нәрсе» (accentSoft, бұрыш 24, шегініс 14/16, аралық 8; ✓ 18 + Duet/Body),
// екі топ — «Сатып алу және қайтару», «Деректер және компания» (атауы Caption ink2; топ dSurface, бұрыш 24; жол шегінісі 9/14, аралық 12:
// белгіше-тақта 36 (бұрыш 10, surface2, құжат белгішесі 19,8), атауы Body strong, қысқаша Caption ink2, › Body L ink3). Беттің аралығы 10.
// Мәтіндер қосымшаға көшірілмейді — сайттағы бір нұсқасы қосымша ішіндегі браузерде ашылады (lib/links.ts).
// Figma-дағы «Көшіру ережесі» (қайтару ережесімен бір құжат), «Байланыс және деректемелер» және «Соңғы жаңарту · Не өзгерді» — сайтта бөлек беті жоқ, салынбады;
// Figma-да жоқ «Мекеме шарты» қалды (серіктес мекемелерге арналған оферта).
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { siteUrl } from '@/lib/links';
import { Card, Page, Section, Sep } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

type Doc = { id: string; title: string; short: string };
const BUY: Doc[] = [
  { id: 'offer', title: 'Жария оферта', short: 'Пакетті сатып алу шарты' },
  { id: 'refund', title: 'Қайтару ережесі', short: 'Ақша мен бірлікті қайтару' },
];
const DATA: Doc[] = [
  { id: 'privacy', title: 'Құпиялылық саясаты', short: 'Дербес деректерді өңдеу' },
  { id: 'terms', title: 'Пайдалану шарттары', short: 'Сервисті пайдалану ережесі' },
  { id: 'venue', title: 'Мекеме шарты', short: 'Серіктес мекемелерге арналған оферта' },
];
const EXPIRY = { burn: 'Мерзімі өткен соң 3 күн ішінде қайта алмасаңыз, қалғаны күйеді', bonus: 'Мерзімі өткен бірліктің құны бонус болып қайтады' };
const KEY = ['Қайта алғанда қалған бірліктер жаңа пакетке көшеді', 'Қайтару шарттары «Қайтару ережесі» бетінде'];

export default function Terms() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const bonusOn = useFeature('bonus');
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const open = (id: string) => void WebBrowser.openBrowserAsync(siteUrl(lang, `/docs/${id}`), { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => undefined);
  const group = (docs: Doc[]) => (
    <Card style={{ overflow: 'hidden' }}>
      {docs.map((d, i) => (
        <View key={d.id}>
          {i > 0 ? <Sep /> : null}
          <Pressable testID={`doc-${d.id}`} onPress={() => open(d.id)} scaleTo={0.99} accessibilityRole="link"
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: z(9), paddingHorizontal: z(14), gap: z(12) }}>
            <View style={{ width: z(36), height: z(36), borderRadius: z(10), backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="gDoc" size={z(19.8)} color="ink" strokePx={1.65} />
            </View>
            <View style={{ flex: 1, gap: z(2) }}>
              <Text type="bodyStrong">{t(d.title)}</Text>
              <Text type="caption" color="ink2">{t(d.short)}</Text>
            </View>
            <Text type="bodyL" color="ink3">›</Text>
          </Pressable>
        </View>
      ))}
    </Card>
  );
  return (
    <Page title={t('Шарттар')} gap={10} testID="terms-page">
      <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), paddingVertical: z(14), paddingHorizontal: z(16), gap: z(8) }}>
        <Text type="bodyStrong" color="accentInk">{t('Қысқаша, басты үш нәрсе')}</Text>
        {[bonusOn ? EXPIRY.bonus : EXPIRY.burn, ...KEY].map((x) => (
          <View key={x} style={{ flexDirection: 'row', gap: z(8) }}>
            <Icon name="gTick" size={z(18)} color="accent" />
            <Text type="body" style={{ flex: 1 }}>{t(x)}</Text>
          </View>
        ))}
      </View>
      <Section>{t('Сатып алу және қайтару')}</Section>
      {group(BUY)}
      <Section>{t('Деректер және компания')}</Section>
      {group(DATA)}
    </Page>
  );
}
