// Басты беттің бөліктері (Figma 02-1 «пакеті бар», 02-2 «пакеті жоқ»).
// Duet (Figma «Duet» 27-блок, 04 «Түпнұсқа + жаңа түстер + v1-a пакеттер», Патша таңдаған): түстер — Duet айнымалылары, барлық өлшем × k
// (k = экран ені / 393 ≤ 1, usePageScale — 360-тық телефонда Figma-ның дәл кішірейтілген көшірмесі). Белсенді пакеттер — v1-a.
// • CategoryShelf — басты бет (Figma 02 «1г», Патша 2026-12-11: Лавка үлгісі, 3 тақтайша): сол бағанда Кофе мен Шаштараз (159×57),
//   оң жақта биік Тағам (159×158); бағандар арасы 43, қатар қадамы 101, бұрыш 18, түсі catTile. Сурет тақтайшаның астыңғы жиегімен
//   кесіледі, ал үстінен шығып тұрады (Кофе, Шаштараз — 13 pt). Атауы тақтайшаның астында, ортада, 13 Medium. Блок биіктігі 191.
// • PackRings — «Белсенді пакеттерім» (Duet v1-a): тақырып (Body strong) + оң жақта «Барлығы» (accentInk) → Пакеттерім; астында чиптер
//   (биіктігі 60, бұрыш 16, шегініс 10/14/10/10, аралық 10; чиптер арасы 8): сақина 40 (4 px, екі бөлік, арасы 3 pt), ішінде қалған бірлік
//   (Body strong), оң жағында атауы (Caption) мен мерзімі (Micro). Сақина түсі қалған уақытқа қарай (Патша, 2026-12-25): 7 күннен көп — жасыл,
//   4–7 күн — сары, ≤ 3 күн — қызыл (чип те dangerSoft, «N күн қалды» dDanger). Жұмсалған бөлігі — line. Мерзімі жақыны бірінші. Басқанда — пакет беті.
// • Banners — ауыспалы блок: 320×120 слайдтар (Патша, 2026-11-30: үстінен сығылды, 156 → 120), бұрышы санат ұяшығымен бірдей, 18 (tileShape), 8 с сайын ауысады (Reduce Motion — ауыспайды), астында нүктелер.
//   Мазмұны (Патша, 2026-12-27 / 2026-12-31): 1) «Болат» — ақырын ирелеңдеп қозғалатын жіксіз ою, үстінде мәтінді қамтитын түссіз әйнек карточка
//   (физикалық сыну мен шағылыс; жарық режимде ақ, түнгі режимде қара) → іздеу, үнемі көбі алдымен;
//   2) «Қалай жұмыс істейді?» — үш қадам, үшіншісі PackRings сақинасының өзі → /how; 3) «Сыйлық» — тек gifts қосулы болса: success, мәтіні dOnAccent, түймесі ақ.
//   Пайыз қолмен жазылмайды: жеңілдік әр карточкада нақты тұр. Жүйелік қаріп үлкейсе, слайд та биіктейді (мәтіндер бір-біріне шықпайды).
// • WeekCard — «Апта ұсынысы» (жарнама орны, ТОП): фото 150 + атауы, мекеме · км · саны, баға.
import { BlurTargetView, BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { FlatList, PixelRatio, Platform, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { photoBg } from '@/catalog/OfferCard';
import { fmtKm, type OfferVM } from '@/catalog/model';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { daysLeft, RING_CARD, ringTone, SOON_DAYS, type Pack } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import { alpha, fixed, TILE_R, type ColorName } from '@/theme/tokens';
import { hasLiquidGlass, useReduceTransparency } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { sc } from '@/ui/scale';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';

// Плитка суреттері (Патша, 2026-12-01: «алыптар не істесе соны істе» — Glovo/Wolt/Яндекс сияқты жылтыр 3D иллюстрациялар, мөлдір фон)
export const TILE_ART: Record<Kind, number> = {
  food: require('../../assets/tiles/food.webp'),
  coffee: require('../../assets/tiles/coffee.webp'),
  hair: require('../../assets/tiles/hair.webp'),
};
export const KIND_LABEL: Record<Kind, string> = { food: 'Тағам', coffee: 'Кофе', hair: 'Шаштараз' };

// bg — тақтайша түсі: әдетте surface (сұрғылт бетте ақ).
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
/** Санат ұяшығы, ауыспалы блок және жазылым карточкасы бірдей бұрышта (TILE_R; Патша, 2026-12-28) */
const tileShape = (k: number) => ({ borderRadius: TILE_R * k, borderCurve: 'continuous' as const });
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
      <View testID={`cat-tile-${kind}`} style={[tileShape(k), { height: h, backgroundColor: c.dSurface }]} />
      {/* Тек астынан кеседі: жақтау тақтайшадан үстіне және екі жағына 40 шығады, асты — тақтайша жиегі */}
      <View pointerEvents="none" style={{ position: 'absolute', left: -SHELF_OUT, right: -SHELF_OUT, top: -SHELF_OUT, height: h + SHELF_OUT, overflow: 'hidden' }}>
        <Image source={CAT_ART[kind]} contentFit="fill"
          style={{ position: 'absolute', left: SHELF_OUT + m.art.left * k, top: SHELF_OUT + m.art.top * k, width: m.art.width * k, height: m.art.height * k }} />
      </View>
      <Text exact size={13} weight="medium" align="center" numberOfLines={1} style={{ marginTop: sc(3, k) }}>{t(KIND_LABEL[kind])}</Text>
    </Pressable>
  );
}

