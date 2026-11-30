// Сәлемдесу слайдтары (Figma 09: B1 күлгін, B2 қызғылт сары, B3 жасыл; түсі екі режимде бірдей, төменгі панель — surface).
// • Фон: слайд түсі + ақ нүктелер (decor.ts, Figma координаттары). Ортада: белгі (28 биік, бұрыш 14) және мысал-карточка (300×80, бұрыш 22).
// • Төменгі панель: бұрышы 32 (жоғарғы), шегініс 28/24/40, аралық 12; нүктелер (белсендісі 22×7 слайд түсімен), тақырып 30 Bold,
//   түсініктеме 16 ink2, батырмалар: «Өткізу» / «Артқа» (92×53, бұрыш 18, fill) + «Келесі» / «Бастау» (ink).
// • Сырғыту екі бағытта (ui-ux-pro-max «User Freedom»); карточка әр слайдқа келгенде серіппемен шығады (Reduce Motion — тек мөлдірлік).
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { DECOR } from './decor';

const DONER = require('@/assets/onboarding/doner.jpg');

type Slide = { key: 1 | 2 | 3; tag: string; title: string; text: string };
const SLIDES: Slide[] = [
  { key: 1, tag: '1 донер = 1 500 ₸', title: 'Пакетті алдын ала алыңыз', text: '4–12 бірлік, бір төлеммен — жеңілдікпен' },
  { key: 2, tag: 'Кезексіз', title: 'Кассада сканерлеңіз', text: 'Кассир QR көрсетеді — сіз сканерлейсіз, бітті' },
  { key: 3, tag: 'Ештеңе күймейді', title: 'Қалғанын бақылаңыз', text: 'Мерзімі мен бірліктер әрдайым көз алдыңызда' },
];
// Figma: слайд пен мысал-карточка түстері екі режимде бірдей (дизайн ережесі) — сондықтан әрқашан жарық палитра
const L = palette.light;
const SLIDE_BG: Record<1 | 2 | 3, string> = { 1: L.violet, 2: L.orange, 3: L.greenInk };
const TAG_FG: Record<1 | 2 | 3, string> = { 1: L.violet, 2: L.orangeInk, 3: L.greenInk };

function Decor({ k }: { k: 1 | 2 | 3 }) {
  const { width } = useWindowDimensions();
  const sx = width / 393;
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no">
      {DECOR[k].map(([x, y, d, o], i) => <Circle key={i} cx={(x + d / 2) * sx} cy={y + d / 2} r={d / 2} fill={L.onAccent} opacity={o} />)}
    </Svg>
  );
}

function Ring() {
  // B3: «3 / 4» прогресс сақинасы 52×52, сызығы 5 (greenSoft жолақ + green доға 3/4)
  const r = 23.5, len = 2 * Math.PI * r;
  return (
    <View style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={52} height={52} style={StyleSheet.absoluteFill}>
        <Circle cx={26} cy={26} r={r} stroke={L.greenSoft} strokeWidth={5} fill="none" />
        <Circle cx={26} cy={26} r={r} stroke={L.green} strokeWidth={5} fill="none" strokeDasharray={`${len * 0.75} ${len}`} strokeLinecap="round" transform="rotate(-90 26 26)" />
      </Svg>
      <Text size={18} weight="bold" style={{ color: L.ink }}>3</Text>
    </View>
  );
}

/** Мысал-карточка: слайд түсті фонда — әрқашан ақ (екі режимде де, Figma) */
function ExampleCard({ k }: { k: 1 | 2 | 3 }) {
  const { tt, t } = useT();
  const ink = L.ink, ink2 = L.ink2;
  let left, title, sub, rightTop, rightBottom;
  if (k === 1) {
    left = <Image source={DONER} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="cover" accessibilityIgnoresInvertColors />;
    title = t('Тойымды · 4 донер'); sub = 'Dämdi Doner';
    rightTop = <Text size={14} weight="bold" style={{ color: L.greenInk }}>−25%</Text>;
    rightBottom = money(6000);
  } else if (k === 2) {
    left = (
      <Svg width={52} height={52} viewBox="0 0 52 52">
        <Circle cx={26} cy={26} r={26} fill={L.green} />
        <Path d="M16 26.5 23 33l13-14" stroke={L.onAccent} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    );
    title = t('Төленді'); sub = t('Тойымды · 1 донер');
    rightTop = <Text size={14} weight="bold" style={{ color: ink }}>✓</Text>;
    rightBottom = t('1 секунд');
  } else {
    left = <Ring />;
    title = 'Тойымды'; sub = tt('{0} / {1} донер қалды', [3, 4]);
    rightTop = <Text size={14} weight="bold" style={{ color: ink }}>3</Text>;
    rightBottom = tt('{0} күн', [24]);
  }
  return (
    <View style={s.card}>
      {left}
      {/* Figma: атау өрісі 144 болғанымен мәтін (152) сыйып тұр — карточка мазмұнға қарай 345-ке дейін кеңейеді, атау қиылмайды */}
      <View style={{ flexShrink: 1, gap: 2, marginRight: 'auto' }}>
        <Text size={16} weight="semibold" style={{ color: ink }} numberOfLines={1}>{title}</Text>
        <Text size={13} style={{ color: ink2 }} numberOfLines={1}>{sub}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        {rightTop}
        <Text size={13} weight="semibold" style={{ color: ink2 }}>{rightBottom}</Text>
      </View>
    </View>
  );
}

