// Таб-бар — «Навигация 3-раунд» (Figma 02, Патша 2026-12-11; Claude қосымшасының скриншоттарымен өлшенді):
// • Бір қалқымалы капсула (64 биік, бұрыш 32, ені ≤ 360, шетінен 12): Басты · Карта · [Сканер] · Пакеттерім · Профиль.
//   Сканер — ортада, қара капсула 64×48 (бұрыш 24). Индикатор оның үстінде тоқтамайды — секіріп өтеді.
// • Индикатор (tabPill) 64×48, жан-жағынан 8 бос орын. Жылдам жылжығанда «желе» сияқты созылады, тоқтағанда орнына отырады.
// • Түс — индикатордың ЖАҚЫНДЫҒЫНА қарай біртіндеп: алыс — сұр сызық, жақындаған сайын толған сұр → қап-қара.
//   Алдыңғы батырма сол уақытта біртіндеп ағарады. Басып ұстағанда индикатор сәл үлкейіп, көршілері де аздап қоюланады.
// • Діріл жоқ (сырғытқанда да, басқанда да — Патша 2026-12-11).
// • Атау көпіршігі: биіктігі 32, жазу 13 semibold, екі жағынан 14 (Claude-пен бірдей). Атау ауысқанда ені серіппемен
//   жаңа өлшемге жайлап ыңғайланады, жазуы жұмсақ ауысады. Экран шетінен 12-ден жақын шықпайды.
// • Белгіше 22 (Claude-тағыдай). Әр белгіше индикатор келгенде (сырғыту кезінде де) өз қимылын бір рет серіппелі ойнайды.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, FadeIn, FadeOut, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue,
  withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useT } from '@/i18n';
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
const EDGE = 12, PAD = 8, MAX_W = 360, PILL_W = 64, PILL_H = 48, ICON = 22, SCAN = 2;
export const TAB_BAR_HEIGHT = 64;
const SNAP = { damping: 14, stiffness: 300, mass: 0.7 }; // индикатор: сәл серпіліп отырады
const JELLY = { damping: 14, stiffness: 300 };
const BOUNCE = { damping: 9, stiffness: 260, mass: 0.6 }; // белгіше қимылы: тербеліп барып тоқтайды

/** Таб нөмірі → капсуладағы орын (ортаңғы 2-орын — сканер) */
const slotOf = (i: number) => (i >= SCAN ? i + 1 : i);

