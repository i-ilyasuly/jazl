// «Дайын!» — сканер сәтті алынды: «Билет» беті (Патша бекіткен, 2026-12-28; Figma «Medeo» 05-бет, 900:4990, түнгі 900:5032; бұрынғы v2-c сол фреймнің ішінде жасырулы) және
// Duet 2 · 28 v3-l «Қалай болды?» — толық бағалау парағы сол экранның үстінен (Figma 916:5975, түнгі 916:6060).
// Билет: белгі 76 («Гүл» → ✓), «Дайын! 1 донер алынды» 26 Bold, пакет · мекеме 15 ink2; карточка (dSurface, бұрыш TILE_R): «Кассирге көрсетіңіз» 14 + тірі нүкте,
// сағат 60 Bold (секунды жасыл — жүріп тұрғаны бірден көрінеді), растау нөмірі 19 Bold, уақыты, мекенжайы; екі жағы ойылған үзік сызық — жарамды уақыттың өзі:
// 5 минут бойы оңнан солға сөнеді, соңғы минутта сары-қоңыр, біткенде бәрі сұр (белгі де); астында гүл мөрлер (алынғаны) мен өнім суреті (қалғаны),
// 6-дан көп бірлікте — «6 / 10» мен бөлінген жолақ; «3 донер қалды» 17 Bold, күні 15 ink2, үнем 13 Semibold success. Төменде «Дайын» мен «Мекемеге баға беру».
// v3-l: парақ (var(--bg), бұрыш 28, шегініс 20, аралық 16): мекеме (accentSoft 44 + дүкен 22, 16 Semibold, 13 ink2),
// «Қалай болды?» 24 Bold, 5 жұлдыз 40 (аралық 12; толғаны warning, бос — line), атауы 15 Semibold ink2, «Не ұнады?» 15 Semibold,
// чиптер (таңдалғаны accentSoft + 1 px accent + ✓ 14, 14 Medium accentInk; қалғаны surface + 1 px line, ink), пікір өрісі (surface,
// 1 px line, бұрыш 14, биіктігі 88), «Жіберу», «Кейінірек» 15 Semibold ink2.
import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalog } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { BigButton } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { fonts, TILE_R } from '@/theme/tokens';
import { useToast } from '@/ui/feedback/Feedback';
import { Flower } from '@/ui/motion/Flower';
import { FlowerStamp } from '@/ui/motion/FlowerStamp';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text, TextScale } from '@/ui/primitives/Text';
import { useSensitive } from '@/lib/sensitive';
import { daysLeft, ratePack, usePackEvents, type RedeemOut } from './api';
import { hhmm, wall } from './time';
import type { PackVM } from './view';

const pad = (n: number) => String(n).padStart(2, '0');
const almatyHms = (d: Date) => { const w = wall(d); return `${pad(w.getHours())}:${pad(w.getMinutes())}:${pad(w.getSeconds())}`; };
const LIVE_MS = 5 * 60_000;
/** Гүл мөрлер бір қатарға 6-ға дейін сыяды; одан көпте — сан мен бөлінген жолақ */
const STAMPS_MAX = 6;
/** Жолақ осыдан көп бірлікте бөлшектенбейді: бөліктері жіңішкеріп, көрінбей кетеді */
const SEGMENTS_MAX = 24;
/** Билеттің үзік сызығындағы сызықшалар саны */
const DASHES = 44;

