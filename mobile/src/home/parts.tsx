// Басты беттің бөліктері (Figma 02-1 «пакеті бар», 02-2 «пакеті жоқ»):
// • CategoryShelf — басты бет (Figma 02 «1г», Патша 2026-12-11: Лавка үлгісі, 3 тақтайша): сол бағанда Кофе мен Шаштараз (159×57),
//   оң жақта биік Тағам (159×158); бағандар арасы 43, қатар қадамы 101, бұрыш 18, түсі catTile. Сурет тақтайшаның астыңғы жиегімен
//   кесіледі, ал үстінен шығып тұрады (Кофе, Шаштараз — 13 pt). Атауы тақтайшаның астында, ортада, 13 Medium. Блок биіктігі 191.
// • CategoryTiles — 3 тең санат (114×125, бұрыш 24, сурет 90×64, атау 15 SemiBold, «N ұсыныс» 12) — іздеу бетінде (14-A).
// • PackRings — белсенді пакеттер сақинасы (62 биік, бұрыш 22, жиек line): сақина 40 (4 px), екі бөлікке бөлінген (қалған / жұмсалған, арасы 3 pt), ішінде қалған бірлік;
//   мерзімі ≤ 3 күн — қызыл сақина және «N күн қалды!» қызғылт сары. Басқанда — пакет беті.
// • Banners — ауыспалы жарнама: 320×120 слайдтар (Патша, 2026-11-30: үстінен сығылды, 156 → 120), бұрыш 24, 8 с сайын ауысады (Reduce Motion — ауыспайды), астында нүктелер.
// • WeekCard — «Апта ұсынысы» (жарнама орны, ТОП): фото 150 + атауы, мекеме · км · саны, баға.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { photoBg } from '@/catalog/OfferCard';
import { fmtKm, type OfferVM } from '@/catalog/model';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { daysLeft, SOON_DAYS, type Pack } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';

// Плитка суреттері (Патша, 2026-12-01: «алыптар не істесе соны істе» — Glovo/Wolt/Яндекс сияқты жылтыр 3D иллюстрациялар, мөлдір фон)
export const TILE_ART: Record<Kind, number> = {
  food: require('../../assets/tiles/food.webp'),
  coffee: require('../../assets/tiles/coffee.webp'),
  hair: require('../../assets/tiles/hair.webp'),
};
export const KIND_LABEL: Record<Kind, string> = { food: 'Тағам', coffee: 'Кофе', hair: 'Шаштараз' };

