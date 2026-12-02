// Тіл таңдау (Figma 09 «5 — Тіл таңдау», 1/3): таңдау бірден қолданылады — экран сол тілде қайта салынады.
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT, type Lang } from '@/i18n';
import { Option, Radio, StepHeader } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';

const LANGS: { key: Lang; code: string; label: string }[] = [
  { key: 'kk', code: 'KZ', label: 'Қазақша' },
  { key: 'ru', code: 'RU', label: 'Русский' },
];

export default function Language() {
  const { t, lang, setLang } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={[s.page, { paddingTop: ins.top + 10, paddingBottom: Math.max(ins.bottom, 16) + 8 }]}>
      <View style={s.pad}><StepHeader step={1} back={false} /></View>
      <View style={[s.pad, s.head]}>
        <Text size={30} weight="bold" accessibilityRole="header">{t('Тілді таңдаңыз')}</Text>
        <Text size={16} color="ink2">{t('Кейін профильде өзгертуге болады')}</Text>
      </View>
      <View style={s.list} accessibilityRole="radiogroup">
        {LANGS.map((l) => (
          <Option key={l.key} label={l.label} selected={lang === l.key} onPress={() => setLang(l.key)}>
            <View style={[s.code, { backgroundColor: c.fill }]}><Text size={14} weight="bold">{l.code}</Text></View>
            <Text size={17} weight="semibold" style={{ flex: 1 }}>{l.label}</Text>
            <Radio on={lang === l.key} />
          </Option>
        ))}
      </View>
      <View style={{ flex: 1 }} />
      <View style={s.pad}><Button title={t('Жалғастыру')} onPress={() => router.push('/city')} style={s.cta} testID="lang-continue" /></View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  pad: { paddingHorizontal: 24 },
  head: { marginTop: 56, gap: 8 },
  list: { marginTop: 40, paddingHorizontal: 16, gap: 10 },
  code: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cta: { height: 55, borderRadius: 16 },
});