const CANCEL_TYPES = new Set(['use_cancelled', 'cancel', 'complaint_refund', 'order_cancelled', 'admin_refund_use']);
/** Алынған бірліктердің күндері (ескісінен): болдырылған/қайтарылған қолданулар алынып тасталады */
export function usedDates(
  events: { type?: string; units: number; at: string; ref?: string | null; redemptionId?: string | null; orderId?: string | null }[] | undefined,
  used: number,
): (string | null)[] {
  const sorted = [...(events ?? [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const keyOf = (e: { ref?: string | null; redemptionId?: string | null; orderId?: string | null }) =>
    e.ref ?? (e.redemptionId ? `r:${e.redemptionId}` : e.orderId ? `o:${e.orderId}` : null);
  const cancelled = new Set<string>();
  for (const e of sorted) {
    if (e.units > 0 && (!e.type || CANCEL_TYPES.has(e.type))) {
      const k = keyOf(e);
      if (k) cancelled.add(k);
    }
  }
  const out: string[] = [];
  for (const e of sorted) {
    const k = keyOf(e);
    if (e.units < 0) {
      if (k && cancelled.has(k)) continue;
      for (let i = 0; i < -e.units; i++) out.push(e.at);
    } else if (e.units > 0 && (!e.type || CANCEL_TYPES.has(e.type)) && !k) {
      for (let i = 0; i < e.units && out.length > 0; i++) out.pop();
    }
  }
  const tail = out.slice(-used);
  return [...Array<null>(Math.max(0, used - tail.length)).fill(null), ...tail];
}

export function ScanDone({ vm, out, venue, address }: { vm: PackVM; out: RedeemOut; venue: string; address?: string }) {
  useSensitive('scan-done', true);
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const reduce = useReducedMotion();
  const cat = useCatalog();
  const raw = cat.data?.offers.find((o) => o.slug === vm.pack.offerSlug);
  const ev = usePackEvents(vm.pack.id);
  const [mountAt] = useState(() => new Date().toISOString());
  const usedAtIso = out.confirm?.at ?? out.at ?? mountAt;
  const usedAtMs = Date.parse(usedAtIso);
  const untilMs = out.confirm?.until ? Date.parse(out.confirm.until) : usedAtMs + LIVE_MS;
  const totalMs = Math.max(1000, untilMs - usedAtMs);
  const [now, setNow] = useState(() => new Date());
  const [rate, setRate] = useState(false);
  const [rated, setRated] = useState(false);
  const leftMs = Math.max(0, untilMs - now.getTime());
  const expired = leftMs <= 0;
  useEffect(() => {
    if (expired) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [expired]);
  // Кассир экранды көріп тұрғанда телефон сөнбейді
  // Экран сөнбесін (тек телефонда; вебте Wake Lock іске қосылмай тұрып босатылса, қате шығады)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void activateKeepAwakeAsync('scan-done').catch(() => undefined);
    return () => { void Promise.resolve(deactivateKeepAwake('scan-done')).catch(() => undefined); };
  }, []);
  const blink = useSharedValue(1);
  useEffect(() => {
    if (reduce || expired) { cancelAnimation(blink); blink.set(1); return; }
    blink.set(withRepeat(withTiming(0.25, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(blink);
  }, [reduce, expired, blink]);
  const dot = useAnimatedStyle(() => ({ opacity: blink.get() }));

  const total = vm.pack.unitsTotal;
  const left = out.left;
  const used = Math.max(0, total - left);
  // Соңғы out.units — дәл қазір алынғаны; пакет оқиғалары әлі жаңармаса да олар «бүгін» болып, қатардың соңында тұрады
  const nowFrom = Math.max(0, used - out.units);
  const dates = usedDates(ev.data?.filter((e) => Date.parse(e.at) < usedAtMs - 2000), nowFrom);
  const today = wall(now).toDateString();
  const regUnit = raw?.regularUnitPrice ?? vm.pack.offer?.regularUnitPrice ?? 0;
  const per = regUnit > vm.unitPrice ? regUnit - vm.unitPrice : 0;
  const savedNow = per * out.units, savedAll = per * used;
  const branchAddr = out.confirm?.address ?? out.address ?? address ?? '';
  const { height } = useWindowDimensions();
  const compact = height / k < 820;
  const remSec = Math.ceil(leftMs / 1000);
  const remLabel = `${pad(Math.floor(remSec / 60))}:${pad(remSec % 60)}`;
  const lit = expired ? 0 : Math.ceil(DASHES * Math.max(0, Math.min(1, leftMs / totalMs)));
  const tone: ColorName = expired ? 'ink3' : remSec <= 60 ? 'warning' : 'success';
  const clock = almatyHms(now);
  const day = (at: string | null) => {
    if (!at) return '';
    const w = wall(at);
    return w.toDateString() === today ? t('бүгін') : `${pad(w.getDate())}.${pad(w.getMonth() + 1)}`;
  };
  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="scan-paid">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingTop: ins.top + z(8), paddingBottom: z(8), paddingHorizontal: z(16), gap: z(compact ? 14 : 22) }} alwaysBounceVertical={false}>
        {/* Экран оқығыш тек осы тақырыпты өзі айтады: бүкіл бет «тірі» болса, сағатты секунд сайын оқып тұрар еді */}
        <View accessibilityLiveRegion="assertive" style={{ alignItems: 'center', gap: z(4), paddingHorizontal: z(4) }}>
          <Flower scene="accepted" tone="ok" disc={expired ? c.flowerOff : undefined} size={z(compact ? 56 : 76)} style={{ marginBottom: z(8) }} />
          <Text exact size={26} weight="bold" tracking={0} align="center" accessibilityRole="header">{tt('Дайын! {0} {1} алынды', [out.units, vm.unitWord(out.units)])}</Text>
          <Text exact size={15} tracking={0} color="ink2" align="center" numberOfLines={1}>{[vm.name, out.confirm?.venue || venue].filter(Boolean).join(' · ')}</Text>
        </View>
        <View testID="scan-proof" style={{ borderRadius: z(TILE_R), borderCurve: 'continuous', backgroundColor: c.dSurface }}>
          <View style={{ paddingHorizontal: z(20), paddingTop: z(20), paddingBottom: z(14) }}>
            <View style={s.between}>
              <Text exact size={14} weight="medium" tracking={0} color="ink2" style={{ flexShrink: 1 }} testID={expired ? 'scan-expired' : undefined}>{expired ? t('Бұл растау енді жарамсыз') : t('Кассирге көрсетіңіз')}</Text>
              {expired ? null : <Animated.View testID="scan-live" accessible accessibilityLabel={t('Сағат тірі жүріп тұр')} style={[{ width: z(9), height: z(9), borderRadius: 999, backgroundColor: c[tone] }, dot]} />}
            </View>
            <Text exact size={expired ? 44 : 60} weight="bold" tracking={-2.5} tabular numberOfLines={1} maxFontSizeMultiplier={1.15} color={expired ? 'ink3' : 'ink'} style={{ marginTop: z(4) }} testID="scan-clock">
              {clock.slice(0, 5)}<Text exact size={expired ? 44 : 60} weight="bold" tracking={-2.5} tabular maxFontSizeMultiplier={1.15} color={tone}>{clock.slice(5)}</Text>
            </Text>
            <View style={{ gap: z(11), marginTop: z(12) }}>
              {out.receipt ? <Row label={t('Растау нөмірі')} value={out.receipt.no} strong testID="scan-no" /> : null}
              <Row label={t('Қолданылды')} value={almatyHms(new Date(usedAtMs))} testID="scan-used" />
              {branchAddr ? <Row label={t('Мекенжай')} value={branchAddr} testID="scan-address" /> : null}
            </View>
          </View>
          <Perforation lit={lit} tone={tone} label={expired ? t('Ескірді') : tt('Жарамды: {0}', [remLabel])} calm={!expired && remSec > 60} />
          <View style={{ paddingHorizontal: z(20), paddingTop: z(16), paddingBottom: z(20), gap: z(14) }}>
            {total <= STAMPS_MAX ? (
              <View style={{ flexDirection: 'row' }} testID="scan-stamps">
                {Array.from({ length: total }, (_, i) => {
                  const fresh = i >= nowFrom && i < used;
                  return (
                    <View key={i} style={{ flex: 1, alignItems: 'center', gap: z(7) }}>
                      {i < used ? (
                        <FlowerStamp testID={fresh ? 'scan-stamp-new' : 'scan-stamp'} size={z(50)} color="success" rotate={fresh ? -9 : 7} faded={!fresh} press={fresh ? i - nowFrom : undefined} />
                      ) : (
                        <View style={[s.stamp, { width: z(50), height: z(50), borderColor: c.line, backgroundColor: c[photoBg[vm.kind]] }]}>
                          {vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={vm.pack.id} /> : null}
                        </View>
                      )}
                      <Text exact size={11} weight="semibold" tracking={0} color={fresh ? 'success' : 'ink3'} numberOfLines={1}>{fresh ? t('бүгін') : i < used ? day(dates[i]) : ''}</Text>
                    </View>
                  );
                })}
              </View>
            ) : <UnitsBar total={total} left={left} fresh={used - nowFrom} />}
            <View style={{ gap: z(7) }}>
              <View style={s.between}>
                <Text exact size={17} weight="bold" tracking={0} style={{ flexShrink: 1 }}>{tt('{0} {1} қалды', [left, vm.unitWord(left)])}</Text>
                <Text exact size={15} weight="medium" tracking={0} color="ink2">{tt('{0} күн', [daysLeft(vm.pack.validUntil)])}</Text>
              </View>
              {savedNow > 0 ? <Text exact size={13} weight="semibold" tracking={0} color="success" testID="scan-saved">{tt('Бүгін {0} үнемдедіңіз · барлығы {1}', [money(savedNow), money(savedAll)])}</Text> : null}
            </View>
          </View>
        </View>
      </ScrollView>
      <View style={{ paddingTop: z(12), paddingBottom: Math.max(ins.bottom, z(20)), paddingHorizontal: z(16), gap: z(14), alignItems: 'center' }}>
        <View style={{ alignSelf: 'stretch' }}><BigButton testID="paid-done" title={t('Дайын')} onPress={() => router.back()} /></View>
        {rated ? null : (
          <Pressable testID="paid-rate" accessibilityRole="button" hitSlop={8} onPress={() => setRate(true)}>
            <Text exact size={15} weight="semibold" tracking={0} color="accentInk">{t('Мекемеге баға беру')}</Text>
          </Pressable>
        )}
      </View>
      <Sheet open={rate} onClose={() => setRate(false)} bg="dBg" corner={28}>
        {rate ? <RateBody vm={vm} venue={out.confirm?.venue || venue} at={new Date()} onClose={() => setRate(false)} onDone={() => { setRate(false); setRated(true); }} /> : null}
      </Sheet>
    </View>
    </TextScale.Provider>
  );
}

/** Билеттегі жол: нөмір толық көрінеді (атауы қысқарады), мекенжай ұзын болса өзі қысқарады */
function Row({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID: string }) {
  return (
    <View style={s.between}>
      <Text exact size={14} tracking={0} color="ink2" numberOfLines={1} style={{ flexShrink: strong ? 1 : 0 }}>{label}</Text>
      <Text exact size={strong ? 19 : 14} weight={strong ? 'bold' : 'semibold'} tracking={0} tabular numberOfLines={1} align="right" style={{ flexShrink: strong ? 0 : 1 }} testID={testID}>{value}</Text>
    </View>
  );
}

/** Билеттің жыртылатын жері: екі ойық пен үзік сызық. Сызық — жарамды уақыт: жанып тұрған сызықшалар (lit) азая береді */
const Perforation = memo(function Perforation({ lit, tone, label, calm }: { lit: number; tone: ColorName; label: string; calm: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const notch = { position: 'absolute' as const, top: z(2), width: z(24), height: z(24), borderRadius: 999, backgroundColor: c.dBg };
  return (
    <View style={{ height: z(28), justifyContent: 'center' }} testID="scan-perforation" accessibilityValue={{ min: 0, max: DASHES, now: lit }}>
      <View style={[notch, { left: z(-12) }]} />
      <View style={[notch, { right: z(-12) }]} />
      <View style={{ position: 'absolute', left: z(22), right: z(22), flexDirection: 'row', gap: z(3) }}>
        {Array.from({ length: DASHES }, (_, i) => <View key={i} style={{ flex: 1, height: 2, borderRadius: 2, backgroundColor: i < lit ? c[tone] : c.off }} />)}
      </View>
      <View style={{ alignSelf: 'center', paddingHorizontal: z(10), backgroundColor: c.dSurface }}>
        <Text exact size={13} weight="semibold" tracking={0} tabular color={calm ? 'ink2' : tone} testID="scan-timer">{label}</Text>
      </View>
    </View>
  );
});

/** 6-дан көп бірлік: «6 / 10» және жолақ — бұрын алынғаны сұр, қазіргісі жасыл, қалғаны қара */
function UnitsBar({ total, left, fresh }: { total: number; left: number; fresh: number }) {
  const { c } = useTheme();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const before = Math.max(0, total - left - fresh);
  const parts = total <= SEGMENTS_MAX
    ? Array.from({ length: total }, (_, i) => ({ n: 1, col: i < before ? c.off : i < before + fresh ? c.success : c.ink }))
    : [{ n: before, col: c.off }, { n: fresh, col: c.success }, { n: left, col: c.ink }].filter((p) => p.n > 0);
  return (
    <View style={{ gap: z(10) }} testID="scan-units">
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: z(6) }}>
        <Text exact size={34} weight="bold" tracking={0} tabular>{left}</Text>
        <Text exact size={20} weight="bold" tracking={0} tabular color="ink3">{`/ ${total}`}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: z(4) }}>
        {parts.map((p, i) => <View key={i} style={{ flex: p.n, height: z(8), borderRadius: 999, backgroundColor: p.col }} />)}
      </View>
    </View>
  );
}