/** Басты беттің санаттары (1г). Бәрі бет масштабымен k (ені / 393 ≤ 1) өзгереді — атауы да (Duet: Figma-ның дәл кішірейтілген көшірмесі). */
export function CategoryShelf({ counts, onPick, k }: { counts: Record<Kind, number>; onPick: (k: Kind) => void; k: number }) {
  return (
    <View style={{ width: SHELF_W * k, height: (SHELF_TOP + SHELF.food.h + SHELF_LABEL) * k }} testID="home-cats">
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
function Ring({ left, total, tone, k, rest = 'off' }: { left: number; total: number; tone: ColorName; k: number; rest?: ColorName }) {
  const { c } = useTheme();
  const p = total > 0 ? Math.min(Math.max(left / total, 0), 1) : 0;
  // Қалған бөлігінің түсі — мерзіміне қарай жасыл / сары / қызыл (Патша, 2026-12-25; packs/api.ts ringTone), жұмсалған бөлігі — line
  const on = c[tone], off = c[rest];
  // Өте аз не өте көп қалғанда да екі доға көрінеді, саңылаулар тең (мысалы 1/20): ұзындық [CUT, LEN − CUT] аралығында
  const a = Math.min(Math.max(RING_LEN * p, RING_CUT), RING_LEN - RING_CUT);
  return (
    <View style={[s.ring, { width: sc(40, k), height: sc(40, k) }]}>
      <Svg width={sc(40, k)} height={sc(40, k)} viewBox="0 0 40 40" style={StyleSheet.absoluteFill}>
        {p >= 1 || p <= 0 ? (
          <Circle cx={20} cy={20} r={RING_R} stroke={p >= 1 ? on : off} strokeWidth={RING_W} fill="none" />
        ) : (
          <>
            <Arc from={a} len={RING_LEN - a} color={off} />
            <Arc from={0} len={a} color={on} />
          </>
        )}
      </Svg>
      <Text type="bodyStrong">{left}</Text>
    </View>
  );
}

const RINGS_MAX = 4;
export function PackRings({ packs, nameOf, k }: { packs: Pack[]; nameOf: (slug: string) => string; k: number }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  // Мерзімі ең жақыны бірінші (Figma v1-a: «3 күн қалды» чипі сол жақта); басты бетте ең көбі 4 (Патша, 2026-12-01 №14), қалғаны — «Барлығы»
  const shown = [...packs].sort((a, b) => a.validUntil.localeCompare(b.validUntil)).slice(0, RINGS_MAX);
  return (
    <View style={{ gap: sc(10, k) }} testID="home-packs">
      <View style={[s.packsHead, { paddingHorizontal: sc(8, k) }]}>
        <Text type="bodyStrong" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{t('Белсенді пакеттерім')}</Text>
        <Pressable testID="rings-all" accessibilityRole="link" hitSlop={10} feedback="selection" onPress={() => router.navigate('/packs')}>
          <Text type="bodyStrong" color="accentInk">{`${t('Барлығы')} ›`}</Text>
        </Pressable>
      </View>
      {/* Figma: чиптер блок жиегінен 8 (экраннан 16); айналдыру аймағы экран жиегіне дейін */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: sc(8, k), paddingLeft: sc(16, k), paddingRight: sc(16, k) }} style={{ marginHorizontal: -sc(8, k) }}>
        {shown.map((p) => {
          const d = daysLeft(p.validUntil), soon = d <= SOON_DAYS, tone = ringTone(d), card = RING_CARD[tone];
          const name = nameOf(p.offerSlug);
          const meta = soon ? tt('{0} күн қалды', [d]) : tt('{0} күн', [d]);
          return (
            <Pressable key={p.id} testID={`ring-${p.id}`} accessibilityLabel={`${name}. ${tt('Қалды: {0} / {1}', [p.unitsLeft, p.unitsTotal])}. ${tt('{0} күн қалды', [d])}`}
              onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })}
              style={[s.ringCard, { height: sc(60, k), borderRadius: sc(16, k), gap: sc(10, k), paddingLeft: sc(10, k), paddingRight: sc(14, k), backgroundColor: c[card.bg] }]}>
              <Ring left={p.unitsLeft} total={p.unitsTotal} tone={tone} k={k} />
              <View>
                <Text type="caption" numberOfLines={1} style={{ maxWidth: sc(140, k) }}>{name}</Text>
                <Text type="micro" color={card.ink} numberOfLines={1}>{meta}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

type Slide = { key: string; label: string; bg: string; go: () => void; body: ReactNode };
const SLIDE_W = 320, SLIDE_H = 120, GAP = 12;

export function Banners({ k }: { k: number }) {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const fs = Math.min(Math.max(fontScale, 1), 1.4); // мәтіннің ең үлкен ұлғаюы — 1,4 (ui/Text)
  const H = sc(SLIDE_H + (fs - 1) * 70, k);
  const W = sc(SLIDE_W, k), G = sc(GAP, k), PAD = sc(16, k);
  const list = useRef<FlatList<Slide>>(null);
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false); // саусақ блокта
  const [seen, setSeen] = useState(true); // Басты бет экранда
  useFocusEffect(useCallback(() => { setSeen(true); return () => setSeen(false); }, []));
  const giftsOn = useFeature('gifts');
  const save = { title: t('Бірден алсаңыз, арзанырақ'), sub: t('Қолданбаған пакетті 14 күн ішінде қайтара аласыз') };
  const how = { title: t('Қалай жұмыс істейді?'), steps: [t('Пакет аласыз'), t('Сканерлейсіз'), t('Қалғаны сізде')] };
  const gift = { title: t('Досыңызға пакет сыйлаңыз'), cta: t('Сыйлық жіберу') };
  const slides: Slide[] = [
    { key: 'save', label: `${save.title}. ${save.sub}`, bg: c.steel, body: <SaveSlide {...save} k={k} fs={fs} w={W} h={H} active={!reduce && seen && i === 0} />, go: () => router.push({ pathname: '/search', params: { sort: 'best' } }) },
    { key: 'how', label: `${how.title} ${how.steps.join('. ')}`, bg: c.banner, body: <HowSlide {...how} k={k} />, go: () => router.push('/how') },
    ...(giftsOn ? [{ key: 'gift', label: `${gift.title}. ${gift.cta}`, bg: c.success, body: <GiftSlide {...gift} k={k} />, go: () => router.push('/gift') } satisfies Slide] : []),
  ];
  // Шексіз айналым (Патша, 2026-11-30): соңғысынан кейін — біріншінің көшірмесі; оған жеткенде көрінбей басына ауысамыз,
  // сондықтан слайдтар әрқашан бір бағытта (солға) жылжиды, кері «лақтырылмайды». 8 с сайын.
  // Саусақпен сырғытып жатқанда өзі ауыспайды, жібергеннен кейін 8 с қайта саналады; басқа бетке өткенде тоқтап, қайтқанда жалғасады (2026-12-28).
  const N = slides.length, STEP = W + G;
  const data = [...slides, { ...slides[0], key: 'loop', body: <SaveSlide {...save} k={k} fs={fs} w={W} h={H} active={!reduce && seen && i >= N - 1} /> }];
  useEffect(() => {
    if (reduce || hold || !seen) return;
    let back: ReturnType<typeof setTimeout> | undefined;
    const id = setTimeout(() => {
      const n = i + 1;
      list.current?.scrollToOffset({ offset: n * STEP, animated: true });
      if (n >= N) back = setTimeout(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); setI(0); }, 450);
      else setI(n);
    }, 8000);
    return () => { clearTimeout(id); clearTimeout(back); };
  }, [i, reduce, hold, seen, N, STEP]);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const n = Math.round(e.nativeEvent.contentOffset.x / STEP);
    if (n >= N) { list.current?.scrollToOffset({ offset: 0, animated: false }); setI(0); } else setI(n);
  };
  return (
    <View style={{ marginHorizontal: -PAD }}>
      <FlatList
        testID="banners" ref={list} data={data} horizontal keyExtractor={(x) => x.key} showsHorizontalScrollIndicator={false}
        snapToInterval={STEP} decelerationRate="fast" onMomentumScrollEnd={onEnd} onScrollBeginDrag={() => setHold(true)} onScrollEndDrag={() => setHold(false)}
        contentContainerStyle={{ paddingLeft: PAD, paddingRight: Math.max(PAD, width - W - PAD), gap: G }}
        renderItem={({ item }) => (
          <Pressable testID={item.key === 'loop' ? undefined : `banner-${item.key}`} accessibilityLabel={item.label} onPress={item.go} scaleTo={0.98}
            style={[s.slide, tileShape(k), { width: W, height: H, backgroundColor: item.bg }]}>
            {item.body}
          </Pressable>
        )}
      />
      <View style={[s.dots, { gap: sc(6, k), marginTop: sc(10, k) }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {slides.map((x, j) => <View key={x.key} style={{ height: sc(6, k), borderRadius: sc(3, k), width: sc(j === i % N ? 18 : 6, k), backgroundColor: j === i % N ? c.ink : c.ink3 }} />)}
      </View>
    </View>
  );
}

function Cta({ label, bg, ink, k }: { label: string; bg: string; ink: string; k: number }) {
  return (
    <View style={[s.slideCta, { height: sc(30, k), borderRadius: sc(16, k), paddingLeft: sc(12, k), paddingRight: sc(10, k), backgroundColor: bg }]}>
      <Text exact size={13} weight="semibold" style={{ color: ink }}>{`${label}  ›`}</Text>
    </View>
  );
}

// «Болат» (Патша, 2026-12-31):
// • Артында — жіксіз «Қос өрім» оюы екі қабатта ақырын ирелеңдеп жылжиды (UI-ағында, Reduce Motion / басқа бетте тоқтайды).
// • Мәтіннің астында — карточка ішіндегі концентрлі түссіз әйнек карточка: iOS 26-да нативті Liquid Glass (clear), Android пен ескі iOS-та
//   тірі бұлдыр + оптикалық сыну қабаты + ою толқынымен бірге жүгіретін шағылыс пен қырлы жиек. Батырмасыз (ұсыныстар астында тұр).
const STEEL = { light: require('../../assets/tiles/b_steel_light.webp'), dark: require('../../assets/tiles/b_steel_dark.webp') };
const STEEL_RATIO = 340 / 278; // жіксіз ою бөлігінің нақты арақатынасы (b_steel_*.webp)
const STEEL_TILES = [0, 1, 2, 3] as const;
const GLASS_GLAZE_AT = [0, 0.55, 1] as const;
const H_START = { x: 0, y: 0.5 }, H_END = { x: 1, y: 0.5 };
const DIAG_START = { x: 0, y: 0 }, DIAG_END = { x: 1, y: 0.35 };
const GLASS_GLAZE = {
  light: [alpha(fixed.white, 0.34), alpha(fixed.white, 0.12), alpha(fixed.white, 0.2)] as const,
  dark: [alpha(fixed.white, 0.11), alpha(fixed.white, 0.02), alpha(fixed.white, 0.06)] as const,
};
const GLASS_SHEEN = {
  light: ['transparent', alpha(fixed.white, 0.42), 'transparent'] as const,
  dark: ['transparent', alpha(fixed.white, 0.16), 'transparent'] as const,
  liquidLight: ['transparent', alpha(fixed.white, 0.22), 'transparent'] as const,
  liquidDark: ['transparent', alpha(fixed.white, 0.09), 'transparent'] as const,
};
const GLASS_RIM_GLINT = {
  light: ['transparent', alpha(fixed.white, 0.95), 'transparent'] as const,
  dark: ['transparent', alpha(fixed.white, 0.52), 'transparent'] as const,
};

function OrnamentStrip({ source, tileW, tileH, blurRadius }: { source: number; tileW: number; tileH: number; blurRadius?: number }) {
  return (
    <View style={[s.strip, { width: tileW * STEEL_TILES.length, height: tileH }]}>
      {STEEL_TILES.map((n) => <Image key={n} source={source} contentFit="fill" blurRadius={blurRadius} style={{ width: tileW, height: tileH }} />)}
    </View>
  );
}

function SaveSlide({ title, sub, k, fs, w, h, active }: { title: string; sub: string; k: number; fs: number; w: number; h: number; active: boolean }) {
  const { c, scheme } = useTheme();
  const dark = scheme === 'dark';
  const solid = useReduceTransparency();
  const bgRef = useRef<ComponentRef<typeof View>>(null);
  const art = dark ? STEEL.dark : STEEL.light;

  const tileH = PixelRatio.roundToNearestPixel(Math.max(h, sc(SLIDE_H, k)) * 1.18);
  const tileW = PixelRatio.roundToNearestPixel(tileH * STEEL_RATIO);
  const tileTop = (h - tileH) / 2;

  // Концентрлі ішкі әйнек карточка: үсті/солы/асты — 7 pt жиек, оң жағында ою анық көрінетін терезе (қаріп 1,4× болса — кеңейеді)
  const inset = sc(7, k);
  const rightInset = sc(fs > 1.2 ? 10 : 38, k);
  const innerR = (TILE_R - 7) * k;
  const glassW = Math.max(w - inset - rightInset, sc(180, k));
  const swayY = sc(6, k), backSwayY = sc(7, k), refrX = sc(7, k), refrDrift = sc(3.5, k), refrY = sc(3.5, k);

  // Біртұтас 36 с цикл (UI-ағында, Reduce Motion — тыныш кадр): алдыңғы ою 18 с, артқы ою 36 с, толқын мен шағылыс 7,2 с (5 толық тербеліс)
  const clock = useSharedValue(0.08);
  useEffect(() => {
    if (!active) { cancelAnimation(clock); return; }
    clock.set(0);
    clock.set(withRepeat(withTiming(1, { duration: 36_000, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(clock);
  }, [active, clock]);

  const frontStyle = useAnimatedStyle(() => {
    const p = clock.get();
    const t = p * 5 * Math.PI * 2;
    return {
      transform: [
        { translateX: -((p * 2) % 1) * tileW },
        { translateY: Math.sin(t) * swayY },
        { rotate: `${Math.sin(t + 0.55) * 2.6}deg` },
        { skewY: `${Math.cos(t) * 3.6}deg` },
        { scaleY: 1 + Math.sin(t * 2) * 0.03 },
      ],
    };
  });
  const backStyle = useAnimatedStyle(() => {
    const p = clock.get();
    const t = p * 5 * Math.PI * 2;
    return {
      transform: [
        { translateX: -p * tileW },
        { translateY: Math.sin(t + Math.PI) * backSwayY },
        { rotate: `${Math.sin(t + Math.PI + 0.7) * 3.1}deg` },
        { skewY: `${Math.cos(t + Math.PI) * 4.0}deg` },
        { scale: 1.09 + Math.cos(t) * 0.025 },
      ],
    };
  });
  // Әйнек ішіндегі оптикалық сыну (Снелл заңының әсері): ою сәл үлкейіп (1,09×) әрі толқынмен бірге ығысып сынады
  const refractedStyle = useAnimatedStyle(() => {
    const p = clock.get();
    const t = p * 5 * Math.PI * 2;
    return {
      transform: [
        { translateX: -((p * 2) % 1) * tileW + refrX + Math.cos(t) * refrDrift },
        { translateY: Math.sin(t) * swayY - refrY },
        { rotate: `${Math.sin(t + 0.55) * 2.9}deg` },
        { skewY: `${Math.cos(t) * 4.4}deg` },
        { scale: 1.09 },
      ],
    };
  });
  // Әйнек беті мен қырлы жиегіндегі ою қозғалысына ілесіп жүгіретін физикалық жарық шағылысы
  const sheenStyle = useAnimatedStyle(() => {
    const t = clock.get() * 5 * Math.PI * 2;
    return { opacity: 0.72 + 0.28 * Math.cos(t), transform: [{ translateX: Math.sin(t) * glassW * 0.36 }, { skewX: '-24deg' }] };
  });
  const topGlintStyle = useAnimatedStyle(() => {
    const t = clock.get() * 5 * Math.PI * 2;
    return { opacity: 0.65 + 0.35 * Math.sin(t + 0.6), transform: [{ translateX: Math.sin(t) * glassW * 0.28 }] };
  });
  const botGlintStyle = useAnimatedStyle(() => {
    const t = clock.get() * 5 * Math.PI * 2;
    return { opacity: 0.55 + 0.35 * Math.cos(t), transform: [{ translateX: -Math.sin(t) * glassW * 0.24 }] };
  });

  const rimStyle = solid
    ? { borderWidth: 1, borderColor: c.line }
    : dark
      ? { borderWidth: 1, borderTopColor: alpha(fixed.white, 0.36), borderLeftColor: alpha(fixed.white, 0.24), borderRightColor: alpha(fixed.white, 0.12), borderBottomColor: alpha(fixed.white, 0.16) }
      : { borderWidth: 1, borderTopColor: alpha(fixed.white, 0.94), borderLeftColor: alpha(fixed.white, 0.84), borderRightColor: alpha(fixed.glassShadow, 0.1), borderBottomColor: alpha(fixed.glassShadow, 0.14) };
  const darkTextShadow = dark ? { textShadowColor: alpha(fixed.black, 0.55), textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 } : undefined;
  const sheenColors = hasLiquidGlass ? (dark ? GLASS_SHEEN.liquidDark : GLASS_SHEEN.liquidLight) : dark ? GLASS_SHEEN.dark : GLASS_SHEEN.light;

  return (
    <>
      <BlurTargetView ref={bgRef} testID="save-ornament" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.steel, overflow: 'hidden' }]}>
        <Animated.View style={[s.ribbon, { left: -tileW * 0.72, top: tileTop, opacity: dark ? 0.34 : 0.24 }, backStyle]}>
          <OrnamentStrip source={art} tileW={tileW} tileH={tileH} />
        </Animated.View>
        <Animated.View style={[s.ribbon, { left: -tileW * 0.45, top: tileTop, opacity: dark ? 1 : 0.96 }, frontStyle]}>
          <OrnamentStrip source={art} tileW={tileW} tileH={tileH} />
        </Animated.View>
      </BlurTargetView>

      {/* Мәтінді қамтитын түссіз әйнек карточка — BlurTargetView-ге іргелес (dimezisBlurView талабы) */}
      <View
        testID="save-glass"
        style={[
          s.saveGlassWrap,
          {
            left: inset, top: inset, bottom: inset, right: rightInset,
            borderRadius: innerR, borderCurve: 'continuous',
            boxShadow: solid ? undefined : `0 ${sc(3, k)}px ${sc(12, k)}px ${alpha(fixed.glassShadow, dark ? 0.45 : 0.09)}`,
          },
        ]}
      >
        <View style={[StyleSheet.absoluteFill, { borderRadius: innerR, borderCurve: 'continuous', overflow: 'hidden' }]}>
          {solid ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.steel }]} />
          ) : hasLiquidGlass ? (
            <GlassView glassEffectStyle="clear" colorScheme={scheme} style={[StyleSheet.absoluteFill, { borderRadius: innerR }]} />
          ) : Platform.OS === 'android' ? (
            <BlurView
              blurTarget={bgRef} blurMethod="dimezisBlurView"
              intensity={dark ? 16 : 18} blurReductionFactor={2}
              tint={dark ? 'systemChromeMaterialDark' : 'default'}
              style={[StyleSheet.absoluteFill, { borderRadius: innerR, borderCurve: 'continuous' }]}
            />
          ) : Platform.OS === 'ios' ? (
            <BlurView
              intensity={dark ? 18 : 20}
              tint={dark ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'}
              style={[StyleSheet.absoluteFill, { borderRadius: innerR, borderCurve: 'continuous' }]}
            />
          ) : (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: alpha(dark ? fixed.black : fixed.white, dark ? 0.34 : 0.46) }]} />
          )}

          {/* Android / ескі iOS / веб: оюдың әйнек ішінде сәл үлкейіп сынуы (физикалық линза әсері) */}
          {!solid && !hasLiquidGlass ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: -inset, top: -inset, width: w, height: h }}>
              <Animated.View style={[s.ribbon, { left: -tileW * 0.45, top: tileTop, opacity: dark ? 0.24 : 0.16 }, refractedStyle]}>
                <OrnamentStrip source={art} tileW={tileW} tileH={tileH} blurRadius={3} />
              </Animated.View>
            </View>
          ) : null}

          {!solid && dark && !hasLiquidGlass ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: alpha(fixed.black, 0.22) }]} />
          ) : null}

          {!solid && !hasLiquidGlass ? (
            <LinearGradient pointerEvents="none" colors={dark ? GLASS_GLAZE.dark : GLASS_GLAZE.light} locations={GLASS_GLAZE_AT} style={StyleSheet.absoluteFill} />
          ) : null}

          {/* Ою толқынына ілескен қиғаш әйнек шағылысы мен жоғарғы/төменгі қыр жарығы */}
          {!solid ? (
            <>
              <Animated.View pointerEvents="none" style={[s.glassSheen, { left: glassW * 0.2, width: glassW * 0.52 }, sheenStyle]}>
                <LinearGradient colors={sheenColors} start={DIAG_START} end={DIAG_END} style={StyleSheet.absoluteFill} />
              </Animated.View>
              <Animated.View pointerEvents="none" style={[s.rimGlintTop, { left: glassW * 0.18, width: glassW * 0.54 }, topGlintStyle]}>
                <LinearGradient colors={dark ? GLASS_RIM_GLINT.dark : GLASS_RIM_GLINT.light} start={H_START} end={H_END} style={StyleSheet.absoluteFill} />
              </Animated.View>
              <Animated.View pointerEvents="none" style={[s.rimGlintBot, { left: glassW * 0.28, width: glassW * 0.46 }, botGlintStyle]}>
                <LinearGradient colors={dark ? GLASS_RIM_GLINT.dark : GLASS_RIM_GLINT.light} start={H_START} end={H_END} style={StyleSheet.absoluteFill} />
              </Animated.View>
            </>
          ) : null}

          {!hasLiquidGlass ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: innerR, borderCurve: 'continuous' }, rimStyle]} />
          ) : null}

          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: sc(14, k), paddingVertical: sc(10, k) }}>
            <Text exact size={17} weight="bold" lineHeight={21} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} color="ink" style={darkTextShadow}>{title}</Text>
            <Text exact size={13} lineHeight={16} numberOfLines={2} color="steelSub" style={[{ marginTop: sc(5, k) }, darkTextShadow]}>{sub}</Text>
          </View>
        </View>
      </View>

      <View pointerEvents="none" style={[StyleSheet.absoluteFill, tileShape(k), { borderWidth: 1, borderColor: c.steelEdge }]} />
    </>
  );
}

