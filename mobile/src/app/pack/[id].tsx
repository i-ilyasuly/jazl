// Пакет беті — Duet 11 v1-a (Figma 834:5931). Барлық өлшем × k (k = ені / 393 ≤ 1, TextScale + sc) — 360-та Figma-ның дәл кішірейтілгені.
// Беттің мәтіндері Duet рөлдеріне байланбаған — Figma-дағы нақты өлшем (exact): 20/17/15/13, сан «3 / 4» 40 Bold −2,5%.
// навбар 52 ($bg; ‹ және ⋯ — 44 $surface дөңгелек; «Пакет» 17 SemiBold) → бас карточка ($surface, бұрыш 16, шегініс 16, аралық 14):
// фото 64 (бұрыш 12), атауы 20 Bold, «4 донер · 30 күн» 13, мекеме › 13 SemiBold, «Белсенді» (successSoft, бұрыш 8); сызық; «3 / 4» + «донер қалды» 15;
// шкала 8 (accent / line); «22.12 дейін · 24 күн қалды» 13; қалай қолдану — infoSoft, бұрыш 12, 13/19 →
// «Пайдалану тарихы» (нүкте: қолдану — accent, сатып алу — ink3) → «Ақпарат» (бағасы, төлем тәсілі, чек ›) → «Автожаңарту» (Duet ауыстырғышы)
// → көмек (баға беру, шағым) → төменде бір негізгі батырма «Қолдану» (elevated жолақ; тәсілін Пайдалану парағы таңдатады).
// Күйлер (К1 ≤ 3 күн, К2 толық пайдаланылды, К3 мерзімі өтті, К4 ақшаны қайтару, К6 пакет жабылды — қалғаны күйді, К7 қайта алу жабық) — осы беттің тілімен (Duet түстері, сары — шұғылдық).
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { api, ApiError } from '@/api';
import { useAppConfig } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { byLang, money, useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { haptic } from '@/lib/haptics';
import { openLegal } from '@/lib/links';
import { goBack } from '@/lib/nav';
import { isSafeUrl } from '@/lib/safeUrl';
import { actionError, burnedUnits, canRefund, carryOpen, daysLeft, extendPack, packState, ratePack, refundPack, RING_CARD, ringTone, usePackEvents, usePacks, useRefreshPacks, type ExtendCard, type PackEvent } from '@/packs/api';
import { Stars, Thumb, Units } from '@/packs/PackCardParts';
import { usePinGate } from '@/packs/PinSheet';
import { dayMonth, ddmm, wall, when } from '@/packs/time';
import { useUse } from '@/packs/UseSheet';
import { canRebuy, usePackVM } from '@/packs/view';
import { usePurchases } from '@/profile/api';
import { newKey as newPayKey, useCards, usePayConfig } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type ColorName, alpha, fixed } from '@/theme/tokens';
import { Button } from '@/ui/primitives/Button';
import { HoldButton } from '@/ui/primitives/HoldButton';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { Pressable } from '@/ui/primitives/Pressable';
import { RollNumber } from '@/ui/motion/RollNumber';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text, TextScale } from '@/ui/primitives/Text';
import { Toggle } from '@/ui/primitives/Toggle';

export default function PackScreen() {
  const k = usePageScale();
  return <TextScale.Provider value={k}><PackPage k={k} /></TextScale.Provider>;
}

