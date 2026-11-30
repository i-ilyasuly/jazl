// Кіру (Figma 10 «Кіру»): Telegram (#0088CC, 19 Bold) · Google (ақ + жиек; қараңғыда беттің түсі + жиек) · Apple (жарықта қара, қараңғыда ақ)
// · «немесе телефон нөмірімен» · телефон өрісі (басқанда E1 ашылады, пернетақтамен) · «Код алу» · келісім мәтіні.
// Google мен Apple батырмалары тек /v1/app/config рұқсат етсе көрінеді (client ID-лер бапталмаған — әзірге жасырын).
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppConfig } from '@/auth/api';
import { AppleLogo, GoogleLogo, TelegramLogo } from '@/auth/brand';
import { useT } from '@/i18n';
import { openLegal } from '@/lib/links';
import { BackButton } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { useToast } from '@/ui/Feedback';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export default function Login() {
  const { t, lang } = useT();
  const { c, scheme } = useTheme();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const cfg = useAppConfig();
  const auth = cfg.data?.auth;
  const dark = scheme === 'dark';
  const toPhone = () => router.push({ pathname: '/phone', params: next ? { next } : {} });
  const enter = (i: number) => FadeInDown.delay(40 * i).duration(220);

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={[s.body, { paddingTop: ins.top + 8, paddingBottom: ins.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {router.canGoBack() ? <View style={{ marginBottom: 8 }}><BackButton size={44} /></View> : null}
        <View style={s.logo} accessibilityRole="image" accessibilityLabel="Medeo">
          <View style={[s.dot, { backgroundColor: c.green }]} />
          <Text size={24} weight="bold">medeo</Text>
        </View>
        <Text size={32} weight="bold" accessibilityRole="header" style={{ marginTop: 14 }}>{t('Кіру')}</Text>
        <Text size={15} color="ink2" style={{ marginTop: 14 }}>{t('Бір басумен кіріңіз немесе телефон нөміріңізді енгізіңіз')}</Text>

        <View style={s.stack}>
          {auth?.telegram !== false ? (
            <Animated.View entering={enter(0)}>
              <Pressable testID="login-telegram" accessibilityLabel={t('Telegram арқылы кіру')} onPress={() => router.push({ pathname: '/telegram', params: next ? { next } : {} })} style={[s.btn, { backgroundColor: c.telegram, height: 54 }]}>
                <TelegramLogo />
                <Text size={19} weight="bold" color="onAccent">{t('Telegram арқылы кіру')}</Text>
              </Pressable>
            </Animated.View>
          ) : null}
          {auth?.google ? (
            <Animated.View entering={enter(1)}>
              <Pressable accessibilityLabel={t('Google арқылы кіру')} onPress={() => toast(t('Google арқылы кіру жақында қосылады'), 'info')}
                style={[s.btn, { height: 54, backgroundColor: dark ? c.bg : c.surface, borderWidth: 1, borderColor: c.googleBorder }]}>
                <GoogleLogo />
                <Text size={16} weight="semibold">{t('Google арқылы кіру')}</Text>
              </Pressable>
            </Animated.View>
          ) : null}
          {auth?.apple ? (
            <Animated.View entering={enter(2)}>
              <Pressable accessibilityLabel={t('Apple арқылы кіру')} onPress={() => toast(t('Apple арқылы кіру жақында қосылады'), 'info')}
                style={[s.btn, { height: 52, backgroundColor: dark ? c.ink : c.black }]}>
                <AppleLogo color={dark ? c.bg : c.onAccent} />
                <Text size={16} weight="semibold" style={{ color: dark ? c.bg : c.onAccent }}>{t('Apple арқылы кіру')}</Text>
              </Pressable>
            </Animated.View>
          ) : null}

          <View style={s.or}>
            <View style={[s.line, { backgroundColor: c.line }]} />
            <Text size={13} color="ink3">{t('немесе телефон нөмірімен')}</Text>
            <View style={[s.line, { backgroundColor: c.line }]} />
          </View>

          <Pressable testID="login-phone-field" accessibilityRole="button" accessibilityLabel={t('Телефон нөміріңіз')} accessibilityHint={t('Нөмір енгізу бетін ашады')}
            feedback="selection" scaleTo={0.99} onPress={toPhone} style={[s.field, { backgroundColor: c.fill }]}>
            <Text size={17} weight="semibold">+7</Text>
            <Text size={17} weight="medium" color="ink3">701 234 45 12</Text>
          </Pressable>
          <Pressable testID="login-get-code" onPress={toPhone} style={[s.btn, { height: 51, backgroundColor: c.ink }]} accessibilityLabel={t('Код алу')}>
            <Text size={16} weight="semibold" style={{ color: dark ? c.bg : c.onAccent }}>{t('Код алу')}</Text>
          </Pressable>
          <Text size={12} color="ink2" align="center" style={{ marginTop: 0 }}>
            {t('Кіру арқылы')}{' '}
            <Text size={12} color="blue" onPress={() => openLegal(lang, 'terms')} accessibilityRole="link">{t('Шарттар')}</Text>
            {' '}{t('мен')}{' '}
            <Text size={12} color="blue" onPress={() => openLegal(lang, 'privacy')} accessibilityRole="link">{t('Құпиялылық саясатымен')}</Text>
            {' '}{t('келісесіз')}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  body: { paddingHorizontal: 20 },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22 },
  dot: { width: 28, height: 28, borderRadius: 14 },
  stack: { marginTop: 14, gap: 14 },
  btn: { borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1 },
  field: { height: 53, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