// bg — тақтайша түсі: әдетте surface (сұр бетте ақ); ақ бетте (D шешімі, іздеу беті) — homeContainer.
export function CategoryTiles({ counts, onPick, bg = 'surface' }: { counts: Record<Kind, number>; onPick: (k: Kind) => void; bg?: ColorName }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <View style={s.tiles}>
      {(['food', 'coffee', 'hair'] as Kind[]).map((k) => (
        <Pressable key={k} testID={`cat-${k}`} accessibilityLabel={`${t(KIND_LABEL[k])}, ${tt('{0} ұсыныс', [counts[k]])}`} onPress={() => onPick(k)} style={[s.tile, { backgroundColor: c[bg] }]}>
          <Image source={TILE_ART[k]} style={s.tileArt} contentFit="contain" />
          <Text size={15} weight="semibold" numberOfLines={1}>{t(KIND_LABEL[k])}</Text>
          <Text size={12} color="ink3" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{tt('{0} ұсыныс', [counts[k]])}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// Санат суреттері 1г (Figma 548:5088, мөлдір фон): мөлдір шеттері кесілген, ені/биіктігі — экрандағы өлшемнің 3 есесі
export const CAT_ART: Record<Kind, number> = {
  food: require('../../assets/cats/food.webp'),
  coffee: require('../../assets/cats/coffee.webp'),
  hair: require('../../assets/cats/hair.webp'),
};
// Figma 547:5773 (ені 361): тақтайшаның орны (x, y), биіктігі (h) және суреттің тақтайшаға қатысты орны мен өлшемі
const SHELF: Record<Kind, { x: number; y: number; h: number; art: { left: number; top: number; width: number; height: number } }> = {
  coffee: { x: 0, y: 0, h: 57, art: { left: 24.52, top: -13, width: 104.96, height: 71.03 } },
  hair: { x: 0, y: 101, h: 57, art: { left: 37.78, top: -13.07, width: 78.5, height: 70.44 } },
  food: { x: 202, y: 0, h: 158, art: { left: -3.97, top: 13, width: 156.64, height: 148.66 } },
};
const SHELF_W = 361, SHELF_TILE_W = 159, SHELF_TOP = 14, SHELF_LABEL = 19; // үстіңгі орын — сурет шығатын жер; атау: 3 + 16
const SHELF_OUT = 40; // сурет тақтайшадан шыға алатын шек (Figma «Сурет (астынан кесіледі)» жақтауы)

function ShelfTile({ kind, k, count, onPick }: { kind: Kind; k: number; count: number; onPick: (k: Kind) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const m = SHELF[kind];
  const h = m.h * k;
  return (
    <Pressable testID={`cat-${kind}`} accessibilityRole="button" accessibilityLabel={`${t(KIND_LABEL[kind])}, ${tt('{0} ұсыныс', [count])}`} onPress={() => onPick(kind)} scaleTo={0.97}
      style={{ position: 'absolute', left: m.x * k, top: (SHELF_TOP + m.y) * k, width: SHELF_TILE_W * k }}>
      <View style={{ height: h, borderRadius: 18 * k, borderCurve: 'continuous', backgroundColor: c.catTile }} />
      {/* Тек астынан кеседі: жақтау тақтайшадан үстіне және екі жағына 40 шығады, асты — тақтайша жиегі */}
      <View pointerEvents="none" style={{ position: 'absolute', left: -SHELF_OUT, right: -SHELF_OUT, top: -SHELF_OUT, height: h + SHELF_OUT, overflow: 'hidden' }}>
        <Image source={CAT_ART[kind]} contentFit="fill"
          style={{ position: 'absolute', left: SHELF_OUT + m.art.left * k, top: SHELF_OUT + m.art.top * k, width: m.art.width * k, height: m.art.height * k }} />
      </View>
      <Text size={13} weight="medium" align="center" numberOfLines={1} style={{ marginTop: 3 }}>{t(KIND_LABEL[kind])}</Text>
    </Pressable>
  );
}

/** Басты беттің санаттары (1г). Экран ені 393-тен өзгеше болса, бәрі k = (ені − 32) / 361 есе өзгереді (атау 13 қалады). */
export function CategoryShelf({ counts, onPick }: { counts: Record<Kind, number>; onPick: (k: Kind) => void }) {
  const { width } = useWindowDimensions();
  const k = (width - 32) / SHELF_W;
  return (
    <View style={{ height: (SHELF_TOP + SHELF.food.h) * k + SHELF_LABEL }} testID="home-cats">
      {(['coffee', 'hair', 'food'] as Kind[]).map((kind) => <ShelfTile key={kind} kind={kind} k={k} count={counts[kind]} onPick={onPick} />)}
    </View>
  );
}

// Сақина — тыныш (Патша, 2026-12-01: басты беттегі блоктың анимациясы алынды).
// Жұмсалған бөлігі қанық жасыл/қызыл — greenTrack/redTrack (Патша, 2026-12-10: екі рет қанықтатылды).
// Екі бөлікке бөлінген (Патша, 2026-12-12; Figma 02 «1г»): қалған бөлігі мен жұмсалған бөлігі — бөлек доғалар,
// арасында 3 pt саңылау (доға ұштары дөңгелек). Пакет толық болса — тұтас шеңбер.
const RING_R = 18, RING_W = 4, RING_GAP = 3;
const RING_LEN = 2 * Math.PI * RING_R, RING_CUT = RING_GAP + RING_W; // доғадан әр ұшынан (саңылау + дөңгелек ұш)/2 алынады
function Arc({ from, len, color }: { from: number; len: number; color: string }) {
  // from, len — шеңбер бойындағы ұзындық (0 — жоғарғы нүкте, сағат тілімен)
  const dash = Math.max(len - RING_CUT, 0.01);
  const deg = ((from + RING_CUT / 2) / RING_LEN) * 360 - 90;
  return <Circle cx={20} cy={20} r={RING_R} stroke={color} strokeWidth={RING_W} fill="none" strokeLinecap="round"
    strokeDasharray={`${dash} ${RING_LEN}`} transform={`rotate(${deg} 20 20)`} />;
}
function Ring({ left, total, soon }: { left: number; total: number; soon: boolean }) {
  const { c } = useTheme();
  const p = total > 0 ? Math.min(Math.max(left / total, 0), 1) : 0;
  const on = soon ? c.red : c.green, off = soon ? c.redTrack : c.greenTrack;
  // Өте аз не өте көп қалғанда да екі доға көрінеді, саңылаулар тең (мысалы 1/20): ұзындық [CUT, LEN − CUT] аралығында
  const a = Math.min(Math.max(RING_LEN * p, RING_CUT), RING_LEN - RING_CUT);
  return (
    <View style={s.ring}>
      <Svg width={40} height={40} viewBox="0 0 40 40" style={StyleSheet.absoluteFill}>
        {p >= 1 || p <= 0 ? (
          <Circle cx={20} cy={20} r={RING_R} stroke={p >= 1 ? on : off} strokeWidth={RING_W} fill="none" />
        ) : (
          <>
            <Arc from={a} len={RING_LEN - a} color={off} />
            <Arc from={0} len={a} color={on} />
          </>
        )}
      </Svg>
      <Text size={15} weight="bold">{left}</Text>
    </View>
  );
}

const RINGS_MAX = 4;
export function PackRings({ packs, nameOf }: { packs: Pack[]; nameOf: (slug: string) => string }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  // Басты бетте тек бірнешеуі (Патша, 2026-12-01 №14): мерзімі ең жақын 4 пакет, қалғаны — «Барлығы» → Пакеттерім
  const shown = packs.length > RINGS_MAX ? [...packs].sort((a, b) => a.validUntil.localeCompare(b.validUntil)).slice(0, RINGS_MAX) : packs;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16 }}>
      {shown.map((p) => {
        const d = daysLeft(p.validUntil), soon = d <= SOON_DAYS;
        const name = nameOf(p.offerSlug);
        const meta = soon ? tt('{0} күн қалды!', [d]) : tt('{0} күн қалды', [d]);
        return (
          <Pressable key={p.id} testID={`ring-${p.id}`} accessibilityLabel={`${name}. ${tt('Қалды: {0} / {1}', [p.unitsLeft, p.unitsTotal])}. ${meta}`}
            onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })}
            style={[s.ringCard, { backgroundColor: c.homeContainer, borderColor: c.line }]}>
            <Ring left={p.unitsLeft} total={p.unitsTotal} soon={soon} />
            <View style={{ gap: 4 }}>
              <Text size={14} weight="semibold" numberOfLines={1} style={{ maxWidth: 140 }}>{name}</Text>
              <Text size={12} color={soon ? 'orange' : 'ink3'}>{meta}</Text>
            </View>
            <Icon name="chev" size={16} color="chev" />
          </Pressable>
        );
      })}
      {packs.length > shown.length ? (
        <Pressable testID="rings-all" accessibilityRole="button" onPress={() => router.navigate('/packs')} style={[s.ringCard, { backgroundColor: c.homeContainer, borderColor: c.line }]}>
          <View style={{ gap: 4 }}>
            <Text size={14} weight="semibold">{t('Барлығы')}</Text>
            <Text size={12} color="ink3">{tt('тағы {0}', [packs.length - shown.length])}</Text>
          </View>
          <Icon name="chev" size={16} color="chev" />
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

type Slide = { key: string; bg: ColorName; title: string; cta: string; art: number; go: () => void };
const SLIDE_W = 320, SLIDE_H = 120, GAP = 12;

export function Banners() {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<Slide>>(null);
  const [i, setI] = useState(0);
  const slides: Slide[] = [
    { key: 'save', bg: 'violet', title: t('Пакетпен 30%-ға дейін үнемдеңіз'), cta: t('Ұсыныстарды көру'), art: require('../../assets/tiles/b_coins.webp'), go: () => router.push({ pathname: '/search', params: { sort: 'best' } }) },
    { key: 'gift', bg: 'teal', title: t('Досыңызға пакет сыйлаңыз'), cta: t('Сыйлық жіберу'), art: require('../../assets/tiles/b_gift.webp'), go: () => router.push('/gift') },
    { key: 'map', bg: 'promoBlue', title: t('Жаныңыздағы мекемелер картада'), cta: t('Картаны ашу'), art: require('../../assets/tiles/b_pin.webp'), go: () => router.push('/map') },
  ];
  // Шексіз айналым (Патша, 2026-11-30): соңғысынан кейін — біріншінің көшірмесі; оған жеткенде көрінбей басына ауысамыз,
  // сондықтан слайдтар әрқашан бір бағытта (солға) жылжиды, кері «лақтырылмайды». 8 с сайын; қолмен сырғытса — таймер қайта басталады.
  const N = slides.length, STEP = SLIDE_W + GAP;
  const data = [...slides, { ...slides[0], key: 'loop' }];
  useEffect(() => {
    if (reduce) return;
    const id = setTimeout(() => {
      const n = i + 1;
      list.current?.scrollToOffset({ offset: n * STEP, animated: true });
      if (n === N) setTimeout(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); setI(0); }, 450);
      else setI(n);
    }, 8000);
    return () => clearTimeout(id);
  }, [i, reduce, N, STEP]);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const n = Math.round(e.nativeEvent.contentOffset.x / STEP);
    if (n >= N) { list.current?.scrollToOffset({ offset: 0, animated: false }); setI(0); } else setI(n);
  };
  return (
    <View style={{ marginHorizontal: -16 }}>
      <FlatList
        ref={list} data={data} horizontal keyExtractor={(x) => x.key} showsHorizontalScrollIndicator={false}
        snapToInterval={SLIDE_W + GAP} decelerationRate="fast" onMomentumScrollEnd={onEnd}
        contentContainerStyle={{ paddingLeft: 16, paddingRight: Math.max(16, width - SLIDE_W - 16), gap: GAP }}
        renderItem={({ item }) => (
          <Pressable testID={item.key === 'loop' ? undefined : `banner-${item.key}`} accessibilityLabel={`${item.title}. ${item.cta}`} onPress={item.go} scaleTo={0.98} style={[s.slide, { backgroundColor: c[item.bg] }]}>
            <Dots />
            <Image source={item.art} style={s.slideArt} contentFit="contain" />
            <Text size={17} weight="bold" lineHeight={21} numberOfLines={2} style={[s.slideTitle, { color: c.onAccent }]}>{item.title}</Text>
            <View style={[s.slideCta, { backgroundColor: '#FFFFFF' }]}>
              <Text size={13} weight="semibold" style={{ color: c[item.bg] }}>{`${item.cta}  ›`}</Text>
            </View>
          </Pressable>
        )}
      />
      <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {slides.map((x, k) => <View key={x.key} style={[s.dot, { width: k === i % N ? 18 : 6, backgroundColor: k === i % N ? c.ink : c.ink3 }]} />)}
      </View>
    </View>
  );
}

