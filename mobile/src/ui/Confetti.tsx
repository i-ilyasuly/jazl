// Конфетти — сәтті сатып алудан кейін (Патша, 2026-12-01, №17).
// Өз кодымыз: Skia/Lottie жоқ (қосымша көлемі өспесін), тек Reanimated — бір ортақ уақыт мәні, әр бөлшек физикасы UI-ағында
// (бастапқы жылдамдық + ауырлық + ауа кедергісі + айналу/«жалпылдау»). JS ағыны бос — экран ауысуы мен батырмалар кідірмейді.
// Reduce Motion қосулы болса — көрсетілмейді.
import { memo, useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { art } from '@/theme/tokens';

const COLORS = [art.green, art.yellow, art.violet, art.blue, art.red, art.orange, art.teal];
const N = 70;
const DURATION = 2600;

type P = { x: number; vx: number; vy: number; rot: number; spin: number; w: number; h: number; color: string; wob: number; delay: number };

function make(width: number, height: number): P[] {
  // Екі «зеңбірек» — төменгі сол және оң бұрыштан жоғары-ішке қарай
  return Array.from({ length: N }, (_, i) => {
    const left = i % 2 === 0;
    const dev = 0.2 + Math.random() * 0.5; // тіктен ішке ауытқу (радиан)
    const v = height * (1.4 + Math.random() * 0.6);
    return {
      x: left ? width * 0.08 : width * 0.92,
      vx: (left ? 1 : -1) * Math.sin(dev) * width * 1.6,
      vy: -Math.cos(dev) * v,
      rot: Math.random() * 360,
      spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 720),
      w: 6 + Math.random() * 6,
      h: 9 + Math.random() * 8,
      color: COLORS[i % COLORS.length],
      wob: 6 + Math.random() * 10,
      delay: Math.random() * 0.08,
    };
  });
}

const Piece = memo(function Piece({ p, t, h }: { p: P; t: SharedValue<number>; h: number }) {
  const a = useAnimatedStyle(() => {
    const k = Math.max(0, t.get() - p.delay) / (1 - p.delay);
    const sec = k * (DURATION / 1000); // секунд
    const drag = 1 - Math.exp(-1.6 * sec); // ауа кедергісі: жылдамдық біртіндеп өшеді
    const x = p.x + (p.vx / 1.6) * drag + Math.sin(sec * 9 + p.rot) * p.wob * k;
    const y = h + (p.vy / 1.6) * drag + 0.22 * h * sec * sec; // ауырлық
    const flip = Math.cos(sec * 11 + p.rot); // қағаз жалпылдауы
    return {
      opacity: k <= 0 ? 0 : k > 0.82 ? Math.max(0, (1 - k) / 0.18) : 1,
      transform: [{ translateX: x }, { translateY: y }, { rotate: `${p.rot + p.spin * sec}deg` }, { scaleY: flip }],
    };
  });
  return <Animated.View style={[s.piece, { width: p.w, height: p.h, backgroundColor: p.color, borderRadius: 2 }, a]} />;
});

/** Бір рет атылады (mount кезінде). `fire` өзгерсе — қайта. */
export function Confetti({ fire = 1 }: { fire?: number }) {
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fire өзгергенде жаңа бөлшектер
  const parts = useMemo(() => make(width, height), [width, height, fire]);
  useEffect(() => {
    if (reduce) return;
    t.set(0);
    t.set(withTiming(1, { duration: DURATION, easing: Easing.linear }));
  }, [fire, reduce, t]);
  if (reduce) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {parts.map((p, i) => <Piece key={`${fire}-${i}`} p={p} t={t} h={height} />)}
    </View>
  );
}

const s = StyleSheet.create({ piece: { position: 'absolute', left: 0, top: 0 } });
