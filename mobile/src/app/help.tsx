// Көмек — Duet (Figma 27-блок, 20 бөлім, v1-a 834:14057): іздеу өрісі (46, бұрыш 999, dSurface, шегініс 12/14, белгіше 20 + Duet/Body ink3 кеңес);
// «Жиі сұрақтар» (атауы Duet/Body strong) — топ dSurface, бұрыш 24: сұрақ Body strong + «−/+» Body L ink3, жауабы Body ink2 (жол шегінісі 12/14, аралық 6);
// «Қолдауға жазу» — accent блок (бұрыш 24, шегініс 12/14, аралық 12): elevated дөңгелек 36 + чат белгішесі, атауы Body strong, «24 сағат ішінде жауап береміз»
// Caption (85%), › — бәрі dOnAccent. Беттің аралығы 14. Іздеу — сұрақтар мен жауаптардың ішінен (құрылғыда, серверсіз).
// Figma-дағы «Соңғы әрекетіңіз» мен «Тақырыптар» салынбады (сервер дерегі мен бөлек беттер керек — есепте айтылады).
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { SUPPORT_BOT } from '@/lib/links';
import { Card, Page, Sep } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, roles } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Collapse } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

const FAQ: [string, string][] = [
  ['Қалай төлеймін?', 'Мекемеде навигациядағы «Сканер» батырмасын басып, кассирдің QR-ын сканерлеңіз. Бірлік пакеттен өзі шегеріледі.'],
  ['Пакеттің мерзімі өтсе не болады?', 'Мерзімі өткен соң 3 күн ішінде қайта алсаңыз, қалған бірліктер жаңа пакетке көшеді. Әйтпесе пайдаланылмаған бірліктің құны Medeo бонусы болып түседі.'],
  ['Ақшаны қалай қайтарамын?', 'Пакеттен бір де бірлік жұмсалмаса, пакет бетінде «Ақшаны қайтару» батырмасы бар. Басқа жағдайда қолдауға жазыңыз — 24 сағат ішінде хабарласамыз.'],
  ['Төлем өтпесе не істеймін?', 'Кассирден QR-ды қайта шығаруын сұраңыз. Бірлік төлем өткен соң ғана шегеріледі, интернет керек.'],
  ['Сыйлықты қалай жіберемін?', 'Пакет бетінде «Сыйлау» батырмасын басыңыз. Досыңыз 7 күнде қабылдамаса, пакет өзіңізге қайтады.'],
  ['Мекеме жабық болса?', 'Мекеме бетінде жұмыс уақыты көрсетіледі. Пакетті мерзімі ішінде басқа күні қолдана аласыз.'],
];

export default function Help() {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const [open, setOpen] = useState(0);
  const [q, setQ] = useState('');
  const toggle = (i: number) => { haptic.selection(); setOpen(open === i ? -1 : i); }; // 2.1: серіппелі ашылу (ui/Motion Collapse)
  const list = useMemo(() => {
    const s = q.trim().toLocaleLowerCase();
    return FAQ.map(([a, b], i) => ({ i, q: t(a), a: t(b) })).filter((x) => !s || x.q.toLocaleLowerCase().includes(s) || x.a.toLocaleLowerCase().includes(s));
  }, [q, t]);
  const body = roles.body;
  return (
    <Page title={t('Көмек')} gap={14} testID="help-page">
      <View style={[s.row, { height: z(46), borderRadius: 999, backgroundColor: c.dSurface, paddingHorizontal: z(14), gap: z(8) }]}>
        <Icon name="search" size={z(20)} color="ink3" />
        <TextInput testID="help-search" value={q} onChangeText={setQ} placeholder={t('Сұрағыңызды жазыңыз')} placeholderTextColor={c.ink3} accessibilityLabel={t('Сұрағыңызды жазыңыз')}
          selectionColor={c.accent} returnKeyType="search" maxFontSizeMultiplier={1.4}
          style={[s.input, { color: c.ink, fontFamily: fonts[body.weight], fontSize: sc(body.size, k), lineHeight: sc(body.lineHeight, k) }]} />
        {q ? <Pressable accessibilityLabel={t('Тазалау')} hitSlop={12} onPress={() => setQ('')}><Icon name="clear" size={z(20)} color="ink3" on="onAccent" /></Pressable> : null}
      </View>
      <View style={{ gap: z(8) }}>
        <Text type="bodyStrong" accessibilityRole="header">{t('Жиі сұрақтар')}</Text>
        {list.length ? (
          <Card style={{ overflow: 'hidden' }}>
            {list.map((x, n) => (
              <View key={x.i}>
                {n > 0 ? <Sep /> : null}
                <Pressable testID={`faq-${x.i}`} onPress={() => toggle(x.i)} scaleTo={1} accessibilityRole="button" accessibilityState={{ expanded: open === x.i }}
                  style={[s.row, { paddingVertical: z(12), paddingHorizontal: z(14), gap: z(10) }]}>
                  <Text type="bodyStrong" style={{ flex: 1 }}>{x.q}</Text>
                  <Text type="bodyL" color="ink3">{open === x.i ? '−' : '+'}</Text>
                </Pressable>
                <Collapse open={open === x.i}><Text type="body" color="ink2" style={{ paddingHorizontal: z(14), paddingBottom: z(12), marginTop: z(-6) }}>{x.a}</Text></Collapse>
              </View>
            ))}
          </Card>
        ) : <Text type="caption" color="ink2">{t('Ештеңе табылмады. Қолдауға жазыңыз — көмектесеміз.')}</Text>}
      </View>
      <Pressable testID="help-support" onPress={() => void WebBrowser.openBrowserAsync(SUPPORT_BOT).catch(() => undefined)} scaleTo={0.98} accessibilityRole="link"
        style={[s.row, { backgroundColor: c.accent, borderRadius: z(24), paddingVertical: z(12), paddingHorizontal: z(14), gap: z(12) }]}>
        <View style={[s.center, { width: z(36), height: z(36), borderRadius: 999, backgroundColor: c.elevated }]}><Icon name="gChat" size={z(19.8)} color="accent" strokePx={1.65} /></View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="bodyStrong" color="dOnAccent">{t('Қолдауға жазу')}</Text>
          <Text type="caption" color="dOnAccent" style={{ opacity: 0.85 }}>{t('24 сағат ішінде жауап береміз')}</Text>
        </View>
        <Text type="bodyL" color="dOnAccent">›</Text>
      </Pressable>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, padding: 0, margin: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
});
