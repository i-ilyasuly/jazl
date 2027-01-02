// Сканер — Duet 10 v1-a (Figma 834:5637 камера, 834:5678 растау; қараңғысы 834:5734 / 834:5775). Өлшемдер Figma 393 × k.
// Камера: толық экран, сырты 55% күңгірт, ортада 250 рамка (бұрыш доғасы 21,5, сызық 5); жоғарыда ✕ және ? (44, ақ 16%);
// тақырып 20 Bold + түсіндірме 13; сканер сызығы — бренд көк, жарқылмен (1,6 с жоғары↕төмен); рамка астында пакет белгісі
// «Тойымды · 3 / 4 қалды | Ауыстыру»; төменде 2 әрекет: Фонарь · Код енгізу (Галерея Figma-да алынды).
// QR оқылғанда → /v1/qr/resolve → мекемедегі пакет таңдалады → растау парағы: мекеме (✓ Мекеме расталды), «КАССИР ЕНГІЗДІ −1 донер»,
// шкала (қазір алынатын бірлік — үзік жиекпен), «Кейін 2 / 4 донер қалады», ескерту → «Face ID арқылы растау» / «Бас тарту»
// → /v1/redeem → толық экран жасыл «Төленді!».
// Қателер (тұйыққа тірелмейміз): басқа мекеменің QR-ы (сол мекемеде пакет болса — бірден ұсынамыз), пакет жоқ (мекеме ұсыныстарына),
// камераға рұқсат жоқ (Баптаулар / Код енгізу). PIN қойылған болса — PIN парағы (packs/PinSheet).
// Жылдамдық: камера бірден ашылады, QR бір рет өңделеді (қайта оқу бұғатталады), каталог пен пакеттер кэштен.
import { BlurView } from 'expo-blur';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import * as LocalAuthentication from 'expo-local-authentication';
import * as WebBrowser from 'expo-web-browser';
import { prefs } from '@/lib/prefs';
import { cameraGranted, setCameraGranted } from '@/lib/camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Linking, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolateColor, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { api, ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { formatClosedUntil } from '@/catalog/model';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { actionError, activePacks, carryUnits, daysLeft, newKey, qrByCode, redeem, resolveQr, useOrders, usePacks, useRefreshPacks, type Order, type QrInfo, type RedeemOut } from '@/packs/api';
import { Thumb } from '@/packs/PackCardParts';
import { hasBioSecret, tryBio } from '@/packs/bio';
import { usePinGate } from '@/packs/PinSheet';
import { useNow } from '@/packs/time';
import { usePackVMs, type PackVM } from '@/packs/view';
import { ScanDone } from '@/packs/ScanDone';
import { AltBody, CodeBody, EmptyBody, FailBody, OtherBody, PERM_BG, PermBody } from '@/packs/ScanSheets';
import type { OfferSize } from '@/offer/sizes';
import { BuySheet } from '@/purchase/BuySheet';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { ScannerTabBar, tabBarSpace } from '@/ui/layout/TabBar';
import { Text, TextScale } from '@/ui/primitives/Text';
import { isSafeUrl } from '@/lib/safeUrl';
import { alpha, fixed } from '@/theme/tokens';

const WHITE = fixed.white;
const GLASS = alpha(fixed.white, 0.16); // Figma: ақ 16% (камера үстіндегі дөңгелектер)
const DIM = alpha(fixed.black, 0.55);
const FRAME_STROKE = [fixed.white, fixed.scanOk]; // worklet ішінде дайын мәндер қолданылады
type Stage =
  | { k: 'scan' }
  | { k: 'busy' }
  | { k: 'confirm'; qr: string; info: QrInfo; vm: PackVM; units: number }
  | { k: 'done'; info: QrInfo; vm: PackVM; out: RedeemOut }
  | { k: 'other'; qr: string; info: QrInfo; alt: PackVM | null }
  | { k: 'error'; title: string; text: string; icon?: IconName; tips?: boolean; hideCode?: boolean }
  | { k: 'empty'; vm: PackVM }
  | { k: 'rebuy'; vm: PackVM; size: OfferSize; validDays: number }
  | { k: 'code' }
  | { k: 'pick' };

