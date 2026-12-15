// 22-A — Қауіпсіздік (Figma 104:3): «Растау» тобы — «Бірлік жұмсағанда растау» (PIN, серверде), «Биометрия» (құрылғыда), «PIN-ді өзгерту»;
// «Қолданба» тобы — «Сақталған картамен төлеу» → Төлем тәсілдері; «Қашан сұралады» түсіндірмесі.
// PIN енгізу — 4 нүкте (PinSheet-тегідей); қосу: жаңа PIN × 2, өшіру: қазіргі PIN, өзгерту: ескі → жаңа × 2.
// Автоқұлып (Figma) — қосымшада құлып экраны жоқ (растау тек бірлік жұмсағанда), сондықтан қойылмады.
import { router } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { useEffect, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { api, ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { useSensitive } from '@/lib/sensitive';
import { prefs } from '@/lib/prefs';
import { bioAvailable, dropBio, enrollBio } from '@/packs/bio';
import { clearPinToken, verifyPin } from '@/packs/api';
import { dropPin, setPin } from '@/profile/api';
import { Toggle } from '@/profile/Toggle';
import { Card, Page } from '@/profile/ui';
import { useDeleteAccount } from '@/profile/useDeleteAccount';
import { useTheme } from '@/theme/ThemeProvider';
import { type ColorName } from '@/theme/tokens';
import { useShake } from '@/ui/motionHooks';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { PinField } from '@/ui/PinField';
import { Text } from '@/ui/Text';

type Flow = { kind: 'on' | 'off' | 'change'; step: number; pins: string[] } | null;

export default function Security() {
  useSensitive('security'); // H5 · P3: PIN орнату/ауыстыру
  const { c } = useTheme();
  const { t, tt } = useT();
  const toast = useToast();
  const { user, updateMe } = useAuth();
  const on = Boolean(user?.hasPin);
  const [bio, setBio] = useState(true);
  const [bioHw, setBioHw] = useState(false);
  const [flow, setFlow] = useState<Flow>(null);
  const [pin, setP] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shake = useShake();
  const del = useDeleteAccount(); // Duet 07: «Аккаунтты жою» Профильден осында көшті
  useEffect(() => {
    void prefs.get('bio').then((v) => setBio(v !== '0'));
    void LocalAuthentication.hasHardwareAsync().then((h) => (h ? LocalAuthentication.isEnrolledAsync() : false)).then(setBioHw).catch(() => setBioHw(false));
  }, []);

  const steps: Record<'on' | 'off' | 'change', string[]> = {
    on: [t('Жаңа PIN-кодты ойлап табыңыз'), t('PIN-кодты қайталаңыз')],
    off: [t('Қазіргі PIN-кодты енгізіңіз')],
    change: [t('Қазіргі PIN-кодты енгізіңіз'), t('Жаңа PIN-кодты ойлап табыңыз'), t('PIN-кодты қайталаңыз')],
  };
  const fail = (e: unknown) => {
    haptic.error(); shake.run();
    const left = e instanceof ApiError ? (e.data as { left?: number } | undefined)?.left : undefined;
    setErr(e instanceof ApiError && e.code === 'locked' ? t('Тым көп қате. Біраз уақыттан кейін қайталаңыз') : left != null ? tt('PIN қате. Қалған әрекет: {0}', [left]) : t('Сақталмады. Қайталап көріңіз'));
  };
  const finish = async (f: NonNullable<Flow>, pins: string[]) => {
    setBusy(true);
    try {
      if (f.kind === 'off') { await dropPin(pins[0]); await dropBio(); }
      else {
        // Жаңа PIN: сервер биометрия құпиясын тазалайды → жаңа токенмен қайта тіркейміз (биометрия қосулы болса)
        if (f.kind === 'on') await setPin(pins[1]); else await setPin(pins[2], pins[0]);
        await dropBio();
        // Тіркеу үшін алынған токен бірден тазаланады: келесі жұмсау бәрібір растау сұрайды
        void bioAvailable().then((ok) => (ok ? verifyPin(f.kind === 'on' ? pins[1] : pins[2]).then(() => enrollBio()) : undefined)).catch(() => undefined).finally(clearPinToken);
      }
      await updateMe({}); // hasPin жаңарады
      haptic.success();
      toast(f.kind === 'off' ? t('Растау өшірілді') : f.kind === 'on' ? t('PIN қойылды') : t('PIN өзгертілді'));
      setFlow(null);
    } catch (e) { fail(e); setFlow({ ...f, step: 0, pins: [] }); } finally { setBusy(false); }
  };
  const enter = (v: string) => {
    if (!flow) return;
    const pins = [...flow.pins, v];
    const total = steps[flow.kind].length;
    // Қайталау сәйкес келмесе — жаңасынан
    const newIdx = flow.kind === 'change' ? 1 : 0;
    if (flow.kind !== 'off' && pins.length === total && pins[newIdx] !== pins[newIdx + 1]) { setErr(t('PIN-кодтар сәйкес емес')); haptic.error(); shake.run(); setFlow({ ...flow, step: newIdx, pins: pins.slice(0, newIdx) }); return; }
    setErr(null);
    if (pins.length === total) void finish(flow, pins);
    else setFlow({ ...flow, step: flow.step + 1, pins });
  };

  // Дербес деректер (ҚР «Дербес деректер туралы» заңы): сервер JSON береді, клиент «Бөлісу» арқылы сақтайды/жібереді
  const exportData = async () => {
    try {
      const data = await api.get<Record<string, unknown>>('/v1/me/export');
      const text = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = 'medeo-data.json'; a.click();
      } else await Share.share({ title: 'medeo-data.json', message: text });
    } catch (e) {
      toast(e instanceof ApiError && e.status === 429 ? t('Тым жиі. Біраз уақыттан кейін қайталаңыз') : t('Жүктелмеді. Қайталап көріңіз'), 'error');
    }
  };

  const row = (icon: IconName, bg: ColorName, fg: ColorName, title: string, sub: string | null, right: React.ReactNode, last?: boolean, onPress?: () => void) => {
    const body = (
      <View style={[s.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
        <View style={[s.tile, { backgroundColor: c[bg] }]}><Icon name={icon} size={18} color={fg} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text size={15} weight="semibold">{title}</Text>
          {sub ? <Text size={12} color="ink2">{sub}</Text> : null}
        </View>
        {right}
      </View>
    );
    return onPress ? <Pressable onPress={onPress} scaleTo={0.99} accessibilityRole="button">{body}</Pressable> : body;
  };

  return (
    <Page title={t('Қауіпсіздік')} testID="security-page">
      <Text size={14} weight="semibold" color="ink3" style={{ paddingLeft: 10, paddingTop: 4 }}>{t('Растау')}</Text>
      <Card style={{ paddingHorizontal: 16 }}>
        {row('gShield', 'greenSoft', 'greenInk', t('Бірлік жұмсағанда растау'), t('QR, тапсырыс, жоспар'),
          <Toggle testID="sec-pin" label={t('Бірлік жұмсағанда растау')} value={on} onChange={(v) => { setErr(null); setP(''); setFlow({ kind: v ? 'on' : 'off', step: 0, pins: [] }); }} />)}
        {row('gFace', 'blueSoft', 'blue', t('Биометрия'), t('Саусақ ізі / Face ID, болмаса PIN'),
          <Toggle testID="sec-bio" label={t('Биометрия')} value={bio && bioHw} disabled={!bioHw} onChange={(v) => { setBio(v); void prefs.set('bio', v ? '1' : '0').then(() => (v ? enrollBio() : dropBio())); }} />, !on)}
        {on ? row('gKey', 'violetSoft', 'violetInk', t('PIN-ді өзгерту'), null, <Icon name="chev" size={18} color="chev" />, true, () => { setErr(null); setP(''); setFlow({ kind: 'change', step: 0, pins: [] }); }) : null}
      </Card>
      <Text size={14} weight="semibold" color="ink3" style={{ paddingLeft: 10, paddingTop: 4 }}>{t('Қолданба')}</Text>
      <Card style={{ paddingHorizontal: 16 }}>
        {row('gCard', 'yellowSoft', 'yellowInk', t('Сақталған картамен төлеу'), t('Төлем тәсілдерін өзгерту'), <Icon name="chev" size={18} color="chev" />, false, () => router.push('/cards'))}
        {row('gPhone', 'blueSoft', 'blue', t('Құрылғылар'), t('Аккаунтқа кірген құрылғылар'), <Icon name="chev" size={18} color="chev" />, false, () => router.push('/devices'))}
        {row('gDoc', 'fill', 'ink2', t('Деректерімді жүктеу'), t('Medeo сақтаған барлық дерек, JSON файл'), <Icon name="chev" size={18} color="chev" />, true, () => void exportData())}
      </Card>
      <View testID="row-delete"><Card style={{ paddingHorizontal: 16 }}>
        {row('gTrash', 'dangerSoft', 'dDanger', t('Аккаунтты жою'), t('Пакеттер мен бонус жабылады'), <Icon name="chev" size={18} color="chev" />, true, del.open)}
      </Card></View>
      <Card style={{ padding: 16, gap: 6 }}>
        <Text size={15} weight="bold">{t('Қашан сұралады')}</Text>
        <Text size={13} color="ink2" lineHeight={19}>{t('Қолданба ашылғанда құлып сұралмайды — пакеттерді көру қауіпсіз. Растау бірлік жұмсалатын сәтте ғана сұралады: алдымен саусақ ізі не Face ID, өтпесе PIN. PIN-ді ұмытсаңыз, кіру аккаунтыңыз арқылы қалпына келтіре аласыз.')}</Text>
      </Card>

      <Sheet open={Boolean(flow)} onClose={() => { if (!busy) setFlow(null); }}>
        {flow ? (
          <View style={{ paddingHorizontal: 20, gap: 14, alignItems: 'center' }} testID="pin-setup">
            <Text size={22} weight="bold" align="center">{steps[flow.kind][flow.step]}</Text>
            <PinField key={`${flow.kind}-${flow.step}-${flow.pins.length}`} testID="pin-setup-input" value={pin} editable={!busy} shakeStyle={shake.style} label={t('PIN-код')}
              onChange={(d) => { setP(d); if (d.length === 4) { setP(''); enter(d); } }} />
            {err ? <Text size={14} color="red" align="center">{err}</Text> : null}
          </View>
        ) : null}
      </Sheet>
      {del.sheet}
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 60 },
  tile: { width: 32, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 18, paddingVertical: 10 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  hidden: { position: 'absolute', opacity: 0.01, width: 1, height: 1 },
});
