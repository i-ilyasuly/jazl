// «Пакеттерім» бөліктері (Figma 05 «A — Пакеттерім · Карточкалар», 11 «Пакет беті»):
// • Units — бірліктер шкаласы: ≤ 12 бірлік — сегменттер (4 px аралық), көп болса — тұтас жолақ; биіктігі 8, бұрыш 4.
//   Түсі: белсенді — green, мерзімі жақын — orange (05) / yellow (11 К1), біткен — track.
// • DaysPill — мерзім белгісі: 23 биік, бұрыш 10, 12 Bold; жақын — orangeSoft / #D9480F, қалыпты — fill / ink2.
// • PackCard — 369 ені, бұрыш 16, шегініс 14, аралық 12: фото 56 (бұрыш 12) + атауы 17 SemiBold + «өнім · мекеме» 13 → шкала →
//   «N / M {бірлік} қалды» (24 Bold + 14) және «Қолдану» (40 биік, бұрыш 14, қара). Жақын болса — жасыл «Қайта алу» жолағы.
// • RateCard — «… қалай болды?» (15 SemiBold), мекеме · уақыт (12), ✕, 5 жұлдыз (30).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { photoBg } from '@/catalog/OfferCard';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { goBack } from '@/lib/nav';
import { daysLeft, packState, type PackState } from './api';
import type { PackVM } from './view';

export const SOON_INK = '#D9480F';

// Шкала (анимация №3/5): ашылғанда сегменттер солдан оңға кезекпен толады; бірлік жұмсалғанда соңғы толы сегмент оңнан солға қарай «ағып» кетеді.
function Seg({ on, i, color, track, reduce, h = 8 }: { on: boolean; i: number; color: string; track: string; reduce: boolean; h?: number }) {
  const f = useSharedValue(reduce ? (on ? 1 : 0) : 0);
  useEffect(() => {
    f.set(reduce ? (on ? 1 : 0) : on ? withDelay(80 + i * 55, withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) })) : withTiming(0, { duration: 420, easing: Easing.inOut(Easing.quad) }));
  }, [on, i, reduce, f]);
  const a = useAnimatedStyle(() => ({ width: `${f.get() * 100}%` }));
  return <View style={[u.seg, { height: h, borderRadius: h / 2, backgroundColor: track, overflow: 'hidden' }]}><Animated.View style={[{ height: h, borderRadius: h / 2, backgroundColor: color }, a]} /></View>;
}

export function Units({ left, total, tone, max = 12, h = 8 }: { left: number; total: number; tone: ColorName; max?: number; h?: number }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const p = Math.max(0, Math.min(1, left / Math.max(1, total)));
  const w = useSharedValue(reduce ? p : 0);
  useEffect(() => { w.set(reduce ? p : withTiming(p, { duration: 800, easing: Easing.out(Easing.cubic) })); }, [p, reduce, w]);
  const bar = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  if (total > max) {
    return (
      <View style={[u.bar, { height: h, borderRadius: h / 2, backgroundColor: c.track }]} accessibilityElementsHidden>
        <Animated.View style={[{ height: h, borderRadius: h / 2, backgroundColor: c[tone] }, bar]} />
      </View>
    );
  }
  // Сол жақтан — қалған бірліктер (Figma: 3 / 4 — алғашқы үшеуі түсті)
  return (
    <View style={u.row} accessibilityElementsHidden>
      {Array.from({ length: total }, (_, i) => <Seg key={i} i={i} h={h} on={i < left} color={c[tone]} track={c.track} reduce={reduce} />)}
    </View>
  );
}

export function DaysPill({ text, soon, muted }: { text: string; soon?: boolean; muted?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[u.pill, { backgroundColor: soon ? c.orangeSoft : muted ? c.fillAlt : c.fill }]}>
      <Text size={12} weight="bold" style={{ color: soon ? SOON_INK : c.ink2 }}>{text}</Text>
    </View>
  );
}

const KIND_ICON = { food: 'burger', coffee: 'cup', hair: 'scissors' } as const;
export function Thumb({ vm, size = 56, r = 12 }: { vm: PackVM; size?: number; r?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: r, overflow: 'hidden', backgroundColor: c[photoBg[vm.kind]] }}>
      {vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={vm.pack.id} transition={120} />
        : <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><Icon name={KIND_ICON[vm.kind]} size={Math.round(size * 0.5)} color="ink2" /></View>}
    </View>
  );
}

export const toneOf = (st: PackState): ColorName => (st === 'soon' ? 'orange' : st === 'active' ? 'green' : 'green');