// Слайдтағы ақ нүктелер (Figma «нүкте» шашыранды): төрт бұрышта шағын топтар
const DOTS: [number, number, number, number][] = [[21, 33, 4, 0.5], [30, 30, 4, 0.7], [39, 24, 3, 0.6], [26, 20, 5, 0.7], [15, 23, 4, 0.4], [44, 17, 3, 0.65], [161, 23, 4, 0.3], [182, 22, 3, 0.75], [167, 19, 3, 0.35], [174, 18, 4, 0.7], [178, 11, 5, 0.35],
  [20, 123, 4, 0.75], [46, 123, 5, 0.45], [36, 128, 4, 0.7], [22, 133, 4, 0.65], [39, 136, 5, 0.35], [165, 126, 4, 0.6], [180, 133, 5, 0.55], [153, 143, 4, 0.55], [170, 129, 4, 0.7], [177, 139, 4, 0.65]];
function Dots() {
  return <>{DOTS.map(([x, y, d, o], k) => <View key={k} style={{ position: 'absolute', left: x, top: Math.round((y * SLIDE_H) / 156), width: d, height: d, borderRadius: d, backgroundColor: '#FFFFFF', opacity: o }} />)}</>;
}

export function WeekCard({ o }: { o: OfferVM }) {
  const { c } = useTheme();
  const { t } = useT();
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
          {o.promo ? (
            // Figma «Жарнама орны»: белгі 11 Bold, шегініс 2/8, бұрыш 8, биіктігі 17 (карточкадағыдан кішірек); ТОП — blue, Ыстық — orangeInk
            <View style={{ flexDirection: 'row' }}>
              <View style={[s.weekTag, { backgroundColor: o.promo === 'top' ? c.blue : c.orangeInk }]}>
                <Text size={11} weight="bold" lineHeight={13} style={{ color: c.onAccent }}>{o.promo === 'top' ? t('ТОП') : t('Ыстық')}</Text>
              </View>
            </View>
          ) : null}
          <Text size={16} weight="semibold" numberOfLines={1}>{title}</Text>
          <Text size={13} color="ink2" numberOfLines={1}>{where}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text size={17} weight="semibold">{money(o.price)}</Text>
          {o.oldPrice > o.price ? <Strike size={12}>{money(o.oldPrice)}</Strike> : null}
        </View>
      </View>
    </Pressable>
  );
}

