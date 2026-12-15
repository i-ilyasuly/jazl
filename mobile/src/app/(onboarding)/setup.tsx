// «Medeo-ны баптайық» — Duet (27-блок, 02 «Тіл және қала таңдау», таңдалғаны v1-b «тіл мен қала бір экранда», Figma 831:4154 / 831:4202).
// Бұрынғы екі қадамның (тіл 1/3, қала 2/3) орнына бір экран, 1 / 2 (2-қадам — шарттар).
// Жоғарыдан (күй жолағынан кейін 8): прогресс қатары 40 → 28 → тақырып (H1) → 6 → түсініктеме (Body, ink2) → 24 → «Тіл» → 10 →
// тіл ауыстырғыш (52) → 28 → «Қала» + «Орнымды анықтау» чипі (38) → 10 → қалалар (68, аралық 10) → бос орын → «Жалғастыру» (52), төмен 34.
// Логика бұрынғыдай: тіл бірден ауысады (экран сол тілде қайта салынады), қала «Жалғастыру» басылғанда құрылғыға жазылады,
// кірген соң аккаунтқа өтеді (PATCH /v1/me city). Әзірге тек Қарағанды ашық.
// «Орнымды анықтау» (жаңа): жүйеден орын рұқсатын сұрайды, ең жақын қаланы табады — ашық болса таңдалады,
// ашылмаған болса «жуырда» деп айтады; рұқсат берілмесе — қаланы тізімнен таңдауды сұрайды. Координата серверге жіберілмейді.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useT, type Lang } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { useLocation } from '@/location/LocationProvider';
import { CITIES, nearestCity, type City } from '@/onboarding/cities';
import { CityRow, LangSwitch, StepBar } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';

export default function Setup() {
  const { t, tt, lang, setLang } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const [city, setCity] = useState<string>('karaganda');
  useEffect(() => { prefs.get('city').then((v) => { if (v && CITIES.some((x) => x.key === v && x.open)) setCity(v); }); }, []);

  // «Орнымды анықтау»: рұқсат берілсе, координата келгенде ең жақын қала (8 с ішінде келмесе — тоқтаймыз)
  const { request, coords } = useLocation();
  const [locating, setLocating] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // Координата келген сәтте (рендер кезінде, search.tsx-тегі pendingDist сияқты) қаланы таңдаймыз; хабарды эффект шығарады
  const [found, setFound] = useState<{ city: City } | null>(null);
  if (locating && coords) { setLocating(false); const near = nearestCity(coords); setFound({ city: near }); if (near.open) setCity(near.key); }
  useEffect(() => {
    if (!found) return;
    if (timer.current) clearTimeout(timer.current);
    if (!found.city.open) toast(tt('{0} қаласында жуырда ашыламыз. Әзірге басқа қаланы таңдаңыз.', [t(found.city.label)]), 'info');
  }, [found, t, tt, toast]);
  const locate = async () => {
    if (locating) return;
    const ok = await request();
    if (!ok) { toast(t('Орныңызды анықтай алмадық. Қаланы тізімнен таңдаңыз.'), 'info'); return; }
    setLocating(true);
    timer.current = setTimeout(() => { setLocating(false); toast(t('Орныңызды анықтай алмадық. Қаланы тізімнен таңдаңыз.'), 'info'); }, 8000);
  };

  const next = async () => { await prefs.set('city', city); router.push('/terms'); };
  return (
    <TextScale.Provider value={k}>
      <ScrollView style={{ flex: 1, backgroundColor: c.dBg }} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingTop: ins.top + z(8), paddingHorizontal: z(24), paddingBottom: Math.max(ins.bottom, z(34)) }}>
        <StepBar step={1} />
        <Text type="h1" accessibilityRole="header" style={{ marginTop: z(28) }}>{t('Medeo-ны баптайық')}</Text>
        <Text type="body" color="ink2" style={{ marginTop: z(6) }}>{t('Екі таңдау, 5 секунд. Кейін өзгертуге болады.')}</Text>

        <Text type="bodyStrong" style={{ marginTop: z(24) }}>{t('Тіл')}</Text>
        <View style={{ marginTop: z(10) }}>
          <LangSwitch<Lang> value={lang} onChange={setLang}
            items={[{ key: 'kk', label: 'Қазақша', testID: 'setup-lang-kk' }, { key: 'ru', label: 'Русский', testID: 'setup-lang-ru' }]} />
        </View>

        <View style={{ marginTop: z(28), height: z(38), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: z(8) }}>
          <Text type="bodyStrong">{t('Қала')}</Text>
          <Pressable testID="setup-locate" accessibilityRole="button" accessibilityState={{ busy: locating }} onPress={() => void locate()} feedback="selection" scaleTo={0.97}
            style={{ height: z(38), borderRadius: 999, paddingHorizontal: z(14), flexDirection: 'row', alignItems: 'center', gap: z(8), backgroundColor: c.accentSoft, opacity: locating ? 0.6 : 1 }}>
            {/* Figma: «➤» белгісі (оңға қараған толық жебе ұшы, 12 px) — мәтін-глиф емес, SVG */}
            <Svg width={z(12)} height={z(12)} viewBox="0 0 12 12"><Path d="M0.8 1.1 11.4 6 0.8 10.9 3.3 6Z" fill={c.accentInk} /></Svg>
            <Text type="caption" color="accentInk">{t('Орнымды анықтау')}</Text>
          </Pressable>
        </View>
        <View style={{ marginTop: z(10), gap: z(10) }} accessibilityRole="radiogroup">
          {CITIES.map((x) => (
            <CityRow key={x.key} testID={`setup-city-${x.key}`} label={t(x.label)} open={x.open} selected={x.open && city === x.key} onPress={() => setCity(x.key)} />
          ))}
        </View>

        <View style={{ flexGrow: 1, minHeight: z(24) }} />
        <Button title={t('Жалғастыру')} onPress={() => void next()} testID="setup-continue" />
      </ScrollView>
    </TextScale.Provider>
  );
}
