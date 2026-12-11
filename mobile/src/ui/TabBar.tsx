// Таб-бар — «Навигация 2-раунд» (Figma 02, Патша 2026-12-10; видео логикасы):
// • Қалқымалы ақ капсула (қараңғыда — surface), биіктігі 64, бұрыш 32, жиек line, жұмсақ көлеңке. Шыны да, бұлдыр да жоқ.
// • Тек белгіше (26), астында жазу жоқ. Таңдалғаны: өте ашық сұр капсула (tabPill, 62×48) + толық қара белгіше; қалғаны — tabOff сызық.
// • Басып ұстағанда (0,35 с) не саусақпен сырғытқанда батырма атауы ҮСТІНЕН қара көпіршікпен шығады (қараңғыда — ақ).
// • Сырғыту: капсула саусаққа ілеседі, сәл үлкейеді (×1,1); әр белгішеден өткенде жеңіл діріл; жібергенде ең жақын табқа отырады.
// • Белгіше анимациясы: Басты — шатыры басылып көтеріледі, Карта — жиналып ашылады, Пакеттерім — артқы карточка алға шығады,
//   Профиль — басын иеді. • Сканер — оң жақта бөлек дөңгелек (64, ink), ол да басып тұрғанда атауын көрсетеді.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

type Kind = 'home' | 'map' | 'cards' | 'profile';
const TABS: Record<string, { label: string; kind: Kind; icon: IconName; iconOn: IconName }> = {
  index: { label: 'Басты', kind: 'home', icon: 'tabHome', iconOn: 'tabHomeOn' },
  map: { label: 'Карта', kind: 'map', icon: 'tabMap', iconOn: 'tabMapOn' },
  packs: { label: 'Пакеттерім', kind: 'cards', icon: 'tabCards', iconOn: 'tabCardsOn' },
  profile: { label: 'Профиль', kind: 'profile', icon: 'tabProfile', iconOn: 'tabProfileOn' },
};
// Figma 393 енінде: шетінен 12, капсула 297, аралық 8, сканер 64. Кең экранда капсула 340-тан аспайды.
const EDGE = 12, GAP = 8, FAB = 64, PAD = 6, PILL_W = 62, PILL_H = 48;
export const TAB_BAR_HEIGHT = 64;
const SNAP = { damping: 22, stiffness: 380, mass: 0.7 };

export function TabBar({ state, emitter, navigateToTab, onScan }: BottomTabBarProps & { onScan: () => void }) {
  const { c, scheme } = useTheme();
  const { t } = useT();
  const { width } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const capW = Math.min(340, width - 2 * EDGE - GAP - FAB);
  const slot = (capW - 2 * PAD - 2) / 4; // 2 — жиек
  const routes = state.routes.filter((r) => TABS[r.name]);
  const active = routes.findIndex((r) => r.key === state.routes[state.index]?.key);
  const xOf = (i: number) => PAD + Math.max(0, i) * slot + slot / 2; // капсула ортасы
  const px = useSharedValue(xOf(active));
  const lift = useSharedValue(0);
  const startX = useSharedValue(0);
  const hover = useSharedValue(active);
  // Көпіршік: қай батырманың атауы көрсетіліп тұр (-1 — жоқ, 4 — сканер)
  const [tip, setTip] = useState(-1);
  const held = useRef(-1); // басып ұсталған таб: жібергенде сол бетке өтеміз (ұзақ басудан кейін onPress шақырылмайды)
  const moveTo = (i: number) => { px.set(reduce ? withTiming(xOf(i), { duration: 120 }) : withSpring(xOf(i), SNAP)); };
  useEffect(() => { if (lift.get() === 0) moveTo(active); }, [active, slot]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTo = (i: number) => {
    const r = routes[i];
    setTip(-1);
    if (!r) return;
    const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
    if (i !== active && !e.defaultPrevented) navigateToTab(r.key);
  };
  const onHover = (i: number) => { setTip(i); haptic.selection(); };
  // Сырғыту UI-ағында (worklet): ішінде тек сандар, JS-ке — scheduleOnRN арқылы.
  const minX = xOf(0), maxX = xOf(Math.max(0, routes.length - 1)), w = slot;
  const pan = Gesture.Pan().activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onBegin(() => { startX.set(px.get()); })
    .onStart(() => {
      lift.set(withTiming(1, { duration: 120 }));
      const i = Math.round((px.get() - minX) / w); hover.set(i); scheduleOnRN(setTip, i);
    })
    .onUpdate((e) => {
      const x = Math.min(maxX, Math.max(minX, startX.get() + e.translationX));
      px.set(x);
      const i = Math.round((x - minX) / w);
      if (i !== hover.get()) { hover.set(i); scheduleOnRN(onHover, i); }
    })
    .onEnd(() => {
      const i = Math.round((px.get() - minX) / w);
      px.set(withSpring(minX + i * w, SNAP));
      lift.set(withTiming(0, { duration: 160 }));
      scheduleOnRN(goTo, i);
    })
    .onFinalize(() => { if (lift.get() > 0) { lift.set(withTiming(0, { duration: 160 })); scheduleOnRN(setTip, -1); } });
  const pill = useAnimatedStyle(() => ({
    opacity: active < 0 ? 0 : 1,
    transform: [{ translateX: px.get() - PILL_W / 2 }, { scale: 1 + lift.get() * 0.1 }],
  }));
  const tipX = useAnimatedStyle(() => ({ transform: [{ translateX: px.get() }] }));
  const dark = scheme === 'dark';

  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(ins.bottom, 12) }]}>
      <View style={s.row}>
        <View style={[s.shadow, { shadowOpacity: dark ? 0.5 : 0.1, shadowColor: c.shadow }]}>
          <GestureDetector gesture={pan}>
            <View style={[s.capsule, { width: capW, backgroundColor: c.surface, borderColor: c.line }]}>
              <Animated.View style={[s.pill, { backgroundColor: c.tabPill }, pill]} />
              {routes.map((r, i) => {
                const meta = TABS[r.name];
                const on = i === active;
                return (
                  <Pressable
                    key={r.key}
                    testID={`tab-${r.name}`}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={t(meta.label)}
                    scaleTo={0.92}
                    delayLongPress={350}
                    onPressIn={() => moveTo(i)}
                    onLongPress={() => { held.current = i; setTip(i); }}
                    onPressOut={() => { if (held.current === i) { held.current = -1; goTo(i); } }}
                    onPress={() => goTo(i)}
                    style={[s.tab, { width: slot }]}
                  >
                    <TabIcon on={on} kind={meta.kind} icon={meta.icon} iconOn={meta.iconOn} />
                  </Pressable>
                );
              })}
              {tip >= 0 && tip < 4 && routes[tip] ? (
                <Animated.View pointerEvents="none" style={[s.tipAnchor, tipX]}>
                  <Bubble label={t(TABS[routes[tip].name].label)} />
                </Animated.View>
              ) : null}
            </View>
          </GestureDetector>
        </View>
        {/* Сканер — басты әрекет, бөлек дөңгелек */}
        <View>
          <Pressable testID="tab-scan" accessibilityLabel={t('Сканер')} onPress={onScan} delayLongPress={350}
            onLongPress={() => setTip(4)} onPressOut={() => setTip((v) => (v === 4 ? -1 : v))}
            style={[s.fab, { backgroundColor: c.ink, shadowColor: c.shadow, shadowOpacity: dark ? 0.55 : 0.16 }]}>
            <Icon name="qr" size={28} color="bg" />
          </Pressable>
          {tip === 4 ? <View pointerEvents="none" style={[s.tipAnchor, { left: FAB / 2 }]}><Bubble label={t('Сканер')} /></View> : null}
        </View>
      </View>
    </View>
  );
}