export default function Scanner() {
  const { pack: wantedId, qr: qrParam } = useLocalSearchParams<{ pack?: string; qr?: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const [perm, ask] = useCameraPermissions();
  const packsQ = usePacks();
  const ordersQ = useOrders();
  const nowMs = useNow(60_000);
  const auth = useAuth();
  const settleCountByPack = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of ordersQ.data ?? []) {
      if (o.type !== 'plan' || !(['sent', 'accepted', 'ready'] as Order['status'][]).includes(o.status) || !o.scheduledAt) continue;
      const t = Date.parse(o.scheduledAt);
      if (t >= nowMs - 3 * 3600_000 && t <= nowMs + 3 * 3600_000) m.set(o.packId, (m.get(o.packId) ?? 0) + 1);
    }
    return m;
  }, [ordersQ.data, nowMs]);
  const scannablePacks = useMemo(() => {
    const base = activePacks(packsQ.data, nowMs);
    const ids = new Set(base.map((p) => p.id));
    // Соңғы бірліктегі жоспар (#9): unitsLeft === 0 болса да, ±3 сағатта тірі жоспары бар пакет сканерде көрінеді
    const extra = (packsQ.data ?? []).filter((p) => !ids.has(p.id) && p.unitsLeft === 0 && (settleCountByPack.get(p.id) ?? 0) > 0 && Date.parse(p.validUntil) > nowMs);
    return [...base, ...extra];
  }, [packsQ.data, settleCountByPack, nowMs]);
  const vms = usePackVMs(scannablePacks);
  // Таусылған пакеттер (v3-k): осы мекемеде белсенді пакет жоқ, бірақ жақында таусылғаны бар — «Сол пакетті қайта алу»
  const usedVms = usePackVMs(packsQ.data?.filter((p) => p.status === 'used' && p.unitsLeft === 0 && (settleCountByPack.get(p.id) ?? 0) === 0));
  // Қай пакеттен шегеріледі: «Қолдану»-дан келсе — сол пакет; рамка астындағы «Ауыстыру» арқылы басқасына ауысады
  const [chosenId, setChosenId] = useState<string | undefined>(wantedId);
  const scannable = vms.filter((x) => !x.planOnly);
  const chosen = scannable.find((x) => x.pack.id === chosenId) ?? null;
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const [stage, setStage] = useState<Stage>({ k: 'scan' });
  const [torch, setTorch] = useState(false);
  const [bio, setBio] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);
  const inFlight = useRef(false);
  const idem = useRef<{ sig: string; key: string } | null>(null);

  // Биометрия: құрылғыда бапталған және Профиль → Қауіпсіздік-те өшірілмеген болса
  useEffect(() => { void prefs.get('bio').then((p) => (p === '0' ? false : LocalAuthentication.hasHardwareAsync().then((h) => (h ? LocalAuthentication.isEnrolledAsync() : false)))).then(setBio).catch(() => setBio(false)); }, []);
  useEffect(() => { if (perm) setCameraGranted(perm.granted); }, [perm?.granted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) void ask(); }, [perm?.granted, perm?.canAskAgain]); // eslint-disable-line react-hooks/exhaustive-deps
  // Сынақ/терең сілтеме: ?qr=… — сканерлегендей
  useEffect(() => { if (qrParam && packsQ.data) void onQr(qrParam); }, [qrParam, Boolean(packsQ.data)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Жапсырманы телефон камерасымен сканерлеп, қосымшаға кірмеген күйі келді: алдымен кіру, сосын осы бет қайта ашылады
  useEffect(() => { if (qrParam && auth.status === 'guest') { goBack(); auth.requireAuth(`/scanner?qr=${encodeURIComponent(qrParam)}`); } }, [qrParam, auth.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (title: string, text: string, icon?: IconName, tips?: boolean, hideCode?: boolean) => { haptic.error(); setStage({ k: 'error', title, text, icon, tips, hideCode }); };
  const closedFail = (e: ApiError, refundNote = false) => {
    const venue = typeof e.data?.venue === 'string' ? e.data.venue : null;
    const until = typeof e.data?.until === 'string' ? e.data.until : null;
    const reason = typeof e.data?.reason === 'string' ? e.data.reason : null;
    const parts: string[] = [];
    if (venue) parts.push(venue);
    if (until) parts.push(formatClosedUntil(until, lang));
    if (reason === 'closing_soon') parts.push(t('Жабылуға аз қалды'));
    else if (reason) parts.push(reason);
    if (refundNote) parts.push(t('Бірлік жұмсалған жоқ.'));
    const msg = parts.length ? parts.join(' · ') : t('Мекеменің жұмыс уақытында қайталап көріңіз');
    fail(t('Мекеме қазір жабық'), msg, 'clock', false, true);
  };
  const again = () => { lock.current = false; inFlight.current = false; setSubmitting(false); setStage({ k: 'scan' }); };
  const carryOf = (vm: PackVM) => { const n = carryUnits(packsQ.data, vm.pack.offerSlug); return { n, word: vm.unitWord(n) }; };
  const effectiveLeftOf = (vm: PackVM) => vm.pack.unitsLeft + (settleCountByPack.get(vm.pack.id) ?? 0);

  const confirmWith = (qr: string, info: QrInfo, vm: PackVM) => {
    const units = info.units ?? (info.amount && vm.unitPrice ? Math.round(info.amount / vm.unitPrice) : 1);
    const effLeft = effectiveLeftOf(vm);
    if (units > effLeft) return fail(t('Бірлік жеткіліксіз'), tt('Кассир {0} енгізді, пакетте {1} қалды.', [`${units} ${vm.unitWord(units)}`, `${effLeft} ${vm.unitWord(effLeft)}`]));
    haptic.success();
    setStage({ k: 'confirm', qr, info, vm, units });
  };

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
      if (code === 'branch_closed' && e instanceof ApiError) return closedFail(e);
      if (code && ['qr_used', 'qr_cancelled', 'qr_expired', 'branch_not_found', 'static_qr_disabled'].includes(code)) {
        return fail(t('QR қабылданбады'), t(actionError(code)));
      }
      // Duet 2 · 27 v3-i: «QR оқылмады» — себебі + 3 кеңес (фонарь, 15–20 см, QR-ды жаңарту)
      return fail(t('QR оқылмады'), t('Камера кодты тани алмады. Мыналар көмектеседі:'), undefined, true);
    }
    if (!info.valid) return fail(t('Бұл Medeo QR-ы емес'), t('Кассадағы Medeo терминалының экранындағы QR-ды сканерлеңіз.'));
    if (info.expired) return fail(t('QR-дың мерзімі өтті'), t('Кассирден жаңа QR шығаруды сұраңыз — ол 30 секунд жарамды.'), 'clock');
    const here = vms.filter((x) => x.venueSlug === info.venue.slug && !x.planOnly && (!info.offer || x.pack.offerSlug === info.offer.slug));
    const wanted = vms.find((x) => x.pack.id === chosenId);
    const preferred = here.find((x) => (settleCountByPack.get(x.pack.id) ?? 0) > 0) ?? here[0];
    const vm = here.find((x) => x.pack.id === chosenId) ?? preferred;
    if (!vm) {
      // 47-құжат №16: тек жоспармен қолданылатын белсенді пакет бар болса «пакетіңіз жоқ» демей, нақты себебін айтамыз
      const planOnlyVm = vms.find((x) => x.venueSlug === info.venue.slug && x.planOnly && (!info.offer || x.pack.offerSlug === info.offer.slug));
      if (planOnlyVm) return fail(t('Бұл пакет тек алдын ала жоспар бойынша қолданылады'), t('Тек алдын ала жоспар бойынша: әр келуге күн мен уақыт таңдайсыз'), 'clock');
      // v3-k: осы мекемедегі пакет таусылған болса — қайта алу ұсынысы; әйтпесе v3-j (басқа мекеменің QR-ы)
      const gone = usedVms.filter((x) => x.venueSlug === info.venue.slug && (!info.offer || x.pack.offerSlug === info.offer.slug))
        .sort((a, b) => Date.parse(b.pack.usedAt ?? b.pack.createdAt) - Date.parse(a.pack.usedAt ?? a.pack.createdAt))[0];
      if (gone) { haptic.warning(); return setStage({ k: 'empty', vm: gone }); }
      haptic.error();
      return setStage({ k: 'other', qr: raw, info, alt: null });
    }
    if (wanted && wanted.venueSlug !== info.venue.slug) { haptic.warning(); return setStage({ k: 'other', qr: raw, info, alt: vm }); }
    confirmWith(raw, info, vm);
  }

  const confirm = async (s: Extract<Stage, { k: 'confirm' }>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    if (bio) {
      // PIN қойылған және биометрия құпиясы бар — бір рет саусақ/бет: сервер токенін де алады (PIN парағы шықпайды)
      if (await hasBioSecret()) {
        const b = await tryBio(t('Бірлікті жұмсауды растау'), t('Бас тарту'));
        if (b === 'cancel' || b === 'locked') {
          if (b === 'locked') fail(t('Қате'), t('Тым көп қате. Біраз уақыттан кейін қайталаңыз'));
          inFlight.current = false; setSubmitting(false); return;
        }
      } else {
        const r = await LocalAuthentication.authenticateAsync({ promptMessage: t('Бірлікті жұмсауды растау'), cancelLabel: t('Бас тарту') }).catch(() => ({ success: false }));
        if (!r.success) { inFlight.current = false; setSubmitting(false); return; }
      }
    }
    setStage({ k: 'busy' });
    const sig = `${s.vm.pack.id}|${s.qr}|${s.units}`;
    const key = idem.current?.sig === sig ? idem.current.key : newKey();
    idem.current = { sig, key };
    const settleN = settleCountByPack.get(s.vm.pack.id) ?? 0;
    const effLeft = s.vm.pack.unitsLeft + settleN;
    const afterLeft = Math.max(0, effLeft - s.units);
    gate(async () => {
      const out = await redeem({ packId: s.vm.pack.id, qr: s.qr, units: s.units, idempotencyKey: key });
      inFlight.current = false;
      setSubmitting(false);
      idem.current = null;
      haptic.success();
      setStage({ k: 'done', info: s.info, vm: s.vm, out });
      void refresh();
    }, (e) => {
      inFlight.current = false;
      setSubmitting(false);
      const isApi = e instanceof ApiError;
      const code = isApi ? e.code : undefined;
      if (isApi && e.status >= 400 && e.status < 500) idem.current = null;
      void refresh();
      if (code === 'other_venue') return setStage({ k: 'other', qr: s.qr, info: s.info, alt: null });
      if (code === 'branch_closed' && isApi) return closedFail(e, true);
      if (!isApi) return fail(t('Байланыс үзілді'), t('Бірлік жұмсалған болуы мүмкін — пакетіңізді жаңартып тексеріңіз. Қайталап көрсеңіз, екі рет шегерілмейді.'));
      fail(t('Төлем өтпеді'), `${t(actionError(code))}. ${t('Бірлік жұмсалған жоқ.')}`);
    }, {
      title: t('Бірлікті жұмсау'),
      pill: { text: `${s.vm.name} · ${s.units} ${s.vm.unitWord(s.units)} · ${s.vm.venueName}`, photo: s.vm.photo },
      note: tt('Қалған: {0} / {1} {2} → {3} / {1}', [effLeft, s.vm.pack.unitsTotal, s.vm.unitWord(s.vm.pack.unitsTotal), afterLeft]),
      onCancel: () => { inFlight.current = false; setSubmitting(false); setStage(s); },
    });
  };

  // Duet 2 · 10 v2-c «Дайын!» + 28 v3-l бағалау парағы (packs/ScanDone)
  if (stage.k === 'done') return <ScanDone vm={stage.vm} out={stage.out} venue={stage.info.venue.name} address={stage.info.branch.address} />;

  // Рұқсат бұрын берілсе (lib/camera — қосымша ашылғанда білінген) — хук жауабын күтпей бірден камера
  const showCam = (perm ? perm.granted : cameraGranted() === true) && Platform.OS !== 'web';
  // Duet 2 · 27 v3-f/g: камераға рұқсат жоқ — сканер ішінде толық экран (рамкасыз, навигациясыз); «Кодты қолмен енгізу» әрқашан бар
  const noCam = Boolean(perm && !perm.granted && Platform.OS !== 'web' && !qrParam);
  const permDenied = Boolean(perm && !perm.canAskAgain);
  // Тік орналасу (Figma, күй жолағы 54): ✕/? — ins.top+4, тақырып — +96, рамка — +201 (250), пакет белгісі — рамкадан 20 төмен (42),
  // әрекеттер — навигациядан 24 жоғары (77). Аласа экранда рамка мен тақырып әрекеттерге соқтықпас үшін жоғары ығысады.
  const FRAME = sc(250, k);
  const actTop = height - tabBarSpace(ins.bottom) - sc(24 + 77, k);
  const top = Math.max(ins.top + sc(60, k), Math.min(ins.top + sc(201, k), actTop - sc(20 + 42 + 16, k) - FRAME));
  const left = (width - FRAME) / 2;
  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: noCam ? PERM_BG : fixed.black }} testID="scanner">
      {noCam ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: ins.top + sc(permDenied ? 192 : 225, k) }}>
          <PermBody denied={permDenied}
            onAllow={() => void ask().then((r) => { if (r.granted) setStage({ k: 'scan' }); })}
            onSettings={() => void Linking.openSettings()}
            onCode={() => { lock.current = true; setStage({ k: 'code' }); }} />
        </View>
      ) : null}
      {noCam ? null : <>
      {showCam ? (
        <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={stage.k === 'scan' ? (r) => void onQr(r.data) : undefined} />
      ) : null}
      {/* Күңгірт сырт (55%) және рамка */}
      <View style={[StyleSheet.absoluteFill]} pointerEvents="none">
        <View style={{ height: top, backgroundColor: DIM }} />
        <View style={{ flexDirection: 'row', height: FRAME }}>
          <View style={{ width: left, backgroundColor: DIM }} />
          <View style={{ width: FRAME }} testID="scan-frame"><Corners found={stage.k === 'busy' || stage.k === 'confirm'} size={FRAME} k={k} /><ScanLine run={stage.k === 'scan' && !reduce} size={FRAME} k={k} /></View>
          <View style={{ flex: 1, backgroundColor: DIM }} />
        </View>
        <View style={{ flex: 1, backgroundColor: DIM }} />
      </View>
      </>}
      <View style={[s.topBar, { top: ins.top + sc(4, k), left: sc(16, k), right: sc(16, k) }]}>
        <Round size={sc(44, k)} label={t('Жабу')} onPress={goBack} testID="scan-close">
          <Svg width={sc(22, k)} height={sc(22, k)} viewBox="0 0 22 22"><Path d="M5.5 5.5L16.5 16.5M16.5 5.5L5.5 16.5" stroke={WHITE} strokeWidth={1.83} strokeLinecap="round" fill="none" /></Svg>
        </Round>
        <Round size={sc(44, k)} label={t('Көмек')} testID="scan-help"
          onPress={() => setStage({ k: 'error', icon: 'info', title: t('Қалай сканерлеймін?'), text: t('Кассада «Medeo бойынша» деп айтыңыз. Кассир сома енгізгенде терминал экранында QR шығады — оны рамкаға келтіріңіз. Сканер істемесе, QR астындағы 4 таңбалы кодты енгізіңіз.') })}>
          <Svg width={sc(22, k)} height={sc(22, k)} viewBox="0 0 22 22">
            <Circle cx={11} cy={11} r={7.79} stroke={WHITE} strokeWidth={1.65} fill="none" />
            <Path d="M9 8.9C9 7.8 9.9 7 11 7C12.1 7 13 7.8 13 8.8C13 9.7 12.4 10.1 11.8 10.5C11.3 10.8 11 11.2 11 11.8V12.2M11 14.9H11.01" stroke={WHITE} strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Round>
      </View>
      {noCam ? null : <>
      {/* Тақырып: Figma-да мәтін өрісі 15 px солға ығысқан — рамкамен бір осьте болу үшін ортаға тураланды */}
      <View style={[s.title, { top: top - sc(105, k), left: sc(20, k), right: sc(20, k), gap: sc(10, k) }]} pointerEvents="none">
        <Text exact size={20} weight="bold" align="center" style={{ color: WHITE }}>{t('Кассадағы QR-ды сканерлеңіз')}</Text>
        <Text exact size={13} align="center" style={{ color: alpha(fixed.white, 0.75) }}>{t('Кассир сома енгізген соң экранда QR шығады')}</Text>
      </View>
      {chosen ? (
        <View style={[s.pillWrap, { top: top + FRAME + sc(20, k) }]} pointerEvents="box-none">
          <Pressable testID="scan-pack" accessibilityRole="button" accessibilityLabel={`${chosen.name}. ${t('Ауыстыру|ctx:pack')}`} scaleTo={0.97}
            onPress={() => { lock.current = true; setStage({ k: 'pick' }); }}
            style={[s.pill, { paddingVertical: sc(6, k), paddingLeft: sc(6, k), paddingRight: sc(14, k), gap: sc(8, k) }]}>
            <View style={[s.pillPhoto, { width: sc(28, k), height: sc(28, k) }]}>
              {chosen.photo ? <Image source={{ uri: chosen.photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={chosen.pack.id} />
                : <Icon name={KIND_ICON[chosen.kind]} size={sc(16, k)} color="black" />}
            </View>
            <Text type="caption" numberOfLines={1} style={{ color: WHITE, flexShrink: 1 }}>{`${chosen.name} · ${tt('{0} / {1} қалды', [chosen.pack.unitsLeft, chosen.pack.unitsTotal])}`}</Text>
            <View style={{ width: 1, height: sc(14, k), backgroundColor: alpha(fixed.white, 0.3) }} />
            <Text type="bodyStrong" numberOfLines={1} style={{ color: WHITE }}>{t('Ауыстыру|ctx:pack')}</Text>
          </Pressable>
        </View>
      ) : null}
      {/* Навигация 4-раунд (Патша 2026-12-11): сканер ашық кезде де астыңғы навигация тұрады — әрекеттер оның үстінде */}
      <View style={[s.actions, { bottom: tabBarSpace(ins.bottom) + sc(24, k), gap: sc(44, k) }]}>
        <Action icon="flash" label={t('Фонарь')} on={torch} onPress={() => setTorch((x) => !x)} testID="scan-torch" k={k} />
        <Action icon="keyboard" label={t('Код енгізу')} onPress={() => { lock.current = true; setStage({ k: 'code' }); }} testID="scan-code" k={k} />
      </View>

      <ScannerTabBar />
      </>}
      {/* Растау парағы */}
      <Sheet open={stage.k === 'confirm'} onClose={again}>
        {stage.k === 'confirm' ? <ConfirmBody s={stage} bio={bio} busy={submitting} settleN={settleCountByPack.get(stage.vm.pack.id) ?? 0} onOk={() => void confirm(stage)} onCancel={again} /> : null}
      </Sheet>
      {/* Басқа мекеме (v3-j) / таңдалған пакет басқа мекемеде, бірақ осында да пакет бар */}
      <Sheet open={stage.k === 'other'} onClose={again} bg="dBg" corner={28}>
        {stage.k === 'other' ? (
          stage.alt ? (
            <AltBody venue={stage.info.venue.name} alt={stage.alt} onScan={again}
              onPay={() => confirmWith(stage.qr, stage.info, stage.alt!)} />
          ) : (
            <OtherBody venue={stage.info.venue} mine={chosen && chosen.venueSlug !== stage.info.venue.slug ? chosen : null} onScan={again}
              onOffer={(slug) => router.replace({ pathname: '/offer/[slug]', params: { slug } })}
              onVenue={() => router.replace({ pathname: '/venue/[slug]', params: { slug: stage.info.venue.slug } })} />
          )
        ) : null}
      </Sheet>
      {/* Пакет таусылды (v3-k) → қайта алу: төлем парағы сол жерде ашылады */}
      <Sheet open={stage.k === 'empty'} onClose={again} bg="dBg" corner={28}>
        {stage.k === 'empty' ? <EmptyBody vm={stage.vm} onSkip={goBack} onBuy={(size, validDays) => setStage({ k: 'rebuy', vm: stage.vm, size, validDays })} /> : null}
      </Sheet>
      {stage.k === 'rebuy' ? (
        <BuySheet open onClose={again} size={stage.size} carry={carryOf(stage.vm)}
          offer={{ slug: stage.vm.pack.offerSlug, name: stage.vm.name, venueName: stage.vm.venueName, kind: stage.vm.kind, photo: stage.vm.photo, validDays: stage.validDays, qtyWord: stage.vm.unitWord(stage.size.units), installment: null, planOnly: stage.vm.planOnly }} />
      ) : null}
      {/* Қате (v3-i: QR оқылмады — кеңестермен; басқалары — сол үлгіде, кеңессіз) */}
      <Sheet open={stage.k === 'error'} onClose={again} bg="dBg" corner={28}>
        {stage.k === 'error' ? <FailBody title={stage.title} text={stage.text} icon={stage.icon} tone={stage.icon === 'info' ? 'info' : 'warning'} tips={stage.tips} hideCode={stage.hideCode}
          onScan={again} onCode={() => setStage({ k: 'code' })} /> : null}
      </Sheet>
      {/* 4 таңбалы код (v3-h) */}
      <Sheet open={stage.k === 'code'} onClose={again} bg="dBg" corner={28}>
        {stage.k === 'code' ? <CodeBody pack={chosen} onCode={async (code) => {
          try { const qr = await qrByCode(code); lock.current = false; await onQr(qr); return null; }
          catch (e) {
            if (e instanceof ApiError && e.code === 'branch_closed') { closedFail(e); return null; }
            return t(actionError(e instanceof ApiError ? e.code : 'code_not_found'));
          }
        }} /> : null}
      </Sheet>
      {/* Пакетті ауыстыру: белсенді пакеттер (тек жоспарлы пакеттерсіз); таңдалғаны — бренд жұмсақ фоны + ✓ */}
      <Sheet open={stage.k === 'pick'} onClose={again}>
        {stage.k === 'pick' ? (
          <View style={{ gap: sc(12, k) }} testID="pick-sheet">
            <Text type="h3" accessibilityRole="header">{t('Пакетті таңдаңыз')}</Text>
            <View style={{ gap: sc(8, k) }} accessibilityRole="radiogroup">
              {scannable.map((x) => {
                const on = x.pack.id === chosen?.pack.id;
                return (
                  <Pressable key={x.pack.id} testID={`pick-${x.pack.id}`} accessibilityRole="radio" accessibilityState={{ checked: on }} scaleTo={0.98}
                    onPress={() => { setChosenId(x.pack.id); again(); }}
                    style={[s.pickRow, { backgroundColor: c.dSurface, borderWidth: 1.5, borderColor: on ? c.accent : 'transparent', borderRadius: sc(16, k), padding: sc(12, k), gap: sc(12, k) }]}>
                    <Thumb vm={x} size={sc(44, k)} r={sc(12, k)} />
                    <View style={{ flex: 1, gap: sc(2, k) }}>
                      <Text type="bodyStrong" color={on ? 'accentInk' : 'ink'} numberOfLines={1}>{x.name}</Text>
                      <Text type="caption" color="ink2" numberOfLines={1}>{[x.venueName, tt('{0} / {1} қалды', [x.pack.unitsLeft, x.pack.unitsTotal])].filter(Boolean).join(' · ')}</Text>
                    </View>
                    {on ? <Icon name="checkBold" size={sc(20, k)} color="accent" /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </Sheet>
      {stage.k === 'busy' ? <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none"><View style={[s.busy, { backgroundColor: c.elevated, borderRadius: sc(12, k), paddingVertical: sc(12, k), paddingHorizontal: sc(18, k) }]}><Text type="bodyStrong">{t('Тексерілуде…')}</Text></View></View> : null}
      {pinSheet}
    </View>
    </TextScale.Provider>
  );
}

const KIND_ICON = { food: 'burger', coffee: 'cup', hair: 'scissors' } as const;

/** Камера үстіндегі дөңгелек батырма (Figma: 44, ақ 16%) */
function Round({ size, label, onPress, testID, children }: { size: number; label: string; onPress: () => void; testID?: string; children: ReactNode }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} scaleTo={0.94}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: GLASS, alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Pressable>
  );
}

// Рамка бұрыштары (анимация №14, Патша 2026-12-01): күтуде ақырын «тыныс алады» (±3 px); код табылғанда бұрыштар
// ортаға қарай серпіліп жиырылады (кодты «ұстап алғандай») және жасылға боялады; сканерге оралғанда — орнына қайтады. UI-ағында.
const ACorner = Animated.createAnimatedComponent(Path);
// Бұрыш (Figma «Рамка» векторы): сызық ортасы рамка шетінен 2,5, доға радиусы 21,5, иығы бұрыштан 33,5 — 39×39 ұяшықта
const CORNER = 39;
function Corner({ i, r, hit, idle, inset, box }: { i: number; r: number; hit: SharedValue<number>; idle: SharedValue<number>; inset: number; box: number }) {
  const sx = i === 0 || i === 2 ? 1 : -1, sy = i < 2 ? 1 : -1;
  const a = useAnimatedStyle(() => {
    const d = idle.get() * 3 + hit.get() * inset;
    return { transform: [{ translateX: sx * d }, { translateY: sy * d }, { rotate: `${r}deg` }, { scale: 1 - hit.get() * 0.12 }] };
  });
  const p = useAnimatedProps(() => ({ stroke: interpolateColor(hit.get(), [0, 1], FRAME_STROKE) }));
  return (
    <Animated.View style={[s.corner, i === 0 ? { left: 0, top: 0 } : i === 1 ? { right: 0, top: 0 } : i === 2 ? { left: 0, bottom: 0 } : { right: 0, bottom: 0 }, a]}>
      <Svg width={box} height={box} viewBox={`0 0 ${CORNER} ${CORNER}`}><ACorner d="M2.5 36V24A21.5 21.5 0 0 1 24 2.5H36" strokeWidth={5} strokeLinecap="round" fill="none" animatedProps={p} /></Svg>
    </Animated.View>
  );
}

function Corners({ found, size, k }: { found: boolean; size: number; k: number }) {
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
      {[0, 90, 270, 180].map((r, i) => <Corner key={i} i={i} r={r} hit={hit} idle={idle} inset={size * 0.14} box={sc(CORNER, k)} />)}
    </View>
  );
}

// Сканер сызығы (Figma): рамка ішінде шеттен 20, биіктігі 2, бренд көк + көк жарқыл (10, 80%); 1,6 с жоғары↕төмен
function ScanLine({ run, size, k }: { run: boolean; size: number; k: number }) {
  const y = useSharedValue(0);
  useEffect(() => { if (run) y.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true)); }, [run, y]);
  const pad = sc(24, k);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: pad + y.get() * (size - 2 * pad) }] }));
  if (!run) return null;
  return <Animated.View testID="scan-line" style={[s.line, { left: sc(20, k), right: sc(20, k), backgroundColor: fixed.scanLine, boxShadow: `0 0 10px ${alpha(fixed.scanGlow, 0.8)}` }, st]} />;
}