function Dots({ index }: { index: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityElementsHidden>
      {SLIDES.map((sl, i) => <Dot key={sl.key} on={i === index} color={SLIDE_BG[sl.key]} off={c.track} />)}
    </View>
  );
}
function Dot({ on, color, off }: { on: boolean; color: string; off: string }) {
  const reduce = useReducedMotion();
  const a = useAnimatedStyle(() => ({ width: reduce ? (on ? 22 : 7) : withSpring(on ? 22 : 7, { damping: 20, stiffness: 260 }), backgroundColor: on ? color : off }), [on, reduce, color, off]);
  return <Animated.View style={[{ height: 7, borderRadius: 4 }, a]} />;
}

export function Slides({ onDone }: { onDone: () => void }) {
  const { width } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const { t } = useT();
  const { c, scheme } = useTheme();
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const go = (i: number) => { ref.current?.scrollTo({ x: i * width, animated: true }); setIndex(i); };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  const sl = SLIDES[index];
  const primaryFg = scheme === 'dark' ? c.bg : c.onAccent;
  return (
    <View style={{ flex: 1, backgroundColor: SLIDE_BG[sl.key] }}>
      <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd} style={StyleSheet.absoluteFill} accessibilityRole="adjustable">
        {SLIDES.map((it, i) => (
          <View key={it.key} style={{ width, flex: 1, backgroundColor: SLIDE_BG[it.key] }}>
            <Decor k={it.key} />
            {i === index ? (
              <View style={s.center}>
                <Animated.View entering={FadeIn.duration(220)} style={s.tag}>
                  <Text size={13} weight="semibold" style={{ color: TAG_FG[it.key] }}>{t(it.tag)}</Text>
                </Animated.View>
                <Animated.View entering={FadeInDown.springify().damping(18).stiffness(180)}>
                  <ExampleCard k={it.key} />
                </Animated.View>
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>

      <View style={[s.panel, { backgroundColor: c.surface, paddingBottom: Math.max(ins.bottom, 16) + 16 }]}>
        <Dots index={index} />
        <Text size={30} weight="bold" accessibilityRole="header">{t(sl.title)}</Text>
        <Text size={16} color="ink2">{t(sl.text)}</Text>
        <View style={s.buttons}>
          <Pressable
            onPress={() => (index === 2 ? go(1) : onDone())}
            style={[s.secondary, { backgroundColor: c.fill }]}
            accessibilityLabel={index === 2 ? t('Артқа') : t('Өткізу')}
          >
            <Text size={16} weight="semibold">{index === 2 ? t('Артқа') : t('Өткізу')}</Text>
          </Pressable>
          <Pressable
            onPress={() => (index < 2 ? go(index + 1) : onDone())}
            style={[s.primary, { backgroundColor: c.ink }]}
            accessibilityLabel={index < 2 ? t('Келесі') : t('Бастау')}
            testID="onboarding-next"
          >
            <Text size={16} weight="semibold" style={{ color: primaryFg }}>{index < 2 ? t('Келесі') : t('Бастау')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  center: { position: 'absolute', top: 244, left: 0, right: 0, alignItems: 'center', gap: 18 },
  tag: { height: 28, borderRadius: 14, paddingHorizontal: 12, backgroundColor: L.surface, justifyContent: 'center' },
  card: {
    minWidth: 300, maxWidth: 345, minHeight: 80, borderRadius: 22, backgroundColor: L.surface, flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingTop: 14, paddingBottom: 14, paddingLeft: 14, paddingRight: 16,
    shadowColor: L.shadow, shadowOpacity: 0.18, shadowRadius: 15, shadowOffset: { width: 0, height: 12 }, elevation: 10,
  },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingTop: 28, paddingHorizontal: 24, gap: 12 },
  buttons: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  secondary: { height: 53, borderRadius: 18, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', minWidth: 92 },
  primary: { flex: 1, height: 53, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
