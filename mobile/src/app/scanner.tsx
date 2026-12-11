// Сканер (Figma 07): толық экран камера, ортада дөңгелек бұрышты рамка, сырты күңгірт; жоғарыда ✕ және ?; тақырып 22 Bold + түсіндірме;
// төменде 3 әрекет: Фонарь · Галерея · Код енгізу. QR оқылғанда → /v1/qr/resolve → мекемедегі пакет таңдалады →
// «Растау парағы»: мекеме, кассир енгізгені, қай пакеттен, қанша қалады → «Растау · Face ID» → /v1/redeem → толық экран жасыл «Төленді!».
// Қателер (тұйыққа тірелмейміз): басқа мекеменің QR-ы (сол мекемеде пакет болса — бірден ұсынамыз), пакет жоқ (мекеме ұсыныстарына),
// камераға рұқсат жоқ (Баптаулар / Код енгізу). PIN қойылған болса — PIN парағы (packs/PinSheet).
// Жылдамдық: камера бірден ашылады, QR бір рет өңделеді (қайта оқу бұғатталады), каталог пен пакеттер кэштен.
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import * as WebBrowser from 'expo-web-browser';
import { prefs } from '@/lib/prefs';
import { cameraGranted, setCameraGranted } from '@/lib/camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolateColor, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { api, ApiError } from '@/api';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { actionError, activePacks, daysLeft, newKey, qrByCode, redeem, resolveQr, usePacks, useRefreshPacks, type QrInfo, type RedeemOut } from '@/packs/api';
import { LiveShow } from '@/packs/LiveShow';
import { Thumb } from '@/packs/parts';
import { hasBioSecret, tryBio } from '@/packs/bio';
import { usePinGate } from '@/packs/PinSheet';
import { hhmm } from '@/packs/time';
import { usePackVMs, type PackVM } from '@/packs/view';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { useShake } from '@/ui/motionHooks';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { ScannerTabBar, tabBarSpace } from '@/ui/TabBar';
import { Text } from '@/ui/Text';
import { isSafeUrl } from '@/lib/safeUrl';

const FRAME = 236;
type Stage =
  | { k: 'scan' }
  | { k: 'busy' }
  | { k: 'confirm'; qr: string; info: QrInfo; vm: PackVM; units: number }
  | { k: 'done'; info: QrInfo; vm: PackVM; out: RedeemOut }
  | { k: 'other'; qr: string; info: QrInfo; alt: PackVM | null }
  | { k: 'error'; title: string; text: string; icon: IconName }
  | { k: 'code' }
  | { k: 'perm' };

