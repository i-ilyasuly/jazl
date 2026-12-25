// Duet 2 · 31 «Кіру коды» (Figma v3-s 916:7559, қате коды v3-t 916:7629; түнгісі 916:7470 қатарында).
// • Кіру/тіркелу коды — 6 таңба (Патша, 2026-12-17: «тек тіркеліп не кіріп жатқанда 6 сан»; Figma-да 4 ұяшық). 6 ұяшық бір жолда, аралық 10,
//   биіктік 60, бұрыш 14, surface + 1px line; белсендісі 2px accent жиек + accent курсор 2×26; қатеде — dangerSoft + 2px dDanger, сан dDanger.
// • Бір жасырын өріс: iOS «Хабарламалардан» (oneTimeCode) / Android SMS autofill. 6-шы таңбадан кейін өзі тексереді (батырма жоқ).
// • «Хабарламадан қою» (accentSoft пилюля, 14 semibold accentInk) — алмасу буферінде 6 сан болса бір түртумен қояды.
// • Қате: 22 dDanger дөңгелек «!» + «Код қате. Тағы N рет енгізуге болады» 14 semibold dDanger, астында «Жаңа код жіберу» (surface пилюля).
// • Таймер серверден (resendIn/retryIn), арна да серверден (channel). Төменде «Код келмей ме?» → «Telegram арқылы кіру»;
//   телефонды аккаунтқа байлау кезінде (link=1) не Telegram өшік болса — «Кодты басқа жолмен алу» парағы (арна бірнешеу болса).
// • devCode тек әзірлеу режимінде (__DEV__) толтырылады.
import * as Clipboard from 'expo-clipboard';
import { useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable as RNPressable, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { goBack } from '@/lib/nav';

import { ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { linkPhone, otpError, startOtp, useAppConfig, verifyOtp, type OtpChannel } from '@/auth/api';
import { TelegramLogo } from '@/auth/brand';
import { afterSignIn } from '@/auth/flow';
import { MergeSheet, type MergeInfo } from '@/auth/MergeSheet';
import { formatNational, isComplete, toE164 } from '@/auth/phone';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { prefs } from '@/lib/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Sheet } from '@/ui/Sheet';
import { Text, TextScale } from '@/ui/Text';

const LEN = 6;
const SENT_TO: Record<OtpChannel | 'auto', string> = {
  telegram: '{0} нөмірінің Telegram-ына 6 таңбалы код жібердік',
  whatsapp: '{0} нөмірінің WhatsApp-ына 6 таңбалы код жібердік',
  sms: '{0} нөміріне 6 таңбалы код жібердік',
  auto: '{0} нөміріне 6 таңбалы код жібердік',
};

/** Figma: «+7 701 ••• 45 12» — ортаңғы үш сан жасырылады */
export const maskPhone = (digits: string) => {
  const [a, , c2, d] = formatNational(digits).split(' ');
  return `+7 ${a} ••• ${c2 ?? ''} ${d ?? ''}`.trim();
};
const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;

function Cell({ ch, active, error }: { ch: string; active: boolean; error: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const blink = useSharedValue(1);
  useEffect(() => {
    if (active && !reduce) blink.set(withRepeat(withSequence(withTiming(0, { duration: 500 }), withTiming(1, { duration: 500 })), -1));
    else blink.set(1);
  }, [active, reduce, blink]);
  const caret = useAnimatedStyle(() => ({ opacity: blink.get() }));
  const border = error ? c.dDanger : active ? c.accent : c.line;
  return (
    <View style={{ flex: 1, height: sc(60, k), borderRadius: sc(14, k), alignItems: 'center', justifyContent: 'center', backgroundColor: error ? c.dangerSoft : c.dSurface, borderColor: border, borderWidth: error || active ? 2 : 1 }}>
      {ch ? <Text exact size={26} weight="semibold" tracking={0} color={error ? 'dDanger' : 'ink'}>{ch}</Text>
        : active ? <Animated.View style={[{ width: 2, height: sc(26, k), borderRadius: 1, backgroundColor: c.accent }, caret]} /> : null}
    </View>
  );
}

const CH_META: Record<OtpChannel, { title: string; hint: string }> = {
  telegram: { title: 'Telegram', hint: '«Verification Codes» чатына' },
  whatsapp: { title: 'WhatsApp', hint: 'Medeo хабарламасы' },
  sms: { title: 'SMS', hint: '{0} нөміріне' },
};

function ChannelIcon({ ch }: { ch: OtpChannel }) {
  const { c, scheme } = useTheme();
  const L = palette.light;
  if (ch === 'telegram') return <View style={s.chIcon}><TelegramLogo size={40} /></View>;
  const bg = ch === 'whatsapp' ? L.greenInk : scheme === 'dark' ? c.radio : c.chev;
  return (
    <View style={[s.chIcon, { backgroundColor: bg, borderRadius: 16 }]}>
      <Svg width={24} height={24} viewBox="0 0 24 24">
        {ch === 'whatsapp' ? (
          <Path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.5-1.2A8.8 8.8 0 1 0 12 3.2Z" fill="none" stroke={L.onAccent} strokeWidth={1.8} strokeLinejoin="round" />
        ) : (
          <Path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9.5A1.5 1.5 0 0 1 19 17H10l-4.2 3.2V17H5a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 5 4.5Z" fill={L.onAccent} />
        )}
      </Svg>
    </View>
  );
}

// Нөмірсіз ашылса (мыс. құрылғы соңғы бетті қалпына келтіргенде) — код бетінде тұрып қалмай, телефон бетіне ауысамыз
export default function Code() {
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  if (!isComplete(String(phone ?? ''))) return <Redirect href="/phone" />;
  return <CodeScreen />;
}

function CodeScreen() {
  const { t, tt, lang } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const toast = useToast();
  const reduce = useReducedMotion();
  const { signIn, updateMe } = useAuth();
  const qc = useQueryClient();
  const cfg = useAppConfig();
  const p = useLocalSearchParams<{ phone: string; channel?: string; resendIn?: string; dev?: string; next?: string; link?: string }>();
  const linking = p.link === '1';
  const digits = String(p.phone ?? '');
  const phone = toE164(digits);
  const shown = maskPhone(digits);

  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [code, setCode] = useState('');
  const [channel, setChannel] = useState<OtpChannel | 'auto'>((['telegram', 'whatsapp', 'sms'].includes(String(p.channel)) ? p.channel : 'auto') as OtpChannel | 'auto');
  const [left, setLeft] = useState(Number(p.resendIn ?? 60) || 60);
  const [err, setErr] = useState<{ key: string; vals?: unknown[] } | null>(null);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [merge, setMerge] = useState<MergeInfo | null>(null);
  const [clip, setClip] = useState(false);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  // Таймер
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Хабарламадан қою»: буферде мәтін бар ма — тек бар/жоғын сұраймыз (iOS «Қоюға рұқсат» терезесі шықпайды), оқу — басқанда ғана
  useEffect(() => {
    let alive = true;
    const look = () => { Clipboard.hasStringAsync().then((v) => { if (alive) setClip(v); }).catch(() => undefined); };
    look();
    const id = setInterval(look, 2000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // Әзірлеу режимі: сервердің devCode-ы (тек SMS_PROVIDER=test) — iOS автотолтыруына ұқсас
  useEffect(() => {
    if (__DEV__ && p.dev && /^\d{6}$/.test(p.dev)) { const id = setTimeout(() => onChange(p.dev!), 700); return () => clearTimeout(id); }
  }, [p.dev]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = useCallback((e: unknown) => {
    const m = otpError(e);
    setErr(m); setBad(true); haptic.error();
    if (!reduce) shake.set(withSequence(withTiming(-8, { duration: 50 }), withTiming(8, { duration: 60 }), withTiming(-5, { duration: 50 }), withTiming(0, { duration: 50 })));
  }, [reduce, shake]);

  const verify = async (v: string) => {
    setBusy(true);
    try {
      if (linking) {
        // Байлау: аккаунт сол қалады, тек кіру жолы қосылады
        await linkPhone(phone, v);
        haptic.success();
        await updateMe({}).catch(() => undefined);
        void qc.invalidateQueries({ queryKey: ['identities'] });
        toast(t('Телефон байланды'));
        afterSignIn();
        return;
      }
      const hadAccount = (await prefs.get('hadAccount')) === '1';
      const r = await verifyOtp(phone, v);
      haptic.success();
      await signIn(r.session, r.user);
      afterSignIn(p.next);
      if (r.isNew && hadAccount) toast(t('Бұл жаңа аккаунт. Бұрынғы пакеттеріңіз алдыңғы кіру тәсіліндегі аккаунтта тұр'), 'info');
    } catch (e) {
      if (linking && e instanceof ApiError && e.code === 'identity_in_use') {
        setMerge({ mergeable: Boolean(e.data?.mergeable), ticket: typeof e.data?.ticket === 'string' ? e.data.ticket : null });
        haptic.error();
        return;
      }
      fail(e);
      if (e instanceof ApiError && (e.code === 'too_many_attempts' || e.code === 'code_expired')) setCode('');
    } finally { setBusy(false); }
  };

  function onChange(raw: string) {
    const v = raw.replace(/\D/g, '').slice(0, LEN);
    setCode(v);
    if (bad) { setBad(false); setErr(null); }
    if (v.length === LEN && !busy) void verify(v);
  }

  const paste = async () => {
    const txt = await Clipboard.getStringAsync().catch(() => '');
    const m = /(?<!\d)\d{6}(?!\d)/.exec(txt);
    if (!m) { toast(t('Көшірілген код табылмады'), 'error'); return; }
    haptic.selection();
    onChange(m[0]);
  };

  const resend = async (ch: OtpChannel | 'auto' = channel) => {
    setSheet(false);
    try {
      const r = await startOtp(phone, lang, ch === 'auto' ? 'auto' : ch, linking);
      setChannel(r.channel); setLeft(r.resendIn); setCode(''); setBad(false); setErr(null);
      toast(t('Код қайта жіберілді'));
      if (__DEV__ && r.devCode) setTimeout(() => onChange(r.devCode!), 700);
      input.current?.focus();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'too_soon') setLeft(Number(e.data.retryIn ?? 60));
      fail(e);
    }
  };

  const channels = cfg.data?.auth.otpChannels ?? [];
  const canOther = channels.length > 1;
  const tgLogin = !linking && cfg.data?.auth.telegram !== false;
  const toTelegram = () => router.replace({ pathname: '/telegram', params: p.next ? { next: p.next } : {} });

  return (
    <TextScale.Provider value={k}>
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.dBg }} behavior="padding">
      <View style={{ flex: 1, paddingTop: ins.top + z(6), paddingBottom: Math.max(ins.bottom, z(12)) + z(12) }}>
        <Pressable testID="auth-back" accessibilityRole="button" accessibilityLabel={t('Артқа')} onPress={goBack} hitSlop={6}
          style={{ marginLeft: z(16), width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.dSurface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="back" size={z(22)} color="ink" />
        </Pressable>

        <View style={{ marginTop: z(24), paddingHorizontal: z(20), gap: z(22) }}>
          <View style={{ gap: z(8), alignItems: 'flex-start' }}>
            <Text exact size={28} weight="bold" tracking={0} accessibilityRole="header">{t('Кодты енгізіңіз')}</Text>
            <Text exact size={15} lineHeight={22} tracking={0} color="ink2">{tt(SENT_TO[channel], [shown])}</Text>
            <Pressable testID="code-change-phone" accessibilityRole="button" onPress={goBack} hitSlop={8}>
              <Text exact size={15} weight="semibold" tracking={0} color="accent">{`${t('Нөмірді өзгерту')} ›`}</Text>
            </Pressable>
          </View>

          <RNPressable onPress={() => input.current?.focus()} accessible={false}>
            <Animated.View style={[{ flexDirection: 'row', gap: z(10) }, shakeStyle]}>
              {Array.from({ length: LEN }).map((_, i) => <Cell key={i} ch={code[i] ?? ''} active={!bad && i === Math.min(code.length, LEN - 1) && code.length < LEN} error={bad} />)}
            </Animated.View>
          </RNPressable>
          <TextInput
            ref={input}
            testID="code-input"
            value={code}
            onChangeText={onChange}
            autoFocus
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
            maxLength={LEN}
            caretHidden
            editable={!busy}
            accessibilityLabel={t('Растау коды, 6 цифр')}
            style={s.hidden}
          />

          {err ? (
            <Animated.View entering={FadeIn.duration(150)} style={{ flexDirection: 'row', alignItems: 'center', gap: z(8) }} testID="code-error">
              <View style={{ width: z(22), height: z(22), borderRadius: 999, backgroundColor: c.dDanger, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="alert" size={z(14)} color="dOnAccent" />
              </View>
              <Text exact size={14} weight="semibold" tracking={0} color="dDanger" style={{ flexShrink: 1 }} accessibilityLiveRegion="polite">{err.vals ? tt(err.key, err.vals) : t(err.key)}</Text>
            </Animated.View>
          ) : clip && code.length < LEN ? (
            <Pressable testID="code-paste" accessibilityRole="button" onPress={() => void paste()} scaleTo={0.97}
              style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: z(10), paddingLeft: z(14), paddingRight: z(16), paddingVertical: z(12), borderRadius: 999, backgroundColor: c.accentSoft }}>
              <Icon name="gChat" size={z(18)} color="accentInk" />
              <Text exact size={14} weight="semibold" tracking={0} color="accentInk">{t('Хабарламадан қою')}</Text>
            </Pressable>
          ) : null}

          {err || left <= 0 ? (
            <Pressable testID="code-resend" accessibilityRole="button" disabled={left > 0} onPress={() => void resend()} scaleTo={0.97}
              style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: z(8), paddingLeft: z(14), paddingRight: z(16), paddingVertical: z(10), borderRadius: 999, backgroundColor: c.dSurface, opacity: left > 0 ? 0.4 : 1 }}>
              <Icon name="gRenew" size={z(16)} color="accent" />
              <Text exact size={14} weight="semibold" tracking={0} color="accent" tabular>{left > 0 ? `${t('Жаңа код жіберу')} · ${mmss(left)}` : t('Жаңа код жіберу')}</Text>
            </Pressable>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(8) }} testID="code-timer">
              <Icon name="gClock" size={z(16)} color="ink3" />
              <Text exact size={14} weight="medium" tracking={0} color="ink3" tabular>{`${t('Кодты қайта жіберу')} · ${mmss(left)}`}</Text>
            </View>
          )}
        </View>

        <View style={{ flex: 1 }} />
        {tgLogin || canOther ? (
          <View style={{ alignItems: 'center', gap: z(6), paddingHorizontal: z(20) }}>
            <Text exact size={13} tracking={0} color="ink3">{t('Код келмей ме?')}</Text>
            <Pressable testID={tgLogin ? 'code-telegram' : 'code-other'} accessibilityRole="button" hitSlop={8} onPress={tgLogin ? toTelegram : () => setSheet(true)}>
              <Text exact size={15} weight="semibold" tracking={0} color="accent">{tgLogin ? t('Telegram арқылы кіру') : t('Кодты басқа жолмен алу')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <Sheet open={sheet} onClose={() => setSheet(false)}>
        <View style={{ gap: 4, paddingVertical: 6 }}>
          <Text size={20} weight="bold">{t('Кодты басқа жолмен алу')}</Text>
          <Text size={15} color="ink2">{left > 0 ? tt('Жаңа кодты {0} секундтан кейін сұрауға болады', [left]) : t('Код келмей ме? Басқа арнаны таңдаңыз')}</Text>
        </View>
        {channels.map((ch) => (
          <Pressable key={ch} disabled={left > 0} onPress={() => resend(ch)} accessibilityLabel={CH_META[ch].title} style={[s.chRow, { backgroundColor: c.dSurface }]}>
            <ChannelIcon ch={ch} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={17} weight="semibold">{CH_META[ch].title}</Text>
              <Text size={13} color="ink2">{tt(CH_META[ch].hint, [shown])}</Text>
            </View>
            {ch === channel ? <Text size={13} weight="medium" color="ink2">{t('қазір')}</Text> : null}
          </Pressable>
        ))}
        <Button title={t('Болдырмау')} variant="secondary" onPress={() => setSheet(false)} />
      </Sheet>
      <MergeSheet info={merge} onClose={() => setMerge(null)} onMerged={() => afterSignIn()} />
    </KeyboardAvoidingView>
    </TextScale.Provider>
  );
}

const s = StyleSheet.create({
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1, left: -100 },
  chRow: { minHeight: 64, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  chIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
