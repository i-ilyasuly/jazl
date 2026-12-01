// Басты беттің бөліктері (Figma 02-1 «пакеті бар», 02-2 «пакеті жоқ»):
// • CategoryMosaic — басты бет (Патша, 2026-11-30: mini app-тағыдай): Тағам — сол жақта үлкен (152×244), Кофе мен Шаштараз — оң жақта
//   бір-бірінің астында (216×116, аралық 12), бұрыш 22, ашық градиент, атау 20 SemiBold (18/16), үлкен 3D-сурет төменгі оң жақта.
// • CategoryTiles — 3 тең санат (114×125, бұрыш 24, сурет 90×64, атау 15 SemiBold, «N ұсыныс» 12) — іздеу бетінде (14-A).
// • PackRings — белсенді пакеттер сақинасы (62 биік, бұрыш 22, жиек line): сақина 40 (4 px), ішінде қалған бірлік;
//   мерзімі ≤ 3 күн — қызыл сақина және «N күн қалды!» қызғылт сары. Басқанда — пакет беті.
// • Banners — ауыспалы жарнама: 320×120 слайдтар (Патша, 2026-11-30: үстінен сығылды, 156 → 120), бұрыш 24, 8 с сайын ауысады (Reduce Motion — ауыспайды), астында нүктелер.
// • WeekCard — «Апта ұсынысы» (жарнама орны, ТОП): фото 150 + атауы, мекеме · км · саны, баға.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type ViewStyle } from 'react-native';
import { NumberFlow } from 'number-flow-react-native';
import Animated, { cancelAnimation, Easing, FadeInDown, withSpring, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { photoBg } from '@/catalog/OfferCard';
import { fmtKm, type OfferVM } from '@/catalog/model';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { daysLeft, SOON_DAYS, type Pack } from '@/packs/api';
import { fonts } from '@/theme/tokens';
import { useCountUp } from '@/ui/motionHooks';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';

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
          <Text size={12} color="ink3" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{tt('{0} ұсыныс', [counts[k]])}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// mini app Home.module.css: градиент 165°, күндізгі / түнгі түстер; сурет өлшемі мен орны плиткаға қатысты
const MOSAIC: Record<Kind, { light: [string, string]; dark: [string, string]; art: { width: number; height: number; right: number; bottom: number; rotate?: string } }> = {
  food: { light: ['#FBF3EE', '#F3E6DE'], dark: ['#3A3330', '#2C2826'], art: { width: 182, height: 182, right: -16, bottom: -6 } },
  coffee: { light: ['#F8F3EE', '#EFE5DB'], dark: ['#38322D', '#2B2724'], art: { width: 150, height: 120, right: -14, bottom: -10 } },
  hair: { light: ['#EEF2F9', '#E2E8F3'], dark: ['#2F3A4A', '#26303D'], art: { width: 128, height: 128, right: -30, bottom: -34, rotate: '18deg' } },
};
const MOSAIC_H = 244, MOSAIC_GAP = 12;

// Санат плиткалары (анимация №10, Патша 2026-12-01): басты бет ашылғанда толқынмен кезекпен шығады (төменнен, 80 мс аралық);
// басқанда саусақ тұрған жаққа қарай 3D еңкейеді (перспектива), суреті сәл жоғары «секіреді». Барлығы UI-ағында.
function MosaicTile({ k, count, onPick, style, i }: { k: Kind; count: number; onPick: (k: Kind) => void; style: StyleProp<ViewStyle>; i: number }) {
  const reduce = useReducedMotion();
  const rx = useSharedValue(0), ry = useSharedValue(0), lift = useSharedValue(0);
  const size = useRef({ w: 1, h: 1 });
  const tilt = useAnimatedStyle(() => ({ transform: [{ perspective: 700 }, { rotateX: `${rx.get()}deg` }, { rotateY: `${ry.get()}deg` }, { scale: 1 - lift.get() * 0.03 }] }));
  const art = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.get() * 6 }, { scale: 1 + lift.get() * 0.06 }] }));
  const press = (x: number, y: number) => {
    if (reduce) return;
    const nx = x / size.current.w - 0.5, ny = y / size.current.h - 0.5;
    rx.set(withSpring(-ny * 10, { damping: 14, stiffness: 260 })); ry.set(withSpring(nx * 10, { damping: 14, stiffness: 260 })); lift.set(withSpring(1, { damping: 14, stiffness: 260 }));
  };
  const release = () => { rx.set(withSpring(0, { damping: 12, stiffness: 200 })); ry.set(withSpring(0, { damping: 12, stiffness: 200 })); lift.set(withSpring(0, { damping: 12, stiffness: 200 })); };
  const { scheme } = useTheme();
  const { t, tt } = useT();
  const m = MOSAIC[k];
  const [a, b] = scheme === 'dark' ? m.dark : m.light;
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(i * 80).springify().damping(16)} style={[style, tilt]} onLayout={(e) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}>
    <Pressable testID={`cat-${k}`} accessibilityLabel={`${t(KIND_LABEL[k])}, ${tt('{0} ұсыныс', [count])}`} onPress={() => onPick(k)} onPressIn={(e) => press(e.nativeEvent.locationX, e.nativeEvent.locationY)} onPressOut={release} scaleTo={1} style={[s.mTile, { flex: 1 }]}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs><LinearGradient id={`g-${k}`} x1="0.37" y1="0" x2="0.63" y2="1"><Stop offset="0" stopColor={a} /><Stop offset="1" stopColor={b} /></LinearGradient></Defs>
        <Rect width="100%" height="100%" fill={`url(#g-${k})`} />
      </Svg>
      <Animated.View style={[s.mArt, { width: m.art.width, height: m.art.height, right: m.art.right, bottom: m.art.bottom }, art]}>
        <Image source={TILE_ART[k]} style={[{ width: '100%', height: '100%' }, m.art.rotate ? { transform: [{ rotate: m.art.rotate }] } : null]} contentFit="contain" />
      </Animated.View>
      <Text size={20} weight="semibold" lineHeight={25} numberOfLines={1} style={s.mTitle}>{t(KIND_LABEL[k])}</Text>
    </Pressable>
    </Animated.View>
  );
}