export default function Scanner() {
  const { pack: wantedId, qr: qrParam } = useLocalSearchParams<{ pack?: string; qr?: string }>();
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const [perm, ask] = useCameraPermissions();
  const packsQ = usePacks();
  const vms = usePackVMs(activePacks(packsQ.data));
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const [stage, setStage] = useState<Stage>({ k: 'scan' });
  const [torch, setTorch] = useState(false);
  const [bio, setBio] = useState(false);
  const lock = useRef(false);

  // Биометрия: құрылғыда бапталған және Профиль → Қауіпсіздік-те өшірілмеген болса
  useEffect(() => { void prefs.get('bio').then((p) => (p === '0' ? false : LocalAuthentication.hasHardwareAsync().then((h) => (h ? LocalAuthentication.isEnrolledAsync() : false)))).then(setBio).catch(() => setBio(false)); }, []);
  useEffect(() => { if (perm) setCameraGranted(perm.granted); }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) void ask(); }, [perm?.granted, perm?.canAskAgain]); // eslint-disable-line react-hooks/exhaustive-deps
  const denied = Boolean(perm && !perm.granted && !perm.canAskAgain && !qrParam);
  // Сынақ/терең сілтеме: ?qr=… — сканерлегендей
  useEffect(() => { if (qrParam && packsQ.data) void onQr(qrParam); }, [qrParam, Boolean(packsQ.data)]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (title: string, text: string, icon: IconName = 'alert') => { haptic.error(); setStage({ k: 'error', title, text, icon }); };
  const again = () => { lock.current = false; setStage({ k: 'scan' }); };

  async function onQr(raw: string) {
    if (lock.current) return;
    lock.current = true;
    setStage({ k: 'busy' });
    let info: QrInfo;
    try { info = await resolveQr(raw); } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'not_medeo_qr' || code === 'bad_qr') {
        // «Halyk арқылы төлеу»: компьютердегі банк QR-ы — клиенттің өз күтудегі төлемі болса, Homebank ашылады, сосын төлем күйі беті
        const hit = await api.post<{ paymentId: string; confirmUrl: string }>('/v1/payments/qr-lookup', { qr: raw }).catch(() => null);
        if (hit && isSafeUrl(hit.confirmUrl)) { // H5 · P4: тек банк домені/схемасы
          await Linking.openURL(hit.confirmUrl).catch(() => WebBrowser.openBrowserAsync(hit.confirmUrl));
          router.replace({ pathname: '/pay/[id]', params: { id: hit.paymentId } });
          return;
        }
        return fail(t('Бұл Medeo QR-ы емес'), t('Кассадағы Medeo терминалының экранындағы QR-ды сканерлеңіз.'));
      }
      return fail(t('QR оқылмады'), t(actionError(code)));
    }
    if (info.expired) return fail(t('QR-дың мерзімі өтті'), t('Кассирден жаңа QR шығаруды сұраңыз — ол 30 секунд жарамды.'), 'clock');
    const here = vms.filter((x) => x.venueSlug === info.venue.slug && !x.planOnly && (!info.offer || x.pack.offerSlug === info.offer.slug));
    const wanted = vms.find((x) => x.pack.id === wantedId);
    const vm = here.find((x) => x.pack.id === wantedId) ?? here[0];
    if (!vm) {
      haptic.error();
      return setStage({ k: 'other', qr: raw, info, alt: null });
    }
    if (wanted && wanted.venueSlug !== info.venue.slug) { haptic.warning(); return setStage({ k: 'other', qr: raw, info, alt: vm }); }
    const units = info.units ?? (info.amount && vm.unitPrice ? Math.round(info.amount / vm.unitPrice) : 1);
    if (units > vm.pack.unitsLeft) return fail(t('Бірлік жеткіліксіз'), tt('Кассир {0} енгізді, пакетте {1} қалды.', [`${units} ${vm.unitWord(units)}`, `${vm.pack.unitsLeft} ${vm.unitWord(vm.pack.unitsLeft)}`]));
    haptic.success();
    setStage({ k: 'confirm', qr: raw, info, vm, units });
  }

  const confirm = async (s: Extract<Stage, { k: 'confirm' }>) => {
    if (bio) {
      // PIN қойылған және биометрия құпиясы бар — бір рет саусақ/бет: сервер токенін де алады (PIN парағы шықпайды)
      if (await hasBioSecret()) {
        if ((await tryBio(t('Бірлікті жұмсауды растау'), t('Бас тарту'))) === 'cancel') return;
      } else {
        const r = await LocalAuthentication.authenticateAsync({ promptMessage: t('Бірлікті жұмсауды растау'), cancelLabel: t('Бас тарту') }).catch(() => ({ success: false }));
        if (!r.success) return;
      }
    }
    setStage({ k: 'busy' });
    const key = newKey();
    gate(async () => {
      const out = await redeem({ packId: s.vm.pack.id, qr: s.qr, units: s.units, idempotencyKey: key });
      haptic.success();
      setStage({ k: 'done', info: s.info, vm: s.vm, out });
      void refresh();
    }, (e) => {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'other_venue') return setStage({ k: 'other', qr: s.qr, info: s.info, alt: null });
      fail(t('Төлем өтпеді'), `${t(actionError(code))}. ${t('Бірлік жұмсалған жоқ.')}`);
    });
  };

  const fromGallery = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 }).catch(() => null);
    if (!r || r.canceled || !r.assets[0]) return;
    const found = await scanFromURLAsync(r.assets[0].uri, ['qr']).catch(() => []);
    if (found[0]?.data) void onQr(found[0].data); else fail(t('QR табылмады'), t('Суретте QR көрінбейді. Кассаның экранын қайта сканерлеңіз.'), 'gallery');
  };

  if (stage.k === 'done') return <Paid stage={stage} />;

  // Рұқсат бұрын берілсе (lib/camera — қосымша ашылғанда білінген) — хук жауабын күтпей бірден камера
  const showCam = (perm ? perm.granted : cameraGranted() === true) && Platform.OS !== 'web';
  const top = Math.max(ins.top + 150, height * 0.26);
  const left = (width - FRAME) / 2;
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} testID="scanner">
      {showCam ? (
        <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={stage.k === 'scan' ? (r) => void onQr(r.data) : undefined} />
      ) : null}
      {/* Күңгірт сырт және рамка */}
      <View style={[StyleSheet.absoluteFill]} pointerEvents="none">
        <View style={{ height: top, backgroundColor: 'rgba(0,0,0,0.55)' }} />
        <View style={{ flexDirection: 'row', height: FRAME }}>
          <View style={{ width: left, backgroundColor: 'rgba(0,0,0,0.55)' }} />
          <View style={{ width: FRAME }}><Corners found={stage.k === 'busy' || stage.k === 'confirm'} /><ScanLine run={stage.k === 'scan' && !reduce} /></View>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} />
        </View>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} />
      </View>
      <View style={[s.topBar, { top: ins.top + 8 }]}>
        <GlassButton clear size={40} iconSize={16} icon="x" label={t('Жабу')} onPress={goBack} testID="scan-close" />
        <GlassButton clear size={40} iconSize={20} icon="help" label={t('Көмек')} onPress={() => setStage({ k: 'error', icon: 'info', title: t('Қалай сканерлеймін?'), text: t('Кассада «Medeo бойынша» деп айтыңыз. Кассир сома енгізгенде терминал экранында QR шығады — оны рамкаға келтіріңіз. Сканер істемесе, QR астындағы 4 таңбалы кодты енгізіңіз.') })} testID="scan-help" />
      </View>
      <View style={[s.title, { top: top - 96 }]} pointerEvents="none">
        <Text size={22} weight="bold" align="center" style={{ color: '#FFFFFF' }}>{t('Кассадағы QR-ды сканерлеңіз')}</Text>
        <Text size={14} align="center" style={{ color: 'rgba(255,255,255,0.75)' }}>{t('Кассир сома енгізген соң экранда QR шығады')}</Text>
      </View>
      {/* Навигация 4-раунд (Патша 2026-12-11): сканер ашық кезде де астыңғы навигация тұрады — әрекеттер оның үстінде */}
      <View style={[s.actions, { bottom: tabBarSpace(ins.bottom) + 24 }]}>
        <Action icon="flash" label={t('Фонарь')} on={torch} onPress={() => setTorch((x) => !x)} testID="scan-torch" />
        <Action icon="gallery" label={t('Галерея')} onPress={() => void fromGallery()} testID="scan-gallery" />
        <Action icon="keyboard" label={t('Код енгізу')} onPress={() => { lock.current = true; setStage({ k: 'code' }); }} testID="scan-code" />
      </View>

      <ScannerTabBar />
      {/* Растау парағы */}
      <Sheet open={stage.k === 'confirm'} onClose={again}>
        {stage.k === 'confirm' ? <ConfirmBody s={stage} bio={bio} onOk={() => void confirm(stage)} onCancel={again} /> : null}
      </Sheet>
      {/* Басқа мекеме / пакет жоқ */}
      <Sheet open={stage.k === 'other'} onClose={again}>
        {stage.k === 'other' ? (
          stage.alt ? (
            <Msg icon="alert" tone="orange" title={t('Бұл QR басқа мекеменікі')} text={tt('Бұл QR {0} кассасынан. Сізде {0}-та «{1}» пакеті бар — сол пакетпен төлейсіз бе?', [stage.info.venue.name, stage.alt.name])}
              main={tt('{0}мен төлеу', [stage.alt.name])} onMain={() => { const vm = stage.alt!; const units = stage.info.units ?? 1; setStage({ k: 'confirm', qr: stage.qr, info: stage.info, vm, units }); }} second={t('Қайта сканерлеу')} onSecond={again} />
          ) : (
            <Msg icon="pack" tone="blue" title={t('Бұл мекемеде пакетіңіз жоқ')} text={tt('{0}-та белсенді пакет табылмады. Пакет сатып алсаңыз, келесі жолы осылай төлей аласыз.', [stage.info.venue.name])}
              main={tt('{0} ұсыныстары', [stage.info.venue.name])} onMain={() => router.replace({ pathname: '/venue/[slug]', params: { slug: stage.info.venue.slug } })} second={t('Қайта сканерлеу')} onSecond={again} />
          )
        ) : null}
      </Sheet>
      {/* Қате */}
      <Sheet open={stage.k === 'error'} onClose={again}>
        {stage.k === 'error' ? <Msg icon={stage.icon} tone={stage.icon === 'info' ? 'blue' : 'orange'} title={stage.title} text={stage.text} main={t('Қайта сканерлеу')} onMain={again} second={t('Код енгізу')} onSecond={() => setStage({ k: 'code' })} /> : null}
      </Sheet>
      {/* Камераға рұқсат жоқ */}
      <Sheet open={stage.k === 'perm' || (denied && stage.k === 'scan')} onClose={goBack}>
        {/* Патша, 2026-12-01: рұқсатты осы жерден береді — жүйелік терезе; тек «қайта сұрамау» белгіленсе ғана Баптаулар */}
        <Msg icon="cameraOff" tone="violet" title={t('Камераға рұқсат жоқ')}
          text={perm?.canAskAgain !== false ? t('QR сканерлеу үшін Medeo-ға камераны пайдалануға рұқсат беріңіз. Немесе кассадағы кодты қолмен енгізіңіз.') : t('QR сканерлеу үшін Баптауларда Medeo-ға камера рұқсатын беріңіз. Немесе кассадағы кодты қолмен енгізіңіз.')}
          main={perm?.canAskAgain !== false ? t('Рұқсат беру') : t('Баптауларды ашу')}
          onMain={() => { if (perm?.canAskAgain !== false) void ask().then((r) => { if (r.granted) setStage({ k: 'scan' }); }); else void Linking.openSettings(); }}
          second={t('Код енгізу')} onSecond={() => setStage({ k: 'code' })} testID="perm-sheet" />
      </Sheet>
      {/* 4 таңбалы код */}
      <Sheet open={stage.k === 'code'} onClose={again}>
        {stage.k === 'code' ? <CodeBody onCode={async (code) => {
          try { const qr = await qrByCode(code); lock.current = false; await onQr(qr); return null; }
          catch (e) { return t(actionError(e instanceof ApiError ? e.code : 'code_not_found')); }
        }} /> : null}
      </Sheet>
      {stage.k === 'busy' ? <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none"><View style={[s.busy, { backgroundColor: c.surface }]}><Text size={15} weight="semibold">{t('Тексерілуде…')}</Text></View></View> : null}
      {pinSheet}
    </View>
  );
}

