// 22-D — Көмек · Жиі сұрақтар (Figma 104:181): «Жиі сұрақтар» — ақ топ, 6 сұрақ (аккордеон, бірінші ашық; сұрақ 15 SemiBold, жауап 14 ink2, ⌄/⌃);
// «Байланыс» — «Қолдауға жазу» (24 сағат ішінде, Telegram бот), «Көшіру ережесі», «Шарттар және құпиялылық». Мәтін — мини апптағы 6 сұрақ («Сіз» түрінде).
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { LayoutAnimation, Platform, StyleSheet, UIManager, View } from 'react-native';

import { useT } from '@/i18n';
import { siteUrl } from '@/lib/links';
import { Card, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true);

const FAQ: [string, string][] = [
  ['Қалай төлеймін?', 'Мекемеде навигациядағы «Сканер» батырмасын басып, кассирдің QR-ын сканерлеңіз. Бірлік пакеттен өзі шегеріледі.'],
  ['Пакеттің мерзімі өтсе не болады?', 'Мерзімі өткен соң 3 күн ішінде қайта алсаңыз, қалған бірліктер жаңа пакетке көшеді. Әйтпесе пайдаланылмаған бірліктің құны Medeo бонусы болып түседі.'],
  ['Ақшаны қалай қайтарамын?', 'Пакеттен бір де бірлік жұмсалмаса, пакет бетінде «Ақшаны қайтару» батырмасы бар. Басқа жағдайда қолдауға жазыңыз — 24 сағат ішінде хабарласамыз.'],
  ['Төлем өтпесе не істеймін?', 'Кассирден QR-ды қайта шығаруын сұраңыз. Бірлік төлем өткен соң ғана шегеріледі, интернет керек.'],
  ['Сыйлықты қалай жіберемін?', 'Пакет бетінде «Сыйлау» батырмасын басыңыз. Досыңыз 7 күнде қабылдамаса, пакет өзіңізге қайтады.'],
  ['Мекеме жабық болса?', 'Мекеме бетінде жұмыс уақыты көрсетіледі. Пакетті мерзімі ішінде басқа күні қолдана аласыз.'],
];
const BOT = 'https://t.me/Mmedeo_bot';

export default function Help() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const [open, setOpen] = useState(0);
  const toggle = (i: number) => { LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity')); setOpen(open === i ? -1 : i); };
  const link = (icon: IconName, bg: ColorName, fg: ColorName, title: string, sub: string | null, onPress: () => void, last?: boolean) => (
    <Pressable onPress={onPress} scaleTo={0.99} style={[s.link, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <View style={[s.tile, { backgroundColor: c[bg] }]}><Icon name={icon} size={20} color={fg} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={15} weight="semibold">{title}</Text>
        {sub ? <Text size={13} color="ink2">{sub}</Text> : null}
      </View>
      <Icon name="chev" size={18} color="chev" />
    </Pressable>
  );
  return (
    <Page title={t('Көмек')} gap={10} testID="help-page">
      <Text size={14} weight="semibold" color="ink3" style={{ paddingLeft: 10, paddingTop: 4 }}>{t('Жиі сұрақтар')}</Text>
      <Card style={{ paddingHorizontal: 16 }}>
        {FAQ.map(([q, a], i) => (
          <View key={q} style={i < FAQ.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null}>
            <Pressable testID={`faq-${i}`} onPress={() => toggle(i)} scaleTo={1} accessibilityRole="button" accessibilityState={{ expanded: open === i }} style={s.q}>
              <Text size={15} weight="semibold" style={{ flex: 1 }}>{t(q)}</Text>
              <View style={{ transform: [{ rotate: open === i ? '180deg' : '0deg' }] }}><Icon name="chevDown" size={18} color="ink2" /></View>
            </Pressable>
            {open === i ? <Text size={14} color="ink2" lineHeight={20} style={{ paddingBottom: 14, marginTop: -4 }}>{t(a)}</Text> : null}
          </View>
        ))}
      </Card>
      <Text size={14} weight="semibold" color="ink3" style={{ paddingLeft: 10, paddingTop: 4 }}>{t('Байланыс')}</Text>
      <Card style={{ paddingHorizontal: 16 }}>
        {link('gChat', 'greenSoft', 'greenInk', t('Қолдауға жазу'), t('24 сағат ішінде хабарласамыз'), () => void WebBrowser.openBrowserAsync(BOT).catch(() => undefined))}
        {link('gDoc', 'blueSoft', 'blue', t('Көшіру ережесі'), null, () => void WebBrowser.openBrowserAsync(siteUrl(lang, '/docs/refund')).catch(() => undefined))}
        {link('gDoc', 'violetSoft', 'violetInk', t('Шарттар және құпиялылық'), null, () => router.push('/terms'), true)}
      </Card>
    </Page>
  );
}

const s = StyleSheet.create({
  q: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