// Үш қадам: екі дөңгелек (accent) пен «7 қалды» сақинасы — «Белсенді пакеттерім» блогындағының өзі, клиент оны кейін таниды
function HowSlide({ title, steps, k }: { title: string; steps: string[]; k: number }) {
  const { c } = useTheme();
  const D = sc(40, k), RIM = sc(5, k);
  const mark = (icon: IconName) => <View style={[s.ring, { width: D, height: D, borderRadius: D / 2, backgroundColor: c.accent }]}><Icon name={icon} size={sc(20, k)} color="dOnAccent" /></View>;
  const marks = [mark('bag'), mark('qr'), <Ring key="ring" left={7} total={10} tone="ringOk" rest="bannerRail" k={k} />];
  return (
    <View style={{ flex: 1, paddingTop: sc(14, k) }}>
      <View style={[s.packsHead, { paddingLeft: sc(18, k), paddingRight: sc(12, k), gap: sc(8, k) }]}>
        <Text exact size={17} weight="bold" lineHeight={21} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1 }}>{title}</Text>
        <View style={[s.ring, { width: sc(24, k), height: sc(24, k), borderRadius: sc(12, k), backgroundColor: c.surface2, marginVertical: -sc(2, k) }]}>
          <Text exact size={15} weight="semibold" lineHeight={18}>›</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', marginHorizontal: sc(6, k), marginTop: sc(10, k) - RIM }}>
        <View style={{ position: 'absolute', left: '16.7%', right: '16.7%', top: RIM + D / 2 - 1, height: 2, backgroundColor: c.bannerRail }} />
        {steps.map((x, i) => (
          <View key={x} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ padding: RIM, borderRadius: D, backgroundColor: c.banner }}>{marks[i]}</View>
            <Text exact size={12} weight="medium" lineHeight={15} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} align="center">{x}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function GiftSlide({ title, cta, k }: { title: string; cta: string; k: number }) {
  return (
    <>
      <Dots k={k} />
      <Image source={require('../../assets/tiles/b_gift.webp')} style={{ position: 'absolute', left: sc(214, k), top: sc(12, k), width: sc(96, k), height: sc(96, k) }} contentFit="contain" />
      <View style={{ flex: 1, paddingLeft: sc(18, k), paddingTop: sc(16, k), paddingBottom: sc(14, k) }}>
        <Text exact size={17} weight="bold" lineHeight={21} color="dOnAccent" numberOfLines={2} style={{ width: sc(186, k) }}>{title}</Text>
        <View style={{ flex: 1 }} />
        <Cta label={cta} bg={fixed.white} ink={fixed.flowerOk} k={k} />
      </View>
    </>
  );
}