// Рамка бұрыштары (анимация №14, Патша 2026-12-01): күтуде ақырын «тыныс алады» (±3 px); код табылғанда бұрыштар
// ортаға қарай серпіліп жиырылады (кодты «ұстап алғандай») және жасылға боялады; сканерге оралғанда — орнына қайтады. UI-ағында.
const ACorner = Animated.createAnimatedComponent(Path);
function Corner({ i, r, hit, idle, inset }: { i: number; r: number; hit: SharedValue<number>; idle: SharedValue<number>; inset: number }) {
  const sx = i === 0 || i === 2 ? 1 : -1, sy = i < 2 ? 1 : -1;
  const a = useAnimatedStyle(() => {
    const d = idle.get() * 3 + hit.get() * inset;
    return { transform: [{ translateX: sx * d }, { translateY: sy * d }, { rotate: `${r}deg` }, { scale: 1 - hit.get() * 0.12 }] };
  });
  const p = useAnimatedProps(() => ({ stroke: interpolateColor(hit.get(), [0, 1], ['#FFFFFF', '#30D158']) }));
  return (
    <Animated.View style={[s.corner, i === 0 ? { left: 0, top: 0 } : i === 1 ? { right: 0, top: 0 } : i === 2 ? { left: 0, bottom: 0 } : { right: 0, bottom: 0 }, a]}>
      <Svg width={42} height={42} viewBox="0 0 42 42"><ACorner d="M2 40V22C2 11 11 2 22 2H40" strokeWidth={5} strokeLinecap="round" fill="none" animatedProps={p} /></Svg>
    </Animated.View>
  );
}