/** Тақырыптың оң жағындағы сүзгі белгішесі (Figma 02 «1б», Патша 2026-12-11): 36 дөңгелек, белгіше 20, басу аймағы 44.
 *  Әдепкі сұрыптау — ақ дөңгелек; басқа сұрыптау таңдалса — қара дөңгелек, ақ белгіше (чиптің таңдалған күйіндей). */
export type HeadFilter = { on: boolean; onPress: () => void; label: string; testID?: string };

export function SectionHead({ title, action, onAction, testID, filter }: { title: string; action?: string; onAction?: () => void; testID?: string; filter?: HeadFilter }) {
  const { c } = useTheme();
  return (
    <View style={s.head}>
      <Text size={20} weight="semibold" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      {filter ? (
        <Pressable testID={filter.testID} accessibilityRole="button" accessibilityLabel={filter.label} accessibilityState={{ selected: filter.on }}
          hitSlop={4} feedback="selection" onPress={filter.onPress} style={[s.filterBtn, { backgroundColor: filter.on ? c.ink : c.surface, borderColor: filter.on ? c.ink : c.line }]}>
          <Icon name="filter" size={20} color={filter.on ? 'bg' : 'ink'} />
        </Pressable>
      ) : null}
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
  tile: { flex: 1, height: 125, borderRadius: 16, padding: 12, gap: 2 }, // Figma: шегініс 12, сурет 90×64, атау 78-де, сан 98-де
  tileArt: { width: 90, height: 64, flexShrink: 0 },
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ringCard: { height: 62, borderRadius: 16, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 8 }, // Figma: сақина 9-да (жиек 1 + 8), мәтін 57-де
  slide: { width: SLIDE_W, height: SLIDE_H, borderRadius: 16, overflow: 'hidden' },
  slideArt: { position: 'absolute', left: 214, top: 12, width: 96, height: 96 },
  slideTitle: { position: 'absolute', left: 18, top: 16, width: 186 },
  slideCta: { position: 'absolute', left: 18, top: 76, height: 30, borderRadius: 16, paddingLeft: 12, paddingRight: 10, justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 10 },
  dot: { height: 6, borderRadius: 3 },
  week: { borderRadius: 16, overflow: 'hidden' },
  weekTag: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  weekText: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  headBtn: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
  filterBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
