// E1 — Телефон нөмірі (Figma 10): өріс 60 биік, бұрыш 16, 2px ink жиек; «KZ» 13 Bold + «+7» 20 Semi Bold | бөлгіш | нөмір 20 Semi Bold.
// «Код алу» батырмасы алдын ала сөндірілмейді: нөмір толық болмаса — өріс астында «10 цифр керек» (Figma ережесі).
// Код серверге жіберіледі (арнасы — сервер ретімен: Telegram → WhatsApp → SMS); too_soon келсе — бұрынғы код жарамды, код бетіне өтеміз.
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import { otpError, startOtp } from '@/auth/api';
import { formatNational, isComplete, nationalDigits, toE164 } from '@/auth/phone';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { BackButton } from '@/onboarding/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';

export default function Phone() {
  const { t, tt, lang } = useT();
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const { next, link } = useLocalSearchParams<{ next?: string; link?: string }>();
  const linking = link === '1'; // профильден: телефонды аккаунтқа байлау
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!isComplete(digits)) { setError(t('10 цифр керек, мысалы: 701 234 45 12')); haptic.error(); input.current?.focus(); return; }
    setBusy(true); setError(null);
    try {
      const r = await startOtp(toE164(digits), lang, 'auto', linking);
      router.push({ pathname: '/code', params: { phone: digits, channel: r.channel, resendIn: String(r.resendIn), ...(__DEV__ && r.devCode ? { dev: r.devCode } : {}), ...(next ? { next } : {}), ...(linking ? { link: '1' } : {}) } });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'too_soon') {
        // Код жақында жіберілген — сол кодты енгізуге болады
        router.push({ pathname: '/code', params: { phone: digits, channel: 'auto', resendIn: String(e.data.retryIn ?? 60), ...(next ? { next } : {}), ...(linking ? { link: '1' } : {}) } });
      } else {
        const m = otpError(e); setError(m.vals ? tt(m.key, m.vals) : t(m.key)); haptic.error();
      }
    } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <View style={[s.page, { paddingTop: ins.top + 8, paddingBottom: Math.max(ins.bottom, 12) + 4 }]}>
        <View style={{ paddingHorizontal: 18 }}><BackButton size={44} /></View>
        <View style={s.pad}>
          <Text size={28} weight="bold" accessibilityRole="header" style={{ marginTop: 18 }}>{t('Телефон нөміріңіз')}</Text>
          <Text size={15} color="ink2" style={{ marginTop: 8 }}>{t('Кодты Telegram, WhatsApp не SMS арқылы жібереміз')}</Text>
          <View style={[s.field, { backgroundColor: c.surface, borderColor: error ? c.red : c.ink }]}>
            <View style={s.prefix}>
              <Text size={13} weight="bold" color="ink2">KZ</Text>
              <Text size={20} weight="semibold">+7</Text>
            </View>
            <View style={[s.div, { backgroundColor: c.track }]} />
            <TextInput
              ref={input}
              testID="phone-input"
              autoFocus
              value={formatNational(digits)}
              onChangeText={(v) => { setDigits(nationalDigits(v)); if (error) setError(null); }}
              onSubmitEditing={submit}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              returnKeyType="done"
              maxLength={13}
              placeholder="701 234 45 12"
              placeholderTextColor={c.ink3}
              selectionColor={c.blue}
              cursorColor={c.blue}
              accessibilityLabel={t('Телефон нөміріңіз')}
              style={[s.input, { color: c.ink, fontFamily: fonts.semibold }]}
            />
          </View>
          {error ? (
            <Animated.View entering={FadeIn.duration(150)}><Text size={13} color="dangerText" style={s.hint} accessibilityLiveRegion="polite">{error}</Text></Animated.View>
          ) : (
            <Text size={13} color="ink2" style={s.hint}>{t('10 цифр, мысалы: 701 234 45 12')}</Text>
          )}
        </View>
        <View style={{ flex: 1 }} />
        <View style={s.pad}>
          <Button title={t('Код алу')} onPress={submit} loading={busy} style={{ height: 53, borderRadius: 16 }} testID="phone-submit" />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  pad: { paddingHorizontal: 24 },
  field: { marginTop: 18, height: 60, borderRadius: 16, borderWidth: 2, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  prefix: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  div: { width: 1, height: 24 },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 24, padding: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  hint: { marginTop: 8, marginLeft: 4 },
});
