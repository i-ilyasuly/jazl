// Қара сахна, 1–2-бет. Гүл бір орында тұрады, айналасы ауысады:
//   0 — «Сәлем!»: ашылу экранындағы гүл сол орнынан үлкейіп, 10 секундтық сәлемін береді (біткен соң тыныш тұрып, анда-санда қол бұлғайды);
//   1 — «Бір пакет — алты кофе»: алты желек — алты кофе;  2 — «Бір кофе алып көру» басылды: бір желек сөніп, орнынан кофе шығады.
// Батырма бірінші сәттен-ақ басылады: сәлемнің біткенін күту керек емес. Android «артқа» — алдыңғы қадамға.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RestingFlower } from '@/brand/Logo';
import { OPENING_SIZE } from '@/brand/Opening';
import { useOpening } from '@/brand/opening-store';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { hideSplash } from '@/lib/splash';
import { PackFlower } from '@/onboarding/PackFlower';
import { LangPill, Segments } from '@/onboarding/parts';
import { fixed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Flower } from '@/ui/Flower';
import { Icon } from '@/ui/Icon';
import { sc, usePageScale } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';

type Step = 0 | 1 | 2;
const COPY: Record<Step, { title: string[]; text: string; button: string }> = {
  0: { title: ['Сәлем!'], text: 'Сүйікті кофеңізді, донеріңізді, шаш қиюды алдын ала алыңыз. 30%-ға дейін арзан.', button: 'Бастау' },
  1: { title: ['Бір пакет —', 'алты кофе'], text: 'Бір рет төлейсіз, әр кесесі арзанға түседі. Әр желек — бір кофе.', button: 'Бір кофе алып көру' },
  2: { title: ['Тағы бес', 'кофе қалды'], text: 'Кассадағы QR-ды сканерлесеңіз болды. Қанша қалғаны әрдайым көз алдыңызда.', button: 'Түсінікті' },
};
/** Гүлдің төменгі желегі 512 торының 448-інде бітеді */
const FOOT = 0.875;

