// «Картада» батырмасы — экранның оң-төменгі бұрышы (санат беті; Навигация 4-раунд, 2026-12-11: басты бетте де, таб-бардың үстінде).
// Басқанда карта беті ашылады. Пайда болғанда төменнен жайлап шығады.
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { sc } from './scale';
import { Text } from './Text';

// Duet 04: 117×40, бұрыш 20, ink фон, белгіше 18 + «Картада» 14 Semi Bold (bg түсі), шегініс 16, аралық 8; × k
export function MapFab({ bottom, testID = 'map-fab', k = 1 }: { bottom: number; testID?: string; k?: number }) {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(220).delay(150)} style={[s.wrap, { bottom }]} pointerEvents="box-none">
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={t('Картада')} onPress={() => router.push('/map')} scaleTo={0.95}
        style={[s.fab, { height: sc(40, k), borderRadius: sc(20, k), paddingHorizontal: sc(16, k), gap: sc(8, k), backgroundColor: c.ink }]}>
        <Icon name="mapLine" size={sc(18, k)} color="dBg" />
        <Text exact size={14} weight="semibold" tracking={0} color="dBg">{t('Картада')}</Text>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', right: 16 },
  fab: { flexDirection: 'row', alignItems: 'center', boxShadow: '0 3px 24px rgba(0,0,0,0.16)' },
});
