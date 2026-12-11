// «Картада» батырмасы — экранның оң-төменгі бұрышы (санат беті; Навигация 4-раунд, 2026-12-11: басты бетте де, таб-бардың үстінде).
// Басқанда карта беті ашылады. Пайда болғанда төменнен жайлап шығады.
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

export function MapFab({ bottom, testID = 'map-fab' }: { bottom: number; testID?: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(220).delay(150)} style={[s.wrap, { bottom }]} pointerEvents="box-none">
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={t('Картада')} onPress={() => router.push('/map')} scaleTo={0.95} style={[s.fab, { backgroundColor: c.ink }]}>
        <Icon name="mapLine" size={18} color="bg" />
        <Text size={14} weight="semibold" style={{ color: c.bg }}>{t('Картада')}</Text>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', right: 16 },
  fab: { height: 40, borderRadius: 20, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, boxShadow: '0 3px 24px rgba(0,0,0,0.16)' },
});