export default function Welcome() {
  const { t } = useT();
  const { width, height, fontScale } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const [step, setStep] = useState<Step>(0);

  // Орналасу: гүл мен мәтіннің орны үш қадамда да бірдей, сондықтан мәтін биіктігі алдын ала алынады
  const fs = Math.min(1.4, Math.max(1, fontScale));
  const top = ins.top + z(8) + z(44);
  const bottom = Math.max(ins.bottom, z(20)) + z(8);
  const copyH = z(150) * fs, btnH = z(52), chipH = z(38);
  const room = height - top - copyH - z(18) - btnH - bottom - z(12);
  const size = Math.min(width - z(14), (room - chipH - z(20)) / FOOT);
  const y = top + Math.max(0, (room - size * FOOT - chipH - z(20)) / 2);

  // Ашылу экранындағы гүл (170, экранның дәл ортасы) → осы беттегі орны
  const grown = useSharedValue(reduce ? 1 : 0);
  const from = { s: OPENING_SIZE / size, dy: height / 2 - (y + size / 2) };
  // Ашылу қабаты (brand/Opening.tsx) осы гүлдің дәл үстінде тұр: ол кеткенше қозғалмаймыз, сәлем соған дейін басталып кетпесін
  const clear = useOpening() === 'gone';
  const [live, setLive] = useState(false);
  const arrived = useRef(false);
  const arrive = useCallback(() => {
    if (arrived.current) return;
    arrived.current = true;
    hideSplash();
    setLive(true);
    grown.set(withTiming(1, { duration: 620, easing: Easing.bezier(0.3, 0, 0.15, 1) }));
  }, [grown]);
  useEffect(() => { if (!clear) return; if (reduce) hideSplash(); const id = setTimeout(arrive, 700); return () => clearTimeout(id); }, [clear, reduce, arrive]);
  const flowerStyle = useAnimatedStyle(() => { const p = grown.get(); return { transform: [{ translateY: from.dy * (1 - p) }, { scale: from.s + (1 - from.s) * p }] }; });

  // Сәлем беріп тұрған гүл → алты желекті есепші (бір орында, бір өлшемде)
  const counting = useSharedValue(0);
  const [greeting, setGreeting] = useState(true);
  useEffect(() => {
    counting.set(withTiming(step === 0 ? 0 : 1, { duration: reduce ? 0 : 240 }));
    const id = setTimeout(() => setGreeting(step === 0), step === 0 ? 0 : 260);
    return () => clearTimeout(id);
  }, [step, reduce, counting]);
  const helloStyle = useAnimatedStyle(() => ({ opacity: 1 - counting.get() }));
  const countStyle = useAnimatedStyle(() => ({ opacity: counting.get() }));

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (step === 0) return false; setStep((step - 1) as Step); return true; });
    return () => sub.remove();
  }, [step]));

  const next = () => {
    if (step === 2) { router.push('/setup'); return; }
    if (step === 1) haptic.success();
    setStep((step + 1) as Step);
  };
  const copy = COPY[step];
  const show = (delay = 0) => (reduce ? undefined : FadeIn.duration(260).delay(delay));
  return (
    <TextScale.Provider value={k}>
      <View style={{ flex: 1, backgroundColor: fixed.flowerBg }} testID={`welcome-${step}`}>
        <Animated.View style={[{ position: 'absolute', left: (width - size) / 2, top: y, width: size, height: size }, flowerStyle]}>
          <Animated.View style={[StyleSheet.absoluteFill, helloStyle]}>
            {live ? null : <View style={StyleSheet.absoluteFill}><RestingFlower size={size} /></View>}
            {clear && (greeting || step === 0) ? <Flower bare scene="first" size={size} hold={!live} onReady={arrive} /> : null}
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, countStyle]}>
            {step === 0 ? null : <PackFlower size={size} taken={step === 2} />}
          </Animated.View>
        </Animated.View>

        <View style={{ position: 'absolute', top: ins.top + z(8), left: z(24), right: z(20), minHeight: z(44), justifyContent: 'center' }}>
          {step === 0
            ? <Animated.View key="lang" entering={show(300)} style={{ alignSelf: 'flex-end' }}><LangPill /></Animated.View>
            : <Animated.View key="steps" entering={show()} style={{ marginRight: z(4) }}><Segments step={step} /></Animated.View>}
        </View>

        {step === 2 ? (
          <Animated.View entering={show(420)} style={{ position: 'absolute', top: y + size * FOOT + z(20), left: 0, right: 0, alignItems: 'center' }} accessibilityLiveRegion="polite">
            <View style={{ height: chipH, borderRadius: 999, paddingHorizontal: z(16), flexDirection: 'row', alignItems: 'center', gap: z(8), backgroundColor: fixed.flowerOk }}>
              <Icon name="checkBold" size={z(15)} color="onAccent" />
              <Text exact size={15} weight="semibold" tracking={0} color="onAccent">{t('1 кофе алынды')}</Text>
            </View>
          </Animated.View>
        ) : null}

        <Animated.View key={step} entering={show(step === 0 ? 300 : 60)} style={{ position: 'absolute', left: z(24), right: z(24), bottom: bottom + btnH + z(18), gap: z(14) }}>
          <Text exact size={step === 0 ? 64 : 40} lineHeight={step === 0 ? 64 : 44} weight="bold" tracking={step === 0 ? -4.2 : -3.8} accessibilityRole="header">{copy.title.map((x) => t(x)).join('\n')}</Text>
          <Text exact size={17} lineHeight={24} tracking={-1.2} color="ink2">{t(copy.text)}</Text>
        </Animated.View>
        <Animated.View entering={show(200)} style={{ position: 'absolute', left: z(20), right: z(20), bottom }}>
          <Button variant="stage" title={t(copy.button)} onPress={next} testID="onboarding-next" />
        </Animated.View>
      </View>
    </TextScale.Provider>
  );
}
