// P9 — Шарттар және құпиялылық (Figma 23, 108:616): ақ топ, әр жолда құжат белгісі (fill тақта 32, бұрыш 10), атауы 15 SemiBold, қысқаша 13 ink2, ›;
// астында «Соңғы жаңарту». Мәтіндер қосымшаға көшірілмейді — сайттағы бір нұсқасы қосымша ішіндегі браузерде ашылады (lib/links.ts).
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { siteUrl } from '@/lib/links';
import { Card, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

const DOCS = [
  { id: 'offer', title: 'Жария оферта', short: 'Пакеттерді сатып алу шарты' },
  { id: 'terms', title: 'Пайдалану шарттары', short: 'Сервисті пайдалану ережесі' },
  { id: 'privacy', title: 'Құпиялылық саясаты', short: 'Дербес деректерді өңдеу' },
  { id: 'refund', title: 'Қайтару ережесі', short: 'Ақша мен бірлікті қайтару' },
  { id: 'venue', title: 'Мекеме шарты', short: 'Серіктес мекемелерге арналған оферта' },
];

export default function Terms() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const open = (id: string) => void WebBrowser.openBrowserAsync(siteUrl(lang, `/docs/${id}`), { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => undefined);
  return (
    <Page title={t('Шарттар')} testID="terms-page">
      <Card style={{ paddingHorizontal: 16, paddingVertical: 2 }}>
        {DOCS.map((d, i) => (
          <Pressable key={d.id} testID={`doc-${d.id}`} onPress={() => open(d.id)} scaleTo={0.99} accessibilityRole="link"
            style={[s.row, i < DOCS.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
            <View style={[s.tile, { backgroundColor: c.fill }]}><Icon name="gDoc" size={18} color="ink2" /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={15} weight="semibold">{t(d.title)}</Text>
              <Text size={13} color="ink2">{t(d.short)}</Text>
            </View>
            <Icon name="chev" size={18} color="chev" />
          </Pressable>
        ))}
      </Card>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  tile: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
