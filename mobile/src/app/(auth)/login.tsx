// Кіру — Duet (27-блок, 01 «Кіру беті», таңдалғаны v1-b «Telegram бірінші», Figma 831:4000 жарық / 831:4040 түнгі).
// Жоғарыдан: белгі (нүкте + «medeo», 30) → 28 → өнім коллажы (3 тақтайша 108×128, бұрышы 24, аралық 10) → 24 → тақырып (Duet/H1)
// → 8 → түсініктеме (Duet/Body L, ink2) → бос орын (Figma-да 134; экран биіктігіне қарай созылады) → батырмалар (аралық 12):
// Telegram (52, accent) · Google + Apple қатар (52, surface) · «Телефон нөмірімен кіру» (Екінші батырма) · Telegram түсініктемесі ·
// келісім жолы (Caption: ink3, сілтемелер accentInk). Шегіністер: жоғары 16 (күй жолағынан кейін), жан-жағы 24, төмен 34.
// Google — телефонда модуль бар әрі сервер қосса (src/auth/google.ts), Apple — тек /v1/app/config рұқсат етсе (әзірге өшірулі); екеуі де жоқ болса, қатар мүлде көрінбейді,
// Telegram сөнсе — оның түсініктемесі де жасырылады; «Телефон нөмірімен кіру» — бұрынғы телефон өрісі (login-phone-field) сияқты /phone-ға.
// Figma-да жабу батырмасы жоқ, бірақ кіру беті профильден не «кіру керек» әрекетінен ашылады — оң жақ жоғарғы бұрышта 40 дөңгелек «×»
// белгі қатарының ортасына тураланған, орналасуды ығыстырмайды (absolute).
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppConfig } from '@/auth/api';
import { AppleLogo, GoogleLogo, TelegramLogo } from '@/auth/brand';
import { afterSignIn } from '@/auth/flow';
import { useGoogle } from '@/auth/google';
import { useTelegram } from '@/auth/telegramLogin';
import { Wordmark } from '@/brand/Logo';
import { useT } from '@/i18n';
import { openLegal } from '@/lib/links';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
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
  const tg = auth?.telegram !== false;
  const google = useGoogle();
  const telegram = useTelegram();
  const toPhone = () => router.push({ pathname: '/phone', params: next ? { next } : {} });
  const enter = (i: number) => FadeInDown.delay(40 * i).duration(220);
  // Келісім жолы: сөз реті тілге қарай әртүрлі — үлгідегі {0}/{1} орнына сілтемелер қойылады
  const consent = t('Жалғастыру арқылы {0} мен {1} қабылдайсыз').split(/(\{[01]\})/);
  const link = (key: 'terms' | 'privacy', label: string) => (
    <Text key={key} type="caption" color="accentInk" accessibilityRole="link" onPress={() => openLegal(lang, key)}>{label}</Text>
  );
  const social = { flex: 1, height: z(52), borderRadius: 999, backgroundColor: c.dSurface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: z(8), paddingHorizontal: z(12) } as const;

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
            {tg ? (
              <Animated.View entering={enter(0)}>
                <Pressable testID="login-telegram" accessibilityRole="button" accessibilityLabel={t('Telegram арқылы кіру')}
                  accessibilityState={{ busy: telegram.busy }} disabled={telegram.busy} onPress={() => void telegram.login(next)}
                  style={{ height: z(52), borderRadius: 999, backgroundColor: c.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: z(10), paddingHorizontal: z(12) }}>
                  <TelegramLogo size={z(20)} />
                  <Text type="button" color="dOnAccent">{t('Telegram арқылы кіру')}</Text>
                </Pressable>
              </Animated.View>
            ) : null}
            {google.ready || auth?.apple ? (
              <Animated.View entering={enter(1)} style={{ flexDirection: 'row', gap: z(8) }}>
                {google.ready ? (
                  <Pressable testID="login-google" accessibilityRole="button" accessibilityLabel={t('Google арқылы кіру')} accessibilityState={{ busy: google.busy }} disabled={google.busy} onPress={() => void google.login(() => afterSignIn(next))} style={[social, google.busy && { opacity: 0.6 }]}>
                    <GoogleLogo size={z(20)} />
                    <Text type="bodyStrong">Google</Text>
                  </Pressable>
                ) : null}
                {auth?.apple ? (
                  <Pressable testID="login-apple" accessibilityRole="button" accessibilityLabel={t('Apple арқылы кіру')} onPress={() => toast(t('Apple арқылы кіру жақында қосылады'), 'info')} style={social}>
                    <AppleLogo size={z(20)} color={c.ink} />
                    <Text type="bodyStrong">Apple</Text>
                  </Pressable>
                ) : null}
              </Animated.View>
            ) : null}
            <Animated.View entering={enter(2)}>
              <Button title={t('Телефон нөмірімен кіру')} variant="secondary" onPress={toPhone} testID="login-phone-field" />
            </Animated.View>
            {tg ? <Text type="caption" color="ink2" align="center">{t('Telegram бір басумен кіргізеді: SMS код та, құпиясөз де керек емес.')}</Text> : null}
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
