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
function Seg({ on, i, color, track, reduce }: { on: boolean; i: number; color: string; track: string; reduce: boolean }) {
  const f = useSharedValue(reduce ? (on ? 1 : 0) : 0);
  useEffect(() => {
    f.set(reduce ? (on ? 1 : 0) : on ? withDelay(80 + i * 55, withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) })) : withTiming(0, { duration: 420, easing: Easing.inOut(Easing.quad) }));
  }, [on, i, reduce, f]);
  const a = useAnimatedStyle(() => ({ width: `${f.get() * 100}%` }));
  return <View style={[u.seg, { backgroundColor: track, overflow: 'hidden' }]}><Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: color }, a]} /></View>;
}

export function Units({ left, total, tone }: { left: number; total: number; tone: ColorName }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const p = Math.max(0, Math.min(1, left / Math.max(1, total)));
  const w = useSharedValue(reduce ? p : 0);
  useEffect(() => { w.set(reduce ? p : withTiming(p, { duration: 800, easing: Easing.out(Easing.cubic) })); }, [p, reduce, w]);
  const bar = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  if (total > 12) {
    return (
      <View style={[u.bar, { backgroundColor: c.track }]} accessibilityElementsHidden>
        <Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: c[tone] }, bar]} />
      </View>
    );
  }
  // Сол жақтан — қалған бірліктер (Figma: 3 / 4 — алғашқы үшеуі түсті)
  return (
    <View style={u.row} accessibilityElementsHidden>
      {Array.from({ length: total }, (_, i) => <Seg key={i} i={i} on={i < left} color={c[tone]} track={c.track} reduce={reduce} />)}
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

export function Thumb({ vm, size = 56, r = 12 }: { vm: PackVM; size?: number; r?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: r, overflow: 'hidden', backgroundColor: c[photoBg[vm.kind]] }}>
      {vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={vm.pack.id} transition={120} /> : null}
    </View>
  );
}

export const toneOf = (st: PackState): ColorName => (st === 'soon' ? 'orange' : st === 'active' ? 'green' : 'green');

// Пакет карточкасы (Патша, 2026-12-01; Figma 05 «Пакет · жаңа» 332:2530 — тапсырыс күйі стилінде):
// [санат белгішесі] атауы … мерзімі; үлкен қалған сан «/ 12 кесе» + «Қолдану»; сипаттама; 3 кезең: Алынды → Қолдануда (жұмсалған үлесі) → мерзім соңы.
const KIND_ICON = { food: 'burger', coffee: 'cup', hair: 'scissors' } as const;
const ddmm = (iso: string) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const PackCard = memo(function PackCard({ vm, onUse }: { vm: PackVM; onUse: (vm: PackVM) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const p = vm.pack;
  const st = packState(p);
  const d = daysLeft(p.validUntil);
  const soon = st === 'soon';
  const sub = [vm.product, vm.venueName].filter(Boolean).join(' · ');
  const used = p.unitsTotal > 0 ? (p.unitsTotal - p.unitsLeft) / p.unitsTotal : 0;
  const late = soon ? tt('{0} күн қалды', [d]) : tt('{0} дейін', [ddmm(p.validUntil)]);
  const stages: [string, number, string, boolean][] = [
    [t('Алынды'), 1, c.green, false],
    [t('Қолдануда'), used, c.green, true],
    [late, soon ? 0.35 : 0, soon ? c.orange : c.green, false],
  ];
  return (
    <Pressable testID={`pack-${p.id}`} accessibilityLabel={`${vm.name}. ${tt('{0} / {1} қалды', [p.unitsLeft, p.unitsTotal])}`} scaleTo={0.985}
      onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })} style={[u.card, { backgroundColor: c.surface }]}>
      <View style={u.head}>
        <Icon name={KIND_ICON[vm.kind]} size={20} color="green" />
        <Text size={16} weight="semibold" numberOfLines={1} style={{ flex: 1 }}>{vm.name}</Text>
        <Text size={15} style={{ color: soon ? SOON_INK : c.ink3 }}>{soon ? tt('{0} күн қалды', [d]) : tt('{0} күн', [d])}</Text>
      </View>
      <View style={u.foot}>
        <View style={u.count}>
          <Text size={40} weight="bold" lineHeight={46}>{p.unitsLeft}</Text>
          <Text size={20} weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>{`/ ${p.unitsTotal} ${vm.unitWord(p.unitsTotal)}`}</Text>
        </View>
        <Pressable testID={`use-${p.id}`} accessibilityLabel={t('Қолдану')} onPress={() => onUse(vm)} style={[u.use, { backgroundColor: c.ink }]}>
          <Text size={15} weight="semibold" style={{ color: c.bg }}>{t('Қолдану')}</Text>
        </Pressable>
      </View>
      {sub ? <Text size={15} color="ink3" numberOfLines={1} style={{ marginTop: -4 }}>{sub}</Text> : null}
      <View style={u.stages} accessibilityElementsHidden>
        {stages.map(([label, fill, color, bold], i) => (
          <View key={i} style={{ flex: 1, gap: 8 }}>
            <View style={[u.stageBar, { backgroundColor: c.track }]}><View style={{ width: `${Math.round(Math.min(1, Math.max(0, fill)) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: color }} /></View>
            <Text size={14} weight={bold ? 'bold' : 'regular'} numberOfLines={1} style={{ color: i === 2 ? (soon ? SOON_INK : c.ink3) : c.ink }}>{label}</Text>
          </View>
        ))}
      </View>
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
  pill: { borderRadius: 10, paddingVertical: 4, paddingHorizontal: 9 },
  card: { borderRadius: 24, padding: 18, gap: 14, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  count: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  stages: { flexDirection: 'row', gap: 8 },
  stageBar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  use: { height: 42, borderRadius: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  again: { borderRadius: 12, paddingVertical: 8, paddingLeft: 12, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  againBtn: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  rate: { borderRadius: 16, paddingTop: 12, paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
});