// Пакет карточкасы (Патша, 2026-12-02; Figma 05 «Пакет · жаңа» 332:2530 / 332:2555 / 335:26356): атауы … мерзімі;
// қалған сан 28 + «/ 12 кесе» 15 + «Қолдану»; сипаттама; бірліктер жолағы жазусыз — бөлік саны = жалпы бірлік, боялғаны = қалғаны,
// түсі қалған үлеске қарай: > 50% жасыл, 25–50% сарғыш, ≤ 25% қызыл. 20-дан көп бірлік — тұтас жолақ.
export const leftTone = (left: number, total: number): ColorName => { const r = total > 0 ? left / total : 0; return r > 0.5 ? 'green' : r > 0.25 ? 'orange' : 'red'; };
export const PackCard = memo(function PackCard({ vm, onUse }: { vm: PackVM; onUse: (vm: PackVM) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const p = vm.pack;
  const st = packState(p);
  const d = daysLeft(p.validUntil);
  const soon = st === 'soon';
  const sub = [vm.product, vm.venueName].filter(Boolean).join(' · ');
  return (
    <Pressable testID={`pack-${p.id}`} accessibilityLabel={`${vm.name}. ${tt('{0} / {1} қалды', [p.unitsLeft, p.unitsTotal])}`} scaleTo={0.985}
      onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })} style={[u.card, { backgroundColor: c.surface }]}>
      <View style={u.head}>
        {/* 32 px фото (ұсыныс №8): пакетті бір қарағанда тану */}
        <Thumb vm={vm} size={32} r={8} />
        <Text size={15} weight="semibold" numberOfLines={1} style={{ flex: 1 }}>{vm.name}</Text>
        <Text size={13} style={{ color: soon ? SOON_INK : c.ink3 }}>{soon ? tt('{0} күн қалды', [d]) : tt('{0} күн', [d])}</Text>
      </View>
      <View style={u.foot}>
        <View style={u.count}>
          <Text size={28} weight="bold" lineHeight={34}>{p.unitsLeft}</Text>
          <Text size={15} weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>{`/ ${p.unitsTotal} ${vm.unitWord(p.unitsTotal)}`}</Text>
        </View>
        <Pressable testID={`use-${p.id}`} accessibilityLabel={t('Қолдану')} onPress={() => onUse(vm)} style={[u.use, { backgroundColor: c.ink }]}>
          <Text size={14} weight="semibold" style={{ color: c.bg }}>{t('Қолдану')}</Text>
        </Pressable>
      </View>
      {sub ? <Text size={13} color="ink3" numberOfLines={1} style={{ marginTop: -4 }}>{sub}</Text> : null}
      <Units left={p.unitsLeft} total={p.unitsTotal} tone={leftTone(p.unitsLeft, p.unitsTotal)} max={20} h={6} />
      {soon && vm.offerActive ? (
        <View style={[u.again, { backgroundColor: c.greenSoft }]}>
          <Text size={13} weight="medium" style={{ flex: 1 }}>{t('Қазір қайта алсаңыз, қалған бірлік жаңа пакетке қосылады')}</Text>
          <Pressable testID={`again-${p.id}`} onPress={() => router.push({ pathname: '/rebuy/[pack]', params: { pack: p.id } })} style={[u.againBtn, { backgroundColor: c.greenInk }]}>
            <Text size={13} weight="semibold" style={{ color: '#FFFFFF' }}>{t('Қайта алу')}</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
});

export function Stars({ value, onPick, size = 30, gap = 8 }: { value: number; onPick: (n: number) => void; size?: number; gap?: number }) {
  const { t, tt } = useT();
  return (
    <View style={{ flexDirection: 'row', gap }} accessibilityRole="adjustable" accessibilityLabel={t('Баға беру')}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} testID={`star-${n}`} accessibilityLabel={tt('{0} жұлдыз', [n])} hitSlop={4} scaleTo={0.85} onPress={() => onPick(n)} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={n <= value ? 'starFill' : 'starLine'} size={size - 4} color={n <= value ? 'yellow' : 'track'} />
        </Pressable>
      ))}
    </View>
  );
}

export function RateCard({ title, sub, onRate, onClose }: { title: string; sub: string; onRate: (n: number) => void; onClose: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <View style={[u.rate, { backgroundColor: c.surface }]} testID="rate-card">
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text size={15} weight="semibold" numberOfLines={1}>{title}</Text>
          <Text size={12} color="ink3" numberOfLines={1}>{sub}</Text>
        </View>
        <Pressable testID="rate-close" accessibilityLabel={t('Жабу')} hitSlop={12} onPress={onClose} style={{ paddingTop: 6 }}><Icon name="x" size={14} color="ink3" /></Pressable>
      </View>
      <Stars value={0} onPick={onRate} />
    </View>
  );
}

/** Ішкі беттердің навбары (Figma 11/16): ‹ (44, ақ дөңгелек), ортада атауы 17 SemiBold, оң жақта — әрекет не бос орын */
export function Nav({ title, right }: { title: string; right?: React.ReactNode }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <View style={u.nav}>
      <Pressable testID="nav-back" accessibilityLabel={t('Артқа')} onPress={goBack} style={[u.round, { backgroundColor: c.surface }]}><Icon name="back" size={22} /></Pressable>
      <Text size={17} weight="semibold" accessibilityRole="header">{title}</Text>
      {right ?? <View style={{ width: 44 }} />}
    </View>
  );
}

const u = StyleSheet.create({
  nav: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 8, borderRadius: 4 },
  pill: { borderRadius: 12, paddingVertical: 4, paddingHorizontal: 9 },
  card: { borderRadius: 16, padding: 14, gap: 10, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  count: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  use: { height: 36, borderRadius: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  again: { borderRadius: 12, paddingVertical: 8, paddingLeft: 12, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  againBtn: { borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
  rate: { borderRadius: 16, paddingTop: 12, paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
});
