// Кіру — қонақ «Кіру» басқанда не кіру керек әрекетте ашылады. Негізі: Duet 27-блок, 01 «Кіру беті» (Figma 831:4000 жарық / 831:4040 түнгі).
// Жоғарыдан: белгі + «medeo» (30) → 28 → өнім коллажы (3 тақтайша, биіктігі 128, бұрышы 24, аралық 10) → 24 → тақырып (Duet/H1)
// → 8 → түсініктеме (Duet/Body L, ink2) → бос орын (экран биіктігіне қарай созылады) → батырмалар → келісім жолы (Caption, сілтемелер accentInk).
// Батырмалар сәлемдесу бетіндегідей (Патша, 2026-12-23): үлкені Google, астында Apple мен Telegram қатар; телефонмен кіру жоқ.
// Google жоқ телефонда (iOS, Google қызметі жоқ) үлкені — Telegram. Apple тек сервер қосса көрінеді. Түсі: жарықта қара, түнде ақ (Google логотипіне екеуі де рұқсат).
// Figma-да жабу батырмасы жоқ, бірақ бұл бет профильден не «кіру керек» әрекетінен ашылады — оң жақ жоғарғы бұрышта 40 дөңгелек «×», орналасуды ығыстырмайды.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppConfig } from '@/auth/api';
import { AppleLogo, GoogleLogo, TelegramBig } from '@/auth/brand';
import { afterSignIn } from '@/auth/flow';
import { useGoogle } from '@/auth/google';
import { useTelegram } from '@/auth/telegramLogin';
import { Wordmark } from '@/brand/Logo';
import { useT } from '@/i18n';
import { openLegal } from '@/lib/links';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';

// Коллаж суреттері — Figma 831:4009/4010/4011 түпнұсқалары (1536×1024, 1536×1024, 1024×1024 → 3× тақтайшаға кішірейтілген), FILL = cover
const TILES = [require('@/assets/login/coffee.webp'), require('@/assets/login/hair.webp'), require('@/assets/login/food.webp')];

export default function Login() {
  const { t, lang } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { next } = useLocalSearchParams<{ next?: string }>();
  const cfg = useAppConfig();
  const auth = cfg.data?.auth;
  const telegramOn = auth?.telegram !== false, appleOn = auth?.apple === true;
  const google = useGoogle();
  const telegram = useTelegram();
  const enter = (i: number) => FadeInDown.delay(40 * i).duration(220);
  // Келісім жолы: сөз реті тілге қарай әртүрлі — үлгідегі {0}/{1} орнына сілтемелер қойылады
  const consent = t('Жалғастыру арқылы {0} мен {1} қабылдайсыз').split(/(\{[01]\})/);
  const link = (key: 'terms' | 'privacy', label: string) => (
    <Text key={key} type="caption" color="accentInk" accessibilityRole="link" onPress={() => openLegal(lang, key)}>{label}</Text>
  );
  const pill = (id: string, label: string, a11y: string, logo: ReactNode, onPress: () => void, { big = false, busy = false } = {}) => (
    <Pressable testID={`login-${id}`} accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ busy }} disabled={busy} onPress={onPress}
      style={{ flex: big ? undefined : 1, height: z(52), borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: z(big ? 10 : 8), paddingHorizontal: z(12), backgroundColor: big ? c.ink : c.dSurface, opacity: busy ? 0.6 : 1 }}>
      {logo}<Text type="button" color={big ? 'dBg' : 'ink'}>{label}</Text>
    </Pressable>
  );
  const tgPill = pill('telegram', google.ready ? 'Telegram' : t('Telegram арқылы кіру'), t('Telegram арқылы кіру'), <TelegramBig size={z(20)} />, () => void telegram.login(next), { big: !google.ready, busy: telegram.busy });

  return (
    <TextScale.Provider value={k}>
      <View style={{ flex: 1, backgroundColor: c.dBg }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: ins.top + z(16), paddingHorizontal: z(24), paddingBottom: Math.max(ins.bottom, z(34)) }}
          keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Wordmark />
          <View style={{ flexDirection: 'row', gap: z(10), marginTop: z(28) }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {TILES.map((src, i) => (
              <View key={i} style={{ flex: 1, height: z(128), borderRadius: z(24), overflow: 'hidden', backgroundColor: c.dSurface }}>
                <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
              </View>
            ))}
          </View>
          <Text type="h1" accessibilityRole="header" style={{ marginTop: z(24) }}>{t('Сүйікті орындарыңыз — 30%-ға дейін арзан')}</Text>
          <Text type="bodyL" color="ink2" style={{ marginTop: z(8) }}>{t('Кофе, тамақ, шаштараз. Бір рет төлейсіз, ай бойы қолданасыз.')}</Text>

          <View style={{ flexGrow: 1, minHeight: z(24) }} />

          <View style={{ gap: z(12) }}>
            <Animated.View entering={enter(0)}>
              {google.ready ? pill('google', t('Google арқылы кіру'), t('Google арқылы кіру'), <GoogleLogo size={z(20)} />, () => void google.login(() => afterSignIn(next)), { big: true, busy: google.busy }) : telegramOn ? tgPill : null}
            </Animated.View>
            {appleOn || (google.ready && telegramOn) ? (
              <Animated.View entering={enter(1)} style={{ flexDirection: 'row', gap: z(8) }}>
                {appleOn ? pill('apple', 'Apple', t('Apple арқылы кіру'), <AppleLogo size={z(20)} color={c.ink} />, () => toast(t('Apple арқылы кіру жақында қосылады'), 'info')) : null}
                {google.ready && telegramOn ? tgPill : null}
              </Animated.View>
            ) : null}
            <Text type="caption" color="ink3" align="center">
              {consent.map((p) => (p === '{0}' ? link('terms', t('Шарттар')) : p === '{1}' ? link('privacy', t('Құпиялылық саясатын')) : p))}
            </Text>
          </View>
        </ScrollView>
        {router.canGoBack() ? (
          <Pressable testID="auth-back" accessibilityRole="button" accessibilityLabel={t('Жабу')} onPress={() => goBack()} hitSlop={8}
            style={{ position: 'absolute', top: ins.top + z(16) - z(5), right: z(24), width: z(40), height: z(40), borderRadius: 999, backgroundColor: c.dSurface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={z(20)} color="ink" />
          </Pressable>
        ) : null}
      </View>
    </TextScale.Provider>
  );
}
