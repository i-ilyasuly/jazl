// Қара сахна, 3-бет: «Қай қаладасыз?» және келісім (бұрын екі бет еді). Тіл — бірінші бетте, хабарландыру — алғашқы сатып алудан кейін.
// Келісім белгісі әдепкіде БОС (алдын ала белгіленген келісім — заңсыз үлгі): батырма белсенді, белгі қойылмаса — қате мәтіні шығады.
// Құжаттар — сайттағы бір нұсқасы (қосымша ішіндегі браузер). Белгі қойылса — гүл қуанып, қол бұлғайды.
// Қала «Medeo-ны ашу» басылғанда құрылғыға жазылады, кірген соң аккаунтқа өтеді. Әзірге тек Қарағанды ашық.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { RestingFlower } from '@/brand/Logo';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { openLegal } from '@/lib/links';
import { prefs } from '@/lib/prefs';
import { CITIES } from '@/onboarding/cities';
import { CityRow, Segments } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { fixed } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Flower } from '@/ui/Flower';
import { DrawCheck } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';

/** Келісім мәтініндегі [жақшалы] сілтемелер — осы ретпен (екі тілде де бірдей) */
const DOCS = ['terms', 'privacy', 'refund'] as const;
/** Гүлдің торы; желектері тордың ішінде (18%, 15%) тұр, сондықтан мәтінмен түзелу үшін шетке ығысады */
const FLOWER = 178;
const FLOWER_TIGHT = 118; // аласа экран: батырма бір экранға сыюы үшін

export default function Setup() {
  const { t, lang } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { height } = useWindowDimensions();
  const tight = height - ins.top - ins.bottom < z(720);
  const f = z(tight ? FLOWER_TIGHT : FLOWER);
  const { finishOnboarding } = useAuth();
  const reduce = useReducedMotion();
  const [city, setCity] = useState<string>('karaganda');
  useEffect(() => { prefs.get('city').then((v) => { if (v && CITIES.some((x) => x.key === v && x.open)) setCity(v); }); }, []);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState(false);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const toggle = () => { setAgreed(!agreed); setError(false); };
  const submit = async () => {
    if (!agreed) {
      setError(true);
      haptic.error();
      if (!reduce) shake.set(withSequence(withTiming(-6, { duration: 50 }), withTiming(6, { duration: 60 }), withTiming(-4, { duration: 50 }), withTiming(0, { duration: 50 })));
      return;
    }
    await prefs.set('city', city);
    await finishOnboarding();
    router.replace('/'); // Басты бет (қонақ ретінде); сәлемдесу беттері енді жабық (Stack.Protected)
  };
  const parts = t('[Қолдану шарттарымен], [құпиялылық саясатымен] және [көшіру ережесімен] келісемін').split(/[[\]]/);
  return (
    <TextScale.Provider value={k}>
      <ScrollView style={{ flex: 1, backgroundColor: fixed.flowerBg }} showsVerticalScrollIndicator={false} bounces={false} testID="setup"
        contentContainerStyle={{ flexGrow: 1, paddingTop: ins.top + z(8), paddingBottom: Math.max(ins.bottom, z(20)) + z(8) }}>
        <View style={{ height: z(44), justifyContent: 'center', paddingHorizontal: z(24) }}><Segments step={3} /></View>
        <View style={{ width: f, height: f, marginLeft: z(24) - f * 0.18, marginTop: f * -0.07, marginBottom: f * -0.08 }}>
          {agreed && !reduce ? <Flower bare scene="daily" size={f} /> : <RestingFlower size={f} />}
        </View>
        <View style={{ paddingHorizontal: z(24) }}>
          <Text exact size={40} lineHeight={44} weight="bold" tracking={-3.8} accessibilityRole="header">{t('Қай қаладасыз?')}</Text>
          <View style={{ marginTop: z(tight ? 14 : 22), gap: z(tight ? 8 : 10) }} accessibilityRole="radiogroup">
            {CITIES.map((x) => (
              <CityRow key={x.key} testID={`setup-city-${x.key}`} label={t(x.label)} open={x.open} selected={x.open && city === x.key} onPress={() => setCity(x.key)} />
            ))}
          </View>
        </View>

        <View style={{ flexGrow: 1, minHeight: z(tight ? 14 : 28) }} />
        <View style={{ paddingHorizontal: z(24), paddingBottom: z(18) }}>
          <Animated.View style={[{ flexDirection: 'row', gap: z(12) }, shakeStyle]}>
            <Pressable testID="terms-agree" accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} accessibilityLabel={t('Шарттармен келісемін')} hitSlop={14} scaleTo={0.92} onPress={toggle}
              style={{ width: z(24), height: z(24), borderRadius: z(8), borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: error ? c.dDanger : agreed ? fixed.white : c.ink3, backgroundColor: agreed ? fixed.white : undefined }}>
              <DrawCheck on={agreed} color={c.dBg} />
            </Pressable>
            <Text exact size={14} lineHeight={20} tracking={0} color="ink2" style={{ flex: 1 }} onPress={toggle}>
              {parts.map((x, i) => (i % 2
                ? <Text key={i} exact size={14} lineHeight={20} tracking={0} accessibilityRole="link" testID={`terms-doc-${DOCS[(i - 1) / 2]}`} style={{ textDecorationLine: 'underline' }} onPress={() => void openLegal(lang, DOCS[(i - 1) / 2])}>{x}</Text>
                : x))}
            </Text>
          </Animated.View>
          {error ? (
            <Animated.View entering={FadeIn.duration(150)}>
              <Text exact size={14} lineHeight={20} weight="medium" tracking={0} color="dDanger" style={{ marginTop: z(8), marginLeft: z(36) }} accessibilityLiveRegion="polite">{t('Жалғастыру үшін шарттармен келісіңіз')}</Text>
            </Animated.View>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: z(20) }}><Button variant="stage" title={t('Medeo-ны ашу')} onPress={() => void submit()} testID="terms-start" /></View>
      </ScrollView>
    </TextScale.Provider>
  );
}
