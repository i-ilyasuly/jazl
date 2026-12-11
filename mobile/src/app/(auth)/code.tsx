// E2/E3 — Кодты енгізу (Figma 10) + E5 «Кодты басқа жолмен алу» парағы.
// • 6 ұяшық (48×60, бұрыш 14, аралық 8) бір жасырын өріске байланған: iOS «Хабарламалардан» (oneTimeCode) / Android SMS autofill жұмыс істейді.
//   Белсенді ұяшық — 2px ink жиек + жыпылықтайтын курсор; қатеде — барлығы қызыл жиек + шайқалу + діріл «error».
// • Таймер серверден (resendIn/retryIn), арна да серверден (channel) — тақырыпша соған сай: «Telegram-ға / WhatsApp-қа / SMS арқылы…».
// • E5 тізімі /v1/app/config → auth.otpChannels-тан құрылады; бір ғана арна болса сілтеме көрінбейді.
//   Бэкенд кез келген арнаға 60 с шегін қояды — таймер біткенше басқа арна да сұралмайды (парақта айтылады).
// • 6 цифр толғанда бірден тексеріледі (батырмасыз). devCode тек әзірлеу режимінде (__DEV__) толтырылады.
import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams } from 'expo-router';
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
import { displayPhone, isComplete, toE164 } from '@/auth/phone';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { BackButton } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

const LEN = 6;
const SENT_TO: Record<OtpChannel | 'auto', string> = {
  telegram: 'Telegram-ға 6 таңбалы код жібердік:',
  whatsapp: 'WhatsApp-қа 6 таңбалы код жібердік:',
  sms: 'SMS арқылы 6 таңбалы код жібердік:',
  auto: '6 таңбалы код жібердік:',
};

function Cell({ ch, active, error }: { ch: string; active: boolean; error: boolean }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const blink = useSharedValue(1);
  useEffect(() => {
    if (active && !reduce) blink.set(withRepeat(withSequence(withTiming(0, { duration: 500 }), withTiming(1, { duration: 500 })), -1));
    else blink.set(1);
  }, [active, reduce, blink]);
  const caret = useAnimatedStyle(() => ({ opacity: blink.get() }));
  const border = error ? c.red : active ? c.ink : c.line;
  return (
    <View style={[s.cell, { backgroundColor: c.surface, borderColor: border, borderWidth: error || active ? 2 : 1 }]}>
      {ch ? <Text size={30} weight="bold" color="ink">{ch}</Text> : active ? <Animated.View style={[s.caret, { backgroundColor: c.blue }, caret]} /> : null}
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
  const toast = useToast();
  const reduce = useReducedMotion();
  const { signIn, updateMe } = useAuth();
  const qc = useQueryClient();
  const cfg = useAppConfig();
  const p = useLocalSearchParams<{ phone: string; channel?: string; resendIn?: string; dev?: string; next?: string; link?: string }>();
  const linking = p.link === '1';
  const digits = String(p.phone ?? '');
  const phone = toE164(digits);
  const shown = displayPhone(digits);

  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [code, setCode] = useState('');
  const [channel, setChannel] = useState<OtpChannel | 'auto'>((['telegram', 'whatsapp', 'sms'].includes(String(p.channel)) ? p.channel : 'auto') as OtpChannel | 'auto');
  const [left, setLeft] = useState(Number(p.resendIn ?? 60) || 60);
  const [err, setErr] = useState<{ key: string; vals?: unknown[] } | null>(null);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  // Таймер
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps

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
      const r = await verifyOtp(phone, v);
      haptic.success();
      await signIn(r.session, r.user);
      afterSignIn(p.next);
    } catch (e) {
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

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <View style={[s.page, { paddingTop: ins.top + 8, paddingBottom: Math.max(ins.bottom, 12) + 4 }]}>
        <View style={{ paddingHorizontal: 18 }}><BackButton size={44} /></View>
        <View style={s.pad}>
          <Text size={28} weight="bold" accessibilityRole="header" style={{ marginTop: 18 }}>{t('Кодты енгізіңіз')}</Text>
          <Text size={15} color="ink2" style={{ marginTop: 8 }}>{t(SENT_TO[channel])}{'\n'}{shown}</Text>
          <Button title={t('Нөмірді өзгерту')} variant="plain" width="auto" onPress={goBack} style={{ alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 32 }} />
        </View>

        <RNPressable onPress={() => input.current?.focus()} accessible={false}>
          <Animated.View style={[s.cells, shakeStyle]}>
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

        <View style={s.under}>
          {err ? (
            <Animated.View entering={FadeIn.duration(150)}>
              <Text size={15} weight="medium" color="dangerText" align="center" accessibilityLiveRegion="polite">{err.vals ? tt(err.key, err.vals) : t(err.key)}</Text>
            </Animated.View>
          ) : null}
          {left > 0 ? (
            <Text size={15} weight="medium" color="ink2" align="center" tabular>{t('Кодты қайта жіберу')} · {`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</Text>
          ) : (
            <Button title={t('Кодты қайта жіберу')} variant="plain" width="auto" onPress={() => resend()} style={{ alignSelf: 'center', minHeight: 32 }} testID="code-resend" />
          )}
          {canOther ? <Button title={t('Кодты басқа жолмен алу')} variant="plain" width="auto" onPress={() => setSheet(true)} style={{ alignSelf: 'center', minHeight: 32 }} /> : null}
        </View>
      </View>

      <Sheet open={sheet} onClose={() => setSheet(false)}>
        <View style={{ gap: 4, paddingVertical: 6 }}>
          <Text size={20} weight="bold">{t('Кодты басқа жолмен алу')}</Text>
          <Text size={15} color="ink2">{left > 0 ? tt('Жаңа кодты {0} секундтан кейін сұрауға болады', [left]) : t('Код келмей ме? Басқа арнаны таңдаңыз')}</Text>
        </View>
        {channels.map((ch) => (
          <Pressable key={ch} disabled={left > 0} onPress={() => resend(ch)} accessibilityLabel={CH_META[ch].title} style={[s.chRow, { backgroundColor: c.fill }]}>
            <ChannelIcon ch={ch} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={17} weight="semibold">{CH_META[ch].title}</Text>
              <Text size={13} color="ink2">{tt(CH_META[ch].hint, [shown])}</Text>
            </View>
            {ch === channel ? <Text size={13} weight="medium" color="ink2">{t('қазір')}</Text> : null}
          </Pressable>
        ))}
        <Button title={t('Болдырмау')} variant="secondary" onPress={() => setSheet(false)} style={{ height: 52, borderRadius: 12 }} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  pad: { paddingHorizontal: 24 },
  cells: { marginTop: 24, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  cell: { width: 48, height: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  caret: { width: 2, height: 30, borderRadius: 1 },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1, left: -100 },
  under: { marginTop: 22, gap: 6, alignItems: 'center', paddingHorizontal: 24 },
  chRow: { minHeight: 64, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  chIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
