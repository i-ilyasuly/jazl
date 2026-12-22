// Сыйлық қорабы (анимация №14, Патша 2026-12-01, алушы жағы): жабық қорап ақырын тербеліп тұрады; сыйлық жүктелгенде (open)
// қорап екі рет дірілдейді → қақпағы серпіліп жоғары ұшып, қисайып кетеді → ішінен жарық сәулелері шығып айналады.
// Төмендегі ұсыныс карточкасы осы сәтте жоғары шығады (шақырушыда entering). Өз SVG-іміз — сурет файлы қосылмайды. UI-ағында.
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { alpha, art, fixed } from '@/theme/tokens';

const BODY = art.yellow, BODY_D = art.yellowDeep, RIB = art.red, RIB_D = art.redDeep;
const W = 170;

export function GiftBox({ open }: { open: boolean }) {
  const reduce = useReducedMotion();
  const idle = useSharedValue(0), shake = useSharedValue(0), lid = useSharedValue(0), rays = useSharedValue(0), spin = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    idle.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true));
    spin.set(withRepeat(withTiming(360, { duration: 14000, easing: Easing.linear }), -1, false));
    return () => { cancelAnimation(idle); cancelAnimation(spin); };
  }, [reduce, idle, spin]);
  useEffect(() => {
    if (!open) return;
    if (reduce) { lid.set(1); rays.set(1); return; }
    shake.set(withSequence(...[-6, 6, -5, 5, -3, 0].map((d) => withTiming(d, { duration: 60 }))));
    lid.set(withDelay(380, withSpring(1, { damping: 9, stiffness: 120 })));
    rays.set(withDelay(420, withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) })));
  }, [open, reduce, shake, lid, rays]);
  const box = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - lid.get()) * idle.get() * -5 }, { rotate: `${shake.get()}deg` }] }));
  const lidSt = useAnimatedStyle(() => ({ opacity: 1 - Math.max(0, lid.get() - 0.7) / 0.3, transform: [{ translateY: -lid.get() * 110 }, { translateX: lid.get() * 30 }, { rotate: `${lid.get() * 24}deg` }] }));
  const raySt = useAnimatedStyle(() => ({ opacity: rays.get() * 0.9, transform: [{ scale: 0.4 + rays.get() * 0.6 }, { rotate: `${spin.get()}deg` }] }));
  return (
    <View style={{ width: 260, height: 260, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, raySt]}>
        <Svg width={260} height={260} viewBox="-130 -130 260 260">
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2, b = a + 0.12;
            return <Path key={i} d={`M0 0 L${Math.cos(a) * 130} ${Math.sin(a) * 130} L${Math.cos(b) * 130} ${Math.sin(b) * 130} Z`} fill={alpha(fixed.white, 0.28)} />;
          })}
        </Svg>
      </Animated.View>
      <Animated.View style={[{ width: W, height: 150, marginTop: 40 }, box]}>
        {/* Қорап денесі */}
        <Svg width={W} height={110} viewBox={`0 0 ${W} 110`} style={{ position: 'absolute', bottom: 0, left: 0 }}>
          <Rect x={8} y={0} width={W - 16} height={110} rx={12} fill={BODY} />
          <Rect x={8} y={0} width={W - 16} height={14} fill={BODY_D} />
          <Rect x={W / 2 - 13} y={0} width={26} height={110} fill={RIB} />
        </Svg>
        {/* Қақпақ + бантик */}
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: W, height: 62 }, lidSt]}>
          <Svg width={W} height={62} viewBox={`0 0 ${W} 62`}>
            <Path d={`M${W / 2} 22 C${W / 2 - 30} -6 ${W / 2 - 58} 10 ${W / 2 - 34} 24 Z`} fill={RIB_D} />
            <Path d={`M${W / 2} 22 C${W / 2 + 30} -6 ${W / 2 + 58} 10 ${W / 2 + 34} 24 Z`} fill={RIB_D} />
            <Rect x={0} y={22} width={W} height={40} rx={10} fill={BODY} />
            <Rect x={W / 2 - 15} y={22} width={30} height={40} fill={RIB} />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