const LABELS = ['Өте нашар', 'Нашар', 'Орташа', 'Жақсы', 'Тамаша!'];
/** Чиптер: 4–5 жұлдыз — «Не ұнады?» (Figma: Дәмі · Жылдамдық · Қызмет · Тазалық · Порция), 1–3 — «Не ұнамады?» */
const GOOD: Record<Kind, string[]> = {
  food: ['Дәмі', 'Жылдамдық', 'Қызмет', 'Тазалық', 'Порция'],
  coffee: ['Дәмі', 'Жылдамдық', 'Бариста', 'Тазалық', 'Көлемі'],
  hair: ['Шебер', 'Нәтиже', 'Уақытында', 'Тазалық', 'Қызмет'],
};
const BAD: Record<Kind, string[]> = {
  food: ['Порция аз', 'Дәмі ұнамады', 'Күту ұзақ', 'Пакет қабылданбады', 'Тазалық'],
  coffee: ['Көлемі аз', 'Дәмі ұнамады', 'Күту ұзақ', 'Пакет қабылданбады', 'Тазалық'],
  hair: ['Нәтиже ұнамады', 'Кешікті', 'Күту ұзақ', 'Пакет қабылданбады', 'Тазалық'],
};

export function RateBody({ vm, venue, at, onClose, onDone }: { vm: PackVM; venue: string; at: Date; onClose: () => void; onDone: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const toast = useToast();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const good = stars === 0 || stars >= 4;
  const chips = useMemo(() => (good ? GOOD : BAD)[vm.kind], [good, vm.kind]);
  const pick = (n: number) => { haptic.selection(); if ((n >= 4) !== (stars === 0 || stars >= 4)) setTags([]); setStars(n); };
  const send = async () => {
    if (!stars || busy) return;
    setBusy(true);
    try { await ratePack(vm.pack.id, stars, tags, text); haptic.success(); toast(t('Рақмет! Бағаңыз мекемеге жетті')); onDone(); }
    catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };
  return (
    <View style={{ gap: z(16) }} testID="rate-sheet">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
        <View style={{ width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.well, alignItems: 'center', justifyContent: 'center' }}><Icon name="gStore" size={z(22)} color="accent" /></View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text exact size={16} weight="semibold" tracking={0} numberOfLines={1}>{venue}</Text>
          <Text exact size={13} tracking={0} color="ink2" numberOfLines={1}>{`${t('Бүгін')} ${hhmm(wall(at))} · ${tt('{0} пакеті', [vm.name])}`}</Text>
        </View>
      </View>
      <Text exact size={24} weight="bold" tracking={0} accessibilityRole="header">{t('Қалай болды?')}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: z(12) }} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} testID={`rate-star-${n}`} accessibilityRole="radio" accessibilityState={{ checked: n === stars }} accessibilityLabel={tt('{0} жұлдыз', [n])} hitSlop={4} scaleTo={0.9} onPress={() => pick(n)}>
            <Icon name={n <= stars ? 'starFill' : 'starLine'} size={z(40)} color={n <= stars ? 'star' : 'line'} />
          </Pressable>
        ))}
      </View>
      <Text exact size={15} weight="semibold" tracking={0} color="ink2" align="center" testID="rate-label">{stars ? t(LABELS[stars - 1]) : t('Бағаңызды таңдаңыз')}</Text>
      {(
        <>
          <Text exact size={15} weight="semibold" tracking={0}>{good ? t('Не ұнады?') : t('Не ұнамады?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: z(8) }}>
            {chips.map((x) => {
              const on = tags.includes(x);
              return (
                <Pressable key={x} testID={`rate-tag-${x}`} accessibilityRole="checkbox" accessibilityState={{ checked: on }} scaleTo={0.96}
                  onPress={() => setTags((a) => (on ? a.filter((y) => y !== x) : [...a, x]))}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: z(6), paddingHorizontal: z(14), paddingVertical: z(9), borderRadius: 999, borderWidth: 1, borderColor: on ? c.accent : c.cellLine, backgroundColor: on ? c.picked : c.dSurface }}>
                  {on ? <Icon name="gTick" size={z(14)} color="accentInk" /> : null}
                  <Text exact size={14} weight="medium" tracking={0} color={on ? 'accentInk' : 'ink'}>{t(x)}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput testID="rate-text" value={text} onChangeText={setText} multiline maxLength={500} placeholder={t('Пікір қалдыру (міндетті емес)')} placeholderTextColor={c.ink3}
            style={{ height: z(88), borderRadius: z(14), borderWidth: 1, borderColor: c.cellLine, backgroundColor: c.dSurface, paddingHorizontal: z(16), paddingTop: z(14), paddingBottom: z(14), fontSize: z(15), fontFamily: fonts.regular, color: c.ink, textAlignVertical: 'top' }} />
        </>
      )}
      <BigButton testID="rate-send" title={t('Жіберу')} disabled={!stars} busy={busy} onPress={() => void send()} />
      <Pressable testID="rate-later" accessibilityRole="button" hitSlop={8} onPress={onClose} style={{ alignSelf: 'center' }}>
        <Text exact size={15} weight="semibold" tracking={0} color="ink2" align="center">{t('Кейінірек')}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stamp: { borderRadius: 999, borderWidth: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