function Corners({ found }: { found: boolean }) {
  const reduce = useReducedMotion();
  const hit = useSharedValue(0), idle = useSharedValue(0);
  useEffect(() => {
    if (reduce) { idle.set(0); return; }
    idle.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(idle);
  }, [reduce, idle]);
  useEffect(() => { hit.set(reduce ? (found ? 1 : 0) : found ? withSpring(1, { damping: 11, stiffness: 260 }) : withTiming(0, { duration: 220 })); }, [found, reduce, hit]);
  return (
    <View style={StyleSheet.absoluteFill}>
      {[0, 90, 270, 180].map((r, i) => <Corner key={i} i={i} r={r} hit={hit} idle={idle} inset={FRAME * 0.14} />)}
    </View>
  );
}

function ScanLine({ run }: { run: boolean }) {
  const y = useSharedValue(0);
  useEffect(() => { if (run) y.set(withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }), -1, true)); }, [run, y]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: 24 + y.get() * (FRAME - 48) }] }));
  if (!run) return null;
  return <Animated.View style={[s.line, st]} />;
}

function Action({ icon, label, onPress, on, testID }: { icon: IconName; label: string; onPress: () => void; on?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityLabel={label} accessibilityState={on != null ? { selected: on } : undefined} onPress={onPress} style={{ alignItems: 'center', gap: 8, width: 90 }}>
      <View style={[s.act, on ? { backgroundColor: '#FFFFFF' } : null]}><Icon name={icon} size={22} color={on ? 'black' : 'onAccent'} /></View>
      <Text size={13} weight="medium" style={{ color: '#FFFFFF' }}>{label}</Text>
    </Pressable>
  );
}

