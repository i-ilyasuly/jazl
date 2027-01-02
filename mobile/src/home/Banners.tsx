// Басты бет: ауыспалы баннерлер («Болат» оюлы әйнек, «Қалай жұмыс істейді?», «Сыйлық»).
import { BlurTargetView, BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { FlatList, PixelRatio, Platform, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { tileShape } from '@/home/CategoryShelf';
import { Ring } from '@/home/PackRings';
import { useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { useTheme } from '@/theme/ThemeProvider';
import { alpha, fixed, TILE_R } from '@/theme/tokens';
import { sc } from '@/ui/layout/scale';
import { hasLiquidGlass, useReduceTransparency } from '@/ui/primitives/Glass';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { Pressable } from '@/ui/primitives/Pressable';
import { Text } from '@/ui/primitives/Text';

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

const s = StyleSheet.create({
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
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
});
