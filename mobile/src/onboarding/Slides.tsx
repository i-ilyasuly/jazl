// Интро (таныстыру) — Duet (27-блок, 03, таңдалғаны v1-a «3 слайд», Figma 831:4594 / 4621 / 4648 жарық, 831:4678… түнгі).
// • Жоғарғы аймақ: accentSoft, биіктігі 500 (күй жолағымен бірге; астыңғы бұрыштары 24), барлық слайдта бірдей — сырғытқанда
//   орнында тұрады, тек суреті мен мәтіні жылжиды. Оң жақ жоғарыда «Өткізу» (Body strong, accentInk; соңғы слайдта жоқ).
// • Сурет (аймақ ішінде, күй жолағынан кейінгі y): белгі-чип (30, elevated, Caption accentInk), карточка 321×88 (бұрышы 24, шегініс 16,
//   аралық 12, көлеңке 0/12/32 14%) және оның астынан 12-ге шығып тұрған «елес» карточка 281×72 (elevated, 55%).
//   1 және 3-слайд: чип 146, карточка 194, елес 222. 2-слайд: сканер жақтауы 150×150 (56; бұрыштары ғана, сызығы 4 accent),
//   чип 226, карточка 264, елес 292.
// • Мәтін: аймақтан 32 төмен нүктелер (белсендісі 22×6 accent, басқасы 6×6 line, аралық 6) → 12 → тақырып (H1) → 12 → Body L (ink2).
// • Батырма: «Келесі» / «Бастау» (Негізгі, 52), төмен 34.
// • Аласа экран (мыс. 360×640): мәтін мен батырма сыюы үшін аймақ қысқарады, сурет сол қатынаспен кішірейеді (жоғарғы ортасынан).
// • Түстер — тақырып токендері: Duet-те түнгі нұсқасы бөлек салынған (accentSoft қою көк, карточкалар elevated).
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';
import { alpha, fixed } from '@/theme/tokens';

const DONER = require('@/assets/onboarding/doner.jpg');

type Key = 1 | 2 | 3;
type Slide = { key: Key; tag: string; title: string; text: string };
const SLIDES: Slide[] = [
  { key: 1, tag: '1 донер = 1 500 ₸', title: 'Пакетті алдын ала алыңыз', text: '4–12 бірлік, бір төлеммен, жеңілдікпен.' },
  { key: 2, tag: 'Кезексіз', title: 'Кассада сканерлеңіз', text: 'Кассир QR көрсетеді, сіз сканерлейсіз. Бітті.' },
  { key: 3, tag: 'Ештеңе күймейді', title: 'Қалғанын бақылаңыз', text: 'Мерзімі мен бірліктер әрдайым көз алдыңызда.' },
];
// Figma-дағы y (күй жолағынан кейін): чип, карточка, елес
const POS: Record<Key, { tag: number; card: number; ghost: number }> = {
  1: { tag: 146, card: 194, ghost: 222 },
  2: { tag: 226, card: 264, ghost: 292 },
  3: { tag: 146, card: 194, ghost: 222 },
};
const ZONE = 446; // 500 − күй жолағы 54
const BELOW = 292; // аймақтан төменгі бөлік: 32 + нүкте 6 + 12 + тақырып 2 жол 72 + 12 + мәтін 2 жол 48 + бос 24 + батырма 52 + 34

/** Сканер жақтауы: 150×150, бұрышы 16, тек төрт бұрышы (Figma: сызық 4, ішке, үзік 36/78) */
function ScanFrame({ size }: { size: number }) {
  const { c } = useTheme();
  const corner = 'M2 38V16A14 14 0 0 1 16 2H38';
  return (
    <Svg width={size} height={size} viewBox="0 0 150 150">
      {[0, 90, 180, 270].map((r) => <Path key={r} d={corner} stroke={c.accent} strokeWidth={4} fill="none" transform={`rotate(${r} 75 75)`} />)}
    </Svg>
  );
}

/** 3-слайд: 56 сақина (accentSoft жолақ + accent доға 3/4, ені 5 — Figma innerRadius 0,82), ортасында «3» (H3) */
function Ring({ size }: { size: number }) {
  const { c } = useTheme();
  const w = 5.04, r = 28 - w / 2, len = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 56 56" style={StyleSheet.absoluteFill}>
        <Circle cx={28} cy={28} r={r} stroke={c.accentSoft} strokeWidth={w} fill="none" />
        <Circle cx={28} cy={28} r={r} stroke={c.accent} strokeWidth={w} fill="none" strokeDasharray={`${len * 0.75} ${len}`} transform="rotate(-90 28 28)" />
      </Svg>
      <Text type="h3">3</Text>
    </View>
  );
}