export function TabBar({ state, emitter, navigateToTab, onScan }: BottomTabBarProps & { onScan: () => void }) {
  const { c, scheme } = useTheme();
  const { t } = useT();
  const { width } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const capW = Math.min(MAX_W, width - 2 * EDGE);
  const capLeft = (width - capW) / 2;
  const slot = (capW - 2 * PAD - 2) / 5; // 2 — жиек
  const routes = state.routes.filter((r) => TABS[r.name]);
  const active = routes.findIndex((r) => r.key === state.routes[state.index]?.key);
  const xOf = (i: number) => PAD + slotOf(Math.max(0, i)) * slot + slot / 2; // индикатор ортасы
  const scanX = PAD + SCAN * slot + slot / 2;
  const px = useSharedValue(xOf(active));
  const lift = useSharedValue(0);
  const stretch = useSharedValue(0);
  const startX = useSharedValue(0);
  const hover = useSharedValue(active);
  const dragging = useSharedValue(false);
  const [tip, setTip] = useState(-1); // атауы көрсетіліп тұрған: -1 — жоқ, 4 — сканер
  const [focus, setFocus] = useState(active); // қимылын ойнайтын белгіше (сырғытқанда — индикатор астындағы)
  const held = useRef(-1); // ұзақ басылған таб: жібергенде сол бетке өтеміз
  const [seen, setSeen] = useState(active); // бет ауысса — қимыл жаңа бетте (рендер кезінде түзетеміз, эффектісіз)
  if (seen !== active) { setSeen(active); setFocus(active); }
  const moveTo = (i: number) => { px.set(reduce ? withTiming(xOf(i), { duration: 120 }) : withSpring(xOf(i), SNAP)); };
  useEffect(() => { if (!dragging.get()) moveTo(active); }, [active, slot]); // eslint-disable-line react-hooks/exhaustive-deps
  const press = (v: number) => { lift.set(withTiming(v, { duration: v ? 120 : 180 })); };
  const goTo = (i: number) => {
    const r = routes[i];
    setTip(-1);
    if (!r) return;
    setFocus(i);
    const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
    if (i !== active && !e.defaultPrevented) navigateToTab(r.key);
  };
  const onHover = (i: number) => { setTip(i); setFocus(i); };

  // «Желе»: индикатор жылдам жылжыса, жылдамдығына қарай созылады (ені +25%-ке дейін, биіктігі −8%)
  useAnimatedReaction(() => px.get(), (cur, prev) => {
    if (reduce || prev == null) return;
    stretch.set(withSpring(Math.min(0.25, Math.abs(cur - prev) / 40), JELLY));
  });

  // Сырғыту UI-ағында (worklet): ішінде тек сандар, JS-ке — scheduleOnRN арқылы.
  const n = routes.length;
  const centers = routes.map((_, i) => xOf(i));
  const minX = centers[0] ?? 0, maxX = centers[n - 1] ?? 0;
  const nearest = (x: number) => {
    'worklet';
    let best = 0, d = Infinity;
    for (let i = 0; i < centers.length; i++) { const v = Math.abs(centers[i] - x); if (v < d) { d = v; best = i; } }
    return best;
  };
  const pan = Gesture.Pan().activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onBegin(() => { startX.set(px.get()); })
    .onStart(() => {
      dragging.set(true);
      lift.set(withTiming(1, { duration: 120 }));
      const i = nearest(px.get()); hover.set(i); scheduleOnRN(onHover, i);
    })
    .onUpdate((e) => {
      const x = Math.min(maxX, Math.max(minX, startX.get() + e.translationX));
      px.set(x);
      const i = nearest(x);
      if (i !== hover.get()) { hover.set(i); scheduleOnRN(onHover, i); }
    })
    .onEnd(() => {
      const i = nearest(px.get());
      px.set(withSpring(centers[i], SNAP));
      scheduleOnRN(goTo, i);
    })
    .onFinalize(() => {
      dragging.set(false);
      lift.set(withTiming(0, { duration: 180 }));
      scheduleOnRN(setTip, -1);
    });
  const pill = useAnimatedStyle(() => {
    const l = lift.get(), j = stretch.get();
    return {
      opacity: active < 0 ? 0 : 1,
      transform: [{ translateX: px.get() - PILL_W / 2 }, { scaleX: 1 + l * 0.1 + j }, { scaleY: 1 + l * 0.08 - j * 0.32 }],
    };
  });
  const dark = scheme === 'dark';

  const tabBtn = (i: number) => {
    const r = routes[i];
    if (!r) return null;
    const meta = TABS[r.name];
    return (
      <Pressable
        key={r.key}
        testID={`tab-${r.name}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: i === active }}
        accessibilityLabel={t(meta.label)}
        scaleTo={0.94}
        delayLongPress={350}
        onPressIn={() => { moveTo(i); press(1); }}
        onLongPress={() => { held.current = i; setTip(i); setFocus(i); }}
        onPressOut={() => { if (!dragging.get()) press(0); if (held.current === i) { held.current = -1; goTo(i); } }}
        onPress={() => goTo(i)}
        style={[s.tab, { width: slot }]}
      >
        <TabIcon x={px} lift={lift} cx={xOf(i)} slot={slot} play={focus === i} kind={meta.kind} icon={meta.icon} iconOn={meta.iconOn} />
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(ins.bottom, 12) }]}>
      <View style={[s.shadow, { shadowOpacity: dark ? 0.5 : 0.1, shadowColor: c.shadow }]}>
        <GestureDetector gesture={pan}>
          <View style={[s.capsule, { width: capW, backgroundColor: c.surface, borderColor: c.line }]}>
            <Animated.View style={[s.pill, { backgroundColor: c.tabPill }, pill]} />
            {tabBtn(0)}
            {tabBtn(1)}
            {/* Сканер — ортада, басты әрекет. Индикатордың үстінде тұрады: индикатор оның астынан «секіріп» өтеді */}
            <Pressable testID="tab-scan" accessibilityLabel={t('Сканер')} onPress={onScan} delayLongPress={350} scaleTo={0.94}
              onLongPress={() => setTip(4)} onPressOut={() => setTip((v) => (v === 4 ? -1 : v))}
              style={[s.tab, { width: slot }]}>
              <View style={[s.scan, { backgroundColor: c.ink }]}><Icon name="qr" size={24} color="bg" /></View>
            </Pressable>
            {tabBtn(2)}
            {tabBtn(3)}
            {tip >= 0 && (tip === 4 || routes[tip]) ? (
              <Bubble label={tip === 4 ? t('Сканер') : t(TABS[routes[tip].name].label)} x={tip === 4 ? undefined : px} fixedX={scanX}
                lo={EDGE - capLeft} hi={width - EDGE - capLeft} />
            ) : null}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

// Атау көпіршігі: капсуладан 12 жоғары, ортасы индикатордың үстінде. Ені жазуына қарай серіппемен өзгереді.
function Bubble({ label, x, fixedX, lo, hi }: { label: string; x?: SharedValue<number>; fixedX: number; lo: number; hi: number }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const w = useSharedValue(0);
  const [textW, setTextW] = useState(0);
  const onMeasure = (e: LayoutChangeEvent) => {
    const tw = Math.ceil(e.nativeEvent.layout.width);
    setTextW(tw);
    const bw = tw + 28;
    w.set(w.get() === 0 || reduce ? bw : withSpring(bw, { damping: 18, stiffness: 320, mass: 0.6 }));
  };
  const st = useAnimatedStyle(() => {
    const bw = w.get();
    const cx = x ? x.get() : fixedX;
    const half = bw / 2;
    const center = Math.min(hi - half, Math.max(lo + half, cx));
    return { width: bw, transform: [{ translateX: center - half }] };
  });
  return (
    <View pointerEvents="none" style={s.tipAnchor}>
      {/* Өлшеу үшін көрінбейтін жазу */}
      <View style={s.measure}><Text size={13} weight="semibold" numberOfLines={1} onLayout={onMeasure}>{label}</Text></View>
      <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(150)} style={[s.bubble, { backgroundColor: c.ink }, st]}>
        <Animated.View key={label} entering={reduce ? undefined : FadeIn.duration(160)} style={{ width: textW + 4 }}>
          <Text size={13} weight="semibold" color="bg" numberOfLines={1} align="center">{label}</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

// Таб белгішесі: үш қабат — сұр сызық, толған сұр, толған қара. Мөлдірлігі индикатордың жақындығынан (k) есептеледі:
// k = 1 − қашықтық / (слот × (1 + 0,45 × басу)). Басып тұрғанда радиус үлкейеді — көршілер аздап қоюланады.
function TabIcon({ x, lift, cx, slot, play, kind, icon, iconOn }: {
  x: SharedValue<number>; lift: SharedValue<number>; cx: number; slot: number; play: boolean; kind: Kind; icon: IconName; iconOn: IconName;
}) {
  const reduce = useReducedMotion();
  const a = useSharedValue(0); // қимыл: 0 — тыныш
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!play || reduce) return;
    const e = Easing.out(Easing.quad);
    if (kind === 'home') a.set(withSequence(withTiming(-0.16, { duration: 90, easing: e }), withSpring(0, BOUNCE)));
    else if (kind === 'map') a.set(withSequence(withTiming(-0.28, { duration: 100, easing: e }), withSpring(0, BOUNCE)));
    else if (kind === 'cards') a.set(withSequence(withTiming(1, { duration: 120, easing: e }), withSpring(0, BOUNCE)));
    else a.set(withSequence(withTiming(-14, { duration: 100, easing: e }), withSpring(0, { ...BOUNCE, damping: 6 })));
  }, [play, reduce, kind, a]);
  // Shared value-ларды стиль worklet-інің өзінде оқимыз — сонда ғана индикатор жылжығанда стиль қайта есептеледі
  const near = (xv: number, wk: number) => { 'worklet'; return Math.max(0, Math.min(1, 1 - Math.abs(xv - cx) / (slot * (1 + 0.45 * wk)))); };
  const move = useAnimatedStyle(() => {
    const v = a.get();
    if (kind === 'home') return { transform: [{ translateY: -v * 10 }, { scaleY: 1 + v }, { scaleX: 1 - v * 0.5 }] };
    if (kind === 'map') return { transform: [{ scaleX: 1 + v }, { scaleY: 1 - v * 0.3 }] };
    if (kind === 'cards') return { transform: [{ translateX: v * 2.5 }, { translateY: -v * 2.5 }] };
    return { transform: [{ rotate: `${v}deg` }] };
  });
  const line = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, near(x.get(), lift.get()) * 2.5) }));
  const grey = useAnimatedStyle(() => ({ opacity: Math.min(1, near(x.get(), lift.get()) * 2.5) }));
  const ink = useAnimatedStyle(() => { const k = near(x.get(), lift.get()); return { opacity: k * k * (3 - 2 * k) }; });
  return (
    <Animated.View style={[{ width: ICON, height: ICON }, move]}>
      <Animated.View style={[StyleSheet.absoluteFill, line]}><Icon name={icon} size={ICON} color="tabOff" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, grey]}><Icon name={iconOn} size={ICON} color="tabOff" on="tabPill" /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, ink]}><Icon name={iconOn} size={ICON} color="ink" on="tabPill" /></Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  shadow: { borderRadius: 32, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  capsule: { height: TAB_BAR_HEIGHT, borderRadius: 32, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD },
  pill: { position: 'absolute', left: 0, top: (TAB_BAR_HEIGHT - 2 - PILL_H) / 2, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2 },
  tab: { height: PILL_H, alignItems: 'center', justifyContent: 'center' },
  scan: { width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2, alignItems: 'center', justifyContent: 'center' },
  tipAnchor: { position: 'absolute', left: 0, right: 0, bottom: TAB_BAR_HEIGHT + 12, height: 32 },
  measure: { position: 'absolute', left: 0, top: 0, opacity: 0, flexDirection: 'row', width: 400 },
  bubble: { position: 'absolute', left: 0, top: 0, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
