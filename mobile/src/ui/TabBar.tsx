// Таб-бар (Figma «TabBar», 01 «Ассеттер» 4:22; 2026-12-01 Патша: биіктігі 72 → 62): капсула 306×62 (бұрыш 31, ішкі шегініс 5/4, жиек line,
// көлеңке 0/8/24 @6%) + сканер 58×58 (ink, көлеңке 0/8/20 @18%). Таб 74×50 (бұрыш 25): белгіше 24 (таңдалмағаны 55% мөлдір), жазу 12 Medium ink2; таңдалғаны — fill фон, жазу Semi Bold ink.
// Шыны: iOS 26 — Liquid Glass, басқада blur (ui/Glass). Таңдау фоны серіппемен көшеді (Reanimated), діріл — selection.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, View, useWindowDimensions, type View as RNView } from 'react-native';
import type { ComponentRef, RefObject } from 'react';
import { useEffect, useRef } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Glass, GlassGroup, hasLiquidGlass } from './Glass';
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
  // Индикатор (Патша, 2026-12-01: «басумен бірге барсын», «саусақпен сырғытқанда әдемі сырғысын» — iOS 26 таб-барындағыдай):
  // • басқан сәтте (pressIn) — навигацияны күтпей бірден жылжиды; • капсула бойымен сырғытса — саусаққа ілесіп, сәл үлкейеді (линза),
  //   жібергенде ең жақын табқа серіппемен отырады және сол таб ашылады.
  const SNAP = { damping: 22, stiffness: 380, mass: 0.7 };
  const xOf = (i: number) => CAP_PAD + Math.max(0, i) * TAB_W;
  const px = useSharedValue(xOf(active));
  const drag = useSharedValue(0);
  const startX = useSharedValue(0);
  const moveTo = (i: number) => { px.set(reduce ? withTiming(xOf(i), { duration: 120 }) : withSpring(xOf(i), SNAP)); };
  useEffect(() => { if (drag.get() === 0) moveTo(active); }, [active, TAB_W]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTo = (i: number) => {
    const r = routes[i];
    if (!r || i === active) return;
    const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
    if (!e.defaultPrevented) navigateToTab(r.key);
  };
  // Сырғыту (Патша, 2026-12-01: «сырғытқанда қосымшадан шығарып жібереді»): гест UI-ағында (worklet) орындалады,
  // сондықтан ішінде JS функциясы (xOf) шақырылмайды — тек сандар. JS-ке тек навигация scheduleOnRN арқылы.
  const minX = CAP_PAD, maxX = CAP_PAD + Math.max(0, routes.length - 1) * TAB_W, tabW = TAB_W;
  const pan = Gesture.Pan().activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onBegin(() => { startX.set(px.get()); })
    .onStart(() => { drag.set(withTiming(1, { duration: 120 })); })
    .onUpdate((e) => { px.set(Math.min(maxX, Math.max(minX, startX.get() + e.translationX))); })
    .onEnd(() => {
      const i = Math.round((px.get() - minX) / tabW);
      px.set(withSpring(minX + i * tabW, SNAP));
      drag.set(withTiming(0, { duration: 160 }));
      scheduleOnRN(goTo, i);
    })
    .onFinalize(() => { if (drag.get() > 0) drag.set(withTiming(0, { duration: 160 })); });
  const pill = useAnimatedStyle(() => ({
    opacity: active < 0 ? 0 : 1,
    transform: [{ translateX: px.get() }, { scaleX: 1 + drag.get() * 0.08 }, { scaleY: 1 + drag.get() * 0.12 }],
  }));

  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(ins.bottom, 12) }]}>
      {/* iOS 26: капсула мен сканер бір GlassContainer-де — жақындағанда бір «сұйық» шыныға қосылады (35-құжат 1.4) */}
      <GlassGroup style={s.row} spacing={GAP + 4}>
        <View style={[s.shadowCap, { shadowColor: c.shadow }]}>
          <GestureDetector gesture={pan}>
          <Glass radius={31} interactive blurTarget={blurTarget} style={[s.capsule, { width: capW, borderColor: hasLiquidGlass ? 'transparent' : c.line }]}>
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
                  onPressIn={() => moveTo(i)}
                  onPress={() => {
                    const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
                    if (!on && !e.defaultPrevented) navigateToTab(r.key);
                    else if (on) moveTo(i);
                  }}
                  style={[s.tab, { width: TAB_W }]}
                >
                  {/* Figma: таңдалмаған белгіше мөлдірлігі 55% */}
                  <TabIcon on={on} icon={meta.icon} iconOn={meta.iconOn} />
                  <TabLabel px={px} x={xOf(i)} w={TAB_W} off={active < 0} label={t(meta.label)} />
                </Pressable>
              );
            })}
          </Glass>
          </GestureDetector>
        </View>
        {/* Сканер — басты әрекет: iOS 26-да түсті (ink) шыны, басқанда жүйе өзі жарқыратады; басқа жерде бұрынғыдай тұтас қара */}
        <Pressable accessibilityLabel={t('Сканер')} feedback="medium" onPress={onScan} scaleTo={hasLiquidGlass ? 1 : undefined}
          style={[s.fab, hasLiquidGlass ? null : { backgroundColor: c.ink, shadowColor: c.shadow }]}>
          {hasLiquidGlass ? <Glass radius={FAB / 2} interactive tint={c.ink} style={StyleSheet.absoluteFill} /> : null}
          <Icon name="qr" size={28} color="bg" />
        </Pressable>
      </GlassGroup>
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
  labelTop: { position: 'absolute', left: -6, right: -6, top: 0, alignItems: 'center' },
  fab: { width: FAB, height: FAB, borderRadius: FAB / 2, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
});