function ConfirmBody({ s: st, bio, onOk, onCancel }: { s: Extract<Stage, { k: 'confirm' }>; bio: boolean; onOk: () => void; onCancel: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const { vm, units, info } = st;
  const after = vm.pack.unitsLeft - units;
  return (
    <View style={{ paddingHorizontal: 16, gap: 14 }} testID="scan-confirm">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Thumb vm={vm} size={44} r={12} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text size={17} weight="bold" numberOfLines={1}>{info.venue.name}</Text>
          <Text size={13} color="ink2" numberOfLines={1}>{info.branch.address}</Text>
        </View>
      </View>
      <View style={[s.rows, { backgroundColor: c.fill }]}>
        <KV k={t('Кассир енгізді')} v={`${vm.product || vm.name} × ${units}`} />
        <KV k={t('Пакеттен')} v={`${vm.name} · ${units} ${vm.unitWord(units)}`} />
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />
        <KV k={t('Кейін қалады')} v={`${after} ${vm.unitWord(after)} · ${tt('{0} күн', [daysLeft(vm.pack.validUntil)])}`} />
      </View>
      <Text size={13} color="ink2">{t('Растағаннан кейін бірлік пакеттен алынады. Кассирге экранды көрсетіңіз.')}</Text>
      <Pressable testID="scan-ok" onPress={onOk} style={[s.btn, { backgroundColor: c.ink }]}><Text size={17} weight="semibold" style={{ color: c.bg }}>{bio ? `${t('Растау')} · ${Platform.OS === 'ios' ? 'Face ID' : t('саусақ ізі')}` : t('Растау')}</Text></Pressable>
      <Pressable onPress={onCancel} style={[s.btn, { backgroundColor: c.fill }]}><Text size={17} weight="semibold">{t('Бас тарту')}</Text></Pressable>
    </View>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
      <Text size={14} color="ink2" style={{ flex: 1 }}>{k}</Text>
      <Text size={15} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{v}</Text>
    </View>
  );
}

function Msg({ icon, tone, title, text, main, onMain, second, onSecond, testID }: { icon: IconName; tone: 'orange' | 'blue' | 'violet'; title: string; text: string; main: string; onMain: () => void; second: string; onSecond: () => void; testID?: string }) {
  const { c } = useTheme();
  const bg = tone === 'orange' ? c.orangeSoft : tone === 'blue' ? c.blueSoft : c.violetSoft;
  const fg = tone === 'orange' ? 'orange' : tone === 'blue' ? 'blue' : 'violet';
  return (
    <View style={{ paddingHorizontal: 16, gap: 12, alignItems: 'center' }} testID={testID ?? 'scan-msg'}>
      <View style={[s.msgIc, { backgroundColor: bg }]}><Icon name={icon} size={28} color={fg} /></View>
      <Text size={22} weight="bold" align="center">{title}</Text>
      <Text size={14} color="ink2" align="center">{text}</Text>
      <Pressable testID="msg-main" onPress={onMain} style={[s.btn, { backgroundColor: c.ink, alignSelf: 'stretch' }]}><Text size={17} weight="semibold" style={{ color: c.bg }}>{main}</Text></Pressable>
      <Pressable testID="msg-second" onPress={onSecond} style={[s.btn, { backgroundColor: c.fill, alignSelf: 'stretch' }]}><Text size={17} weight="semibold">{second}</Text></Pressable>
    </View>
  );
}

function CodeBody({ onCode }: { onCode: (code: string) => Promise<string | null> }) {
  const { c } = useTheme();
  const { t } = useT();
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (v: string) => { setBusy(true); setErr(null); const e = await onCode(v); setBusy(false); if (e) { haptic.error(); shake.run(); setErr(e); setCode(''); } };
  const shake = useShake();
  return (
    <View style={{ paddingHorizontal: 16, gap: 12 }} testID="code-sheet">
      <Text size={22} weight="bold">{t('Кассадағы кодты енгізіңіз')}</Text>
      <Text size={14} color="ink2">{t('QR астындағы 4 таңбалы код — 30 секунд жарамды.')}</Text>
      <Animated.View style={shake.style}><TextInput testID="code-input" autoFocus value={code} editable={!busy} keyboardType="number-pad" maxLength={4} placeholder="0000" placeholderTextColor={c.ink3}
        onChangeText={(v) => { const d = v.replace(/\D/g, '').slice(0, 4); setCode(d); if (d.length === 4) void submit(d); }}
        style={[s.code, { backgroundColor: c.surface, color: c.ink, fontFamily: fonts.bold }]} /></Animated.View>
      {err ? <Text size={14} color="red">{err}</Text> : null}
    </View>
  );
}

/** «Төленді!» (Figma 07): толық экран жасыл, үлкен белгі, не төленді, мекеме / уақыты / қалды / түбіртек №, «Дайын». Кассир экраннан көреді. */
function Paid({ stage }: { stage: Extract<Stage, { k: 'done' }> }) {
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const { vm, out, info } = stage;
  const left = out.left;
  const [at] = useState(() => new Date().toISOString());
  const [show, setShow] = useState(true); // Патша, 2026-12-01: төлегеннен кейін бірден кассирге көрсету экраны ашылады
  return (
    <View style={[s.paid, { paddingTop: ins.top + 120, paddingBottom: ins.bottom + 24 }]} testID="scan-paid" accessibilityLiveRegion="assertive">
      <View style={s.paidIc}><Svg width={46} height={46} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke="#15803D" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg></View>
      <Text size={34} weight="bold" align="center" style={{ color: '#FFFFFF' }}>{t('Төленді!')}</Text>
      <Text size={16} weight="medium" align="center" style={{ color: 'rgba(255,255,255,0.85)' }}>{`${vm.name} · ${out.units} ${vm.unitWord(out.units)}`}</Text>
      <View style={s.paidBox}>
        <PaidRow k={t('Мекеме')} v={info.venue.name} />
        <PaidRow k={t('Уақыты')} v={`${t('Бүгін')}, ${hhmm(new Date())}`} />
        <PaidRow k={t('Қалды')} v={`${left} ${vm.unitWord(left)} · ${tt('{0} күн', [daysLeft(vm.pack.validUntil)])}`} />
        {out.receipt ? <PaidRow k={t('Түбіртек №')} v={out.receipt.no} /> : null}
      </View>
      <Pressable testID="paid-show" onPress={() => setShow(true)} style={s.paidBtn}><Text size={17} weight="semibold" style={{ color: '#15803D' }}>{t('Кассирге көрсету')}</Text></Pressable>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {out.receipt ? <Pressable testID="paid-receipt" onPress={() => router.push({ pathname: '/receipt/[no]', params: { no: out.receipt!.no } })} style={[s.paidBtn2, { flex: 1 }]}><Text size={16} weight="semibold" style={{ color: '#FFFFFF' }}>{t('Чекті көру')}</Text></Pressable> : null}
        <Pressable testID="paid-done" onPress={() => router.back()} style={[s.paidBtn2, { flex: 1 }]}><Text size={16} weight="semibold" style={{ color: '#FFFFFF' }}>{t('Дайын')}</Text></Pressable>
      </View>
      <LiveShow open={show} at={at} units={out.units} title={vm.name} venue={info.venue.name} left={left} total={vm.pack.unitsTotal} word={vm.unitWord(vm.pack.unitsTotal)} onClose={() => setShow(false)} />
    </View>
  );
}
function PaidRow({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 }}>
      <Text size={14} style={{ flex: 1, color: 'rgba(255,255,255,0.8)' }}>{k}</Text>
      <Text size={14} weight="semibold" style={{ color: '#FFFFFF' }}>{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  title: { position: 'absolute', left: 20, right: 20, gap: 6 },
  corner: { position: 'absolute' },
  line: { position: 'absolute', left: 18, right: 18, height: 2, borderRadius: 1, backgroundColor: '#22C55E' },
  actions: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 16 },
  act: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  busy: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 18 },
  rows: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
  btn: { height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  msgIc: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  code: { height: 64, borderRadius: 16, fontFamily: fonts.semibold, fontSize: 32, letterSpacing: 16, textAlign: 'center' },
  paid: { flex: 1, backgroundColor: '#15803D', paddingHorizontal: 24, gap: 14, alignItems: 'stretch' },
  paidIc: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 6 },
  paidBox: { borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.14)', paddingHorizontal: 16, paddingVertical: 10, marginTop: 6 },
  paidBtn2: { height: 48, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.16)', alignItems: 'center', justifyContent: 'center' },
  paidBtn: { height: 52, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
});