export function CategoryMosaic({ counts, onPick }: { counts: Record<Kind, number>; onPick: (k: Kind) => void }) {
  return (
    <View style={s.mosaic}>
      <MosaicTile i={0} k="food" count={counts.food} onPick={onPick} style={{ flex: 152, height: MOSAIC_H }} />
      <View style={{ flex: 216, gap: MOSAIC_GAP }}>
        <MosaicTile i={1} k="coffee" count={counts.coffee} onPick={onPick} style={{ height: (MOSAIC_H - MOSAIC_GAP) / 2 }} />
        <MosaicTile i={2} k="hair" count={counts.hair} onPick={onPick} style={{ height: (MOSAIC_H - MOSAIC_GAP) / 2 }} />
      </View>
    </View>
  );
}

// Сақина (анимация №3/5/10): ашылғанда 0-ден толады, сан жүгіріп өседі; бірлік жұмсалса — сақина бір бөлікке кемиді, сан төмен аунайды;
// мерзімі жақын болса — әр 3 секундта бір рет «тыныс алып» жыпылықтайды. Барлығы UI-ағында (Reanimated + SVG animatedProps).
const ACircle = Animated.createAnimatedComponent(Circle);
function Ring({ left, total, soon }: { left: number; total: number; soon: boolean }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const r = 18, len = 2 * Math.PI * r, p = total > 0 ? left / total : 0;
  const prog = useSharedValue(reduce ? p : 0);
  const pulse = useSharedValue(0);
  useEffect(() => { prog.set(reduce ? p : withTiming(p, { duration: 800, easing: Easing.out(Easing.cubic) })); }, [p, reduce, prog]);
  useEffect(() => {
    if (!soon || reduce) { cancelAnimation(pulse); pulse.set(0); return; }
    pulse.set(withRepeat(withSequence(withDelay(2400, withTiming(1, { duration: 300 })), withTiming(0, { duration: 500 })), -1));
    return () => cancelAnimation(pulse);
  }, [soon, reduce, pulse]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - prog.get()) }));
  const glow = useAnimatedStyle(() => ({ opacity: pulse.get() * 0.5, transform: [{ scale: 1 + pulse.get() * 0.18 }] }));
  const body = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.get() * 0.06 }] }));
  const shown = useCountUp(left);
  return (
    <Animated.View style={[s.ring, body]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 20, backgroundColor: c.red }, glow]} />
      <Svg width={40} height={40} viewBox="0 0 40 40" style={StyleSheet.absoluteFill}>
        <Circle cx={20} cy={20} r={r} stroke={soon ? c.redSoft : c.greenSoft} strokeWidth={4} fill="none" />
        <ACircle cx={20} cy={20} r={r} stroke={soon ? c.red : c.green} strokeWidth={4} fill="none" strokeLinecap="round"
          strokeDasharray={`${len} ${len}`} animatedProps={arc} transform="rotate(-90 20 20)" />
      </Svg>
      <NumberFlow value={shown} style={{ fontFamily: fonts.bold, fontSize: 15, color: c.ink }} />
    </Animated.View>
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
      {packs.length > shown.length ? (
        <Pressable testID="rings-all" accessibilityRole="button" onPress={() => router.navigate('/packs')} style={[s.ringCard, { backgroundColor: c.surface, borderColor: c.line }]}>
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
  tile: { flex: 1, height: 125, borderRadius: 24, padding: 12, gap: 2 }, // Figma: шегініс 12, сурет 90×64, атау 78-де, сан 98-де
  tileArt: { width: 90, height: 64, flexShrink: 0 },
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ringCard: { height: 62, borderRadius: 22, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 8 }, // Figma: сақина 9-да (жиек 1 + 8), мәтін 57-де
  slide: { width: SLIDE_W, height: SLIDE_H, borderRadius: 24, overflow: 'hidden' },
  slideArt: { position: 'absolute', left: 214, top: 12, width: 96, height: 96 },
  slideTitle: { position: 'absolute', left: 18, top: 16, width: 186 },
  slideCta: { position: 'absolute', left: 18, top: 76, height: 30, borderRadius: 16, paddingLeft: 12, paddingRight: 10, justifyContent: 'center' },
  mosaic: { flexDirection: 'row', gap: MOSAIC_GAP },
  mTile: { borderRadius: 22, overflow: 'hidden' },
  mArt: { position: 'absolute' },
  mTitle: { position: 'absolute', left: 18, top: 16, right: 12 },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 10 },
  dot: { height: 6, borderRadius: 3 },
  week: { borderRadius: 20, overflow: 'hidden' },
  weekTag: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  weekText: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  headBtn: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
});
