// Сәлемдесу суреттерінің үстіндегі қозғалыс (Figma «14 Сәлемдесу · үш сурет, тұрақты кіру»). Әрқайсысы on болғанда басынан ойнайды:
//   PackCard — пакет 1/6-дан 6/6-ға толады → шеңбер → алты желекті гүл;  TillCards — QR сканерленді, 6 кофеден 5 қалды;
//   Services — қызмет белгілері донерден жан-жаққа ұшып шығады.
// Hello — бірінші беттің сөзі (Патша таңдады, 2026-12-23): «Сәлем» + қол; сөз тұтас, ішіндегі «е» дауыстай асты-үстіне тарайды.
// Фото үстіндегі карточка — бұлдырсыз жартылай мөлдір бет: әлсіз Android-та да кадр түспейді. Reduce Motion — бірден соңғы көрінісі.
import { useEffect, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import Animated, { Easing, interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { RestingFlower } from '@/brand/Logo';
import { useT } from '@/i18n';
import { fixed } from '@/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import { ICONS, type IconName } from '@/ui/primitives/iconData';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

const PACK = 6;
/** Пакеттің толу қарқыны, шеңберге айналу және гүлдің ашылу сәттері, мс */
const STEP = 420, RING_AT = 3000, FLOWER_AT = 3700;
/** Кассадағы карточкалар және сканерлеу сәті, мс */
const CARDS_AT = 350, SCAN_AT = 2400;
const card = { backgroundColor: fixed.stageGlass, borderColor: fixed.stageLine, borderWidth: 1 } as const;
const abs = { position: 'absolute' } as const;

/** on болғанда at (мс) өткен сәттерді санайды: 0 → 1 → 2 … Reduce Motion — бірден соңғысы */
function useBeats(on: boolean, at: readonly number[]) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) { const id = setTimeout(() => setN(0), 500); return () => clearTimeout(id); } // сурет өшіп біткен соң ғана басына қайтады
    if (reduce) { const id = setTimeout(() => setN(at.length), 0); return () => clearTimeout(id); }
    const ids = [setTimeout(() => setN(0), 0), ...at.map((ms, i) => setTimeout(() => setN(i + 1), ms))];
    return () => ids.forEach(clearTimeout);
  }, [on, reduce, at]);
  return n;
}

const PACK_BEATS = [...Array.from({ length: PACK - 1 }, (_, i) => 700 + i * STEP), RING_AT, FLOWER_AT];

