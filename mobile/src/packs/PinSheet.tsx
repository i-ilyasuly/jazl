// PIN арқылы растау: клиент PIN қойған болса, сервер жұмсау әрекеттерінде (QR төлем, тапсырыс, бас тарту, қайтару, жою)
// «pin_required» қайтарады. Алдымен биометрия (құпиясы сақталған болса, packs/bio.ts), болмаса 4 таңбалы PIN сұраймыз
// (/v1/me/pin/verify → 10 минуттық токен) және әрекетті қайталаймыз. Дұрыс PIN-нен кейін биометрия құпиясы жаңартылады.
//
// Duet (27-блок, 20 «Бірлікті растау», Figma 834:14006) — толық экран, өз пернетақтасы (жүйелік пернетақта ашылмайды):
// жоғарыда (күй жолағынан 2 төмен) ✕ — 44 дөңгелек surface; 20 төмен — мазмұн бағаны (аралық 14): пакет белгісі (surface, бұрышы 999,
// 10/12, фото 32 + Caption), H1 тақырып, Body ink2 «PIN-кодыңызды енгізіңіз», 4 нүкте (14, аралық 16; толғаны accent, бос — 1.5 ink3 сақина),
// Caption ink3 «Қалған: 3 / 4 донер → 2 / 4». Пернетақта төменге бекітілген: 80 дөңгелек surface (бұрышы 40), сандар H1,
// жол аралығы 12, баған аралығы 28; төменгі жолда — бет белгісі (accent, биометрия құпиясы болса ғана), 0, ⌫.
// Пернетақта астынан экран шетіне дейін 100 (Figma-дағы «PIN-кодты ұмыттым» орны — қалпына келтіру жолы әзірге жоқ, сондықтан сілтеме жоқ).
// Аласа экранда (мысалы 360×640) пернелер биіктікке қарай кішірейеді. Вебте (e2e, физикалық пернетақта) көрінбейтін өріс бар.
import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';

import { ApiError } from '@/api';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { useSensitive } from '@/lib/sensitive';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import { useShake } from '@/ui/motion/motionHooks';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text, TextScale } from '@/ui/primitives/Text';
import { verifyPin } from './api';
import { bioAvailable, enrollBio, hasBioSecret, takeBioLockUntil, tryBio } from './bio';
import { PinResetSheet } from './PinResetSheet';

/** Қалған бұғатталу минутын есептеу */
const lockMinutes = (until?: string) => {
  if (!until) return null;
  const ms = Date.parse(until) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? Math.max(1, Math.ceil(ms / 60_000)) : null;
};

/** Растау экранының мәтіні: title — H1 (мыс. «Бірлікті жұмсау»), pill — пакет белгісі, note — астыңғы түсіндірме;
 *  onCancel — клиент ✕ басып жапса (экран «жүктелуде» күйінде қалмас үшін) */
export type PinCtx = { title?: string; pill?: { text: string; photo?: string | null }; note?: string; onCancel?: () => void };

export function usePinGate() {
  const { t, tt } = useT();
  const [open, setOpen] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [ctx, setCtx] = useState<PinCtx | undefined>(undefined);
  const [lockMsg, setLockMsg] = useState<string | null>(null);
  const retry = useRef<(() => void) | null>(null);
  /** action-ды орындайды; pin_required болса — PIN экраны ашылып, дұрыс PIN-нен кейін action қайта орындалады. Басқа қате — onError. */
  const gate = (action: () => Promise<void>, onError: (e: unknown) => void, context?: PinCtx) => {
    let bioTried = false;
    const go = () => {
      action().catch(async (e: unknown) => {
        if (!(e instanceof ApiError && e.code === 'pin_required')) return onError(e);
        retry.current = go;
        if (!bioTried) {
          bioTried = true;
          const b = await tryBio(t('Бірлікті жұмсауды растау'), t('PIN-кодпен'));
          if (b === 'ok') return go();
          if (b === 'locked') {
            const m = lockMinutes(takeBioLockUntil());
            setLockMsg(m ? tt('PIN уақытша бұғатталды. {0} минуттан кейін қайталаңыз', [m]) : t('Тым көп қате. Біраз уақыттан кейін қайталаңыз'));
          } else setLockMsg(null);
        }
        setCtx(context);
        setOpen(true);
      });
    };
    go();
  };
  const sheet = (
    <>
      <PinPad open={open} ctx={ctx} initErr={lockMsg} onClose={() => { setOpen(false); setLockMsg(null); ctx?.onCancel?.(); }} onOk={() => { setOpen(false); setLockMsg(null); retry.current?.(); }}
        onForgot={() => { setOpen(false); setLockMsg(null); if (Platform.OS === 'ios') setTimeout(() => setForgot(true), 260); else setForgot(true); }} />
      <PinResetSheet open={forgot} onClose={() => { setForgot(false); ctx?.onCancel?.(); }} onReset={() => { setForgot(false); retry.current?.(); }} />
    </>
  );
  return { gate, sheet };
}

