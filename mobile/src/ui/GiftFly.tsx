// Сыйлық жіберілді (анимация №11, Патша 2026-12-01): төменнен конверт шығады → қақпағы жабылады → конверт ұшып кетеді
// (жоғары-оңға, бұрылып, кішірейіп), артынша сыйлық суреті серпіліп пайда болады. Конверт — өз SVG-іміз (сурет файлы қосылмайды).
// UI-ағында; Reduce Motion — тек сыйлық суреті.
import { Image, type ImageSource } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';

const W = 120, H = 84;

export function GiftFly({ source, size = 160 }: { source: ImageSource; size?: number }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const rise = useSharedValue(0), flap = useSharedValue(0), fly = useSharedValue(0), gift = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    rise.set(withTiming(1, { duration: 380, easing: Easing.out(Easing.back(1.4)) }));
    flap.set(withDelay(450, withTiming(1, { duration: 300, easing: Easing.inOut(Easing.quad) })));
    fly.set(withDelay(850, withTiming(1, { duration: 650, easing: Easing.in(Easing.cubic) })));
    gift.set(withDelay(1350, withSpring(1, { damping: 10, stiffness: 180 })));
  }, [reduce, rise, flap, fly, gift]);
  const env = useAnimatedStyle(() => {
    const f = fly.get();
    return {
      opacity: rise.get() * (1 - f),
      transform: [{ translateX: f * 170 }, { translateY: (1 - rise.get()) * 50 - f * 230 + Math.sin(f * Math.PI) * -20 }, { rotate: `${-f * 28}deg` }, { scale: 1 - f * 0.55 }],
    };
  });
  // Қақпақ: ашық күйде жоғары қараған үшбұрыш (scaleY −1), жабылғанда төмен (scaleY 1); айналу осі — конверттің жоғарғы шеті
  const flapSt = useAnimatedStyle(() => ({ transform: [{ translateY: -H / 4 }, { scaleY: -1 + flap.get() * 2 }, { translateY: H / 4 }] }));
  const sealSt = useAnimatedStyle(() => ({ opacity: flap.get() > 0.9 ? 1 : 0, transform: [{ scale: flap.get() > 0.9 ? 1 : 0.4 }] }));
  const giftSt = useAnimatedStyle(() => ({ opacity: Math.min(1, gift.get() * 1.5), transform: [{ scale: 0.6 + gift.get() * 0.4 }] }));
  const paper = c.surface, edge = c.line, accent = c.red;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={giftSt}><Image source={source} style={{ width: size, height: size }} contentFit="contain" /></Animated.View>
      {!reduce ? (
        <Animated.View pointerEvents="none" style={[s.env, { width: W, height: H }, env]}>
          <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill}>
            <Rect x={1} y={1} width={W - 2} height={H - 2} rx={10} fill={paper} stroke={edge} strokeWidth={1.5} />
            <Path d={`M2 ${H - 4} L${W / 2} ${H / 2 - 2} L${W - 2} ${H - 4}`} stroke={edge} strokeWidth={1.5} fill="none" />
          </Svg>
          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: W, height: H / 2 }, flapSt]}>
            <Svg width={W} height={H / 2} viewBox={`0 0 ${W} ${H / 2}`}>
              <Path d={`M2 2 L${W / 2} ${H / 2 - 2} L${W - 2} 2 Z`} fill={paper} stroke={edge} strokeWidth={1.5} strokeLinejoin="round" />
            </Svg>
          </Animated.View>
          <Animated.View style={[s.seal, { backgroundColor: accent, top: H / 2 - 12, left: W / 2 - 10 }, sealSt]} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  env: { position: 'absolute', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  seal: { position: 'absolute', width: 20, height: 20, borderRadius: 10 },
});