/** 313×76 карточка → 92 шеңбер. y — карточканың үсті */
export function PackCard({ on, y, width }: { on: boolean; y: number; width: number }) {
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const beat = useBeats(on, PACK_BEATS);
  const count = Math.min(PACK, beat + 1), ring = beat >= PACK, bloom = beat > PACK;
  const w = z(313), h = z(76), d = z(92), r = z(20), bar = w - z(36);
  const fill = useSharedValue(1 / PACK), m = useSharedValue(0), f = useSharedValue(0), o = useSharedValue(0);
  useEffect(() => { o.set(withTiming(on ? 1 : 0, { duration: 320 })); }, [on, o]);
  useEffect(() => { fill.set(withTiming(count / PACK, { duration: 320, easing: Easing.out(Easing.cubic) })); }, [count, fill]);
  useEffect(() => { m.set(withTiming(ring ? 1 : 0, { duration: ring ? 460 : 0, easing: Easing.inOut(Easing.cubic) })); }, [ring, m]);
  useEffect(() => { f.set(bloom ? withSpring(1, { damping: 13, stiffness: 150 }) : 0); }, [bloom, f]);
  const box = useAnimatedStyle(() => {
    const p = m.get(), bw = w + (d - w) * p, bh = h + (d - h) * p;
    return { opacity: o.get(), width: bw, height: bh, left: (width - bw) / 2, top: y + (h - bh) / 2, borderRadius: r + (d / 2 - r) * p, borderWidth: 1 + 2 * p, borderColor: interpolateColor(p, [0, 1], [fixed.stageLine, fixed.white]) };
  });
  const line = useAnimatedStyle(() => ({ opacity: interpolate(m.get(), [0, 0.35], [1, 0], 'clamp') }));
  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (fill.get() - 1) * bar }] }));
  const num = useAnimatedStyle(() => ({ opacity: interpolate(m.get(), [0.55, 1], [0, 1], 'clamp') * (1 - Math.min(1, f.get() * 2)) }));
  const flower = useAnimatedStyle(() => ({ opacity: Math.min(1, f.get() * 1.6), transform: [{ scale: 0.5 + 0.5 * f.get() }] }));
  return (
    <Animated.View testID={`welcome-pack-${bloom ? 'flower' : count}`} style={[abs, card, { overflow: 'hidden' }, box]}>
      <Animated.View style={[abs, { left: z(17), top: z(14), width: bar }, line]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text type="bodyStrong" color="onAccent">{t('Пакетіңіз')}</Text>
          <Text type="bodyStrong" color="onAccent" tabular>{tt('{0}/{1} кофе', [count, PACK])}</Text>
        </View>
        <View style={{ marginTop: z(14), height: z(5), borderRadius: 99, overflow: 'hidden', backgroundColor: fixed.stageTrack }}>
          <Animated.View style={[{ width: bar, height: z(5), borderRadius: 99, backgroundColor: fixed.white }, barStyle]} />
        </View>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, s.mid, num]}><Text type="bodyStrong" color="onAccent">{`${PACK}/${PACK}`}</Text></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, s.mid, flower]}><RestingFlower size={z(80)} /></Animated.View>
    </Animated.View>
  );
}

/** Бірінен соң бірі көтеріліп шығатын кішкентай карточка */
function Pop({ on, i, style, children }: { on: boolean; i: number; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => { p.set(on ? (reduce ? 1 : withDelay(CARDS_AT + i * 80, withSpring(1, { damping: 15, stiffness: 170 }))) : withTiming(0, { duration: 260 })); }, [on, i, reduce, p]);
  const a = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get()), transform: [{ translateY: (1 - p.get()) * 16 }] }));
  return <Animated.View style={[abs, card, style, a]}>{children}</Animated.View>;
}

const SCAN = [SCAN_AT];

/** Кассада: телефон сол жақта көрініп тұруы үшін карточкалар оң жаққа жиналған (208×144) */
export function TillCards({ on, y, right }: { on: boolean; y: number; right: number }) {
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const scanned = useBeats(on, SCAN) > 0;
  const q = useSharedValue(0);
  useEffect(() => { q.set(scanned ? withSpring(1, { damping: 12, stiffness: 190 }) : 0); }, [scanned, q]);
  const qr = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, q.get() * 2) }));
  const ok = useAnimatedStyle(() => ({ opacity: Math.min(1, q.get() * 2), transform: [{ scale: 0.6 + 0.4 * q.get() }] }));
  const wide = { width: z(126), height: z(68), borderRadius: z(18), paddingHorizontal: z(13), paddingTop: z(10) }, slim = { ...wide, width: z(74) };
  const label = (x: string) => <Text type="micro" style={{ color: fixed.stageSoft }}>{x}</Text>;
  const value = (x: string) => <Text type="h3" color="onAccent" tabular style={{ marginTop: z(3) }}>{x}</Text>;
  return (
    <View testID={`welcome-till-${scanned ? 5 : 6}`} style={{ ...abs, top: y, right, width: z(208), height: z(144) }}>
      <Pop on={on} i={0} style={[wide, { left: 0, top: 0 }]}>{label(t('Қашықтық'))}{value(t('350 м'))}</Pop>
      <Pop on={on} i={1} style={[slim, { right: 0, top: 0 }]}>
        <Icon name={scanned ? 'starFill' : 'starLine'} size={z(17)} color={scanned ? 'yellow' : 'onAccent'} />{value('4,9')}
      </Pop>
      <Pop on={on} i={2} style={[slim, { left: 0, bottom: 0 }]}>
        <Animated.View style={[StyleSheet.absoluteFill, s.mid, qr]}><Icon name="qr" size={z(32)} color="onAccent" /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, s.mid, ok]}>
          <View style={[s.mid, { width: z(40), height: z(40), borderRadius: 99, backgroundColor: fixed.flowerOk }]}><Icon name="checkBold" size={z(20)} color="onAccent" /></View>
        </Animated.View>
      </Pop>
      <Pop on={on} i={3} style={[wide, { right: 0, bottom: 0 }]}>
        {label(t('Қалғаны'))}{value(tt('{0} кофе', [scanned ? PACK - 1 : PACK]))}
        <View style={{ ...abs, right: z(3), top: z(4) }}><RestingFlower size={z(34)} off={scanned ? 2 : undefined} /></View>
      </Pop>
    </View>
  );
}

