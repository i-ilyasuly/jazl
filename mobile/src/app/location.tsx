// Duet 2 · 30 v3-p «Жаныңыздағы ұсыныстарды көрсетейік» (Figma 916:6828, түнгі 916:6886): толық экран, $bg.
// Жоғарыда шағын карта (surface2, r28, 330 биік): саябақ (successSoft), ақ жолдар, «Мен» (accent 22, ақ 4px жиек, accentSoft 90 аймақ)
// және 3 мекеме чипі (ақ капсула, көлеңке: accent 28 дөңгелек + дүкен 16, атауы 13 semibold, астында 11 medium ink2).
// Мәтін: 26/32 bold тақырып, 15/22 ink2 түсіндірме, құлып 16 + «Кейін баптаулардан өшіре аласыз» 13 medium ink3.
// Төменде: «Рұқсат беру» (accent) және «Қаланы өзім таңдаймын» (мөлдір) → v3-q қала парағы (location/CityPick).
// Жүйеде бұрын тыйым салынған болса — сұрау терезесі шықпайды, «Рұқсат беру» баптауларды ашады. Экран бір рет қана көрсетіледі.
// Координата тек телефонда қолданылады — серверге жіберілмейді.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogModel } from '@/catalog/api';
import { KIND_LABEL } from '@/home/CategoryShelf';
import { useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useCity } from '@/location/city';
import { CityPick } from '@/location/CityPick';
import { useLocation } from '@/location/LocationProvider';
import { BigButton } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text, TextScale } from '@/ui/primitives/Text';
import { alpha, fixed } from '@/theme/tokens';

/** Чиптердің орны (Figma, 353 енді карта ішінде) */
const CHIP_AT: [number, number][] = [[22, 40], [180, 214], [30, 262]];

export default function LocationAsk() {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const toast = useToast();
  const { request, markAsked, perm } = useLocation();
  const { model } = useCatalogModel();
  const [city, setCity] = useCity();
  const [pick, setPick] = useState(false);
  // Бір рет қана жабылады: жүйе сұрауы кезінде экран қайта көрінгенде не екі рет басылса, екінші «артқа» кетпейді
  const closed = useRef(false);
  const close = () => { if (closed.current) return; closed.current = true; goBack(); };
  // Таңдаусыз кетсе де (артқа сырғыту) — қайта шықпайды
  useEffect(() => () => markAsked(), [markAsked]);
  const chips = useMemo(() => (model?.venues ?? []).slice(0, 3), [model]);
  const allow = async () => {
    if (perm === 'denied') { markAsked(); void Linking.openSettings(); close(); return; }
    await request(); close();
  };
  const done = async (key: string) => {
    setPick(false); markAsked();
    if (!(await setCity(key))) toast(t('Сақталмады. Қайталап көріңіз'), 'error');
    close();
  };
  return (
    <TextScale.Provider value={k}>
    <Animated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: c.dBg }]} testID="location-ask">
      <View style={{ position: 'absolute', left: z(20), right: z(20), top: ins.top + z(42), height: z(330), borderRadius: z(28), overflow: 'hidden', backgroundColor: c.surface2 }}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={{ position: 'absolute', left: z(210), top: z(-20), width: z(140), height: z(110), borderRadius: z(24), backgroundColor: c.successSoft }} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: z(120), height: z(14), backgroundColor: c.paper }} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: z(236), height: z(10), backgroundColor: c.paper }} />
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: z(96), width: z(12), backgroundColor: c.paper }} />
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: z(250), width: z(14), backgroundColor: c.paper }} />
        <View style={{ position: 'absolute', left: z(167.8 - 210), top: z(235.8 - 5), width: z(420), height: z(10), backgroundColor: c.paper, transform: [{ rotate: '-28deg' }] }} />
        <View style={{ position: 'absolute', left: z(131), top: z(126), width: z(90), height: z(90), borderRadius: 999, backgroundColor: c.picked }} />
        <View style={{ position: 'absolute', left: z(165), top: z(160), width: z(22), height: z(22), borderRadius: 999, borderWidth: z(4), borderColor: c.paper, backgroundColor: c.accent }} />
        {chips.map((v, i) => (
          <View key={v.slug} style={{ position: 'absolute', left: z(CHIP_AT[i][0]), top: z(CHIP_AT[i][1]), flexDirection: 'row', alignItems: 'center', gap: z(8), paddingLeft: z(6), paddingRight: z(12), paddingVertical: z(6), borderRadius: 999, backgroundColor: c.paper, boxShadow: `0 4px 6px ${alpha(fixed.black, 0.12)}` }}>
            <View style={{ width: z(28), height: z(28), borderRadius: 999, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Icon name="gStore" size={z(16)} color="dOnAccent" /></View>
            <View>
              <Text exact size={13} weight="semibold" tracking={0} numberOfLines={1}>{v.name}</Text>
              <Text exact size={11} weight="medium" tracking={0} color="ink2">{t(KIND_LABEL[v.kind])}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={{ position: 'absolute', left: z(20), right: z(20), top: ins.top + z(402), gap: z(10) }}>
        <Text exact size={26} lineHeight={32} weight="bold" tracking={0} accessibilityRole="header">{t('Жаныңыздағы ұсыныстарды көрсетейік')}</Text>
        <Text exact size={15} lineHeight={22} tracking={0} color="ink2">{t('Орныңызды тек мекемелерді жақыннан сұрыптау және жаяу қанша минут екенін көрсету үшін қолданамыз.')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(8) }}>
          <Icon name="gLock" size={z(16)} color="ink3" />
          <Text exact size={13} weight="medium" tracking={0} color="ink3">{t('Кейін баптаулардан өшіре аласыз')}</Text>
        </View>
      </View>
      <View style={{ position: 'absolute', left: z(20), right: z(20), bottom: Math.max(ins.bottom, z(26)), gap: z(8) }}>
        <BigButton testID="location-allow" title={t('Рұқсат беру')} onPress={() => void allow()} />
        <BigButton testID="location-city" tone="clear" title={t('Қаланы өзім таңдаймын')} onPress={() => { markAsked(); setPick(true); }} />
      </View>
      <CityPick open={pick} value={city} onClose={() => setPick(false)} onDone={(key) => void done(key)} />
    </Animated.View>
    </TextScale.Provider>
  );
}