// Слайдтағы ақ нүктелер (Figma «нүкте» шашыранды): төрт бұрышта шағын топтар
const DOTS: [number, number, number, number][] = [[21, 33, 4, 0.5], [30, 30, 4, 0.7], [39, 24, 3, 0.6], [26, 20, 5, 0.7], [15, 23, 4, 0.4], [44, 17, 3, 0.65], [161, 23, 4, 0.3], [182, 22, 3, 0.75], [167, 19, 3, 0.35], [174, 18, 4, 0.7], [178, 11, 5, 0.35],
  [20, 123, 4, 0.75], [46, 123, 5, 0.45], [36, 128, 4, 0.7], [22, 133, 4, 0.65], [39, 136, 5, 0.35], [165, 126, 4, 0.6], [180, 133, 5, 0.55], [153, 143, 4, 0.55], [170, 129, 4, 0.7], [177, 139, 4, 0.65]];
function Dots({ k }: { k: number }) {
  return <>{DOTS.map(([x, y, d, o], j) => <View key={j} style={{ position: 'absolute', left: sc(x, k), top: sc(Math.round((y * SLIDE_H) / 156), k), width: sc(d, k), height: sc(d, k), borderRadius: sc(d, k), backgroundColor: fixed.white, opacity: o }} />)}</>;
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
            // Figma «Жарнама орны»: белгі 11 Bold, шегініс 2/8, бұрыш 8, биіктігі 17 (карточкадағыдан кішірек); фоны ашық, жазуы қою — карточкадағы белгідей
            <View style={{ flexDirection: 'row' }}>
              <View style={[s.weekTag, { backgroundColor: o.promo === 'top' ? c.promoTopSoft : c.orangeSoft }]}>
                <Text size={11} weight="bold" lineHeight={13} style={{ color: o.promo === 'top' ? c.promoTop : c.orangeInk }}>{o.promo === 'top' ? t('ТОП') : t('Ыстық')}</Text>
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

// Duet: тақырып 20 Semi Bold (Figma «Ұсыныстар», стильсіз), сүзгі дөңгелегі elevated + line жиек; бәрі × k
export function SectionHead({ title, action, onAction, testID, filter, k = 1 }: { title: string; action?: string; onAction?: () => void; testID?: string; filter?: HeadFilter; k?: number }) {
  const { c } = useTheme();
  return (
    <View style={[s.head, { gap: sc(8, k), minHeight: sc(24, k) }]}>
      <Text exact size={20} weight="semibold" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      {filter ? (
        <Pressable testID={filter.testID} accessibilityRole="button" accessibilityLabel={filter.label} accessibilityState={{ selected: filter.on }}
          hitSlop={4} feedback="selection" onPress={filter.onPress}
          style={[s.filterBtn, { width: sc(36, k), height: sc(36, k), borderRadius: sc(18, k), backgroundColor: filter.on ? c.ink : c.cell, borderColor: filter.on ? c.ink : c.cellLine }]}>
          <Icon name="filter" size={sc(20, k)} color={filter.on ? 'dBg' : 'ink'} />
        </Pressable>
      ) : null}
      {action ? (
        <Pressable testID={testID} onPress={onAction} style={[s.headBtn, { backgroundColor: c.cell, borderColor: c.cellLine }]}>
          <Text size={13} weight="medium">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ringCard: { flexDirection: 'row', alignItems: 'center' }, // Duet v1-a: 60 биік, бұрыш 16, шегініс 10/14/10/10, аралық 10 (× k — PackRings ішінде)
  packsHead: { flexDirection: 'row', alignItems: 'center' },
  slide: { overflow: 'hidden' },
  slideCta: { alignSelf: 'flex-start', justifyContent: 'center' },
  strip: { flexDirection: 'row' },
  ribbon: { position: 'absolute' },
  saveGlassWrap: { position: 'absolute' },
  glassSheen: { position: 'absolute', top: -12, bottom: -12 },
  rimGlintTop: { position: 'absolute', top: 0, height: 1.5 },
  rimGlintBot: { position: 'absolute', bottom: 0, height: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center' },
  week: { borderRadius: 16, overflow: 'hidden' },
  weekTag: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  weekText: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center' },
  headBtn: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
  filterBtn: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
