// Басты беттің бөліктері (Figma 02-1 «пакеті бар», 02-2 «пакеті жоқ»):
// • CategoryTiles — 3 санат (114×125, бұрыш 24, сурет 90×64, атау 15 SemiBold, «N ұсыныс» 12). Іздеу бетінде де (14-A).
// • PackRings — белсенді пакеттер сақинасы (62 биік, бұрыш 22, жиек line): сақина 40 (4 px), ішінде қалған бірлік;
//   мерзімі ≤ 3 күн — қызыл сақина және «N күн қалды!» қызғылт сары. Басқанда — пакет беті.
// • Banners — ауыспалы жарнама: 320×156 слайдтар, бұрыш 28, 8 с сайын ауысады (Reduce Motion — ауыспайды), астында нүктелер.
// • WeekCard — «Апта ұсынысы» (жарнама орны, ТОП): фото 150 + атауы, мекеме · км · саны, баға.
// • HowItWorks — жаңа клиент: «Қалай жұмыс істейді?» 3 қадам.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { photoBg, PromoTag } from '@/catalog/OfferCard';
import { fmtKm, type OfferVM } from '@/catalog/model';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { daysLeft, SOON_DAYS, type Pack } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export const TILE_ART: Record<Kind, number> = {
  food: require('../../assets/tiles/food.webp'),
  coffee: require('../../assets/tiles/coffee.webp'),
  hair: require('../../assets/tiles/hair.webp'),
};
export const KIND_LABEL: Record<Kind, string> = { food: 'Тағам', coffee: 'Кофе', hair: 'Шаштараз' };