// Таб белгішесі (анимация №7, Патша 2026-12-01): таңдалғанда сызықтық белгіше ішінен толып (толы нұсқа масштабпен өседі),
// сәл серпіліп (0.82 → 1.12 → 1, аздап бұрылып) орнына түседі; таңдау алынса — мөлдірлігі 55%-ға ақырын түседі. UI-ағында.
function TabIcon({ on, icon, iconOn }: { on: boolean; icon: IconName; iconOn: IconName }) {
  const reduce = useReducedMotion();
  const fill = useSharedValue(on ? 1 : 0);
  const pop = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduce) { fill.set(on ? 1 : 0); return; }
    fill.set(withTiming(on ? 1 : 0, { duration: on ? 240 : 180, easing: Easing.out(Easing.cubic) }));
    if (on) pop.set(withSequence(withTiming(0.9, { duration: 80 }), withSpring(1, { damping: 18, stiffness: 380, mass: 0.6 }) /* Патша 2026-12-06: «ойыншық» — секіріс 8 → 18 (тек жұмсақ қайту) */));
  }, [on, reduce, fill, pop]);
  const wrap = useAnimatedStyle(() => ({ opacity: 0.55 + fill.get() * 0.45, transform: [{ scale: pop.get() }, { rotate: `${(1 - pop.get()) * -40}deg` }] }));
  const full = useAnimatedStyle(() => ({ opacity: fill.get(), transform: [{ scale: 0.5 + fill.get() * 0.5 }] }));
  const line = useAnimatedStyle(() => ({ opacity: 1 - fill.get() }));
  return (
    <Animated.View style={[{ width: 24, height: 24 }, wrap]}>
      <Animated.View style={[StyleSheet.absoluteFill, line]}><Icon name={icon} size={24} color="ink" on="fill" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, full]}><Icon name={iconOn} size={24} color="ink" on="fill" /></Animated.View>
    </Animated.View>
  );
}

// Таб жазуы (35-құжат 2.4, «masked tab label»): жазу түсі жылжып бара жатқан таңдау фонына ілеседі — фон жазудың үстіне
// келген сайын ink2 → ink (Semi Bold) біртіндеп ауысады, сырғытқанда да. Екі қабат: астында ink2, үстінде ink (мөлдірлігі фонның
// жақындығымен). Тек UI-ағында, JS-ке қайта рендер жоқ.
function TabLabel({ px, x, w, off, label }: { px: SharedValue<number>; x: number; w: number; off: boolean; label: string }) {
  const top = useAnimatedStyle(() => ({ opacity: off ? 0 : Math.max(0, 1 - Math.abs(px.get() - x) / w) }), [x, w, off]);
  const base = useAnimatedStyle(() => ({ opacity: off ? 1 : Math.min(1, Math.abs(px.get() - x) / w) }), [x, w, off]);
  return (
    <View>
      <Animated.View style={base}><Text size={12} weight="medium" color="ink2" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text></Animated.View>
      <Animated.View pointerEvents="none" style={[s.labelTop, top]}><Text size={12} weight="semibold" color="ink" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text></Animated.View>
    </View>
  );
}
