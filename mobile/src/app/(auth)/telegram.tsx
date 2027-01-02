// Telegram растауын күту (iOS fallback): ресми Log In With Telegram әлі тіркелмеген платформалар үшін.
// Жол: бот арқылы — Telegram қосымшасында @бот ашылады, «Иә, кіремін» → қосымша өзі кіреді (poll).
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/lib/nav';

import { ApiError, NetworkError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { otpError, telegramLinkPoll, telegramLinkStart } from '@/auth/api';
import { TelegramBig } from '@/auth/brand';
import { afterSignIn } from '@/auth/flow';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { prefs } from '@/lib/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { BigButton } from '@/profile/ui';
import { useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text, TextScale } from '@/ui/primitives/Text';

const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;

/** Қадам: done — success ✓, now — accent нөмір, қалғаны — accentSoft нөмір */
function Step({ n, state, title, sub }: { n: number; state: 'done' | 'now' | 'next'; title: string; sub: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const z = (v: number) => sc(v, k);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: z(12) }} testID={`tg-step-${n}`}>
      <View style={{ width: z(28), height: z(28), borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: state === 'done' ? c.success : state === 'now' ? c.accent : c.accentSoft }}>
        {state === 'done' ? <Icon name="checkBold" size={z(16)} color="dOnAccent" />
          : <Text exact size={13} weight="bold" tracking={0} color={state === 'now' ? 'dOnAccent' : 'accentInk'}>{String(n)}</Text>}
      </View>
      <View style={{ flex: 1, gap: z(2) }}>
        <Text exact size={15} weight="semibold" tracking={0}>{title}</Text>
        <Text exact size={13} lineHeight={18} tracking={0} color="ink2">{sub}</Text>
      </View>
    </View>
  );
}