const KEYS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['bio', '0', 'del']] as const;

function PinPad({ open, ctx, initErr, onClose, onOk, onForgot }: { open: boolean; ctx?: PinCtx; initErr?: string | null; onClose: () => void; onOk: () => void; onForgot: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { height } = useWindowDimensions();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);
  const shake = useShake();
  useSensitive('pin-sheet', open); // H5 · P3
  // Жабылғанда тазалаймыз (рендер кезінде)
  if (!open && (pin || err)) { setPin(''); setErr(null); }
  useEffect(() => {
    if (!open) return;
    let live = true;
    void (async () => { const ok = (await hasBioSecret()) && (await bioAvailable()); if (live) setBio(ok); })();
    return () => { live = false; };
  }, [open]);
  const displayErr = err ?? initErr ?? null;

  const fmtLock = (until?: string) => {
    const m = lockMinutes(until);
    return m ? tt('PIN уақытша бұғатталды. {0} минуттан кейін қайталаңыз', [m]) : t('Тым көп қате. Біраз уақыттан кейін қайталаңыз');
  };

  const submit = async (v: string) => {
    setBusy(true); setErr(null);
    try { await verifyPin(v); setPin(''); haptic.success(); void hasBioSecret().then((has) => { if (!has) void enrollBio(); }); onOk(); } catch (e) {
      haptic.error(); shake.run(); setPin('');
      const left = e instanceof ApiError ? (e.data as { left?: number } | undefined)?.left : undefined;
      const until = e instanceof ApiError && typeof e.data?.until === 'string' ? e.data.until : undefined;
      setErr(e instanceof ApiError && e.code === 'locked' ? fmtLock(until) : left != null ? tt('PIN қате. Қалған әрекет: {0}', [left]) : t('PIN қате'));
    } finally { setBusy(false); }
  };
  const put = (v: string) => { if (busy) return; setErr(null); setPin(v); if (v.length === 4) void submit(v); };
  const press = (key: (typeof KEYS)[number][number]) => {
    if (busy) return;
    if (key === 'del') { setPin((p) => p.slice(0, -1)); return; }
    if (key === 'bio') {
      void tryBio(t('Бірлікті жұмсауды растау'), t('PIN-кодпен')).then((r) => {
        if (r === 'ok') { haptic.success(); onOk(); }
        else if (r === 'locked') { haptic.error(); setErr(fmtLock(takeBioLockUntil())); }
      });
      return;
    }
    if (pin.length < 4) put(pin + key);
  };

  // Тік орналасу: жоғарғы бөлік (✕ + 20 + мазмұн 214) → кемі 24 бос → пернетақта (356) → астынан 66 + қауіпсіз аймақ (кемі 34).
  // Сыймаса: астыңғы бос орын 22-ге дейін, пернелер биіктікке қарай кішірейеді (кемі 0,7).
  const bottomSafe = Math.max(ins.bottom, z(34));
  const avail = height - ins.top - bottomSafe - z(4); // 4 — мәтін жолдарының дөңгелектену қоры
  const topPart = z(2 + 44 + 20 + 214);
  let tail = z(66);
  let kk = 1;
  if (topPart + z(24) + z(356) + tail > avail) { tail = z(22); kk = Math.max(0.7, Math.min(1, (avail - topPart - z(24) - tail) / z(356))); }
  const key = z(80) * kk;

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <TextScale.Provider value={k}>
        <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top, paddingBottom: bottomSafe + tail }} testID="pin-sheet" accessibilityViewIsModal>
          <View style={{ marginTop: z(2), paddingHorizontal: z(16), flexDirection: 'row' }}>
            <Pressable testID="pin-close" onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Жабу')} hitSlop={6} scaleTo={0.92}
              style={[st.center, { width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.dSurface }]}>
              <Icon name="x" size={z(14)} color="ink" strokePx={1.17 * k} />
            </Pressable>
          </View>

          <View style={{ marginTop: z(20), paddingHorizontal: z(16), alignItems: 'center', gap: z(14) }}>
            {ctx?.pill ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(10), paddingVertical: z(10), paddingHorizontal: z(12), borderRadius: 999, backgroundColor: c.dSurface, maxWidth: '100%' }}>
                <View style={{ width: z(32), height: z(32), borderRadius: z(16), overflow: 'hidden', backgroundColor: c.surface2 }}>
                  {ctx.pill.photo ? <Image source={{ uri: ctx.pill.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                </View>
                <Text type="caption" numberOfLines={1} style={{ flexShrink: 1 }}>{ctx.pill.text}</Text>
              </View>
            ) : null}
            <Text type="h1" align="center" accessibilityRole="header">{ctx?.title ?? t('PIN-кодты енгізіңіз')}</Text>
            <Text type="body" color="ink2" align="center">{t('PIN-кодыңызды енгізіңіз')}</Text>
            <View>
              <Animated.View style={[{ flexDirection: 'row', gap: z(16), paddingTop: z(10), paddingBottom: z(6) }, shake.style]} testID="pin-dots"
                accessible accessibilityLabel={tt('PIN: {0} / 4', [pin.length])}>
                {[0, 1, 2, 3].map((i) => (
                  <View key={i} style={{ width: z(14), height: z(14), borderRadius: z(7), backgroundColor: i < pin.length ? c.accent : 'transparent', borderWidth: i < pin.length ? 0 : 1.5, borderColor: c.ink3 }} />
                ))}
              </Animated.View>
              {Platform.OS === 'web' ? (
                <TextInput testID="pin-input" value={pin} editable={!busy} autoFocus inputMode="numeric" maxLength={4} secureTextEntry caretHidden autoComplete="off"
                  onChangeText={(v) => put(v.replace(/\D/g, '').slice(0, 4))} accessibilityLabel={t('PIN-код')}
                  style={[StyleSheet.absoluteFill, { opacity: 0.02, color: 'transparent', fontFamily: fonts.regular }]} />
              ) : null}
            </View>
            <Text type="caption" color={displayErr ? 'dDanger' : 'ink3'} align="center" accessibilityLiveRegion="polite">{displayErr ?? ctx?.note ?? ' '}</Text>
          </View>

          <View style={{ flex: 1, minHeight: z(24) }} />

          <TextScale.Provider value={k * kk}>
            {/* Figma-да пернетақта x=46 (ортадан 2,5 солға) — дәл солай */}
            <View style={{ alignSelf: 'center', left: -z(2.5), gap: z(12) * kk }}>
              {KEYS.map((row, r) => (
                <View key={r} style={{ flexDirection: 'row', gap: z(28) * kk }}>
                  {row.map((d) => {
                    if (d === 'bio' && !bio) return <View key={d} style={{ width: key, height: key }} />;
                    const special = d === 'bio' || d === 'del';
                    return (
                      <Pressable key={d} testID={`pin-key-${d}`} onPress={() => press(d)} feedback="selection" scaleTo={0.92}
                        accessibilityRole="button" accessibilityLabel={d === 'del' ? t('Өшіру') : d === 'bio' ? t('Биометрия') : d}
                        style={[st.center, { width: key, height: key, borderRadius: key / 2, backgroundColor: special ? 'transparent' : c.dSurface }]}>
                        {d === 'del' ? <Icon name="gBackspace" size={z(26) * kk} color="ink" />
                          : d === 'bio' ? <Icon name="gFace" size={z(19.8) * kk} color="accent" strokePx={1.65 * k * kk} />
                          : <Text type="h1">{d}</Text>}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </TextScale.Provider>
          <Pressable testID="pin-forgot" accessibilityRole="button" hitSlop={8} onPress={onForgot}
            style={{ alignSelf: 'center', marginTop: z(20) * kk, paddingVertical: z(8), paddingHorizontal: z(12) }}>
            <Text type="body" color="accentInk">{t('PIN-кодты ұмыттым')}</Text>
          </Pressable>
        </View>
      </TextScale.Provider>
    </Modal>
  );
}

const st = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