export function CategoryTiles({ counts, onPick }: { counts: Record<Kind, number>; onPick: (k: Kind) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <View style={s.tiles}>
      {(['food', 'coffee', 'hair'] as Kind[]).map((k) => (
        <Pressable key={k} testID={`cat-${k}`} accessibilityLabel={`${t(KIND_LABEL[k])}, ${tt('{0} ұсыныс', [counts[k]])}`} onPress={() => onPick(k)} style={[s.tile, { backgroundColor: c.surface }]}>
          <Image source={TILE_ART[k]} style={s.tileArt} contentFit="contain" />
          <Text size={15} weight="semibold" numberOfLines={1}>{t(KIND_LABEL[k])}</Text>
          <Text size={12} color="ink3" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ letterSpacing: -0.2 }}>{tt('{0} ұсыныс', [counts[k]])}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Ring({ left, total, soon }: { left: number; total: number; soon: boolean }) {
  const { c } = useTheme();
  const r = 18, len = 2 * Math.PI * r, p = total > 0 ? left / total : 0;
  return (
    <View style={s.ring}>
      <Svg width={40} height={40} viewBox="0 0 40 40" style={StyleSheet.absoluteFill}>
        <Circle cx={20} cy={20} r={r} stroke={soon ? c.redSoft : c.greenSoft} strokeWidth={4} fill="none" />
        <Circle cx={20} cy={20} r={r} stroke={soon ? c.red : c.green} strokeWidth={4} fill="none" strokeLinecap="round"
          strokeDasharray={`${len * p} ${len}`} transform="rotate(-90 20 20)" />
      </Svg>
      <Text size={15} weight="bold">{left}</Text>
    </View>
  );
}

export function PackRings({ packs, nameOf }: { packs: Pack[]; nameOf: (slug: string) => string }) {
  const { c } = useTheme();
  const { tt } = useT();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16 }}>
      {packs.map((p) => {
        const d = daysLeft(p.validUntil), soon = d <= SOON_DAYS;
        const name = nameOf(p.offerSlug);
        const meta = soon ? tt('{0} күн қалды!', [d]) : tt('{0} күн қалды', [d]);
        return (
          <Pressable key={p.id} testID={`ring-${p.id}`} accessibilityLabel={`${name}. ${tt('Қалды: {0} / {1}', [p.unitsLeft, p.unitsTotal])}. ${meta}`}
            onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })}
            style={[s.ringCard, { backgroundColor: c.surface, borderColor: c.line }]}>
            <Ring left={p.unitsLeft} total={p.unitsTotal} soon={soon} />
            <View style={{ gap: 4 }}>
              <Text size={14} weight="semibold" numberOfLines={1} style={{ maxWidth: 140 }}>{name}</Text>
              <Text size={12} color={soon ? 'orange' : 'ink3'}>{meta}</Text>
            </View>
            <Icon name="chev" size={16} color="chev" />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

type Slide = { key: string; bg: ColorName; title: string; cta: string; art: number; go: () => void };
const SLIDE_W = 320, GAP = 12;

export function Banners() {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<Slide>>(null);
  const [i, setI] = useState(0);
  const slides: Slide[] = [
    { key: 'save', bg: 'violet', title: t('Пакетпен 30%-ға дейін үнемдеңіз'), cta: t('Ұсыныстарды көру'), art: require('../../assets/tiles/b_coins.webp'), go: () => router.push({ pathname: '/shop', params: { sort: 'best' } }) },
    { key: 'gift', bg: 'teal', title: t('Досыңызға пакет сыйлаңыз'), cta: t('Сыйлық жіберу'), art: require('../../assets/tiles/b_gift.webp'), go: () => router.push('/gift') },
    { key: 'map', bg: 'promoBlue', title: t('Жаныңыздағы мекемелер картада'), cta: t('Картаны ашу'), art: require('../../assets/tiles/b_pin.webp'), go: () => router.push('/map') },
  ];
  // 8 с сайын келесі слайд (Figma 02-1). Қолмен сырғытса — таймер қайта басталады (i өзгереді).
  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => { const n = (i + 1) % 3; list.current?.scrollToOffset({ offset: n * (SLIDE_W + GAP), animated: true }); setI(n); }, 8000);
    return () => clearTimeout(id);
  }, [i, reduce]);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setI(Math.round(e.nativeEvent.contentOffset.x / (SLIDE_W + GAP)));
  return (
    <View style={{ marginHorizontal: -16 }}>
      <FlatList
        ref={list} data={slides} horizontal keyExtractor={(x) => x.key} showsHorizontalScrollIndicator={false}
        snapToInterval={SLIDE_W + GAP} decelerationRate="fast" onMomentumScrollEnd={onEnd}
        contentContainerStyle={{ paddingLeft: 16, paddingRight: Math.max(16, width - SLIDE_W - 16), gap: GAP }}
        renderItem={({ item }) => (
          <Pressable testID={`banner-${item.key}`} accessibilityLabel={`${item.title}. ${item.cta}`} onPress={item.go} scaleTo={0.98} style={[s.slide, { backgroundColor: c[item.bg] }]}>
            <Dots />
            <Image source={item.art} style={s.slideArt} contentFit="contain" />
            <Text size={18} weight="bold" lineHeight={22} style={[s.slideTitle, { color: c.onAccent }]}>{item.title}</Text>
            <View style={[s.slideCta, { backgroundColor: '#FFFFFF' }]}>
              <Text size={13} weight="semibold" style={{ color: c[item.bg] }}>{`${item.cta}  ›`}</Text>
            </View>
          </Pressable>
        )}
      />
      <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {slides.map((x, k) => <View key={x.key} style={[s.dot, { width: k === i ? 18 : 6, backgroundColor: k === i ? c.ink : c.ink3 }]} />)}
      </View>
    </View>
  );
}

// Слайдтағы ақ нүктелер (Figma «нүкте» шашыранды): төрт бұрышта шағын топтар
const DOTS: [number, number, number, number][] = [[21, 33, 4, 0.5], [30, 30, 4, 0.7], [39, 24, 3, 0.6], [26, 20, 5, 0.7], [15, 23, 4, 0.4], [44, 17, 3, 0.65], [161, 23, 4, 0.3], [182, 22, 3, 0.75], [167, 19, 3, 0.35], [174, 18, 4, 0.7], [178, 11, 5, 0.35],
  [20, 123, 4, 0.75], [46, 123, 5, 0.45], [36, 128, 4, 0.7], [22, 133, 4, 0.65], [39, 136, 5, 0.35], [165, 126, 4, 0.6], [180, 133, 5, 0.55], [153, 143, 4, 0.55], [170, 129, 4, 0.7], [177, 139, 4, 0.65]];