/** Орны — Figma (393 × 476 фото аймағы), ортасымен; r — диаметрі */
const SERVICES: { icon: IconName; x: number; y: number; r: number }[] = [
  { icon: 'cup', x: 56, y: 172, r: 60 }, { icon: 'burger', x: 350, y: 294, r: 64 }, { icon: 'scissors', x: 50, y: 266, r: 68 },
  { icon: 'qr', x: 358, y: 152, r: 48 }, { icon: 'store', x: 54, y: 392, r: 52 }, { icon: 'pin', x: 335, y: 405, r: 58 },
];
const FROM = { x: 168, y: 330 }; // донер
/** Қосымшадағы түсті белгішелердің ақ нұсқасы: фото үстінде бірыңғай көрінеді */
const WHITE_ICON = Object.fromEntries(SERVICES.map(({ icon }) => [icon, ICONS[icon].replace(/(fill|stroke)="(?!none)[^"]+"/g, `$1="${fixed.white}"`)]));

export function Services({ on, width, height }: { on: boolean; width: number; height: number }) {
  return <View testID="welcome-services" style={StyleSheet.absoluteFill}>{SERVICES.map((x, i) => <Service key={x.icon} {...x} i={i} on={on} kx={width / 393} ky={height / 476} />)}</View>;
}

function Service({ icon, x, y, r, i, on, kx, ky }: (typeof SERVICES)[number] & { i: number; on: boolean; kx: number; ky: number }) {
  const k = usePageScale();
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => { p.set(on ? (reduce ? 1 : withDelay(400 + i * 110, withSpring(1, { damping: 19, stiffness: 120 }))) : withTiming(0, { duration: 260 })); }, [on, i, reduce, p]);
  const d = sc(r, k), g = sc(Math.round(r * 0.44), k), dx = (FROM.x - x) * kx, dy = (FROM.y - y) * ky;
  const a = useAnimatedStyle(() => { const v = p.get(); return { opacity: Math.min(1, v * 1.5), transform: [{ translateX: dx * (1 - v) }, { translateY: dy * (1 - v) }, { scale: 0.4 + 0.6 * v }] }; });
  return <Animated.View style={[abs, card, s.mid, { left: x * kx - d / 2, top: y * ky - d / 2, width: d, height: d, borderRadius: d / 2 }, a]}><SvgXml xml={WHITE_ICON[icon]} width={g} height={g} /></Animated.View>;
}

/** Жаңғырық: [x, y, өлшемі, айқындығы, бұрылуы, кешігуі]. «е»-ге жақыны үлкен әрі анық, алысы кіші әрі көмескі */
const ECHO = [
  [-3, -45, 36, 0.8, -6, 0], [27, -59, 26, 0.56, 12, 0.035], [-30, -62, 22, 0.47, -14, 0.047], [3, -80, 16, 0.31, 6, 0.076], [33, -88, 11, 0.17, 16, 0.1],
  [4, 44, 36, 0.8, 7, 0.015], [-28, 57, 26, 0.56, -12, 0.044], [31, 61, 22, 0.47, 13, 0.059], [-3, 78, 16, 0.31, -7, 0.088], [-35, 86, 11, 0.17, -16, 0.11],
] as const;
/** Бір айналымы, мс: «е» тарайды, қол бұлғайды, сосын бәрі еріп, қайта басталады */
const HELLO_MS = 3400;
const HAND = require('../../assets/onboarding/hand.webp');

/** fit — аласа телефонда жаңғырықтың биіктігі қысылады (0,8–1) */
export function Hello({ fit }: { fit: number }) {
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const reduce = useReducedMotion();
  const p = useSharedValue(0.5);
  useEffect(() => { if (reduce) return; p.set(0); p.set(withRepeat(withTiming(1, { duration: HELLO_MS, easing: Easing.linear }), -1)); }, [reduce, p]);
  const wave = useAnimatedStyle(() => ({ transform: [{ rotate: `${interpolate(p.get(), [0, 0.1, 0.17, 0.26, 0.35, 0.44, 0.53, 0.64, 1], [0, 0, -16, 20, -14, 18, -8, 0, 0])}deg` }] }));
  const [a, e, m] = t('Сәл|е|м').split('|');
  const big = { exact: true, size: 64, lineHeight: 72, weight: 'bold', tracking: -4.2, color: 'ink', maxFontSizeMultiplier: 1 } as const;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={t('Сәлем!')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
      <Text {...big}>{a}</Text>
      <View>{/* сөз тұтас: «е»-нің екі жағында бос орын жоқ (Патша, 2026-12-23) */}
        {ECHO.map((x, i) => <Echo key={i} ch={e} at={x} p={p} fit={fit} />)}
        <Text {...big}>{e}</Text>
      </View>
      <Text {...big}>{m}</Text>
      {/* iPhone — жүйенің өз қолы; Android — соған ұқсас суреті (Apple эмодзиін басқа жүйеде қолдануға болмайды) */}
      <Animated.View style={[{ marginLeft: z(18), width: z(58), height: z(58), alignItems: 'center', justifyContent: 'center', transformOrigin: '66% 92%' }, wave]}>
        {Platform.OS === 'ios' ? <Text exact size={48} lineHeight={58} tracking={0} maxFontSizeMultiplier={1}>👋</Text> : <Image source={HAND} style={{ width: z(58), height: z(58) }} contentFit="contain" transition={0} />}
      </Animated.View>
    </View>
  );
}

function Echo({ ch, at: [x, y, size, seen, turn, late], p, fit }: { ch: string; at: (typeof ECHO)[number]; p: SharedValue<number>; fit: number }) {
  const k = usePageScale();
  const w = sc(Math.round(size * 1.3), k), dx = x * k, dy = y * k * fit;
  const a = useAnimatedStyle(() => {
    const v = p.get() - late, far = interpolate(v, [0, 0.09, 0.18, 0.74, 0.95], [0, 0.82, 1, 1, 1.12], 'clamp');
    return { opacity: seen * interpolate(v, [0, 0.12, 0.74, 0.89], [0, 1, 1, 0], 'clamp'), transform: [{ translateX: dx * far }, { translateY: dy * far }, { rotate: `${turn}deg` }, { scale: interpolate(v, [0, 0.18], [0.5, 1], 'clamp') }] };
  });
  return <Animated.View pointerEvents="none" style={[abs, s.mid, { left: '50%', top: '50%', width: w, height: w, marginLeft: -w / 2, marginTop: -w / 2 }, a]}><Text exact size={size} lineHeight={Math.round(size * 1.3)} weight="bold" tracking={0} color="ink" maxFontSizeMultiplier={1}>{ch}</Text></Animated.View>;
}

const s = StyleSheet.create({ mid: { alignItems: 'center', justifyContent: 'center' } });