export default function TelegramLogin() {
  const { t, tt } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { onboarded, signIn, finishOnboarding } = useAuth();
  const toast = useToast();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false); // бот хабарламасы жіберілді (Telegram ашылды)
  const [opening, setOpening] = useState(false);
  const [left, setLeft] = useState(0); // сілтеменің қалған уақыты, с
  const opened = useRef(false);
  const openingRef = useRef(false);
  const inFlight = useRef(false);

  const tok = useRef<{ token: string; until: number } | null>(null);
  const done = useRef(false);
  const finish = useCallback(async (r: { session: Parameters<typeof signIn>[0]; user: Parameters<typeof signIn>[1]; isNew?: boolean }) => {
    if (done.current) return;
    done.current = true;
    const hadAccount = (await prefs.get('hadAccount')) === '1';
    haptic.success();
    await signIn(r.session, r.user);
    if (onboarded) afterSignIn(next);
    else {
      await finishOnboarding();
      const validNext = next && next.startsWith('/') && !next.startsWith('//') ? (next as Href) : null;
      router.replace(validNext ?? '/');
    }
    if (r.isNew && hadAccount) toast(t('Бұл жаңа аккаунт. Бұрынғы пакеттеріңіз алдыңғы кіру тәсіліндегі аккаунтта тұр'), 'info');
  }, [next, onboarded, signIn, finishOnboarding, t, toast]);

  const open = useCallback(async () => {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    setErr(null);
    try {
      if (!tok.current || tok.current.until < Date.now() + 30_000) {
        const st = await telegramLinkStart();
        tok.current = { token: st.token, until: Date.now() + st.expiresIn * 1000 };
        linkUrl.current = { app: st.app, web: st.url };
      }
      const u = linkUrl.current!;
      setLeft(Math.max(0, Math.round((tok.current.until - Date.now()) / 1000)));
      await Linking.openURL(u.app).catch(() => Linking.openURL(u.web));
      setSent(true);
    } catch (e) {
      const m = otpError(e); setErr(m.vals ? tt(m.key, m.vals) : t(m.key)); haptic.error();
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }, [t, tt]);
  const linkUrl = useRef<{ app: string; web: string } | null>(null);

  // Растауды күту: 2 с сайын және қосымшаға оралған сәтте (inFlight — қатар сұраудан қорғаныс)
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const k = tok.current;
      if (!k || done.current || inFlight.current) return;
      inFlight.current = true;
      try {
        const r = await telegramLinkPoll(k.token);
        if (alive && 'session' in r) await finish(r);
      } catch (e) {
        if (!alive || done.current) return;
        if (e instanceof NetworkError) return;
        if (e instanceof ApiError && (e.status === 202 || e.code === 'pending')) return;
        if (e instanceof ApiError && e.code === 'expired') {
          tok.current = null; setSent(false); setLeft(0);
          setErr(t('Растау уақыты өтті. «Telegram-ды ашу» басыңыз'));
          return;
        }
        const m = otpError(e);
        setErr(m.vals ? tt(m.key, m.vals) : t(m.key));
      } finally {
        inFlight.current = false;
      }
    };
    const id = setInterval(() => void check(), 2000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void check(); });
    return () => { alive = false; clearInterval(id); sub.remove(); };
  }, [finish, t, tt]);

  useEffect(() => { if (!opened.current) { opened.current = true; void open(); } }, [open]);

  // «Растауды күтіп тұрмыз · 4:51» — сілтеменің мерзімі (сервер 5 минут береді)
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => { const u = tok.current?.until; setLeft(u ? Math.max(0, Math.round((u - Date.now()) / 1000)) : 0); }, 1000);
    return () => clearInterval(id);
  }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top + z(6), paddingBottom: Math.max(ins.bottom, z(12)) + z(12) }} testID="tg-wait">
      <Pressable testID="auth-back" accessibilityRole="button" accessibilityLabel={t('Артқа')} onPress={goBack} hitSlop={6}
        style={{ marginLeft: z(16), width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.dSurface, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="back" size={z(22)} color="ink" />
      </Pressable>
      <View style={{ marginTop: z(24), paddingHorizontal: z(20), gap: z(22) }}>
        <View style={{ alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={{ width: z(112), height: z(112), borderRadius: 999, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' }}>
            <TelegramBig size={z(84)} />
          </View>
        </View>
        <View style={{ gap: z(8) }}>
          <Text exact size={28} weight="bold" tracking={0} align="center" accessibilityRole="header">{t('Telegram-да растаңыз')}</Text>
          <Text exact size={15} lineHeight={22} tracking={0} color="ink2" align="center">{t('Medeo боты сізге хабарлама жіберді. «Иә, кіремін» батырмасын басыңыз, сосын осында өзі жалғасады.')}</Text>
        </View>
        <View style={{ backgroundColor: c.dSurface, borderRadius: z(18), padding: z(16), gap: z(14) }}>
          <Step n={1} state={sent ? 'done' : 'now'} title={t('Хабарлама жіберілді')} sub={t('Telegram-дағы Medeo ботынан')} />
          <Step n={2} state={sent ? 'now' : 'next'} title={t('«Иә, кіремін» батырмасын басыңыз')} sub={t('Хабарламаның астында тұр')} />
          <Step n={3} state="next" title={t('Осында өзі кіресіз')} sub={t('Ештеңе енгізудің қажеті жоқ')} />
        </View>
        {err ? (
          <Text exact size={14} weight="semibold" tracking={0} color="dDanger" align="center" accessibilityLiveRegion="polite" testID="tg-error">{err}</Text>
        ) : left > 0 ? (
          <View style={{ alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(8), paddingLeft: z(12), paddingRight: z(14), paddingVertical: z(8), borderRadius: 999, backgroundColor: c.fill }} testID="tg-timer">
              <Icon name="gClock" size={z(16)} color="ink2" />
              <Text exact size={13} weight="medium" tracking={0} color="ink2" tabular>{`${t('Растауды күтіп тұрмыз')} · ${mmss(left)}`}</Text>
            </View>
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ paddingHorizontal: z(20), gap: z(8) }}>
        <BigButton testID="tg-reopen" title={t('Telegram-ды ашу')} busy={opening} onPress={() => void open()} />
      </View>
    </View>
    </TextScale.Provider>
  );
}
