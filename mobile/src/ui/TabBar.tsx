// Таб-бар (Figma «TabBar», 01 «Ассеттер» 4:22; 2026-12-01 Патша: биіктігі 72 → 62): капсула 306×62 (бұрыш 31, ішкі шегініс 5/4, жиек line,
// көлеңке 0/8/24 @6%) + сканер 58×58 (ink, көлеңке 0/8/20 @18%). Таб 74×50 (бұрыш 25): белгіше 24 (таңдалмағаны 55% мөлдір), жазу 12 Medium ink2; таңдалғаны — fill фон, жазу Semi Bold ink.
// Шыны: iOS 26 — Liquid Glass, басқада blur (ui/Glass). Таңдау фоны серіппемен көшеді (Reanimated), діріл — selection.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, View, useWindowDimensions, type View as RNView } from 'react-native';
import type { ComponentRef, RefObject } from 'react';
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
// Figma 393 енінде: капсула 306 (таб 74) + 8 + сканер 66, шетінен ~6,5. Тар экранда (мыс. 360) капсула қысқарады — экраннан шықпайды.
const CAP_PAD = 4, FAB = 58, GAP = 8, EDGE = 6;
export const TAB_BAR_HEIGHT = 62;

export function TabBar({ state, emitter, navigateToTab, onScan, blurTarget }: BottomTabBarProps & { onScan: () => void; blurTarget?: RefObject<ComponentRef<typeof RNView> | null> }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const capW = Math.min(314, width - 2 * EDGE - GAP - FAB);
  const TAB_W = (capW - 2 * CAP_PAD - 2) / 4; // 2 — жиек (1 + 1)
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const routes = state.routes.filter((r) => TABS[r.name]);
  const active = routes.findIndex((r) => r.key === state.routes[state.index]?.key);
  const pill = useAnimatedStyle(() => {
    const x = CAP_PAD + Math.max(0, active) * TAB_W;
    return { opacity: active < 0 ? 0 : 1, transform: [{ translateX: reduce ? withTiming(x, { duration: 150 }) : withSpring(x, { damping: 26, stiffness: 300 }) }] };
  }, [active, reduce, TAB_W]);

  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(ins.bottom, 12) }]}>
      <View style={s.row}>
        <View style={[s.shadowCap, { shadowColor: c.shadow }]}>
          <Glass radius={31} blurTarget={blurTarget} style={[s.capsule, { width: capW, borderColor: c.line }]}>
            <Animated.View style={[s.pill, { width: TAB_W, backgroundColor: c.fill }, pill]} />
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
                  style={[s.tab, { width: TAB_W }]}
                >
                  {/* Figma: таңдалмаған белгіше мөлдірлігі 55% */}
                  <View style={{ opacity: on ? 1 : 0.55 }}><Icon name={on ? meta.iconOn : meta.icon} size={24} color="ink" on="fill" /></View>
                  <Text size={12} weight={on ? 'semibold' : 'medium'} color={on ? 'ink' : 'ink2'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(meta.label)}</Text>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP },
  shadowCap: { borderRadius: 31, shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  capsule: { height: TAB_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: CAP_PAD, borderWidth: 1 },
  pill: { position: 'absolute', left: 0, top: 5, height: 50, borderRadius: 25 },
  tab: { height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 5 },
  fab: { width: FAB, height: FAB, borderRadius: FAB / 2, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
});
