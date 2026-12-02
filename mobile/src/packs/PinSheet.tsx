// PIN арқылы растау: клиент мини апп-та PIN қойған болса, сервер жұмсау әрекеттерінде (QR төлем, тапсырыс, бас тарту, қайтару)
// «pin_required» қайтарады. Алдымен биометрия (құпиясы сақталған болса, packs/bio.ts), болмаса 4 таңбалы PIN сұраймыз
// (/v1/me/pin/verify → 10 минуттық токен) және әрекетті қайталаймыз. Дұрыс PIN-нен кейін биометрия құпиясы жаңартылады.
import { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ApiError } from '@/api';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { useShake } from '@/ui/motionHooks';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { verifyPin } from './api';
import { enrollBio, tryBio } from './bio';

export function usePinGate() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const retry = useRef<(() => void) | null>(null);
  /** action-ды орындайды; pin_required болса — PIN парағы ашылып, дұрыс PIN-нен кейін action қайта орындалады. Басқа қате — onError. */
  const gate = (action: () => Promise<void>, onError: (e: unknown) => void) => {
    let bioTried = false;
    const go = () => {
      action().catch(async (e: unknown) => {
        if (!(e instanceof ApiError && e.code === 'pin_required')) return onError(e);
        retry.current = go;
        if (!bioTried) { bioTried = true; if ((await tryBio(t('Бірлікті жұмсауды растау'), t('PIN-кодпен'))) === 'ok') return go(); }
        setOpen(true);
      });
    };
    go();
  };
  const sheet = <PinSheet open={open} onClose={() => setOpen(false)} onOk={() => { setOpen(false); retry.current?.(); }} />;
  return { gate, sheet };
}

function PinSheet({ open, onClose, onOk }: { open: boolean; onClose: () => void; onOk: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const shake = useShake();
  const [busy, setBusy] = useState(false);
  const submit = async (v: string) => {
    setBusy(true); setErr(null);
    try { await verifyPin(v); setPin(''); haptic.success(); void enrollBio(); onOk(); } catch (e) {
      haptic.error(); shake.run(); setPin('');
      const left = e instanceof ApiError ? (e.data as { left?: number } | undefined)?.left : undefined;
      setErr(e instanceof ApiError && e.code === 'locked' ? t('Тым көп қате. Біраз уақыттан кейін қайталаңыз') : left != null ? tt('PIN қате. Қалған әрекет: {0}', [left]) : t('PIN қате'));
    } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose}>
      <View style={{ paddingHorizontal: 20, gap: 14, alignItems: 'center' }} testID="pin-sheet">
        <Text size={22} weight="bold" align="center">{t('PIN-кодты енгізіңіз')}</Text>
        <Text size={14} color="ink2" align="center">{t('Бірлікті жұмсауды Medeo PIN-кодымен растаңыз')}</Text>
        <Animated.View style={[s.dots, shake.style]}>{[0, 1, 2, 3].map((i) => <View key={i} style={[s.dot, { backgroundColor: i < pin.length ? c.ink : c.track }]} />)}</Animated.View>
        <TextInput testID="pin-input" autoFocus value={pin} editable={!busy} keyboardType="number-pad" maxLength={4} secureTextEntry caretHidden
          onChangeText={(v) => { const d = v.replace(/\D/g, '').slice(0, 4); setPin(d); if (d.length === 4) void submit(d); }}
          style={[s.hidden, { fontFamily: fonts.regular }]} accessibilityLabel={t('PIN-код')} />
        {err ? <Text size={14} color="red" align="center">{err}</Text> : null}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 18, paddingVertical: 10 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  hidden: { position: 'absolute', opacity: 0.01, width: 1, height: 1 },
});
