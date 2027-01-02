// Telegram-нан оралу беті: https://app…-login.tg.dev/tglogin?code=… (+native-intent). Кодты id_token-ге ауыстырып, кіргізеді не байлайды.
// Адам Telegram-да бас тартса — үнсіз кері қайтады; қате болса — себебі мен «Қайта көру».
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import { linkTelegramOidc, otpError, pinResetTelegramOidc, telegramOidc } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { TelegramBig } from '@/auth/brand';
import { afterSignIn } from '@/auth/flow';
import { MergeSheet, type MergeInfo } from '@/auth/MergeSheet';
import { finishTelegram, TgLoginError, useTelegram, type TgGoal } from '@/auth/telegramLogin';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { prefs } from '@/lib/prefs';
import { clearPinToken } from '@/packs/api';
import { dropBio } from '@/packs/bio';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { useToast } from '@/ui/feedback/Feedback';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text, TextScale } from '@/ui/primitives/Text';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function TelegramReturn() {
  const { t, tt } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { code, error, state } = useLocalSearchParams<{ code?: string; error?: string; state?: string }>();
  const { onboarded, signIn, finishOnboarding, updateMe } = useAuth();
  const tg = useTelegram();
  const toast = useToast();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [merge, setMerge] = useState<MergeInfo | null>(null);
  const ran = useRef<string | null>(null);
  const goal = useRef<TgGoal>({});

  useEffect(() => {
    // Терезені өзі жабу тек iOS-та бар: Android пен браузерде бұл әрекет undefined қайтарады, тікелей .catch бетті құлататын (2026-12-26)
    void Promise.resolve(WebBrowser.dismissBrowser()).catch(() => undefined);
  }, []);

  const run = useCallback(async () => {
    await Promise.resolve();
    setErr(null); // «Қайта көруден» кейінгі жаңа код: алдыңғы қате жазуы кетеді
    try {
      const r = await finishTelegram({ code, error, state }, (g) => { goal.current = g; });
      if (!r) { back(); return; }
      if (r.pinReset) {
        await pinResetTelegramOidc(r.idToken, r.nonce);
        await dropBio();
        clearPinToken();
        void updateMe({}).catch(() => undefined);
        haptic.success();
        toast(t('PIN-код тасталды. Қаласаңыз, Қауіпсіздік бөлімінде жаңасын қоя аласыз'));
        back();
        return;
      }
      if (r.link) {
        await linkTelegramOidc(r.idToken, r.nonce);
        void updateMe({}).catch(() => undefined); void qc.invalidateQueries({ queryKey: ['identities'] });
        haptic.success(); toast(t('Telegram байланды')); back();
        return;
      }
      const s = await telegramOidc(r.idToken, r.nonce);
      const hadAccount = (await prefs.get('hadAccount')) === '1';
      haptic.success();
      await signIn(s.session, s.user);
      if (onboarded) afterSignIn(r.next);
      else {
        await finishOnboarding();
        const validNext = r.next && r.next.startsWith('/') && !r.next.startsWith('//') ? (r.next as Href) : null;
        router.replace(validNext ?? '/');
      }
      if (s.isNew && hadAccount) toast(t('Бұл жаңа аккаунт. Бұрынғы пакеттеріңіз алдыңғы кіру тәсіліндегі аккаунтта тұр'), 'info');
    } catch (e) {
      if (e instanceof TgLoginError && e.code === 'state') { back(); return; } // бөтен сілтеме — pending кілт сақталды (AUD-014)
      haptic.error();
      if (e instanceof ApiError && e.code === 'identity_in_use') {
        const mergeable = Boolean(e.data?.mergeable);
        setMerge({ mergeable, ticket: typeof e.data?.ticket === 'string' ? e.data.ticket : null });
        setErr(mergeable ? t('Бұл Telegram басқа Medeo аккаунтына байланған') : t('Бұл Telegram басқа Medeo аккаунтына байланған. Аккаунттар біріктірілмейді'));
        return;
      }
      const m = e instanceof TgLoginError ? { key: e.code === 'expired' ? 'Кіру уақыты өтті. Қайта басып көріңіз' : 'Telegram арқылы кіру мүмкін болмады. Қайта көріңіз' }
        : e instanceof ApiError && e.code === 'telegram_mismatch' ? { key: 'Бұл аккаунтқа басқа Telegram байланған' }
          : e instanceof ApiError && e.code === 'wrong_account' ? { key: 'Бұл басқа Medeo аккаунтына тиесілі. Осы аккаунтыңызбен растаңыз' }
            : otpError(e);
      setErr('vals' in m && m.vals ? tt(m.key, m.vals) : t(m.key));
    }
  }, [code, error, state, onboarded, signIn, finishOnboarding, updateMe, qc, toast, t, tt]);
  // Код бір рет қана жарамды. «Қайта көруден» соң сілтеме осы бетке жаңа кодпен келеді
  const key = [code, error, state].filter(Boolean).join('|');
  useEffect(() => { if (ran.current === key) return; ran.current = key; void run(); }, [key, run]);

  return (
    <TextScale.Provider value={k}>
      <View testID="tg-return" style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top, paddingBottom: Math.max(ins.bottom, z(20)) + z(8), paddingHorizontal: z(24) }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: z(18) }} accessibilityLiveRegion="polite">
          <TelegramBig size={z(84)} />
          <Text type="h2" align="center">{err ?? t('Кіріп жатырсыз…')}</Text>
        </View>
        {err ? (
          <View style={{ gap: z(10) }}>
            <Button testID="tg-retry" title={t('Қайта көру')} loading={tg.busy} onPress={() => void (goal.current.pinReset ? tg.resetPin() : goal.current.link ? tg.link() : tg.login(goal.current.next))} />
            <Button testID="tg-back" variant="ghost" title={t('Артқа')} onPress={back} />
          </View>
        ) : null}
        <MergeSheet info={merge} onClose={() => setMerge(null)} onMerged={() => back()} />
      </View>
    </TextScale.Provider>
  );
}
