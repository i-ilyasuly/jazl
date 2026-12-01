// Жылтыр өтуі (анимация №8, Патша 2026-12-01): элемент экранға шыққанда (mount) үстінен бір рет ақ жолақ қиғаш жүгіріп өтеді.
// Карточкалар тізімде виртуалданғандықтан mount ≈ экранға кіру. Бір рет қана — көзді шаршатпайды. UI-ағында, Reduce Motion — жоқ.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

export function Shine({ children, style, delay = 350, color = 'rgba(255,255,255,0.75)' }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number; color?: string }) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const k = useSharedValue(0);
  useEffect(() => { if (!reduce && w > 0) k.set(withDelay(delay, withTiming(1, { duration: 650, easing: Easing.inOut(Easing.quad) }))); }, [w, reduce, delay, k]);
  const a = useAnimatedStyle(() => ({ opacity: k.get() > 0 && k.get() < 1 ? 1 : 0, transform: [{ translateX: -30 + k.get() * (w + 60) }, { skewX: '-20deg' }] }));
  return (
    <View style={[style, { overflow: 'hidden' }]} onLayout={(e) => { if (!w) setW(e.nativeEvent.layout.width); }}>
      {children}
      {!reduce && w > 0 ? (
        <Animated.View pointerEvents="none" style={[s.band, a]}>
          <LinearGradient colors={['transparent', color, 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({ band: { position: 'absolute', top: -4, bottom: -4, left: 0, width: 24 } });
