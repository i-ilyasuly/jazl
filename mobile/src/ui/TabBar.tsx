// Таб-бар (Figma «TabBar», 06-бет): капсула 306×72 (бұрыш 40, ішкі шегініс 6/4, жиек line, көлеңке 0/8/24 @6%) + сканер 66×66 (ink, көлеңке 0/8/20 @18%).
// Таб 74×58 (бұрыш 30): белгіше 24 (таңдалмағаны 55% мөлдір), жазу 12 Medium ink2; таңдалғаны — fill фон, жазу Semi Bold ink.
// Шыны: iOS 26 — Liquid Glass, басқада blur (ui/Glass). Таңдау фоны серіппемен көшеді (Reanimated), діріл — selection.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Glass } from './Glass';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

const TABS: Record<string, { label: string; icon: IconName; iconOn: IconName }> = {
  index: { label: 'Басты', icon: 'homeLine', iconOn: 'home' },
  map: { label: 'Карта', icon: 'map', iconOn: 'map' },
  packs: { label: 'Пакеттерім', icon: 'pack', iconOn: 'pack' },
  profile: { label: 'Профиль', icon: 'profile', iconOn: 'profile' },
};
const TAB_W = 74, CAP_PAD = 4;
export const TAB_BAR_HEIGHT = 72;

export function TabBar({ state, emitter, navigateToTab, onScan }: BottomTabBarProps & { onScan: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const routes = state.routes.filter((r) => TABS[r.name]);
  const active = routes.findIndex((r) => r.key === state.routes[state.index]?.key);
  const pill = useAnimatedStyle(() => {
    const x = CAP_PAD + Math.max(0, active) * TAB_W;
    return { opacity: active < 0 ? 0 : 1, transform: [{ translateX: reduce ? withTiming(x, { duration: 150 }) : withSpring(x, { damping: 26, stiffness: 300 }) }] };
  }, [active, reduce]);

  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(ins.bottom, 12) }]}>
      <View style={s.row}>
        <View style={[s.shadowCap, { shadowColor: c.shadow }]}>
          <Glass radius={40} style={[s.capsule, { borderColor: c.line }]}>
            <Animated.View style={[s.pill, { backgroundColor: c.fill }, pill]} />
            {routes.map((r, i) => {
              const on = i === active;
              const meta = TABS[r.name];
              return (
                <Pressable
                  key={r.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={t(meta.label)}
                  feedback="selection"
                  scaleTo={0.94}
                  onPress={() => {
                    const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
                    if (!on && !e.defaultPrevented) navigateToTab(r.key);
                  }}
                  style={s.tab}
                >
                  {/* Figma: таңдалмаған белгіше мөлдірлігі 55% */}
                  <View style={{ opacity: on ? 1 : 0.55 }}><Icon name={on ? meta.iconOn : meta.icon} size={24} color="ink" on="fill" /></View>
                  <Text size={12} weight={on ? 'semibold' : 'medium'} color={on ? 'ink' : 'ink2'} numberOfLines={1}>{t(meta.label)}</Text>
                </Pressable>
              );
            })}
          </Glass>
        </View>
        <Pressable accessibilityLabel={t('Сканер')} feedback="medium" onPress={onScan} style={[s.fab, { backgroundColor: c.ink, shadowColor: c.shadow }]}>
          <Icon name="qr" size={28} color="bg" />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shadowCap: { borderRadius: 40, shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  capsule: { width: 306, height: TAB_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: CAP_PAD, borderWidth: 1 },
  pill: { position: 'absolute', left: 0, top: 7, width: TAB_W, height: 58, borderRadius: 30 },
  tab: { width: TAB_W, height: 58, borderRadius: 30, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 8 },
  fab: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
});
