// «Картада» батырмасы — экранның оң-төменгі бұрышы (санат беті; Навигация 4-раунд, 2026-12-11: басты бетте де, таб-бардың үстінде).
// Басқанда карта беті ашылады. Пайда болғанда төменнен жайлап шығады.
import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '../primitives/Icon';
import { Pressable } from '../primitives/Pressable';
import { sc } from './scale';
import { Text } from '../primitives/Text';
import { alpha, fixed } from '@/theme/tokens';

// Duet 04: 117×40, бұрыш 20, ink фон, белгіше 18 + «Картада» 14 Semi Bold (bg түсі), шегініс 16, аралық 8; × k
// Тізім төмен айналса — батырма төмен түсіп жасырылады (карточканы жаппасын); айналдыру тоқтаса не жоғары айналса — қайта шығады (Патша, 20.12)
export function useFabScroll() {
  const hide = useSharedValue(0);
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduce = useReducedMotion();
  const set = useCallback((v: 0 | 1) => { if (hide.get() !== v) hide.set(withTiming(v, { duration: reduce ? 0 : 200, easing: Easing.out(Easing.cubic) })); }, [hide, reduce]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const d = y - last.current;
    if (d > 6 && y > 40) set(1); else if (d < -6) set(0);
    if (Math.abs(d) > 6) last.current = y;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => set(0), 500); // тоқтағанда — қайта шығады
  }, [set]);
  return { hide, onScroll };
}

export function MapFab({ bottom, testID = 'map-fab', k = 1, hide }: { bottom: number; testID?: string; k?: number; hide?: SharedValue<number> }) {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  const st = useAnimatedStyle(() => { const h = hide ? hide.get() : 0; return { opacity: 1 - h, transform: [{ translateY: h * (bottom + 48) }] }; });
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(220).delay(150)} style={[s.wrap, { bottom }]} pointerEvents="box-none">
      <Animated.View style={st} pointerEvents="box-none">
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={t('Картада')} onPress={() => router.push('/map')} scaleTo={0.95}
        style={[s.fab, { height: sc(40, k), borderRadius: sc(20, k), paddingHorizontal: sc(16, k), gap: sc(8, k), backgroundColor: c.ink }]}>
        <Icon name="mapLine" size={sc(18, k)} color="dBg" />
        <Text exact size={14} weight="semibold" tracking={0} color="dBg">{t('Картада')}</Text>
      </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', right: 16 },
  fab: { flexDirection: 'row', alignItems: 'center', boxShadow: `0 3px 24px ${alpha(fixed.black, 0.16)}` },
});
