// Duet 2 · 03 v2-b «Интро · хабарландыру» (Figma 900:4400, түнгі 900:4445; 15.12 қосылды): интродан кейін, «Medeo-ны баптайық» алдында.
// • Жоғарыда: 3 сегментті прогресс (4, аралық 6; алғашқы екеуі accent, үшіншісі surface2) + «Өткізу» 15 semibold accentInk.
// • Мысал хабарламалар (биіктігі 250): артқысы 3° бұрылған, 55% мөлдір; алдыңғысы — elevated + 1px line, бұрышы 16, шегініс 14, белгі 40 (accent, r12).
// • «Маңызды сәтті жіберіп алмаңыз» 28/34 bold, түсіндірме 15/22 ink2, баптаулар тобы (surface + 1px line, r16, жол 12, ауыстырғыш):
//   «Пакет мерзімі бітерде» (қосулы), «Сыйлық келгенде» (әрдайым қосулы — сыйлық хабары міндетті, серверде бөлек баптау жоқ),
//   «Таңдаған санаттардағы жаңа ұсыныстар» (өшірулі).
// • «Хабарландыруды қосу» — таңдау телефонда сақталады (кірген соң серверге жазылады, lib/notifyIntro), жүйелік рұқсат сұралады.
//   «Кейінірек» / «Өткізу» — ештеңе сұрамай баптауға өтеді.
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { saveNotifyIntro } from '@/lib/notifyIntro';
import { askPush } from '@/lib/push';
import { BigButton } from '@/profile/ui';
import { Toggle } from '@/profile/Toggle';
import { useTheme } from '@/theme/ThemeProvider';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';

function Sample({ when, title, text }: { when: string; title: string; text: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  return (
    <View style={{ width: z(330), flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(14), borderRadius: z(16), borderWidth: 1, borderColor: c.line, backgroundColor: c.elevated }}>
      <View style={{ width: z(40), height: z(40), borderRadius: z(12), backgroundColor: c.accent }} />
      <View style={{ flex: 1, gap: z(2) }}>
        <Text exact size={12} weight="semibold" tracking={0} color="ink3">{when}</Text>
        <Text exact size={14} weight="semibold" tracking={0} numberOfLines={1}>{title}</Text>
        <Text exact size={13} tracking={0} color="ink2" numberOfLines={1}>{text}</Text>
      </View>
    </View>
  );
}

export default function NotifyIntro() {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const [expiry, setExpiry] = useState(true);
  const [offers, setOffers] = useState(false);
  const [busy, setBusy] = useState(false);
  const next = () => router.push('/setup');
  const enable = async () => {
    setBusy(true);
    await saveNotifyIntro({ expiry, offers });
    await askPush();
    setBusy(false);
    next();
  };
  const row = (label: string, on: boolean, set: ((v: boolean) => void) | null, id: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), paddingVertical: z(12) }}>
      <Text exact size={15} weight="medium" tracking={0} style={{ flex: 1 }}>{label}</Text>
      <Toggle testID={`intro-notify-${id}`} label={label} value={on} onChange={set ?? (() => undefined)} disabled={!set} />
    </View>
  );
  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top + z(4), paddingBottom: Math.max(ins.bottom, z(34)) }} testID="intro-notify">
      <View style={{ height: z(44), flexDirection: 'row', alignItems: 'center', gap: z(16), paddingHorizontal: z(20) }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: z(6) }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[c.accent, c.accent, c.surface2].map((bg, i) => <View key={i} style={{ flex: 1, height: z(4), borderRadius: 999, backgroundColor: bg }} />)}
        </View>
        <Pressable testID="intro-notify-skip" accessibilityRole="button" onPress={next} hitSlop={8}>
          <Text exact size={15} weight="semibold" tracking={0} color="accentInk">{t('Өткізу')}</Text>
        </Pressable>
      </View>
      <View style={{ height: z(250), marginTop: z(18), overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={{ position: 'absolute', left: z(28.5), top: z(28.5), opacity: 0.55, transform: [{ rotate: '3deg' }] }}>
          <Sample when={t('Medeo · кеше')} title={t('Dämdi: жаңа пакет −30%')} text={t('Кофе таңертең · 5 дана')} />
        </View>
        <View style={{ position: 'absolute', left: z(31), top: z(70) }}>
          <Sample when={t('Medeo · қазір')} title={t('Тойымды пакетіне 3 күн қалды')} text={t('2 донер әлі бар. Ұмытып кетпеңіз')} />
        </View>
      </View>
      <View style={{ marginTop: z(20), paddingHorizontal: z(24), gap: z(10) }}>
        <Text exact size={28} lineHeight={34} weight="bold" tracking={0} accessibilityRole="header">{t('Маңызды сәтті жіберіп алмаңыз')}</Text>
        <Text exact size={15} lineHeight={22} tracking={0} color="ink2">{t('Тек өзіңіз таңдаған нәрсе туралы жазамыз. Жарнамалық хабар жібермейміз.')}</Text>
        <View style={{ borderRadius: z(16), borderWidth: 1, borderColor: c.line, backgroundColor: c.dSurface, paddingHorizontal: z(16), paddingVertical: z(4) }}>
          {row(t('Пакет мерзімі бітерде'), expiry, setExpiry, 'expiry')}
          <View style={{ height: 1, backgroundColor: c.line }} />
          {row(t('Сыйлық келгенде'), true, null, 'gift')}
          <View style={{ height: 1, backgroundColor: c.line }} />
          {row(t('Таңдаған санаттардағы жаңа ұсыныстар'), offers, setOffers, 'offers')}
        </View>
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ paddingHorizontal: z(16), gap: z(14), alignItems: 'center' }}>
        <View style={{ alignSelf: 'stretch' }}><BigButton testID="intro-notify-on" title={t('Хабарландыруды қосу')} busy={busy} onPress={() => void enable()} /></View>
        <Pressable testID="intro-notify-later" accessibilityRole="button" onPress={next} hitSlop={8}>
          <Text exact size={15} weight="semibold" tracking={0} color="accentInk">{t('Кейінірек')}</Text>
        </Pressable>
      </View>
    </View>
    </TextScale.Provider>
  );
}
