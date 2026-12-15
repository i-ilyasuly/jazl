// Шарттар — сәлемдесудің 2 / 2 қадамы. Duet-те бөлек фрейм жоқ: «Medeo-ны баптайық» (02 v1-b) үлгісімен салынды —
// сол прогресс қатары (40, мұнда артқа батырмасымен), H1 + Body (ink2), surface топтар (бұрышы 16), Duet батырмасы (52), төмен 34.
// Келісім белгісі әдепкіде БОС (алдын ала белгіленген келісім — заңсыз үлгі): батырма белсенді, белгі қойылмаса — астында қате мәтіні.
// Құжаттар — сайттағы бір нұсқасы (қосымша ішіндегі браузер).
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { openLegal } from '@/lib/links';
import { StepBar } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { DrawCheck } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';

const DOCS = [
  { key: 'terms', label: 'Қолдану шарттары' },
  { key: 'privacy', label: 'Құпиялылық саясаты' },
  { key: 'refund', label: 'Көшіру ережесі' },
] as const;

export default function Terms() {
  const { t, lang } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { finishOnboarding } = useAuth();
  const reduce = useReducedMotion();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState(false);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const submit = async () => {
    if (!agreed) {
      setError(true);
      haptic.error();
      if (!reduce) shake.set(withSequence(withTiming(-6, { duration: 50 }), withTiming(6, { duration: 60 }), withTiming(-4, { duration: 50 }), withTiming(0, { duration: 50 })));
      return;
    }
    await finishOnboarding();
    router.replace('/'); // Басты бет (қонақ ретінде); сәлемдесу беттері енді жабық (Stack.Protected)
  };
  return (
    <TextScale.Provider value={k}>
      <ScrollView style={{ flex: 1, backgroundColor: c.dBg }} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingTop: ins.top + z(8), paddingHorizontal: z(24), paddingBottom: Math.max(ins.bottom, z(34)) }}>
        <StepBar step={2} back />
        <Text type="h1" accessibilityRole="header" style={{ marginTop: z(28) }}>{t('Бастау алдында')}</Text>
        <Text type="body" color="ink2" style={{ marginTop: z(6) }}>{t('Шарттармен танысып, келісіңіз')}</Text>

        <View style={{ marginTop: z(24), borderRadius: z(16), overflow: 'hidden', backgroundColor: c.dSurface }}>
          {DOCS.map((d, i) => (
            <Pressable key={d.key} accessibilityRole="link" feedback="selection" scaleTo={0.99} onPress={() => openLegal(lang, d.key)}
              style={{ minHeight: z(56), flexDirection: 'row', alignItems: 'center', paddingLeft: z(16), paddingRight: z(12), borderTopWidth: i > 0 ? 1 : 0, borderTopColor: c.line }}>
              <Text type="bodyStrong" style={{ flex: 1 }}>{t(d.label)}</Text>
              <Icon name="chev" size={z(20)} color="ink3" />
            </Pressable>
          ))}
        </View>
        <Animated.View style={[{ marginTop: z(10) }, shakeStyle]}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} feedback="selection" scaleTo={0.99} testID="terms-agree"
            onPress={() => { setAgreed(!agreed); setError(false); }}
            style={{ minHeight: z(56), borderRadius: z(16), borderWidth: 1.5, borderColor: error ? c.dDanger : 'transparent', backgroundColor: c.dSurface, paddingHorizontal: z(16), flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
            <View style={{ width: z(24), height: z(24), borderRadius: z(8), borderWidth: 2, alignItems: 'center', justifyContent: 'center', ...(agreed ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: c.ink3 }) }}>
              <DrawCheck on={agreed} color={c.dOnAccent} />
            </View>
            <Text type="bodyStrong">{t('Шарттармен келісемін')}</Text>
          </Pressable>
        </Animated.View>
        {error ? (
          <Animated.View entering={FadeIn.duration(150)}>
            <Text type="caption" color="dDanger" style={{ marginTop: z(8), paddingHorizontal: z(4) }} accessibilityLiveRegion="polite">{t('Жалғастыру үшін шарттармен келісіңіз')}</Text>
          </Animated.View>
        ) : null}

        <View style={{ flexGrow: 1, minHeight: z(24) }} />
        <Text type="caption" color="ink3" align="center" style={{ marginBottom: z(12) }}>{t('Келесі — Басты бет')}</Text>
        <Button title={t('Келісемін және бастау')} onPress={() => void submit()} testID="terms-start" />
      </ScrollView>
    </TextScale.Provider>
  );
}
