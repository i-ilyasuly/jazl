// PIN-кодты ұмытқанда қалпына келтіру парағы (Патша, 2026-12-25):
// Клиент байланған телефон (SMS/OTP), Telegram бот немесе Google арқылы өз аккаунтын растап, PIN-ді тастайды.
// Қолжетімді тәсілдер болмаса — қолдау қызметіне жазу батырмасы (Басқаруда да админ тастау батырмасы бар).
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, TextInput, View } from 'react-native';

import { api, ApiError } from '@/api';
import { otpError, telegramLinkStart } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { googleError, useGoogle } from '@/auth/google';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { SUPPORT_BOT } from '@/lib/links';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { clearPinToken } from './api';
import { dropBio } from './bio';

type ResetOptions = {
  hasPin: boolean;
  methods: { phone: string | null; phoneEnabled: boolean; telegram: boolean; google: boolean; apple: boolean };
};

type OptionRowProps = {
  testID: string;
  icon: 'phone' | 'gChat' | 'gShield' | 'info';
  title: string;
  sub: string;
  onPress: () => void;
  disabled?: boolean;
  z: (n: number) => number;
};

function OptionRow({ testID, icon, title, sub, onPress, disabled = false, z }: OptionRowProps) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={onPress} scaleTo={0.99}
      style={[st.row, { backgroundColor: c.dSurface, borderColor: c.cellLine, borderRadius: z(16), padding: z(14), gap: z(12), opacity: disabled ? 0.55 : 1 }]}>
      <View style={[st.iconBox, { width: z(36), height: z(36), borderRadius: z(10), backgroundColor: c.accentSoft }]}>
        <Icon name={icon} size={z(18)} color="accentInk" />
      </View>
      <View style={{ flex: 1, gap: z(2) }}>
        <Text type="bodyStrong">{title}</Text>
        <Text type="caption" color="ink2">{sub}</Text>
      </View>
      <Icon name="chev" size={z(18)} color="ink3" />
    </Pressable>
  );
}

