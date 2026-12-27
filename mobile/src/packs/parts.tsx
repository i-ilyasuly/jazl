// «Пакеттерім» бөліктері — Duet (27-блок, 06 «Пакеттерім» v1-a 832:6762; 11 «Пакет беті»). Бәрі бет масштабымен k (TextScale).
// • Units — бірліктер шкаласы: ≤ max бірлік — сегменттер (аралық 4), көп болса — тұтас жолақ; толық дөңгелек.
//   Түсі: қалғаны — мерзіміне қарай жасыл / сары / қызыл (ringTone, басты беттегі сақинамен бірдей; Патша, 2026-12-25), жұмсалғаны — line.
// • DaysPill — мерзім белгісі: толық дөңгелек, шегініс 4/10, Duet/Micro; түсі шкаламен бірдей — ашық қызыл / сары / жасыл фон + қою жазу (RING_CARD; Патша, 2026-12-26).
// • PackCard — $surface, бұрыш 16, шегініс 16, аралық 14 (жақын болса — жиегі dangerSoft 1,5): фото 44 (бұрыш 12) + атауы Body strong +
//   «өнім · мекеме» Caption ink2 + мерзім белгісі → «N» H1 + «/ M {бірлік} қалды» Body ink2 және «Қолдану» (accentSoft, QR белгісі, 40 биік) →
//   шкала 6 → жақын болса accentSoft «Қазір қайта алсаңыз…» + «Қайта алу ›».
// • RateCard — ықшам жол: «… қалай болды?» Body strong + «мекеме · бағаңыз басқаларға көмектеседі» Caption + 5 жұлдыз (Body L, ink3).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useContext, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { photoBg } from '@/catalog/OfferCard';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';
import { goBack } from '@/lib/nav';
import { daysLeft, packState, RING_CARD, ringTone } from './api';
import { canRebuy, type PackVM } from './view';
import { fixed } from '@/theme/tokens';

export const SOON_INK = fixed.soonInk;

// Шкала (анимация №3/5): ашылғанда сегменттер солдан оңға кезекпен толады; бірлік жұмсалғанда соңғы толы сегмент оңнан солға қарай «ағып» кетеді.
function Seg({ on, i, color, track, reduce, h = 8, gap = 4 }: { on: boolean; i: number; color: string; track: string; reduce: boolean; h?: number; gap?: number }) {
  const f = useSharedValue(reduce ? (on ? 1 : 0) : 0);
  useEffect(() => {
    f.set(reduce ? (on ? 1 : 0) : on ? withDelay(80 + i * 55, withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) })) : withTiming(0, { duration: 420, easing: Easing.inOut(Easing.quad) }));
  }, [on, i, reduce, f]);
  const a = useAnimatedStyle(() => ({ width: `${f.get() * 100}%` }));
  return <View style={[u.seg, { height: h, borderRadius: h / 2, backgroundColor: track, overflow: 'hidden', marginLeft: i ? gap : 0 }]}><Animated.View style={[{ height: h, borderRadius: h / 2, backgroundColor: color }, a]} /></View>;
}

export function Units({ left, total, tone, max = 12, h = 8 }: { left: number; total: number; tone: ColorName; max?: number; h?: number }) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  const g = sc(4, k);
  const reduce = useReducedMotion();
  const p = Math.max(0, Math.min(1, left / Math.max(1, total)));
  const w = useSharedValue(reduce ? p : 0);
  useEffect(() => { w.set(reduce ? p : withTiming(p, { duration: 800, easing: Easing.out(Easing.cubic) })); }, [p, reduce, w]);
  const bar = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  if (total > max) {
    return (
      <View style={[u.bar, { height: h, borderRadius: h / 2, backgroundColor: c.off }]} accessibilityElementsHidden>
        <Animated.View style={[{ height: h, borderRadius: h / 2, backgroundColor: c[tone] }, bar]} />
      </View>
    );
  }
  // Сол жақтан — қалған бірліктер (Figma: 3 / 4 — алғашқы үшеуі түсті)
  return (
    <View style={u.row} accessibilityElementsHidden>
      {Array.from({ length: total }, (_, i) => <Seg key={i} i={i} h={h} gap={g} on={i < left} color={c[tone]} track={c.off} reduce={reduce} />)}
    </View>
  );
}

