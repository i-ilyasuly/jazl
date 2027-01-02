// Қауіпсіздік — Duet (Figma 27-блок, 20 бөлім, v1-a 834:13923): мазмұн навигациядан 16 төмен, топтар арасы 20 (атауы мен топ арасы 8).
// «Растау» — «Бірлікті жұмсағанда растау» (PIN, серверде), «Биометрия» (құрылғыда), «PIN-кодты өзгерту»; «Құрылғы» — «Кірген құрылғылар» (саны), «Деректерімді жүктеу».
// Жол: шегініс 12/14, аралық 12; белгіше-тақта 36 (бұрыш 10, accentSoft, белгіше 19,8 accentInk), атауы Duet/Body, түсініктемесі Caption ink2;
// оң жақта Duet қосқышы (51×31) не › (Body L ink3). Астында түсіндірме (infoSoft, бұрыш 16, Body) және «Аккаунтты жою» (dSurface, бұрыш 16, Body strong danger).
// Figma-дағы «Автоқұлып» салынбады: қосымшада құлып экраны жоқ (растау тек бірлік жұмсағанда). «Барлық құрылғыдан шығу» орнында — «Аккаунтты жою»
// (Duet 07: Профильден осында көшкен); басқа құрылғылардан шығу — «Кірген құрылғылар» бетінде. Төлем тәсілдері — Профильдегі «Төлем» батырмасында.
// PIN енгізу — 4 нүкте (PinSheet-тегідей); қосу: жаңа PIN × 2, өшіру: қазіргі PIN, өзгерту: ескі → жаңа × 2.
import { useQuery } from '@tanstack/react-query';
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
import { bioAvailable, dropBio, enrollBio, hasBioSecret } from '@/packs/bio';
import { clearPinToken, pinHeaders, verifyPin } from '@/packs/api';
import { PinResetSheet } from '@/packs/PinResetSheet';
import { dropBioServer, dropPin, setPin } from '@/profile/api';
import { Card, Page, Section, Sep } from '@/profile/ui';
import { useDeleteAccount } from '@/profile/useDeleteAccount';
import { useTheme } from '@/theme/ThemeProvider';
import { useShake } from '@/ui/motion/motionHooks';
import { useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { PinField } from '@/ui/primitives/PinField';
import { Text } from '@/ui/primitives/Text';
import { Toggle } from '@/ui/primitives/Toggle';

type Flow = { kind: 'on' | 'off' | 'change' | 'bio'; step: number; pins: string[] } | null;

export default function Security() {
  useSensitive('security'); // H5 · P3: PIN орнату/ауыстыру
  const { c } = useTheme();
  const { t, tt } = useT();
  const toast = useToast();
  const { user, updateMe, status } = useAuth();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const on = Boolean(user?.hasPin);
  // «Кірген құрылғылар» оң жағындағы сан (Құрылғылар бетімен бір сұрау, кэштен)
  const sessions = useQuery({ queryKey: ['sessions'], enabled: status === 'signedIn', queryFn: () => api.get<{ sessions: unknown[] }>('/v1/me/sessions').then((r) => r.sessions) });
  const [bio, setBio] = useState(false);
  const [bioHw, setBioHw] = useState(false);
  const [flow, setFlow] = useState<Flow>(null);
  const [pin, setP] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const shake = useShake();
  const del = useDeleteAccount(); // Duet 07: «Аккаунтты жою» Профильден осында көшті
  useEffect(() => {
    void Promise.all([prefs.get('bio'), hasBioSecret()]).then(([v, secret]) => setBio(v !== '0' && secret));
    void LocalAuthentication.hasHardwareAsync().then((h) => (h ? LocalAuthentication.isEnrolledAsync() : false)).then(setBioHw).catch(() => setBioHw(false));
  }, []);

  const steps: Record<'on' | 'off' | 'change' | 'bio', string[]> = {
    on: [t('Жаңа PIN-кодты ойлап табыңыз'), t('PIN-кодты қайталаңыз')],
    off: [t('Қазіргі PIN-кодты енгізіңіз')],
    bio: [t('Қазіргі PIN-кодты енгізіңіз')],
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
      if (f.kind === 'off') { await dropPin(pins[0]); await dropBio(); setBio(false); }
      else if (f.kind === 'bio') {
        await verifyPin(pins[0]);
        await prefs.set('bio', '1');
        const ok = await enrollBio();
        clearPinToken();
        setBio(ok);
        if (!ok) toast(t('Биометрияны қосу мүмкін болмады'), 'error');
        else { haptic.success(); toast(t('Биометрия қосылды')); }
        setFlow(null);
        return;
      } else {
        // Жаңа PIN: сервер биометрия құпиясын тазалайды → жаңа токенмен қайта тіркейміз (биометрия қосулы болса)
        if (f.kind === 'on') await setPin(pins[1]); else await setPin(pins[2], pins[0]);
        await dropBio();
        // Тіркеу үшін алынған токен бірден тазаланады: келесі жұмсау бәрібір растау сұрайды
        const wantBio = await bioAvailable();
        if (wantBio) {
          try {
            await verifyPin(f.kind === 'on' ? pins[1] : pins[2]);
            setBio(await enrollBio());
          } catch { setBio(false); }
          finally { clearPinToken(); }
        } else setBio(false);
      }
      await updateMe({}); // hasPin жаңарады
      haptic.success();
      toast(f.kind === 'off' ? t('Растау өшірілді') : f.kind === 'on' ? t('PIN қойылды') : t('PIN өзгертілді'));
      setFlow(null);
    } catch (e) { fail(e); setFlow({ ...f, step: 0, pins: [] }); } finally { setBusy(false); }
  };
  const toggleBio = async (v: boolean) => {
    if (!on || !bioHw) return;
    if (!v) {
      setBio(false);
      await prefs.set('bio', '0');
      void dropBioServer().catch(() => undefined);
      await dropBio();
      return;
    }
    if (pinHeaders()['X-Pin-Token']) {
      await prefs.set('bio', '1');
      const ok = await enrollBio();
      setBio(ok);
      if (!ok) toast(t('Биометрияны қосу мүмкін болмады'), 'error');
      return;
    }
    setErr(null); setP('');
    setFlow({ kind: 'bio', step: 0, pins: [] });
  };
  const enter = (v: string) => {
    if (!flow) return;
    const pins = [...flow.pins, v];
    const total = steps[flow.kind].length;
    // Қайталау сәйкес келмесе — жаңасынан
    const newIdx = flow.kind === 'change' ? 1 : 0;
    if ((flow.kind === 'on' || flow.kind === 'change') && pins.length === total && pins[newIdx] !== pins[newIdx + 1]) { setErr(t('PIN-кодтар сәйкес емес')); haptic.error(); shake.run(); setFlow({ ...flow, step: newIdx, pins: pins.slice(0, newIdx) }); return; }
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

  // Жол (Figma «Бірлікті жұмсағанда растау»): шегініс 12/14, аралық 12
  const row = (icon: IconName, title: string, sub: string | null, right: React.ReactNode, onPress?: () => void, testID?: string) => {
    const body = (
      <View style={[s.row, { paddingVertical: z(12), paddingHorizontal: z(14), gap: z(12), minHeight: z(60) }]}>
        <View style={[s.tile, { width: z(36), height: z(36), borderRadius: z(10), backgroundColor: c.accentSoft }]}><Icon name={icon} size={z(19.8)} color="accentInk" strokePx={1.65} /></View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="body">{title}</Text>
          {sub ? <Text type="caption" color="ink2">{sub}</Text> : null}
        </View>
        {right}
      </View>
    );
    return onPress ? <Pressable testID={testID} onPress={onPress} scaleTo={0.99} accessibilityRole="button">{body}</Pressable> : body;
  };
  const chev = <Text type="bodyL" color="ink3">›</Text>;
  const count = sessions.data?.length;

  return (
    <Page title={t('Қауіпсіздік')} testID="security-page" top={16} gap={20}>
      <View style={{ gap: z(8) }}>
        <Section>{t('Растау')}</Section>
        <Card style={{ overflow: 'hidden' }}>
          {row('gShield', t('Бірлікті жұмсағанда растау'), t('Пакеттен алған сайын сұралады'),
            <Toggle testID="sec-pin" label={t('Бірлікті жұмсағанда растау')} value={on} onChange={(v) => { setErr(null); setP(''); setFlow({ kind: v ? 'on' : 'off', step: 0, pins: [] }); }} />)}
          <Sep />
          {row('gFace', t('Биометрия'), !on ? t('Алдымен PIN-кодты қосыңыз') : !bioHw ? t('Құрылғыда биометрия бапталмаған') : t('Саусақ ізі / Face ID, болмаса PIN'),
            <Toggle testID="sec-bio" label={t('Биометрия')} value={on && bio && bioHw} disabled={!on || !bioHw} onChange={(v) => void toggleBio(v)} />)}
          {on ? <><Sep />{row('gKey', t('PIN-кодты өзгерту'), null, chev, () => { setErr(null); setP(''); setFlow({ kind: 'change', step: 0, pins: [] }); }, 'sec-change')}</> : null}
        </Card>
      </View>
      <View style={{ gap: z(8) }}>
        <Section>{t('Құрылғы')}</Section>
        <Card style={{ overflow: 'hidden' }}>
          {row('gPhone', t('Кірген құрылғылар'), null, <View style={[s.row, { gap: z(4) }]}>{count ? <Text type="body" color="ink2">{String(count)}</Text> : null}{chev}</View>, () => router.push('/devices'), 'sec-devices')}
          <Sep />
          {row('gDoc', t('Деректерімді жүктеу'), t('Барлық дерек бір файлда'), chev, () => void exportData(), 'sec-export')}
        </Card>
      </View>
      <View style={{ backgroundColor: c.dSurface, borderRadius: z(16), padding: z(14) }}>
        <Text type="body">{t('Қосымшаны ашқанда PIN сұралмайды. Ол тек пакеттен бірлік алғанда ғана керек.')}</Text>
      </View>
      <Pressable testID="row-delete" onPress={del.open} scaleTo={0.99} accessibilityRole="button"
        style={[s.tile, { height: z(50), borderRadius: z(16), backgroundColor: c.dSurface }]}>
        <Text type="bodyStrong" color="dDanger">{t('Аккаунтты жою')}</Text>
      </Pressable>

      <Sheet open={Boolean(flow)} onClose={() => { if (!busy) setFlow(null); }}>
        {flow ? (
          <View style={{ gap: z(14), alignItems: 'center' }} testID="pin-setup">
            <Text type="h2" align="center">{steps[flow.kind][flow.step]}</Text>
            <PinField key={`${flow.kind}-${flow.step}-${flow.pins.length}`} testID="pin-setup-input" value={pin} editable={!busy} shakeStyle={shake.style} label={t('PIN-код')}
              onChange={(d) => { setP(d); if (d.length === 4) { setP(''); enter(d); } }} />
            {err ? <Text type="caption" color="dDanger" align="center">{err}</Text> : null}
            {flow.step === 0 && (flow.kind === 'off' || flow.kind === 'change' || flow.kind === 'bio') ? (
              <Pressable testID="sec-pin-forgot" accessibilityRole="button" hitSlop={8} onPress={() => { setFlow(null); setErr(null); setP(''); if (Platform.OS === 'ios') setTimeout(() => setForgot(true), 260); else setForgot(true); }}>
                <Text type="body" color="accentInk">{t('PIN-кодты ұмыттым')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </Sheet>
      <PinResetSheet open={forgot} onClose={() => setForgot(false)} onReset={() => { setBio(false); setForgot(false); }} />
      {del.sheet}
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  tile: { alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 18, paddingVertical: 10 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  hidden: { position: 'absolute', opacity: 0.01, width: 1, height: 1 },
});