function Card({ k: key }: { k: Key }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  let left, title, sub, right;
  if (key === 1) {
    left = <Image source={DONER} style={{ width: z(56), height: z(56), borderRadius: z(12) }} contentFit="cover" accessibilityIgnoresInvertColors />;
    title = t('Тойымды · 4 донер'); sub = 'Dämdi Doner';
    right = (
      <>
        <View style={{ height: z(30), borderRadius: 999, paddingHorizontal: z(12), justifyContent: 'center', backgroundColor: c.warningSoft }}>
          <Text type="caption" color="warning">−25%</Text>
        </View>
        <Text type="bodyStrong">{money(6000)}</Text>
      </>
    );
  } else if (key === 2) {
    left = (
      <View style={{ width: z(56), height: z(56), borderRadius: 999, backgroundColor: c.success, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="checkBold" size={z(24)} color="dBg" />
      </View>
    );
    title = t('Төленді'); sub = t('Тойымды · 1 донер');
    right = <Text type="bodyStrong">{t('1 сек')}</Text>;
  } else {
    left = <Ring size={z(56)} />;
    title = 'Тойымды'; sub = tt('{0} / {1} донер қалды', [3, 4]);
    right = (
      <>
        <Text type="bodyStrong">{tt('{0} күн', [24])}</Text>
        <View style={{ width: z(64), height: z(6), borderRadius: 999, backgroundColor: c.accentSoft, overflow: 'hidden' }}>
          <View style={{ width: z(48), height: z(6), borderRadius: 999, backgroundColor: c.accent }} />
        </View>
      </>
    );
  }
  return (
    <View style={{ width: z(321), minHeight: z(88), borderRadius: z(24), backgroundColor: c.elevated, padding: z(16), flexDirection: 'row', alignItems: 'center', gap: z(12), boxShadow: `0 12px 32px ${alpha(fixed.black, 0.14)}` }}>
      {left}
      <View style={{ flex: 1, gap: z(2) }}>
        <Text type="bodyStrong" numberOfLines={1}>{title}</Text>
        <Text type="caption" color="ink3" numberOfLines={1}>{sub}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: z(4) }}>{right}</View>
    </View>
  );
}

function Illustration({ k: key }: { k: Key }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const p = POS[key];
  const center = { position: 'absolute', left: 0, right: 0, alignItems: 'center' } as const;
  return (
    <>
      {key === 2 ? <View style={[center, { top: z(56) }]}><ScanFrame size={z(150)} /></View> : null}
      <View style={[center, { top: z(p.ghost) }]}>
        <View style={{ width: z(281), height: z(72), borderRadius: z(24), backgroundColor: c.elevated, opacity: 0.55 }} />
      </View>
      <View style={[center, { top: z(p.tag) }]}>
        <View style={{ height: z(30), borderRadius: 999, paddingHorizontal: z(12), justifyContent: 'center', backgroundColor: c.elevated }}>
          <Text type="caption" color="accentInk">{t(SLIDES[key - 1].tag)}</Text>
        </View>
      </View>
      <View style={[center, { top: z(p.card) }]}><Card k={key} /></View>
    </>
  );
}

function Dot({ on }: { on: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const w = sc(on ? 22 : 6, k);
  const a = useAnimatedStyle(() => ({ width: reduce ? w : withSpring(w, { damping: 20, stiffness: 260 }), backgroundColor: on ? c.accent : c.line }), [on, w, reduce, c]);
  return <Animated.View style={[{ height: sc(6, k), borderRadius: 999 }, a]} />;
}

export function Slides({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const { t } = useT();
  const { c } = useTheme();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const go = (i: number) => { ref.current?.scrollTo({ x: i * width, animated: true }); setIndex(i); };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  const last = index === SLIDES.length - 1;
  // Аймақ биіктігі: Figma-дағыдай (күй жолағы + 446), аласа экранда — мәтін мен батырмаға орын қалатындай қысқа
  const bottomPad = Math.max(ins.bottom, z(34));
  const zoneFull = z(ZONE);
  const zone = Math.max(z(220), Math.min(zoneFull, height - ins.top - bottomPad + z(34) - z(BELOW)));
  const v = zone / zoneFull; // суреттің қосымша кішіреюі (биік экранда 1)
  const textTop = ins.top + zone + z(32) + z(6) + z(12);
  return (
    <TextScale.Provider value={k}>
      <View style={{ flex: 1, backgroundColor: c.dBg }}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: ins.top + zone, backgroundColor: c.accentSoft, borderBottomLeftRadius: z(24), borderBottomRightRadius: z(24) }} />
        <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd} style={StyleSheet.absoluteFill} accessibilityRole="adjustable">
          {SLIDES.map((sl) => (
            <View key={sl.key} style={{ width, flex: 1 }}>
              <View style={{ position: 'absolute', top: ins.top, left: 0, right: 0, height: zoneFull, transformOrigin: 'top', transform: [{ scale: v }] }}
                accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Illustration k={sl.key} />
              </View>
              <View style={{ position: 'absolute', top: textTop, left: z(24), right: z(24), gap: z(12) }}>
                <Text type="h1" accessibilityRole="header">{t(sl.title)}</Text>
                <Text type="bodyL" color="ink2">{t(sl.text)}</Text>
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={{ position: 'absolute', top: ins.top + zone + z(32), left: z(24), flexDirection: 'row', gap: z(6) }} accessibilityElementsHidden>
          {SLIDES.map((sl, i) => <Dot key={sl.key} on={i === index} />)}
        </View>
        {!last ? (
          <Pressable testID="onboarding-skip" accessibilityRole="button" accessibilityLabel={t('Өткізу')} onPress={onDone} hitSlop={12} feedback="selection"
            style={{ position: 'absolute', top: ins.top + z(6), right: z(24) }}>
            <Text type="bodyStrong" color="accentInk">{t('Өткізу')}</Text>
          </Pressable>
        ) : null}
        <View style={{ position: 'absolute', left: z(24), right: z(24), bottom: bottomPad }}>
          <Button title={last ? t('Бастау') : t('Келесі')} onPress={() => (last ? onDone() : go(index + 1))} testID="onboarding-next" />
        </View>
      </View>
    </TextScale.Provider>
  );
}
