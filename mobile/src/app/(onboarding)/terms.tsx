// Шарттар (Figma 09 «7 — Шарттар», 3/3). Келісім белгісі әдепкіде БОС (алдын ала белгіленген келісім — заңсыз үлгі):
// батырма белсенді, белгі қойылмаса — астында қате мәтіні (Figma ережесі). Құжаттар — сайттағы бір нұсқасы (қосымша ішіндегі браузер).
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { openLegal } from '@/lib/links';
import { StepHeader } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { DrawCheck } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

const DOCS = [
  { key: 'terms', label: 'Қолдану шарттары' },
  { key: 'privacy', label: 'Құпиялылық саясаты' },
  { key: 'refund', label: 'Көшіру ережесі' },
] as const;

export default function Terms() {
  const { t, lang } = useT();
  const { c, scheme } = useTheme();
  const ins = useSafeAreaInsets();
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
    <View style={[s.page, { paddingTop: ins.top + 10, paddingBottom: Math.max(ins.bottom, 16) + 8 }]}>
      <View style={s.pad}><StepHeader step={3} /></View>
      <View style={[s.pad, s.head]}>
        <Text size={30} weight="bold" accessibilityRole="header">{t('Бастау алдында')}</Text>
        <Text size={16} color="ink2">{t('Шарттармен танысып, келісіңіз')}</Text>
      </View>
      <View style={[s.group, { backgroundColor: c.surface }]}>
        {DOCS.map((d, i) => (
          <Pressable key={d.key} accessibilityRole="link" feedback="selection" scaleTo={0.99} onPress={() => openLegal(lang, d.key)}
            style={[s.docRow, i < DOCS.length - 1 ? { borderBottomWidth: 1, borderBottomColor: c.fillAlt } : null]}>
            <Text size={16} weight="medium" style={{ flex: 1 }}>{t(d.label)}</Text>
            <Icon name="chev" size={20} color="ink3" />
          </Pressable>
        ))}
      </View>
      <Animated.View style={shakeStyle}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} feedback="selection" scaleTo={0.99} testID="terms-agree"
          onPress={() => { setAgreed(!agreed); setError(false); }}
          style={[s.agree, { backgroundColor: c.surface, borderColor: error ? c.red : 'transparent' }]}>
          <View style={[s.box, agreed ? { backgroundColor: c.ink, borderColor: c.ink } : { borderColor: c.radio }]}>
            <DrawCheck on={agreed} color={scheme === 'dark' ? c.bg : c.onAccent} />
          </View>
          <Text size={16} weight="medium">{t('Шарттармен келісемін')}</Text>
        </Pressable>
      </Animated.View>
      {error ? <Animated.View entering={FadeIn.duration(150)}><Text size={13} color="dangerText" style={s.err} accessibilityLiveRegion="polite">{t('Жалғастыру үшін шарттармен келісіңіз')}</Text></Animated.View> : null}
      <View style={{ flex: 1 }} />
      <Text size={13} color="ink2" align="center" style={{ marginBottom: 12 }}>{t('Келесі — Басты бет')}</Text>
      <View style={s.pad}><Button title={t('Келісемін және бастау')} onPress={submit} style={s.cta} testID="terms-start" /></View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  pad: { paddingHorizontal: 24 },
  head: { marginTop: 32, gap: 8 },
  group: { marginTop: 40, marginHorizontal: 16, borderRadius: 16, overflow: 'hidden' },
  docRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 12 },
  agree: { marginTop: 12, marginHorizontal: 16, minHeight: 56, borderRadius: 16, borderWidth: 2, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  err: { marginTop: 8, paddingHorizontal: 28 },
  cta: { height: 55, borderRadius: 16 },
});