// Әрекет (Figma): дөңгелек 56, ақ 16% + артындағы бұлдыр 16 (iOS), белгіше 24; астында 12 Medium, аралығы 6
function Action({ icon, label, onPress, on, testID, k }: { icon: IconName; label: string; onPress: () => void; on?: boolean; testID?: string; k: number }) {
  const d = sc(56, k);
  return (
    <Pressable testID={testID} accessibilityLabel={label} accessibilityState={on != null ? { selected: on } : undefined} onPress={onPress} style={{ alignItems: 'center', gap: sc(6, k) }}>
      <View style={{ width: d, height: d, borderRadius: d / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: on ? WHITE : GLASS }}>
        {Platform.OS === 'ios' && !on ? <BlurView intensity={16} tint="dark" style={StyleSheet.absoluteFill} /> : null}
        <Icon name={icon} size={sc(24, k)} color={on ? 'black' : 'onAccent'} />
      </View>
      <Text exact size={12} weight="medium" style={{ color: WHITE }}>{label}</Text>
    </Pressable>
  );
}

// Растау парағы (Figma 834:5678): мекеме (фото 48 · H3 · ✓ Мекеме расталды · мекенжай) → «КАССИР ЕНГІЗДІ» карточкасы → ескерту → батырмалар
function ConfirmBody({ s: st, bio, busy, settleN, onOk, onCancel }: { s: Extract<Stage, { k: 'confirm' }>; bio: boolean; busy: boolean; settleN: number; onOk: () => void; onCancel: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const { vm, units, info } = st;
  const total = vm.pack.unitsTotal;
  const effLeft = vm.pack.unitsLeft + settleN;
  const after = Math.max(0, effLeft - units);
  const ok = bio ? (Platform.OS === 'ios' ? t('Face ID арқылы растау') : t('Саусақ ізімен растау')) : t('Растау');
  return (
    <View style={{ marginTop: sc(2, k), gap: sc(16, k) }} testID="scan-confirm">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(12, k) }}>
        <Thumb vm={vm} size={sc(48, k)} r={sc(12, k)} />
        <View style={{ flex: 1, gap: sc(3, k) }}>
          <Text type="h3" numberOfLines={1}>{info.venue.name}</Text>
          {/* QR Medeo кілтімен қол қойылған және тексерілді — мекеме шынайы. Касса нөмірін сервер әзірге бермейді (Figma: «· касса 1») */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(4, k) }} testID="scan-verified">
            <View style={{ width: sc(14, k), height: sc(14, k), borderRadius: 999, backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={sc(9.8, k)} height={sc(9.8, k)} viewBox="0 0 9.8 9.8"><Path d="M2.45 5.08L4.08 6.72L7.35 3.05" stroke={c.dOnAccent} strokeWidth={1.14} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
            </View>
            <Text type="caption" color="success" numberOfLines={1}>{t('Мекеме расталды')}</Text>
          </View>
          {info.branch.address ? <Text type="caption" color="ink3" numberOfLines={1}>{info.branch.address}</Text> : null}
        </View>
      </View>
      <View style={{ backgroundColor: c.dSurface, borderRadius: sc(16, k), padding: sc(16, k), gap: sc(12, k) }} testID="scan-units">
        <Text type="micro" color="ink3" style={{ textTransform: 'uppercase' }}>{info.sticker || info.kind === 'static' ? t('Пакеттен шегеріледі') : t('Кассир енгізді')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: sc(8, k) }}>
          <Text type="h1" numberOfLines={1} style={{ flexShrink: 0 }}>{`\u2212${units} ${vm.unitWord(units)}`}</Text>
          {vm.product ? <Text type="body" color="ink2" numberOfLines={1} style={{ flexShrink: 1, marginBottom: sc(1, k) }}>{vm.product}</Text> : null}
        </View>
        <TakeBar total={total} left={effLeft} take={units} k={k} />
        <View style={{ flexDirection: 'row', gap: sc(8, k) }}>
          <Text type="caption" color="ink2" style={{ flex: 1 }}>{tt('Кейін {0} / {1} {2} қалады', [after, total, vm.unitWord(total)])}</Text>
          <Text type="caption" color="ink2">{tt('{0} күн', [daysLeft(vm.pack.validUntil)])}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(8, k) }}>
        <Icon name="info" size={sc(18, k)} color="ink3" />
        <Text type="caption" color="ink2" style={{ flex: 1 }}>{t('Ақша төленбейді. Растаған соң экранды кассирге көрсетіңіз.')}</Text>
      </View>
      <View style={{ gap: sc(4, k) }}>
        <Button testID="scan-ok" title={ok} disabled={busy} loading={busy} onPress={onOk} />
        <Button testID="scan-cancel" title={t('Бас тарту')} variant="ghost" disabled={busy} onPress={onCancel} />
      </View>
    </View>
  );
}

