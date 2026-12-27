// Duet 2 · 10 v2-c «Дайын!» — сканер сәтті алынды (Figma 900:4990, түнгі 900:5032; 15.12) және
// Duet 2 · 28 v3-l «Қалай болды?» — толық бағалау парағы сол экранның үстінен (Figma 916:5975, түнгі 916:6058).
// v2-c: фон var(--bg), 9 конфетти (accent / warning / success / info), белгі 104 (success + ақ ✓), «Дайын! 1 донер алынды» 26 Bold,
// «Тойымды · Dämdi Doner» 15 ink2, «Кассирге дәлел» (surface, 1 px line, бұрыш 16, шегініс 16): «Кассирге көрсетіңіз» 12 Medium ink3,
// секундпен жүретін сағат 34 Bold, жыпылықтаған жасыл нүкте 8 + «Растау № 4417 · сағат тірі жүріп тұр» 12 Medium ink2;
// мөрлер (48: алынғаны — 2 px үзік ink3 жиек + күні 11 Semibold, қалғаны — 2 px line жиек + өнім суреті), «2 донер қалды · 24 күн» 15 Semibold,
// үнем (successSoft, 13 Semibold success); төменде «Дайын» (accent 52) және «Мекемеге баға беру» 15 Semibold accentInk.
// v3-l: парақ (var(--bg), бұрыш 28, шегініс 20, аралық 16): мекеме (accentSoft 44 + дүкен 22, 16 Semibold, 13 ink2),
// «Қалай болды?» 24 Bold, 5 жұлдыз 40 (аралық 12; толғаны warning, бос — line), атауы 15 Semibold ink2, «Не ұнады?» 15 Semibold,
// чиптер (таңдалғаны accentSoft + 1 px accent + ✓ 14, 14 Medium accentInk; қалғаны surface + 1 px line, ink), пікір өрісі (surface,
// 1 px line, бұрыш 14, биіктігі 88), «Жіберу», «Кейінірек» 15 Semibold ink2.
import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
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
import { fonts } from '@/theme/tokens';
import { useToast } from '@/ui/Feedback';
import { Flower } from '@/ui/Flower';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Sheet } from '@/ui/Sheet';
import { Text, TextScale } from '@/ui/Text';
import { useSensitive } from '@/lib/sensitive';
import { daysLeft, ratePack, usePackEvents, type RedeemOut } from './api';
import { hhmm, wall } from './time';
import type { PackVM } from './view';

const pad = (n: number) => String(n).padStart(2, '0');
const almatyHms = (d: Date) => { const w = wall(d); return `${pad(w.getHours())}:${pad(w.getMinutes())}:${pad(w.getSeconds())}`; };
const LIVE_MS = 5 * 60_000;
/** Конфетти (Figma: x, y, өлшем, түс) — 393 × 852 жақтауда */
const CONFETTI: [number, number, number, ColorName][] = [
  [40, 140, 10, 'accent'], [330, 120, 8, 'warning'], [70, 300, 6, 'success'], [340, 330, 12, 'yellow'], [180, 96, 6, 'warning'],
  [24, 220, 8, 'success'], [356, 200, 6, 'accent'], [260, 330, 8, 'warning'], [120, 350, 6, 'yellow'],
];
/** Мөрлер: 6-дан көп бірлікте қатар сыймайды — көрсетпейміз */
const STAMPS_MAX = 6;