// Атау көпіршігі: капсуладан 12 px жоғары, ортасы саусақтың астында.
function Bubble({ label }: { label: string }) {
  const { c } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(150)} style={[s.bubble, { backgroundColor: c.ink }]}>
      <Text size={15} weight="semibold" color="bg" numberOfLines={1}>{label}</Text>
    </Animated.View>
  );
}

// Таб белгішесі: сызық ↔ толық (мөлдірлікпен ауысады) + әр табтың өз қимылы (Figma 4-бөлім). Тек таңдалған сәтте ойнайды.
function TabIcon({ on, kind, icon, iconOn }: { on: boolean; kind: Kind; icon: IconName; iconOn: IconName }) {
  const reduce = useReducedMotion();
  const fill = useSharedValue(on ? 1 : 0);
  const a = useSharedValue(0); // қимыл: 0 — тыныш
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    fill.set(reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: on ? 200 : 160, easing: Easing.out(Easing.cubic) }));
    if (on && !reduce) {
      const e = Easing.inOut(Easing.quad);
      if (kind === 'home') a.set(withSequence(withTiming(-0.12, { duration: 90, easing: e }), withTiming(0.08, { duration: 120, easing: e }), withTiming(0, { duration: 110, easing: e })));
      else if (kind === 'map') a.set(withSequence(withTiming(-0.3, { duration: 110, easing: e }), withTiming(0.1, { duration: 120, easing: e }), withTiming(0, { duration: 110, easing: e })));
      else if (kind === 'cards') a.set(withSequence(withTiming(1, { duration: 150, easing: e }), withTiming(0, { duration: 170, easing: e })));
      else a.set(withSequence(withTiming(-10, { duration: 110, easing: e }), withTiming(6, { duration: 130, easing: e }), withTiming(0, { duration: 120, easing: e })));
    }
  }, [on, reduce, kind, fill, a]);
  const move = useAnimatedStyle(() => {
    const v = a.get();
    if (kind === 'home') return { transform: [{ translateY: -v * 12 }, { scaleY: 1 + v }] };
    if (kind === 'map') return { transform: [{ scaleX: 1 + v }] };
    if (kind === 'cards') return { transform: [{ translateX: v * 3 }, { translateY: -v * 3 }] };
    return { transform: [{ rotate: `${v}deg` }] };
  });
  const full = useAnimatedStyle(() => ({ opacity: fill.get() }));
  const line = useAnimatedStyle(() => ({ opacity: 1 - fill.get() }));
  return (
    <Animated.View style={[{ width: 26, height: 26 }, move]}>
      <Animated.View style={[StyleSheet.absoluteFill, line]}><Icon name={icon} size={26} color="tabOff" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, full]}><Icon name={iconOn} size={26} color="ink" on="tabPill" /></Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP },
  shadow: { borderRadius: 32, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  capsule: { height: TAB_BAR_HEIGHT, borderRadius: 32, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD },
  pill: { position: 'absolute', left: 0, top: (TAB_BAR_HEIGHT - 2 - PILL_H) / 2, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2 },
  tab: { height: PILL_H, alignItems: 'center', justifyContent: 'center' },
  tipAnchor: { position: 'absolute', left: 0, bottom: TAB_BAR_HEIGHT + 12, width: 0, alignItems: 'center', overflow: 'visible' },
  bubble: { position: 'absolute', bottom: 0, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 18, minWidth: 64, alignItems: 'center', alignSelf: 'center' },
  fab: { width: FAB, height: FAB, borderRadius: FAB / 2, alignItems: 'center', justifyContent: 'center', shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 7 },
});