function Dots() {
  return <>{DOTS.map(([x, y, d, o], k) => <View key={k} style={{ position: 'absolute', left: x, top: y, width: d, height: d, borderRadius: d, backgroundColor: '#FFFFFF', opacity: o }} />)}</>;
}

export function WeekCard({ o }: { o: OfferVM }) {
  const { c } = useTheme();
  const where = [o.venueName, o.km !== null ? fmtKm(o.km) : null, o.qty].filter(Boolean).join(' · ');
  const title = `${o.name} · ${o.base.charAt(0).toLowerCase()}${o.base.slice(1)}`;
  return (
    <Pressable testID="week-offer" accessibilityLabel={`${title}. ${where}. ${money(o.price)}`} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } })} scaleTo={0.98}
      style={[s.week, { backgroundColor: c.surface }]}>
      <View style={{ height: 150, backgroundColor: c[photoBg[o.kind]] }}>
        {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} /> : null}
      </View>
      <View style={s.weekText}>
        <View style={{ flex: 1, gap: 3 }}>
          {o.promo ? <View style={{ flexDirection: 'row' }}><PromoTag promo={o.promo} /></View> : null}
          <Text size={16} weight="semibold" numberOfLines={1}>{title}</Text>
          <Text size={13} color="ink2" numberOfLines={1}>{where}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text size={17} weight="semibold">{money(o.price)}</Text>
          {o.oldPrice > o.price ? <Text size={12} color="ink3" style={{ textDecorationLine: 'line-through' }}>{money(o.oldPrice)}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

export function HowItWorks() {
  const { c } = useTheme();
  const { t } = useT();
  const steps: [ColorName, ColorName, string, string][] = [
    ['orangeSoft', 'orange', 'Пакетті алдын ала алыңыз', 'Мысалы, 4 донер — 25% арзан'],
    ['violetSoft', 'violet', 'Кассада сканерлеңіз', '«Medeo бойынша» деп, QR-ды оқыңыз'],
    ['greenSoft', 'greenInk', 'Қалғанын бақылаңыз', 'Бірліктер «Пакеттерім»-де көрінеді'],
  ];
  return (
    <View style={[s.how, { backgroundColor: c.surface }]} testID="how-it-works">
      <Text size={18} weight="semibold" accessibilityRole="header">{t('Қалай жұмыс істейді?')}</Text>
      {steps.map(([bg, fg, a, b], k) => (
        <View key={a} style={s.step}>
          <View style={[s.stepNo, { backgroundColor: c[bg] }]}><Text size={15} weight="bold" color={fg}>{k + 1}</Text></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={15} weight="semibold">{t(a)}</Text>
            <Text size={13} color="ink2">{t(b)}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function SectionHead({ title, action, onAction, testID }: { title: string; action?: string; onAction?: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <View style={s.head}>
      <Text size={20} weight="semibold" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      {action ? (
        <Pressable testID={testID} onPress={onAction} style={[s.headBtn, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Text size={13} weight="medium">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, height: 125, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 10, gap: 2 }, // RU «12 предложений» (Figma-да 96 px) сыюы үшін көлденең шегініс 10
  tileArt: { width: '100%', height: 64, marginBottom: 2, flexShrink: 0 },
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ringCard: { height: 62, borderRadius: 22, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 9, paddingRight: 8 },
  slide: { width: SLIDE_W, height: 156, borderRadius: 28, overflow: 'hidden' },
  slideArt: { position: 'absolute', left: 192, top: 22, width: 120, height: 120 },
  slideTitle: { position: 'absolute', left: 20, top: 22, width: 168 },
  slideCta: { position: 'absolute', left: 20, top: 104, height: 32, borderRadius: 18, paddingLeft: 14, paddingRight: 12, justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 10 },
  dot: { height: 6, borderRadius: 3 },
  week: { borderRadius: 28, overflow: 'hidden' },
  weekText: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  how: { borderRadius: 28, padding: 18, gap: 14 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepNo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  headBtn: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
});