/** Алынған бірліктердің күндері (ескісінен): пакет оқиғаларынан (units < 0 — жұмсалғаны) */
export function usedDates(events: { units: number; at: string }[] | undefined, used: number): (string | null)[] {
  const out: string[] = [];
  for (const e of [...(events ?? [])].filter((x) => x.units < 0).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    for (let i = 0; i < -e.units; i++) out.push(e.at);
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
  const dates = usedDates(ev.data, used);
  const today = wall(now).toDateString();
  const regUnit = raw?.regularUnitPrice ?? vm.pack.offer?.regularUnitPrice ?? 0;
  const per = regUnit > vm.unitPrice ? regUnit - vm.unitPrice : 0;
  const savedNow = per * out.units, savedAll = per * used;
  const branchAddr = out.confirm?.address ?? out.address ?? address ?? '';
  const remSec = Math.ceil(leftMs / 1000);
  const remLabel = `${pad(Math.floor(remSec / 60))}:${pad(remSec % 60)}`;
  const pct = Math.max(0, Math.min(1, leftMs / totalMs));
  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="scan-paid" accessibilityLiveRegion="assertive">
      {CONFETTI.map(([x, y, d, col], i) => (
        <View key={i} pointerEvents="none" style={{ position: 'absolute', left: z(x), top: ins.top + z(y - 54), width: z(d), height: z(d), borderRadius: 999, backgroundColor: c[col] }} />
      ))}
      <View style={{ position: 'absolute', left: 0, right: 0, top: ins.top + z(88), paddingHorizontal: z(24), gap: z(12), alignItems: 'center' }}>
        <Flower scene="accepted" tone="ok" size={z(112)} style={{ marginTop: z(-16) }} />
        <Text exact size={26} weight="bold" tracking={0} align="center" accessibilityRole="header">{tt('Дайын! {0} {1} алынды', [out.units, vm.unitWord(out.units)])}</Text>
        <Text exact size={15} tracking={0} color="ink2" align="center" numberOfLines={1}>{[vm.name, out.confirm?.venue || venue].filter(Boolean).join(' · ')}</Text>
        <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: z(5), padding: z(16), borderRadius: z(16), borderWidth: 1, borderColor: expired ? c.line : c.cellLine, backgroundColor: expired ? c.surface2 : c.dSurface }} testID="scan-proof">
          <Text exact size={12} weight="medium" tracking={0} color="ink3">{expired ? t('Ескірді') : t('Кассирге көрсетіңіз')}</Text>
          <Text exact size={34} weight="bold" tracking={0} color={expired ? 'ink3' : 'ink'} tabular testID="scan-clock">{almatyHms(now)}</Text>
          <Text exact size={12} weight="medium" tracking={0} color="ink3" align="center" numberOfLines={1} testID="scan-meta">
            {[tt('Қолданылды: {0}', [almatyHms(new Date(usedAtMs))]), branchAddr].filter(Boolean).join(' · ')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
            <Animated.View style={[{ width: z(8), height: z(8), borderRadius: 999, backgroundColor: expired ? c.ink3 : c.success }, dot]} />
            <Text exact size={12} weight="medium" tracking={0} color={expired ? 'ink3' : 'ink2'} testID={expired ? 'scan-expired' : 'scan-live'}>
              {expired
                ? t('Бұл растау енді жарамсыз')
                : out.receipt ? tt('Растау № {0} · сағат тірі жүріп тұр', [out.receipt.no]) : t('Сағат тірі жүріп тұр')}
            </Text>
          </View>
          {expired ? null : (
            <View style={{ alignSelf: 'stretch', gap: z(4), marginTop: z(4) }}>
              <View style={{ height: z(4), borderRadius: 999, backgroundColor: c.off, overflow: 'hidden' }}>
                <View style={{ height: '100%', width: `${Math.round(pct * 100)}%`, backgroundColor: remSec <= 60 ? c.warning : c.success, borderRadius: 999 }} />
              </View>
              <Text exact size={11} weight="semibold" tracking={0} color={remSec <= 60 ? 'warning' : 'ink3'} align="center" tabular testID="scan-timer">{tt('Жарамды: {0}', [remLabel])}</Text>
            </View>
          )}
        </View>
        {total <= STAMPS_MAX ? (
          <View style={{ flexDirection: 'row', gap: z(10), paddingTop: z(6), paddingHorizontal: z(24), alignSelf: 'stretch' }} testID="scan-stamps">
            {Array.from({ length: total }, (_, i) => {
              const at = i < used ? dates[i] : undefined;
              const atW = at ? wall(at) : null;
              return (
                <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                  {i < used ? (
                    <View style={[s.stamp, { width: z(48), height: z(48), borderColor: c.ink3, borderStyle: 'dashed' }]}>
                      {/* «сегодня» 11-мен дөңгелектен шығып кетеді */}
                      <Text exact size={(!atW || atW.toDateString() === today) && t('бүгін').length > 6 ? 10 : 11} weight="semibold" tracking={0} color="ink3" numberOfLines={1}>{atW ? (atW.toDateString() === today ? t('бүгін') : `${pad(atW.getDate())}.${pad(atW.getMonth() + 1)}`) : t('бүгін')}</Text>
                    </View>
                  ) : (
                    <View style={[s.stamp, { width: z(48), height: z(48), borderColor: c.line, backgroundColor: c[photoBg[vm.kind]] }]}>
                      {vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={vm.pack.id} /> : null}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}
        <Text exact size={15} weight="semibold" tracking={0} align="center">{`${tt('{0} {1} қалды', [left, vm.unitWord(left)])} · ${tt('{0} күн', [daysLeft(vm.pack.validUntil)])}`}</Text>
        {savedNow > 0 ? (
          <View style={{ backgroundColor: c.successSoft, borderRadius: 999, paddingHorizontal: z(14), paddingVertical: z(8) }} testID="scan-saved">
            <Text exact size={13} weight="semibold" tracking={0} color="success">{tt('Бүгін {0} үнемдедіңіз · барлығы {1}', [money(savedNow), money(savedAll)])}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(ins.bottom, z(20)), paddingHorizontal: z(16), gap: z(14), alignItems: 'center' }}>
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
            <Icon name={n <= stars ? 'starFill' : 'starLine'} size={z(40)} color={n <= stars ? 'warning' : 'line'} />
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
  stamp: { borderRadius: 999, borderWidth: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