export function PinResetSheet({ open, onClose, onReset }: { open: boolean; onClose: () => void; onReset: () => void }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const toast = useToast();
  const { updateMe } = useAuth();
  const google = useGoogle();

  const [opts, setOpts] = useState<ResetOptions | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'pick' | 'phone' | 'telegram'>('pick');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [phoneMask, setPhoneMask] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tgLinks, setTgLinks] = useState<{ app: string; url: string } | null>(null);
  const [tgTok, setTgTok] = useState<{ token: string; expiresIn: number } | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  const doneRef = useRef(false);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) {
      setMode('pick');
      setCode('');
      setDevCode(null);
      setErr(null);
      setTgLinks(null);
      setTgTok(null);
    } else {
      setLoading(true);
      setErr(null);
    }
  }

  useEffect(() => {
    if (!open) { doneRef.current = false; return; }
    doneRef.current = false;
    let alive = true;
    api.get<ResetOptions>('/v1/me/pin/reset-options')
      .then((r) => { if (alive) setOpts(r); })
      .catch(() => { if (alive) setErr(t('Тәсілдерді жүктеу мүмкін болмады. Қайталап көріңіз')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, t]);

  const finish = async () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setTgTok(null);
    await dropBio();
    clearPinToken();
    await updateMe({});
    haptic.success();
    toast(t('PIN-код тасталды. Қаласаңыз, Қауіпсіздік бөлімінде жаңасын қоя аласыз'));
    onReset();
  };

  const errText = (e: unknown): string => {
    if (e instanceof ApiError && e.code === 'wrong_account') return t('Бұл басқа Medeo аккаунтына тиесілі. Осы аккаунтыңызбен растаңыз');
    if (e instanceof ApiError && e.code === 'no_phone') return t('Аккаунтыңызға телефон нөмірі байланбаған');
    if (e instanceof ApiError && e.code === 'expired') return t('Сілтеме мерзімі өтті. Қайталап көріңіз');
    const m = otpError(e);
    return m.vals ? tt(m.key, m.vals) : t(m.key);
  };

  useEffect(() => {
    if (!open || mode !== 'telegram' || !tgTok) return;
    let alive = true;
    const until = Date.now() + tgTok.expiresIn * 1000;
    const check = () => {
      if (doneRef.current) return;
      if (Date.now() > until + 60_000) {
        setTgTok(null);
        if (alive) { setErr(t('Сілтеме мерзімі өтті. Қайталап көріңіз')); setMode('pick'); }
        return;
      }
      api.post<{ ok: boolean }>('/v1/me/pin/reset/telegram/poll', { token: tgTok.token })
        .then((res) => { if (alive && res.ok) void finish(); })
        .catch((e: unknown) => {
          if (!alive || doneRef.current) return;
          if (e instanceof ApiError && (e.status === 202 || e.code === 'pending')) return;
          setTgTok(null);
          setErr(errText(e));
          setMode('pick');
        });
    };
    const id = setInterval(check, 2000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => { alive = false; clearInterval(id); sub.remove(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, tgTok]);

  const startPhone = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ phone: string; devCode?: string }>('/v1/me/pin/reset/phone/start', { lang });
      setPhoneMask(r.phone);
      setDevCode(__DEV__ ? r.devCode ?? null : null);
      setMode('phone');
    } catch (e) { setErr(errText(e)); haptic.error(); }
    finally { setBusy(false); }
  };

  const submitPhone = async () => {
    const clean = code.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) return;
    setBusy(true); setErr(null);
    try {
      await api.post('/v1/me/pin/reset', { method: 'phone', code: clean });
      await finish();
    } catch (e) { setErr(errText(e)); haptic.error(); }
    finally { setBusy(false); }
  };

  const startTelegram = async () => {
    setBusy(true); setErr(null); setTgTok(null);
    try {
      const r = await telegramLinkStart();
      doneRef.current = false;
      setTgTok({ token: r.token, expiresIn: r.expiresIn });
      setTgLinks({ app: r.app, url: r.url });
      setMode('telegram');
      await Linking.openURL(r.app).catch(() => Linking.openURL(r.url)).catch(() => undefined);
    } catch (e) { setErr(errText(e)); haptic.error(); }
    finally { setBusy(false); }
  };

  const runGoogle = async () => {
    setErr(null);
    try {
      const g = await google.verify();
      if (!g) return;
      setBusy(true);
      await api.post('/v1/me/pin/reset', { method: 'google', idToken: g.idToken, nonce: g.nonce });
      await finish();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'wrong_account') setErr(errText(e));
      else { const m = googleError(e, false); setErr(m.vals ? tt(m.key, m.vals) : t(m.key)); }
      haptic.error();
    } finally { setBusy(false); }
  };

  const m = opts?.methods;
  const canPhone = Boolean(m?.phone && m.phoneEnabled);
  const canTg = Boolean(m?.telegram);
  const canGoogle = Boolean(m?.google && google.ready);

  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }}>
      <View style={{ gap: z(14) }} testID="pin-reset-sheet">
        <Text type="h2" accessibilityRole="header">{t('PIN-кодты қалпына келтіру')}</Text>
        <Text type="body" color="ink2">{t('Өз аккаунтыңыз екенін растаңыз — ескі PIN-код өшіріледі.')}</Text>

        {loading ? (
          <View style={{ gap: z(10) }}>
            <Skeleton height={z(60)} radius={z(16)} />
            <Skeleton height={z(60)} radius={z(16)} />
          </View>
        ) : mode === 'phone' ? (
          <View style={{ gap: z(12) }} testID="pin-reset-phone">
            <Text type="body" color="ink2">{tt('{0} нөміріне жіберілген 6 таңбалы кодты енгізіңіз.', [phoneMask ?? m?.phone ?? ''])}</Text>
            {__DEV__ && devCode ? (
              <Text type="caption" color="ink3" testID="pin-reset-devcode">{tt('Сынақ коды: {0}', [devCode])}</Text>
            ) : null}
            <TextInput testID="pin-reset-code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric" maxLength={6} autoFocus placeholder="000000" placeholderTextColor={c.ink3}
              style={{ height: z(52), borderRadius: z(14), borderWidth: 1, borderColor: c.cellLine, backgroundColor: c.dSurface, color: c.ink, paddingHorizontal: z(16), fontSize: z(22), fontFamily: fonts.bold, letterSpacing: 6, textAlign: 'center' }} />
            <Button testID="pin-reset-submit" title={t('Растау және тастау')} loading={busy} disabled={busy || code.replace(/\D/g, '').length !== 6} onPress={() => void submitPhone()} />
            <Pressable accessibilityRole="button" onPress={() => { setMode('pick'); setCode(''); setErr(null); }} style={{ alignSelf: 'center', padding: z(4) }}>
              <Text type="caption" color="ink2">{t('Басқа тәсілді таңдау')}</Text>
            </Pressable>
          </View>
        ) : mode === 'telegram' ? (
          <View style={{ gap: z(12) }} testID="pin-reset-tg">
            <Text type="body" color="ink2">{t('Telegram ботында растау батырмасын басыңыз. Расталған соң PIN-код өзі тасталады.')}</Text>
            {tgLinks ? <Button testID="pin-reset-tg-open" title={t('Telegram-ды ашу')} onPress={() => void Linking.openURL(tgLinks.app).catch(() => Linking.openURL(tgLinks.url)).catch(() => undefined)} /> : null}
            <Pressable accessibilityRole="button" onPress={() => { setTgTok(null); setMode('pick'); setErr(null); }} style={{ alignSelf: 'center', padding: z(4) }}>
              <Text type="caption" color="ink2">{t('Басқа тәсілді таңдау')}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: z(10) }}>
            {canPhone ? <OptionRow testID="pin-reset-opt-phone" icon="phone" title={t('Телефон арқылы')} sub={tt('{0} нөміріне код жібереміз', [m!.phone!])} disabled={busy} z={z} onPress={() => void startPhone()} /> : null}
            {canTg ? <OptionRow testID="pin-reset-opt-tg" icon="gChat" title={t('Telegram арқылы')} sub={t('Ботта аккаунтыңызды растау')} disabled={busy} z={z} onPress={() => void startTelegram()} /> : null}
            {canGoogle ? <OptionRow testID="pin-reset-opt-google" icon="gShield" title={t('Google арқылы')} sub={t('Байланған Google аккаунтын растау')} disabled={busy || google.busy} z={z} onPress={() => void runGoogle()} /> : null}
            <OptionRow testID="pin-reset-opt-support" icon="info" title={t('Қолдау қызметіне жазу')} sub={t('Өзге тәсіл қолжетімсіз болса, көмектесеміз')} disabled={busy} z={z} onPress={() => void Linking.openURL(SUPPORT_BOT)} />
          </View>
        )}

        {err ? <Text type="caption" color="dDanger" align="center" accessibilityLiveRegion="polite">{err}</Text> : null}
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  iconBox: { alignItems: 'center', justifyContent: 'center' },
});
