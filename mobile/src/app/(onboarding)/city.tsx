// Қала таңдау (Figma 09 «6 — Қала таңдау», 2/3): әзірге тек Қарағанды ашық; Астана мен Алматы — «жуырда» (таңдалмайды).
// Таңдау құрылғыда сақталады, кірген соң аккаунтқа жазылады (PATCH /v1/me city — мекемелердің city мәнімен бірдей кілт).
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { CITIES } from '@/onboarding/cities';
import { Option, Radio, StepHeader } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';

export default function City() {
  const { t } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [city, setCity] = useState<string>('karaganda');
  useEffect(() => { prefs.get('city').then((v) => { if (v) setCity(v); }); }, []);
  const next = async () => { await prefs.set('city', city); router.push('/terms'); };
  return (
    <View style={[s.page, { paddingTop: ins.top + 10, paddingBottom: Math.max(ins.bottom, 16) + 8 }]}>
      <View style={s.pad}><StepHeader step={2} /></View>
      <View style={[s.pad, s.head]}>
        <Text size={30} weight="bold" accessibilityRole="header">{t('Қалаңызды таңдаңыз')}</Text>
        <Text size={16} color="ink2">{t('Ұсыныстар таңдалған қала бойынша көрсетіледі')}</Text>
      </View>
      <View style={s.list} accessibilityRole="radiogroup">
        {CITIES.map((x) => (
          <Option key={x.key} label={x.open ? t(x.label) : `${t(x.label)}, ${t('жуырда')}`} selected={city === x.key} disabled={!x.open} onPress={() => setCity(x.key)}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={17} weight="semibold" color={x.open ? 'ink' : 'ink3'}>{t(x.label)}</Text>
              {x.open ? <Text size={13} weight="medium" color="greenInk">{t('Ашық')}</Text> : null}
            </View>
            {x.open ? <Radio on={city === x.key} /> : (
              <View style={[s.soon, { backgroundColor: c.fill }]}><Text size={12} weight="semibold" color="ink2">{t('жуырда')}</Text></View>
            )}
          </Option>
        ))}
      </View>
      <Text size={14} color="ink2" style={s.note}>{t('Басқа қалалар ашылғанда хабарлаймыз.')}</Text>
      <View style={{ flex: 1 }} />
      <View style={s.pad}><Button title={t('Жалғастыру')} onPress={next} style={s.cta} testID="city-continue" /></View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  pad: { paddingHorizontal: 24 },
  head: { marginTop: 32, gap: 8 },
  list: { marginTop: 22, paddingHorizontal: 16, gap: 10 },
  soon: { height: 25, borderRadius: 10, paddingHorizontal: 10, justifyContent: 'center' },
  note: { marginTop: 42, paddingHorizontal: 24 },
  cta: { height: 55, borderRadius: 18 },
});