function PackPage({ k }: { k: number }) {
  const { id, rate: rateParam } = useLocalSearchParams<{ id: string; rate?: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const { status, requireAuth } = useAuth();
  const z = (n: number) => sc(n, k);
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const packsQ = usePacks();
  const pack = packsQ.data?.find((p) => p.id === id);
  const vm = usePackVM(pack);
  const events = usePackEvents(id);
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const { start, sheet: useSheet } = useUse();
  // Төлем тәсілі (Figma «Ақпарат»): сатып алу тарихынан осы пакеттің төлемі табылса ғана көрінеді (мыс. «Visa •• 4417», «Kaspi Pay»)
  const purchases = usePurchases();
  const bought = useMemo(() => purchases.data?.pages.flatMap((p) => p?.items ?? []).find((x) => x?.packId === id) ?? null, [purchases.data, id]);
  const paidWith = bought?.label ?? null;
  const bonusOn = useFeature('bonus');
  const canExtendFree = useFeature('extendFree');
  const canExtendPaid = useFeature('extendPaid');
  // rate=1 — ұсыныс бетіндегі «Бірінші болып бағалау»: бағалау парағы бірден ашылады
  const cards = useCards();
  const payCfg = usePayConfig();
  const [renewSet, setRenew] = useState<boolean | null>(null);
  const [sheet, setSheet] = useState<null | 'more' | 'refund' | 'extend' | 'complain' | 'why'>(rateParam === '1' ? 'more' : null);
  const [extDays, setExtDays] = useState<7 | 14 | 30 | null>(null);
  const [extCardKey, setExtCardKey] = useState<string>('halyk');
  const extKey = useRef(newPayKey());
  const [stars, setStars] = useState(0);
  const [busy, setBusy] = useState(false);
  const [nowMs] = useState(() => Date.now());
  const padB = Math.max(ins.bottom, z(34));
  const barH = 1 + z(12) + z(52) + padB;

  if (status !== 'signedIn') {
    return (
      <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top }} testID="pack-guest">
        <Nav title={t('Пакет')} />
        <View style={{ padding: z(24), alignItems: 'center', gap: z(12) }}>
          <Text type="h2" align="center">{t('Көру үшін кіріңіз')}</Text>
          <Button title={t('Кіру')} onPress={() => requireAuth(`/pack/${encodeURIComponent(id ?? '')}`)} />
        </View>
      </View>
    );
  }
  if (!pack || !vm) {
    return (
      <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top }} testID="pack-loading">
        <Nav title={t('Пакет')} />
        <View style={{ paddingHorizontal: z(8), paddingTop: z(6), gap: z(8) }}><Skeleton height={z(320)} radius={z(16)} /><Skeleton height={z(165)} radius={z(16)} /></View>
        {packsQ.data && !pack ? <Text type="body" color="ink2" align="center">{t('Пакет табылмады')}</Text> : null}
      </View>
    );
  }

  const st = packState(pack);
  const d = daysLeft(pack.validUntil);
  const until = wall(pack.validUntil);
  const refundable = canRefund(pack);
  const offerCanExtend = pack.offer?.extend !== false;
  const extendLeft = pack.extendLeft ?? 60;
  const freeWindow = (st === 'active' && d <= 5) || st === 'soon' || st === 'expired';
  const paidWindow = st === 'active' || st === 'soon' || st === 'expired';
  const canFreeNow = canExtendFree && offerCanExtend && freeWindow && !pack.freeExtendUsed && extendLeft >= 7;
  const canPaid14 = canExtendPaid && offerCanExtend && paidWindow && extendLeft >= 14;
  const canPaid30 = canExtendPaid && offerCanExtend && paidWindow && extendLeft >= 30;
  const canPaidNow = canPaid14 || canPaid30;
  const extOpts: { days: 7 | 14 | 30; price: number }[] = [
    ...(canFreeNow ? [{ days: 7 as const, price: 0 }] : []),
    ...(canPaid14 ? [{ days: 14 as const, price: 1000 }] : []),
    ...(canPaid30 ? [{ days: 30 as const, price: 2000 }] : []),
  ];
  const selExt = extOpts.find((o) => o.days === extDays) ?? extOpts[0] ?? null;
  const extendable = extOpts.length > 0;
  const halykExtend = Boolean(payCfg.data?.hosted?.some((h) => h.id === 'halyk'));
  const extWays: { key: string; label: string; card?: ExtendCard }[] = [
    ...(cards.data ?? []).map((x) => ({ key: `saved:${x.id}`, label: `${x.brand} •• ${x.last4}`, card: { id: x.id } })),
    ...(halykExtend ? [{ key: 'halyk', label: t('Банк картасы') + ' · Halyk', card: { hosted: true, provider: 'halyk' as const } }] : []),
    ...(!payCfg.data?.live && !halykExtend ? [{ key: 'test', label: t('Сынақ төлемі') }] : []),
  ];
  const selWay = extWays.find((w) => w.key === extCardKey) ?? extWays[0] ?? null;
  const openExtend = () => {
    extKey.current = newPayKey();
    setExtDays(extOpts[0]?.days ?? null);
    setExtCardKey(extWays[0]?.key ?? 'halyk');
    setSheet('extend');
  };
  const rated = pack.rated ?? stars;
  // Қалған бірлік көше алса — «Қайта алу» беті (Figma 20 R1), әйтпесе ұсыныс беті
  const rebuy = canRebuy(vm);
  const again = () => (rebuy && carryOpen(pack) ? router.push({ pathname: '/rebuy/[pack]', params: { pack: pack.id } }) : router.push({ pathname: '/offer/[slug]', params: { slug: pack.offerSlug } }));
  // Автожаңарту (сервер: POST /v1/packs/:id/auto-renew; src/autoRenew.ts): пакет біткенде сақталған картадан сол көлем қайта алынады.
  // Қосу үшін сақталған карта керек; өшірсе — бір сұрақ (себеп, міндетті емес: /v1/feedback renew_off).
  const renewOn = renewSet ?? Boolean(pack.autoRenew);
  const offerActive = !pack.offer || (pack.offer.status === 'active' && (!pack.offer.venueStatus || pack.offer.venueStatus === 'active'));
  const card = cards.data?.[0];
  const renewCard = renewOn ? (renewSet === true && !pack.autoRenew ? card : pack.autoRenewCard ?? null) : card;
  const renewPrice = pack.autoRenewPrice ?? vm.price;
  const toggleRenew = async (on: boolean) => {
    if (on && !offerActive) { toast(t('Бұл ұсыныс қазір жабық — автожаңартуды қосу мүмкін емес'), 'error'); return; }
    if (on && !card) { toast(t('Алдымен картаны сақтаңыз')); router.push('/cards'); return; }
    setRenew(on);
    try {
      await api.post(`/v1/packs/${encodeURIComponent(pack.id)}/auto-renew`, on ? { on, cardId: card?.id } : { on });
      haptic.success(); void refresh();
      toast(on ? tt('Автожаңарту қосылды · {0}', [`${card?.brand} •• ${card?.last4}`]) : t('Автожаңарту өшірілді'));
      if (!on) setSheet('why');
    } catch (e) {
      setRenew(!on); haptic.error();
      const msg = e instanceof ApiError && e.code === 'pack_finished' ? t('Біткен пакетте қосылмайды — «Қайта алу» арқылы алыңыз')
        : e instanceof ApiError && (e.code === 'offer_unavailable' || e.code === 'card_unavailable') ? t(actionError(e.code))
          : e instanceof ApiError && e.code === 'price_changed' ? t('Баға өзгерген — «Қайта алу» арқылы жаңа бағаны көріңіз')
            : t('Сақталмады. Қайталап көріңіз');
      toast(msg, 'error');
    }
  };
  const why = (reason: 'price' | 'inconvenient' | 'quality' | 'other') => {
    setSheet(null);
    void api.post('/v1/feedback', { kind: 'renew_off', reason, packId: pack.id }).then(() => toast(t('Рақмет! Жауабыңыз бізге көмектеседі'))).catch(() => undefined);
  };
  const receipt = () => {
    if (!pack.receipt) return;
    // Чек алдымен экранда ашылады, PDF — сол беттегі «Чекті жүктеу» батырмасымен (Патша, 2026-12-04)
    router.push({ pathname: '/receipt/[no]', params: { no: pack.receipt.no } });
  };
  const rate = async (n: number) => {
    setStars(n);
    try { await ratePack(pack.id, n); haptic.success(); toast(t('Рақмет! Бағаңыз мекемеге жетті')); void refresh(); }
    catch (e) { setStars(0); toast(t(e instanceof ApiError && e.code === 'not_used_yet' ? 'Бағалау пакетті пайдаланғаннан кейін ашылады' : 'Сақталмады. Қайталап көріңіз'), 'error'); }
  };
  const doRefund = () => {
    setBusy(true);
    gate(async () => {
      const res = await refundPack(pack.id);
      setSheet(null); setBusy(false); haptic.success();
      if (res.refundStatus === 'pending') {
        toast(t('Қайтару өңделуде — банк растаған соң ақша түседі'));
        await refresh();
      } else {
        toast(t('Ақша қайтарылды'));
        await refresh();
        goBack();
      }
    },
    (e) => { setBusy(false); haptic.error(); toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error'); },
    { title: t('Ақшаны қайтару'), onCancel: () => setBusy(false) });
  };
  const doExtend = async () => {
    if (!selExt) return;
    setBusy(true);
    try {
      const card = selExt.price > 0 ? selWay?.card : undefined;
      const res = await extendPack(pack.id, selExt.days, { card, idempotencyKey: extKey.current });
      if (res.status === 'action_required' && res.paymentId) {
        setSheet(null);
        if (res.confirmUrl && isSafeUrl(res.confirmUrl)) void WebBrowser.openBrowserAsync(res.confirmUrl).catch(() => undefined);
        router.push({ pathname: '/pay/[id]', params: { id: res.paymentId } });
        return;
      }
      setSheet(null); haptic.success();
      toast(tt('Мерзімі {0} күнге ұзартылды', [selExt.days]));
      await refresh();
    } catch (e) {
      haptic.error();
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'payment_failed') extKey.current = newPayKey();
      const msg = code === 'extend_disabled' ? 'Бұл ұсыныста мерзімді ұзарту өшірулі'
        : code === 'extend_limit' || code === 'free_used' ? 'Ұзарту шегі толды'
          : code === 'feature_off' ? 'Бұл мүмкіндік қазір өшірулі'
            : code === 'payment_in_progress' ? 'Алдыңғы төлем тексерілуде. Сәл күтіңіз'
              : code === 'payment_failed' ? 'Төлем өтпеді. Қайталап көріңіз'
                : 'Ұзартылмады. Қайталап көріңіз';
      toast(t(msg), 'error');
    } finally { setBusy(false); }
  };

  // Күй белгісі (бұрыш 8, шегініс 5/10, 12 SemiBold). Белсенді пакетте мерзімінің түсінде — қызыл / сары / жасыл, астындағы шкаламен,
  // басты бетпен және «Пакеттеріммен» бірдей (RING_CARD; Патша, 2026-12-26); өткен/біткен — ақ фон, сұр жазу.
  const tone = RING_CARD[ringTone(d)];
  const pill: [string, ColorName, ColorName] = st === 'refunding' ? [t('Қайтару өңделуде'), 'warningSoft', 'warning']
    : st === 'soon' ? [tt('{0} күн қалды', [d]), tone.bg, tone.ink]
      : st === 'expired' ? [t('Мерзімі өтті'), 'surface2', 'ink2']
        : st === 'closed' ? [t('Жабылды'), 'surface2', 'ink2']
          : st === 'used' ? [t('Аяқталды'), 'surface2', 'ink2']
            : [t('Белсенді|ctx:pack'), tone.bg, tone.ink]; // контекстсіз кілт — қойынды, оның орысшасы көпше («Активные»)
  // Мерзімі өткен пакеттің түсіндірмесі. Бұрынғы шартпен (bonusScope venue / any) сатылған пакетте «күйді» демейміз
  const units = st === 'closed' ? 0 : pack.unitsLeft;
  const burned = burnedUnits(pack);
  const over = st === 'expired' ? (pack.rebuyClosed ? t('Пакеттің мерзімі бітті. Қайта алу қазір жабық') : tt('Пакеттің мерзімі бітті. 3 күн ішінде қайта алсаңыз, қалған {0} {1} жаңа пакетке көшеді', [units, vm.unitWord(units)]))
    : burned ? tt('Пакет жабылды. Пайдаланылмаған {0} {1} күйді', [burned, vm.unitWord(burned)])
      : bonusOn ? t('Пакеттің мерзімі өтті. Пайдаланылмаған бірліктер Medeo бонусына айналады.') : t('Пакет жабылды');
  const card16 = { backgroundColor: c.dSurface, borderRadius: z(16), padding: z(16) };
  const numStyle = { fontFamily: fonts.bold, fontSize: z(40), lineHeight: z(48), letterSpacing: Math.round(z(40) * -2.5) / 100, color: c.ink };

  return (
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="pack">
      <View style={{ paddingTop: ins.top, backgroundColor: c.dBg }}><Nav title={t('Пакет')} onMore={() => setSheet('more')} /></View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: z(8), paddingTop: z(6), paddingBottom: barH + z(40), gap: z(8) }} showsVerticalScrollIndicator={false}>
        {st === 'used' ? (
          // К2 — толық пайдаланылды
          <>
            <View style={[card16, { alignItems: 'center', paddingVertical: z(24), gap: z(10) }]} testID="pack-done">
              <View style={[s.center, { width: z(80), height: z(80), borderRadius: 999, backgroundColor: c.success, marginBottom: z(6) }]}>
                <Svg width={z(40)} height={z(40)} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke={c.dBg} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
              </View>
              <Text type="h2" align="center">{t('Жарайсыз! Пакетті толық пайдаландыңыз')}</Text>
              <Text exact size={13} color="ink2" align="center">{[vm.name, vm.venueName, `${pack.unitsTotal} / ${pack.unitsTotal} ${vm.unitWord(pack.unitsTotal)}`].join(' · ')}</Text>
            </View>
            <View style={[card16, { alignItems: 'center', gap: z(12) }]}>
              <Text exact size={17} weight="bold">{rated ? t('Бағаңыз үшін рақмет!') : t('Мекемеге баға беріңіз')}</Text>
              <Stars value={rated} onPick={(n) => void rate(n)} size={z(34)} gap={z(10)} />
            </View>
          </>
        ) : (
          <View style={[card16, { gap: z(14) }]} testID="pack-main">
            <View style={[s.row, { gap: z(12) }]}>
              <Thumb vm={vm} size={z(64)} r={z(12)} />
              <View style={{ flex: 1, gap: z(3) }}>
                <Text exact size={20} weight="bold" numberOfLines={1}>{vm.name}</Text>
                <Text exact size={13} color="ink2" numberOfLines={1}>{st === 'active' ? `${pack.unitsTotal} ${vm.unitWord(pack.unitsTotal)} · ${tt('{0} күн', [Math.max(1, Math.round((Date.parse(pack.validUntil) - Date.parse(pack.createdAt)) / 86_400_000))])}` : `${vm.venueName} · ${pack.unitsTotal} ${vm.unitWord(pack.unitsTotal)}`}</Text>
                {st === 'active' && vm.venueSlug ? (
                  <Pressable testID="pack-venue" onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: vm.venueSlug! } })} style={[s.row, { gap: z(2) }]} scaleTo={0.98}>
                    <Text exact size={13} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{vm.venueName}</Text><Icon name="chev" size={z(16)} color="ink3" />
                  </Pressable>
                ) : null}
              </View>
              <View style={{ borderRadius: z(8), paddingVertical: z(5), paddingHorizontal: z(10), backgroundColor: c[pill[1]] }} testID="pack-state">
                <Text exact size={12} weight="semibold" color={pill[2]} numberOfLines={1}>{pill[0]}</Text>
              </View>
            </View>
            {st === 'active' ? <View style={{ height: 1, backgroundColor: c.line }} /> : null}
            {/* RollNumber — View (айналатын цифрлар), оның «baseline»-ы жоқ: жазуды астынан 5-ке көтереміз (Figma: сан 48 биік, жазу асты сан астынан 5 жоғары) */}
            <View style={[s.end, { gap: z(8) }]}>
              <RollNumber value={units} suffix={` / ${pack.unitsTotal}`} testID="pack-left" textStyle={numStyle} />
              <Text exact size={15} weight="medium" color="ink2" numberOfLines={1} style={{ flexShrink: 1, marginBottom: z(5) }}>{tt('{0} қалды', [vm.unitWord(units)])}</Text>
            </View>
            <Units left={units} total={pack.unitsTotal} tone={st === 'expired' ? 'ink3' : ringTone(d)} h={z(8)} />
            <Text exact size={13} weight="medium" color={st === 'soon' ? 'dDanger' : 'ink2'}>
              {st === 'expired' || st === 'closed' ? tt('{0} аяқталды', [ddmm(until)]) : `${tt('{0} дейін', [ddmm(until)])} · ${tt('{0} күн қалды', [d])}`}
            </Text>
            {st === 'refunding' ? (
              <View style={{ borderRadius: z(12), padding: z(12), backgroundColor: c.warningSoft }} testID="pack-refunding-note">
                <Text exact size={13} lineHeight={19}>{t('Қайтару өңделуде — банк растаған соң ақша картаңызға түседі')}</Text>
              </View>
            ) : st === 'active' ? (
              <View style={{ borderRadius: z(12), padding: z(12), backgroundColor: c.accentSoft }}>
                <Text exact size={13} lineHeight={19} color="ink2">{vm.planOnly ? t('Тек алдын ала жоспар бойынша: күн мен уақытты таңдаңыз — мекеме дәл сол уақытқа дайындайды.') : t('Кассада «Medeo бойынша» деп айтып, QR-ды сканерлеңіз. Ақша төленбейді, бірлік пакеттен шегеріледі.')}</Text>
              </View>
            ) : st === 'soon' && rebuy ? (
              // К1: Пакеттерімдегі «Қазір қайта алсаңыз…» жолағымен бір тіл — accentSoft + «Қайта алу ›»
              <View style={[s.row, { borderRadius: z(12), paddingVertical: z(10), paddingHorizontal: z(12), gap: z(8), backgroundColor: c.accentSoft }]}>
                <Text exact size={13} lineHeight={19} style={{ flex: 1 }}>{tt('Қайта алсаңыз, қалған {0} {1} келесі пакетке көшеді', [pack.unitsLeft, vm.unitWord(pack.unitsLeft)])}</Text>
                <Pressable testID="pack-again" hitSlop={8} onPress={again}><Text exact size={15} weight="semibold" color="accentInk">{`${t('Қайта алу')} ›`}</Text></Pressable>
              </View>
            ) : st === 'soon' && pack.rebuyClosed ? (
              // К7: мерзімі әлі бітпеген, бірақ қайта алу жабық — «көшеді» деп уәде бермейміз
              <View style={{ borderRadius: z(12), padding: z(12), backgroundColor: c.warningSoft }} testID="pack-rebuy-closed">
                <Text exact size={13} lineHeight={19}>{tt('Қайта алу жабық. {0} дейін пайдаланып үлгеріңіз', [byLang(lang, { kk: ddmm(until), ru: ddmm(until), en: dayMonth(until, 'en') })])}</Text>
              </View>
            ) : st === 'expired' || st === 'closed' ? (
              <>
                <View style={{ borderRadius: z(12), padding: z(12), backgroundColor: c.warningSoft }} testID="pack-over">
                  <Text exact size={13} lineHeight={19}>{over}</Text>
                </View>
                {st === 'expired' ? <Pressable onPress={() => openLegal(lang, 'refund')}><Text exact size={13} weight="semibold" color="accentInk" style={{ textDecorationLine: 'underline' }}>{t('Көшіру ережесі туралы толығырақ')}</Text></Pressable> : null}
              </>
            ) : null}
          </View>
        )}

        {extendable ? (
          <View style={[card16, { paddingVertical: z(4) }]}>
            <Row last testID="pack-extend" title={t('Мерзімін ұзарту')} sub={canFreeNow && canPaidNow ? t('Бір рет тегін, кейін ақылы') : canFreeNow ? t('Бір рет тегін') : t('14 күн — 1 000 ₸ · 30 күн — 2 000 ₸')} onPress={openExtend} />
          </View>
        ) : null}
        {/* «Ақшаны қайтару» — тек ⋯ мәзірінде (Патша, 2026-12-01: көзге түспесін) */}

        {st === 'active' || st === 'soon' ? (
          <>
            <History events={events.data} unitWord={vm.unitWord} loading={events.isLoading && !events.data} />
            <View style={card16} testID="pack-info">
              <Text exact size={17} weight="bold">{t('Ақпарат')}</Text>
              <KV k={t('Бағасы')} v={money(pack.pricePaid)} line={Boolean(paidWith || pack.receipt)} />
              {paidWith ? <KV k={t('Төлем тәсілі')} v={paidWith} line={Boolean(pack.receipt)} /> : null}
              {pack.receipt ? (
                <Pressable testID="pack-receipt" onPress={receipt} style={[s.row, { paddingVertical: z(12), gap: z(8) }]}>
                  <Text exact size={15} weight="semibold" style={{ flex: 1 }}>{`${t('Чек')} · ${pack.receipt.no}`}</Text>
                  <Icon name="chev" size={z(20)} color="ink3" />
                </Pressable>
              ) : null}
            </View>
            {/* Автожаңарту (Figma «Автожаңарту»): тақырып 17 Bold + Duet ауыстырғышы, астында 13/19 ink2 түсіндірме */}
            <View style={[card16, { gap: z(12) }]} testID="pack-renew-card">
              <View style={[s.row, { gap: z(12) }]}>
                <Text exact size={17} weight="bold" style={{ flex: 1 }}>{t('Автожаңарту')}</Text>
                <Toggle testID="pack-renew" label={t('Автожаңарту')} value={renewOn} onChange={(v) => void toggleRenew(v)} />
              </View>
              <Text exact size={13} lineHeight={19} color="ink2">{renewOn
                ? tt('Пакет біткенде {0} арқылы {1} алынады. Қалған бірлік жаңасына көшеді.', [renewCard ? `${renewCard.brand} •• ${renewCard.last4}` : t('сақталған карта'), money(renewPrice)])
                : !offerActive
                  ? t('Ұсыныс қазір жабық — автожаңарту қолжетімсіз')
                  : t('Ешқашан толық баға төлемейсіз: пакет біткенде сол жеңілдікпен өзі жаңарады. Кез келген уақытта өшіресіз.')}</Text>
            </View>
            {/* Көмек: Figma-дағы «Достыңызға сыйлау» әзірге жоқ — қалған бірлікті басқа адамға беру серверде әлі жасалмаған */}
            <View style={[card16, { paddingVertical: z(4) }]}>
              <Row title={t('Мекемеге баға беру')} sub={pack.usedAt ? (pack.rated ? tt('Сіздің бағаңыз: {0}', [pack.rated]) : t('Бір рет — пакет бойынша')) : t('Пакетті пайдаланғаннан кейін')} onPress={() => { if (pack.usedAt) setSheet('more'); else toast(t('Бағалау пакетті пайдаланғаннан кейін ашылады')); }} />
              <Row last testID="pack-complain" title={t('Мекеме қабылдамады ма?')} sub={t('Мәселе туралы жазу')} onPress={() => setSheet('complain')} />
            </View>
          </>
        ) : (st === 'used' || st === 'expired') && nowMs - Date.parse(pack.usedAt ?? pack.validUntil) <= 7 * 86_400_000 ? (
          <View style={[card16, { paddingVertical: z(4) }]}>
            <Row last testID="pack-complain" title={t('Мәселе болды ма?')} sub={t('Мәселе туралы жазу')} onPress={() => setSheet('complain')} />
          </View>
        ) : null}
      </ScrollView>

      {/* Төменгі жолақ (Figma «Төменгі батырмалар»): elevated, үстінде сызық, бір негізгі батырма. Біткен/өткен пакетте — «Қайта алу · баға». */}
      {st === 'refunding' ? null : st === 'used' || st === 'expired' || st === 'closed' ? (rebuy ? (
        <View style={[s.bottom, { backgroundColor: c.sheet, borderTopColor: c.line, paddingTop: z(12), paddingHorizontal: z(16), paddingBottom: padB }]}>
          <Button testID="pack-rebuy" title={tt('Қайта алу · {0}', [money(vm.price)])} onPress={again} />
        </View>
      ) : null) : (
        <View style={[s.bottom, { backgroundColor: c.sheet, borderTopColor: c.line, paddingTop: z(12), paddingHorizontal: z(16), paddingBottom: padB }]}>
          <Button testID="pack-use" title={t('Қолдану')} onPress={() => start(vm)} />
        </View>
      )}

      {/* «…» — қосымша әрекеттер және бағалау */}
      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)}>
        <Text type="h2" numberOfLines={2}>{vm.name}</Text>
        {pack.usedAt ? (
          <View style={[card16, { alignItems: 'center', gap: z(10) }]}>
            <Text type="bodyStrong">{rated ? t('Бағаңыз үшін рақмет!') : t('Мекемеге баға беріңіз')}</Text>
            <Stars value={rated} onPick={(n) => { setSheet(null); void rate(n); }} size={z(34)} gap={z(10)} />
          </View>
        ) : null}
        <View style={[card16, { paddingVertical: z(4) }]}>
          {pack.receipt ? <Row title={`${t('Чек')} · ${pack.receipt.no}`} sub={t('PDF түрінде ашу')} onPress={() => { setSheet(null); receipt(); }} last={!vm.offerActive && !refundable} /> : null}
          {vm.offerActive ? <Row title={t('Ұсыныс беті')} sub={vm.venueName} onPress={() => { setSheet(null); again(); }} last={!refundable} /> : null}
          {refundable ? <Row last testID="pack-refund" danger title={t('Ақшаны қайтару')} sub={t('Бірлік жұмсалмаған — 14 күн ішінде')} onPress={() => setSheet('refund')} /> : null}
        </View>
      </Sheet>

      {/* Автожаңарту өшірілді — бір сұрақ (міндетті емес; Figma 11 К5) */}
      <Sheet open={sheet === 'why'} onClose={() => setSheet(null)}>
        <View style={{ gap: z(10) }} testID="renew-why">
          <Text type="h2">{t('Бір сұрақ')}</Text>
          <Text type="body" color="ink2">{t('Автожаңартуды неге өшірдіңіз? Жауабыңыз бізге жақсаруға көмектеседі.')}</Text>
          <Button variant="secondary" testID="why-price" title={t('Қымбат')} onPress={() => why('price')} />
          <Button variant="secondary" testID="why-inconvenient" title={t('Ыңғайсыз')} onPress={() => why('inconvenient')} />
          <Button variant="secondary" testID="why-quality" title={t('Сапасы ұнамады')} onPress={() => why('quality')} />
          <Button variant="secondary" testID="why-other" title={t('Басқа себеп')} onPress={() => why('other')} />
        </View>
      </Sheet>

      {/* К4 — қайтаруды растау */}
      <Sheet open={sheet === 'refund'} onClose={() => { if (!busy) setSheet(null); }}>
        <View style={{ gap: z(14) }} testID="refund-sheet">
          <Text type="h2">{t('Ақшаны қайтару?')}</Text>
          <Text type="body" color="ink2">{bonusOn || bought?.bonus
            ? t('Пакеттен бірде-бір бірлік жұмсалмаған — ақша толық қайтарылады, пакет жабылады. Картадан төленген бөлігі картаңызға, Medeo бонусымен төленген бөлігі бонусыңызға оралады.')
            : t('Пакеттен бірде-бір бірлік жұмсалмаған — ақша толық қайтарылады, пакет жабылады. Ақша төлеген тәсіліңізбен оралады.')}</Text>
          <View style={[s.row, { borderRadius: z(16), padding: z(16), backgroundColor: c.dSurface }]}>
            <Text type="body" color="ink2" style={{ flex: 1 }}>{t('Қайтарылады')}</Text>
            <Text type="price">{money(pack.pricePaid)}</Text>
          </View>
          <HoldButton testID="refund-yes" title={t('Ұстап тұрып қайтару')} confirmedTitle={t('Қайтарылуда…')} busy={busy} onConfirm={doRefund} />
          <Button variant="secondary" title={t('Жоқ')} onPress={() => setSheet(null)} />
        </View>
      </Sheet>

      {/* К1 — мерзімін ұзарту (7 күн тегін / 14 күн 1 000 ₸ / 30 күн 2 000 ₸) */}
      {(canExtendFree || canExtendPaid) && selExt ? (
        <Sheet open={sheet === 'extend'} onClose={() => { if (!busy) setSheet(null); }}>
          <View style={{ gap: z(14) }} testID="extend-sheet">
            <Text type="h2">{t('Мерзімін ұзарту')}</Text>
            {extOpts.length > 1 ? (
              <View style={{ gap: z(8) }}>
                {extOpts.map((o) => {
                  const on = selExt.days === o.days;
                  return (
                    <Pressable key={o.days} testID={`extend-opt-${o.days}`} accessibilityRole="radio" accessibilityState={{ checked: on }} scaleTo={0.98}
                      onPress={() => { if (selExt.days !== o.days) { setExtDays(o.days); extKey.current = newPayKey(); } }}
                      style={[s.row, { borderRadius: z(14), paddingVertical: z(12), paddingHorizontal: z(14), backgroundColor: on ? c.picked : c.dSurface, borderWidth: 1, borderColor: on ? c.accent : c.cellLine }]}>
                      <Text exact size={15} weight="semibold" color={on ? 'accentInk' : 'ink'} style={{ flex: 1 }}>{tt('+{0} күн', [o.days])}</Text>
                      <Text exact size={15} weight="semibold" color={on ? 'accentInk' : o.price === 0 ? 'success' : 'ink'}>{o.price === 0 ? t('Тегін') : money(o.price)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <Text type="body" color="ink2">
              {selExt.price === 0
                ? tt('Пакет мерзімі {0} күнге ұзарады: {1} дейін. Бұл — бір реттік тегін ұзарту.', [selExt.days, ddmm(wall(Math.max(nowMs, Date.parse(pack.validUntil)) + selExt.days * 86_400_000))])
                : tt('Пакет мерзімі {0} күнге ұзарады: {1} дейін.', [selExt.days, ddmm(wall(Math.max(nowMs, Date.parse(pack.validUntil)) + selExt.days * 86_400_000))])}
            </Text>
            {selExt.price > 0 && extWays.length > 0 ? (
              <View style={{ gap: z(8) }}>
                <Text type="caption" color="ink2">{t('Төлем тәсілі')}</Text>
                {extWays.map((w) => {
                  const on = selWay?.key === w.key;
                  return (
                    <Pressable key={w.key} testID={`extend-way-${w.key}`} accessibilityRole="radio" accessibilityState={{ checked: on }} scaleTo={0.98}
                      onPress={() => { if (selWay?.key !== w.key) { setExtCardKey(w.key); extKey.current = newPayKey(); } }}
                      style={[s.row, { borderRadius: z(12), paddingVertical: z(10), paddingHorizontal: z(12), backgroundColor: on ? c.picked : c.dSurface, borderWidth: 1, borderColor: on ? c.accent : c.cellLine }]}>
                      <Text exact size={14} weight="medium" color={on ? 'accentInk' : 'ink'} style={{ flex: 1 }}>{w.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <Button testID="extend-yes" loading={busy} disabled={busy}
              title={selExt.price === 0 ? t('7 күнге тегін ұзарту') : tt('{0} күнге ұзарту · {1}', [selExt.days, money(selExt.price)])}
              onPress={() => void doExtend()} />
            <Button variant="secondary" title={t('Жоқ')} onPress={() => setSheet(null)} />
          </View>
        </Sheet>
      ) : null}

      <Complain open={sheet === 'complain'} packId={pack.id} onClose={() => setSheet(null)} />
      {useSheet}
      {pinSheet}
    </View>
  );
}

// Навбар (Figma «Навбар»): биіктігі 52, $bg; ‹ және ⋯ — 44 $surface дөңгелек (шеттен 10), ортада «Пакет» 17 SemiBold
function Nav({ title, onMore }: { title: string; onMore?: () => void }) {
  const { t } = useT();
  const k = usePageScale();
  return (
    <View style={[s.row, { height: sc(52, k), justifyContent: 'space-between', paddingHorizontal: sc(10, k) }]}>
      <Circle icon="back" label={t('Артқа')} onPress={goBack} testID="pack-back" />
      <Text exact size={17} weight="semibold" accessibilityRole="header">{title}</Text>
      {onMore ? <Circle icon="more" label={t('Тағы')} onPress={onMore} testID="pack-more" /> : <View style={{ width: sc(44, k) }} />}
    </View>
  );
}

function Circle({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const d = sc(44, k);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} scaleTo={0.92}
      style={[s.center, { width: d, height: d, borderRadius: 999, backgroundColor: c.dSurface }]}>
      <Icon name={icon} size={sc(24, k)} color="ink" />
    </Pressable>
  );
}

// Көмек жолы (Figma «Мекемеге баға беру»): шегініс 12/0, атауы 15 SemiBold, астында 13 ink2, оң жақта › 20 ink3; астында сызық (соңғысынан басқа)
function Row({ title, sub, onPress, danger, last, testID }: { title: string; sub?: string; onPress: () => void; danger?: boolean; last?: boolean; testID?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <Pressable testID={testID} onPress={onPress} scaleTo={0.99}
      style={[s.row, { gap: sc(8, k), paddingVertical: sc(12, k) }, last ? null : { borderBottomWidth: 1, borderBottomColor: c.line }]}>
      <View style={{ flex: 1, gap: sc(2, k) }}>
        <Text exact size={15} weight="semibold" color={danger ? 'dDanger' : 'ink'}>{title}</Text>
        {sub ? <Text exact size={13} color="ink2">{sub}</Text> : null}
      </View>
      <Icon name="chev" size={sc(20, k)} color="ink3" />
    </Pressable>
  );
}

// «Ақпарат» жолы: 15 ink2 атауы · 15 SemiBold мәні, шегініс 12/0, астында сызық
function KV({ k: label, v, line }: { k: string; v: string; line?: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <View style={[s.row, { paddingVertical: sc(12, k), gap: sc(8, k) }, line ? { borderBottomWidth: 1, borderBottomColor: c.line } : null]}>
      <Text exact size={15} color="ink2" style={{ flex: 1 }}>{label}</Text>
      <Text exact size={15} weight="semibold">{v}</Text>
    </View>
  );
}

// «Пайдалану тарихы»: тақырып 17 Bold; жол — шегініс 10/0, аралық 12: нүкте 10 (қолдану — accent, қалғаны — ink3), 15 SemiBold + 13 ink2
function History({ events, unitWord, loading }: { events: PackEvent[] | undefined; unitWord: (n: number) => string; loading: boolean }) {
  const { c } = useTheme();
  const giftsOn = useFeature('gifts');
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const label = (e: PackEvent): string | null => {
    const n = Math.abs(e.units);
    switch (e.type) {
      case 'purchase': case 'gift_bought': return t('Пакет сатып алынды');
      case 'gift_accepted': return giftsOn ? t('Сыйлық ретінде алынды') : t('Пакет алынды');
      case 'use': return tt('{0} {1} пайдаланылды', [n, unitWord(n)]);
      case 'order': return tt('Тапсырыс · {0} {1}', [n, unitWord(n)]);
      case 'plan': return tt('Жоспарланды · {0} {1}', [n, unitWord(n)]);
      case 'cancel': return t('Бас тартылды — бірлік қайтты');
      case 'use_cancelled': return tt('Қолдану болдырылмады · {0} {1} қайтты', [n, unitWord(n)]);
      case 'refund': return t('Ақша қайтарылды');
      case 'carry_out': return tt('Келесі пакетке {0} {1} көшті', [n, unitWord(n)]);
      case 'complaint_refund': case 'admin_refund': return tt('{0} {1} қайтарылды', [n, unitWord(n)]);
      case 'auto_renew_off': return t('Автожаңарту өшірілді');
      case 'extend': return e.days ? tt('Мерзімі {0} күнге ұзартылды', [e.days]) : t('Мерзімі ұзартылды');
      case 'carry_in': return tt('Алдыңғы пакеттен {0} {1} көшті', [n, unitWord(n)]);
      default: return null;
    }
  };
  const list = (events ?? []).map((e) => ({ e, text: label(e) })).filter((x) => x.text);
  if (loading) return <Skeleton height={sc(165, k)} radius={sc(16, k)} />;
  if (!list.length) return null;
  const dot = sc(10, k);
  return (
    <View style={{ backgroundColor: c.dSurface, borderRadius: sc(16, k), padding: sc(16, k) }} testID="pack-history">
      <Text exact size={17} weight="bold">{t('Пайдалану тарихы')}</Text>
      {list.slice(0, 12).map(({ e, text }) => (
        <View key={e.id} style={[s.row, { gap: sc(12, k), paddingVertical: sc(10, k) }]}>
          <View style={{ width: dot, height: dot, borderRadius: 999, backgroundColor: e.units < 0 ? c.accent : c.ink3 }} />
          <View style={{ flex: 1, gap: sc(2, k) }}>
            <Text exact size={15} weight="semibold">{text}</Text>
            <Text exact size={13} color="ink2">{[when(e.at, lang, t), e.price ? money(e.price) : null].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const REASONS = [
  ['refused', 'Қабылдамады'],
  ['wrong_charge', 'Артық шегерді'],
  ['quality', 'Сапасы нашар'],
] as const;

/** «Мекеме қабылдамады ма?» — мекемеге шағым (24 сағатта жауап; қабылдамаса — мерзім +7 күн) */
function Complain({ open, packId, onClose }: { open: boolean; packId: string; onClose: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const toast = useToast();
  const refresh = useRefreshPacks();
  const cfgQ = useAppConfig();
  const hours = cfgQ.data?.complaintHours ?? 24;
  const [reason, setReason] = useState<(typeof REASONS)[number][0]>('refused');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ extended?: number; complaintHours?: number }>('/v1/complaints', { packId, reason, text: text.trim() });
      const h = r.complaintHours ?? hours;
      setText('');
      setReason('refused');
      void refresh();
      onClose();
      haptic.success();
      toast(r.extended && r.extended > 0
        ? tt('Шағым жіберілді. Пакет мерзімі +{0} күнге ұзартылды', [r.extended])
        : tt('Шағым жіберілді. Мекеме {0} сағатта жауап береді', [h]));
    } catch (e) {
      haptic.error();
      toast(t(e instanceof ApiError && e.code === 'already_open' ? 'Бұл пакет бойынша шағым қаралуда' : e instanceof ApiError && e.code === 'pack_not_paid' ? 'Бұл пакет төленбеген' : 'Жіберілмеді. Қайталап көріңіз'), 'error');
    } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }}>
      <View style={{ gap: sc(12, k) }} testID="complain-sheet">
        <Text type="h2">{t('Мәселе туралы жазу')}</Text>
        <Text type="body" color="ink2">{tt('Не болғанын жазыңыз. Мекеме {0} сағатта жауап береді; шешілмесе — Medeo қарайды.', [hours])}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sc(8, k) }}>
          {REASONS.map(([key, label]) => {
            const on = reason === key;
            return (
              <Pressable key={key} testID={`complain-reason-${key}`} accessibilityRole="radio" accessibilityState={{ checked: on }} scaleTo={0.97}
                onPress={() => { haptic.selection(); setReason(key); }}
                style={{ paddingHorizontal: sc(14, k), paddingVertical: sc(8, k), borderRadius: 999, borderWidth: 1, borderColor: on ? c.accent : c.cellLine, backgroundColor: on ? c.picked : c.dSurface }}>
                <Text exact size={14} weight="medium" color={on ? 'accentInk' : 'ink'}>{t(label)}</Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput testID="complain-text" value={text} onChangeText={setText} multiline maxLength={500} placeholder={t('Мысалы: кассир Medeo пакетін қабылдамады')} placeholderTextColor={c.ink3}
          style={[s.input, { minHeight: sc(110, k), borderRadius: sc(12, k), padding: sc(14, k), fontSize: sc(15, k), backgroundColor: c.dSurface, color: c.ink }]} />
        <Button testID="complain-send" loading={busy} disabled={busy || text.trim().length < 5} title={t('Жіберу')} onPress={() => void send()} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  end: { flexDirection: 'row', alignItems: 'flex-end' },
  center: { alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, boxShadow: `0 -4px 16px ${alpha(fixed.black, 0.06)}` },
  input: { fontFamily: fonts.regular, textAlignVertical: 'top' },
});