/** Шкала (Figma «Бірліктер», 8 биік, бұрыш 4, аралық 4): кейін қалатыны — accent, қазір алынатыны — accentSoft + 1,5 үзік accent жиек,
 *  жұмсалғаны — line. 20-дан көп бірлікте — бір тұтас жолақ, үлестерімен */
function TakeBar({ total, left, take, k }: { total: number; left: number; take: number; k: number }) {
  const { c } = useTheme();
  const after = Math.max(0, left - take);
  const h = sc(8, k), r = sc(4, k);
  if (total <= 20) {
    return (
      <View style={{ flexDirection: 'row', gap: sc(4, k) }}>
        {Array.from({ length: total }, (_, i) => {
          const kind = i < after ? 'keep' : i < left ? 'take' : 'used';
          return <View key={i} style={[{ flex: 1, height: h, borderRadius: r, backgroundColor: kind === 'keep' ? c.accent : kind === 'take' ? c.accentSoft : c.off },
            kind === 'take' ? { borderWidth: 1.5, borderColor: c.accent, borderStyle: 'dashed' } : null]} />;
        })}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', height: h, borderRadius: r, overflow: 'hidden', backgroundColor: c.off }}>
      <View style={{ flex: after, backgroundColor: c.accent }} />
      <View style={{ flex: Math.min(take, left), backgroundColor: c.accentSoft, borderWidth: 1.5, borderColor: c.accent, borderStyle: 'dashed', borderRadius: r }} />
      <View style={{ flex: Math.max(0, total - left) }} />
    </View>
  );
}

const s = StyleSheet.create({
  topBar: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between' },
  title: { position: 'absolute' },
  corner: { position: 'absolute' },
  line: { position: 'absolute', top: 0, height: 2, borderRadius: 1 },
  actions: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' },
  pillWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, backgroundColor: alpha(fixed.black, 0.5), borderWidth: 1, borderColor: alpha(fixed.white, 0.16), maxWidth: '100%' },
  pillPhoto: { borderRadius: 999, overflow: 'hidden', backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center' },
  pickRow: { flexDirection: 'row', alignItems: 'center' },
  busy: {},
});
