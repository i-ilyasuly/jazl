// E4 — Telegram растауын күту (Figma 10): сақина 120 (#2AABEE, 6px) + Telegram белгісі 64, «Telegram-да растаңыз»,
// «Telegram-ды қайта ашу» (#0088CC, 19 Bold) және «Басқа тәсілмен кіру».
// Жол: қосымша ішіндегі браузер (openAuthSessionAsync) → мини апп доменіндегі tg-app-login.html (бот доменіне тіркелген Login Widget,
// redirect режимі) → Telegram-да растау → medeo://auth/telegram?id=…&hash=… → POST /v1/auth/telegram (сервер HMAC-пен тексереді).
// Expo Go-да қайту сілтемесі exp://<IP>/--/auth/telegram (бет тек жергілікті IP-ге рұқсат береді).
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { goBack } from '@/lib/nav';

import { useAuth } from '@/auth/AuthProvider';
import { otpError, telegramSignIn } from '@/auth/api';
import { parseTgReturn, TG_LOGIN_PAGE } from '@/auth/telegram';
import { TelegramBig } from '@/auth/brand';
import { afterSignIn } from '@/auth/flow';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { BackButton } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

function Ring() {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const rot = useSharedValue(0);
  useEffect(() => { if (!reduce) rot.set(withRepeat(withTiming(360, { duration: 1400, easing: Easing.linear }), -1)); }, [reduce, rot]);
  const a = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.get()}deg` }] }));
  const r = 57, len = 2 * Math.PI * r;
  return (
    <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden>
      <Svg width={120} height={120} style={StyleSheet.absoluteFill}><Circle cx={60} cy={60} r={r} stroke={c.telegramBrand} strokeOpacity={0.2} strokeWidth={6} fill="none" /></Svg>
      <Animated.View style={[StyleSheet.absoluteFill, a]}>
        <Svg width={120} height={120}><Circle cx={60} cy={60} r={r} stroke={c.telegramBrand} strokeWidth={6} fill="none" strokeDasharray={`${len * 0.3} ${len}`} strokeLinecap="round" /></Svg>
      </Animated.View>
      <TelegramBig />
    </View>
  );
}

export default function TelegramLogin() {
  const { t, tt } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const { signIn } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opened = useRef(false);

  const open = useCallback(async () => {
    setErr(null);
    const back = Linking.createURL('auth/telegram');
    const url = `${TG_LOGIN_PAGE}?r=${encodeURIComponent(back)}`;
    const res = await WebBrowser.openAuthSessionAsync(url, back, { preferEphemeralSession: false }).catch(() => null);
    if (!res || res.type !== 'success') return; // жабылды — экранда қалады, қайта ашуға болады
    const data = parseTgReturn(res.url);
    if (!data) { setErr(t('Растау өтпеді. Қайта көріңіз')); haptic.error(); return; }
    setBusy(true);
    try {
      const r = await telegramSignIn(data);
      haptic.success();
      await signIn(r.session, r.user);
      afterSignIn(next);
    } catch (e) {
      const m = otpError(e); setErr(m.vals ? tt(m.key, m.vals) : t(m.key)); haptic.error();
    } finally { setBusy(false); }
  }, [next, signIn, t, tt]);

  useEffect(() => { if (!opened.current) { opened.current = true; void open(); } }, [open]);

  return (
    <View style={[s.page, { backgroundColor: c.bg, paddingTop: ins.top + 8, paddingBottom: Math.max(ins.bottom, 12) + 4 }]}>
      <View style={{ paddingHorizontal: 18 }}><BackButton size={44} /></View>
      <View style={s.center}>
        <Ring />
        <Text size={26} weight="bold" align="center" style={{ marginTop: 40 }} accessibilityRole="header">{t('Telegram-да растаңыз')}</Text>
        <Text size={15} color="ink2" align="center" style={{ marginTop: 12, paddingHorizontal: 36 }}>{t('Telegram ашылды. «Растау» батырмасын басып, осы қосымшаға қайта оралыңыз')}</Text>
        {err ? <Text size={15} weight="medium" color="dangerText" align="center" style={{ marginTop: 12 }} accessibilityLiveRegion="polite">{err}</Text> : null}
      </View>
      <View style={s.pad}>
        <Pressable onPress={open} disabled={busy} testID="tg-reopen" accessibilityLabel={t('Telegram-ды қайта ашу')} style={[s.tg, { backgroundColor: c.telegram }]}>
          <Text size={19} weight="bold" style={{ color: palette.light.onAccent }}>{t('Telegram-ды қайта ашу')}</Text>
        </Pressable>
        <Button title={t('Басқа тәсілмен кіру')} variant="secondary" onPress={goBack} style={{ height: 53, borderRadius: 18, backgroundColor: c.surface }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 60 },
  pad: { paddingHorizontal: 24, gap: 8 },
  tg: { height: 55, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
