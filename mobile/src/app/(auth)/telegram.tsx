// E4 — Telegram растауын күту (Figma 10): сақина 120 (#2AABEE, 6px) + Telegram белгісі 64, «Telegram-да растаңыз»,
// «Telegram-ды қайта ашу» (#0088CC, 19 Bold) және «Басқа тәсілмен кіру».
// Жол: қосымша ішіндегі браузер (openAuthSessionAsync) → мини апп доменіндегі tg-app-login.html (бот доменіне тіркелген Login Widget,
// redirect режимі) → Telegram-да растау → medeo://auth/telegram?id=…&hash=… → POST /v1/auth/telegram (сервер HMAC-пен тексереді).
// Expo Go-да қайту сілтемесі exp://<IP>/--/auth/telegram (бет тек жергілікті IP-ге рұқсат береді).
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { goBack } from '@/lib/nav';

import { ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { otpError, telegramLinkPoll, telegramLinkStart, telegramSignIn } from '@/auth/api';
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

  const tok = useRef<{ token: string; until: number } | null>(null);
  const done = useRef(false);
  const finish = useCallback(async (r: { session: Parameters<typeof signIn>[0]; user: Parameters<typeof signIn>[1] }) => {
    if (done.current) return;
    done.current = true;
    haptic.success();
    await signIn(r.session, r.user);
    afterSignIn(next);
  }, [next, signIn]);

  // Негізгі жол (2026-11-30): бот арқылы — Telegram қосымшасында @Mmedeo_bot ашылады, «Иә, кіремін» → қосымша өзі кіреді (poll).
  // Сервер ескі болса (404) — бұрынғы Login Widget беті (браузерде).
  const open = useCallback(async () => {
    setErr(null);
    try {
      if (!tok.current || tok.current.until < Date.now() + 30_000) {
        const st = await telegramLinkStart();
        tok.current = { token: st.token, until: Date.now() + st.expiresIn * 1000 };
        linkUrl.current = { app: st.app, web: st.url };
      }
      const u = linkUrl.current!;
      await Linking.openURL(u.app).catch(() => Linking.openURL(u.web));
      return;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) { const m = otpError(e); setErr(m.vals ? tt(m.key, m.vals) : t(m.key)); haptic.error(); return; }
    }
    const back = Linking.createURL('auth/telegram');
    const url = `${TG_LOGIN_PAGE}?r=${encodeURIComponent(back)}`;
    const res = await WebBrowser.openAuthSessionAsync(url, back, { preferEphemeralSession: false }).catch(() => null);
    if (!res || res.type !== 'success') return; // жабылды — экранда қалады, қайта ашуға болады
    const data = parseTgReturn(res.url);
    if (!data) { setErr(t('Растау өтпеді. Қайта көріңіз')); haptic.error(); return; }
    setBusy(true);
    try { await finish(await telegramSignIn(data)); } catch (e) {
      const m = otpError(e); setErr(m.vals ? tt(m.key, m.vals) : t(m.key)); haptic.error();
    } finally { setBusy(false); }
  }, [finish, t, tt]);
  const linkUrl = useRef<{ app: string; web: string } | null>(null);

  // Растауды күту: 1,5 с сайын және қосымшаға оралған сәтте
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const k = tok.current;
      if (!k || done.current) return;
      try {
        const r = await telegramLinkPoll(k.token);
        if (alive && 'session' in r) await finish(r);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'expired') { tok.current = null; if (alive) setErr(t('Растау уақыты өтті. «Telegram-ды қайта ашу» басыңыз')); }
      }
    };
    const id = setInterval(() => void check(), 1500);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void check(); });
    return () => { alive = false; clearInterval(id); sub.remove(); };
  }, [finish, t]);

  useEffect(() => { if (!opened.current) { opened.current = true; void open(); } }, [open]);

  return (
    <View style={[s.page, { backgroundColor: c.bg, paddingTop: ins.top + 8, paddingBottom: Math.max(ins.bottom, 12) + 4 }]}>
      <View style={{ paddingHorizontal: 18 }}><BackButton size={44} /></View>
      <View style={s.center}>
        <Ring />
        <Text size={26} weight="bold" align="center" style={{ marginTop: 40 }} accessibilityRole="header">{t('Telegram-да растаңыз')}</Text>
        <Text size={15} color="ink2" align="center" style={{ marginTop: 12, paddingHorizontal: 36 }}>{t('Telegram-да Medeo боты ашылды. «Иә, кіремін» батырмасын басыңыз — қосымша өзі кіреді')}</Text>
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