export function DaysPill({ text, days }: { text: string; days: number }) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  const tone = RING_CARD[ringTone(days)];
  return (
    <View testID="days-pill" style={[u.pill, { paddingVertical: sc(4, k), paddingHorizontal: sc(10, k), backgroundColor: c[tone.bg] }]}>
      <Text type="micro" color={tone.ink} numberOfLines={1}>{text}</Text>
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

// Пакет карточкасы — Duet 06 v1-a (Figma 832:6762 «Пакет карточкасы»): мерзімі жақын (≤ 3 күн) — жиегі, белгісі мен шкаласы қызыл,
// 4–7 күн — шкаласы сары, одан көп — жасыл (басты бетпен бірдей; Патша, 2026-12-25). «Қолдану» — accent батырма (4-нұсқа, 2026-12-25: ең керек әрекет бірден көрінсін); «Қайта алу» — тек мерзімі жақын, ұсыныс әлі сатылса.
export const PackCard = memo(function PackCard({ vm, onUse }: { vm: PackVM; onUse: (vm: PackVM) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = useContext(TextScale);
  const z = (n: number) => sc(n, k);
  const p = vm.pack;
  const st = packState(p);
  const d = daysLeft(p.validUntil);
  const soon = st === 'soon';
  const sub = [vm.product, vm.venueName].filter(Boolean).join(' · ');
  return (
    <Pressable testID={`pack-${p.id}`} accessibilityLabel={`${vm.name}. ${tt('{0} / {1} қалды', [p.unitsLeft, p.unitsTotal])}`} scaleTo={0.985}
      onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })}
      style={[{ backgroundColor: c.dSurface, borderRadius: z(16), padding: z(16), gap: z(14) }, soon ? { borderWidth: 1.5, borderColor: c.dangerSoft } : null]}>
      <View style={[u.rowC, { gap: z(12) }]}>
        <Thumb vm={vm} size={z(44)} r={z(12)} />
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="bodyStrong" numberOfLines={1}>{vm.name}</Text>
          {sub ? <Text type="caption" color="ink2" numberOfLines={1}>{sub}</Text> : null}
        </View>
        <DaysPill days={d} text={soon ? tt('{0} күн қалды', [d]) : tt('{0} күн', [d])} />
      </View>
      <View style={[u.rowC, { gap: z(8), minHeight: z(40) }]}>
        <View style={[u.count, { gap: z(6) }]}>
          <Text type="h1">{p.unitsLeft}</Text>
          {/* Орысшада «Использовать» батырмасы ұзын — жазу қиылмай, екі жолға ауысады (қазақшада бір жол, Figma-дағыдай) */}
          <Text type="body" color="ink2" numberOfLines={2} style={{ flexShrink: 1 }}>{tt('/ {0} {1} қалды', [p.unitsTotal, vm.unitWord(p.unitsTotal)])}</Text>
        </View>
        <Pressable testID={`use-${p.id}`} accessibilityLabel={t('Қолдану|ctx:button')} onPress={() => onUse(vm)}
          style={[u.rowC, { backgroundColor: c.accent, borderRadius: 999, height: z(40), paddingLeft: z(16), paddingRight: z(18), gap: z(6) }]}>
          <Icon name="qr" size={z(18)} color="dOnAccent" />
          <Text type="button" color="dOnAccent">{t('Қолдану|ctx:button')}</Text>
        </Pressable>
      </View>
      <Units left={p.unitsLeft} total={p.unitsTotal} tone={ringTone(d)} max={20} h={z(6)} />
      {soon && canRebuy(vm) ? (
        <View style={[u.rowC, { backgroundColor: c.inset, borderRadius: z(12), paddingVertical: z(10), paddingHorizontal: z(12), gap: z(8) }]}>
          <Text type="caption" style={{ flex: 1 }}>{tt('Қазір қайта алсаңыз, қалған {0} {1} жаңа пакетке қосылады', [p.unitsLeft, vm.unitWord(p.unitsLeft)])}</Text>
          <Pressable testID={`again-${p.id}`} hitSlop={8} onPress={() => router.push({ pathname: '/rebuy/[pack]', params: { pack: p.id } })}>
            <Text type="bodyStrong" color="accentInk">{`${t('Қайта алу')} ›`}</Text>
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
          <Icon name={n <= value ? 'starFill' : 'starLine'} size={size - 4} color={n <= value ? 'warning' : 'line'} />
        </Pressable>
      ))}
    </View>
  );
}

// «… қалай болды?» — Duet «Бағалау · ықшам»: $surface, бұрыш 16, шегініс 12/16, аралық 12; оң жақта 5 жұлдыз (Body L, ink3, аралығы 2).
// Карточка қолданылғаннан кейін 3 күн көрінеді; жұлдызды басқанда баға кетеді де, карточка жасырылады.
export function RateCard({ title, sub, onRate }: { title: string; sub: string; onRate: (n: number) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = useContext(TextScale);
  return (
    <View style={[u.rowC, { backgroundColor: c.dSurface, borderRadius: sc(16, k), paddingVertical: sc(12, k), paddingHorizontal: sc(16, k), gap: sc(12, k) }]} testID="rate-card">
      <View style={{ flex: 1, gap: sc(2, k) }}>
        <Text type="bodyStrong" numberOfLines={1}>{title}</Text>
        <Text type="caption" color="ink2" numberOfLines={1}>{sub}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: sc(2, k) }} accessibilityRole="adjustable" accessibilityLabel={t('Баға беру')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} testID={`star-${n}`} accessibilityLabel={tt('{0} жұлдыз', [n])} hitSlop={{ top: 10, bottom: 10, left: 1, right: 1 }} scaleTo={0.85} onPress={() => onRate(n)}>
            <Text type="bodyL" color="ink3">★</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Ішкі беттердің навбары (Figma 11/16): ‹ (44; күндіз сұрғылт бетте ақ дөңгелек), ортада атауы 17 SemiBold, оң жақта — әрекет не бос орын */
export function Nav({ title, right }: { title: string; right?: React.ReactNode }) {
  const { t } = useT();
  const { c, scheme } = useTheme();
  return (
    <View style={u.nav}>
      <GlassButton icon="back" label={t('Артқа')} onPress={goBack} tint={scheme === 'dark' ? undefined : c.cell} testID="nav-back" />
      <Text size={17} weight="semibold" accessibilityRole="header">{title}</Text>
      {right ?? <View style={{ width: 44 }} />}
    </View>
  );
}

const u = StyleSheet.create({
  nav: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  seg: { flex: 1, height: 8, borderRadius: 4 },
  pill: { borderRadius: 999 },
  rowC: { flexDirection: 'row', alignItems: 'center' },
  count: { flex: 1, flexDirection: 'row', alignItems: 'baseline' },
});
