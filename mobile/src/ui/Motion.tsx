// 2-кезең ұсақ қозғалыстары (Патша, 2026-12-04; 35-құжат 2.1–2.13). Бәрі UI-ағынында (Reanimated), «Қозғалысты азайту» қосулы
// болса — бірден соңғы күй. Жаңа нативті тәуелділік жоқ (Skia/masked-view қажет емес).
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, Easing, FadeIn, FadeInDown, interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue,
  withRepeat, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { ColorName, Role } from '@/theme/tokens';
import { Icon } from './Icon';
import { Text, type TxtProps } from './Text';

// ─── 2.1 Bouncy Accordion ─────────────────────────────────────────────────────────────────────────────────────────────
// Мазмұн биіктігі серіппемен ашылады: сәл асып барып (≈8%), орнына қайтады — Reacticx bouncy-accordion сезімі.
// Мазмұн жасырын өлшенеді (absolute), сондықтан ашылмай тұрып-ақ биіктігі белгілі.
const OPEN = { damping: 20, stiffness: 210, mass: 0.8 }; // Патша 2026-12-06: «тым қатты» — асып кету ≈8% → ≈1%
const CLOSE = { damping: 22, stiffness: 260, mass: 0.8 };
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const [h, setH] = useState(0);
  const p = useSharedValue(open ? 1 : 0);
  useEffect(() => { p.set(reduce ? withTiming(open ? 1 : 0, { duration: 0 }) : withSpring(open ? 1 : 0, open ? OPEN : CLOSE)); }, [open, reduce, p]);
  const box = useAnimatedStyle(() => ({ height: h * Math.max(0, p.get()) }), [h]);
  const inner = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [0, 0.6], [0, 1], 'clamp'), transform: [{ translateY: (1 - Math.min(1, p.get())) * -8 }] }));
  return (
    <Animated.View style={[{ overflow: 'hidden' }, box]} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
      <Animated.View style={[s.measure, inner]} onLayout={(e) => { const v = Math.ceil(e.nativeEvent.layout.height); if (v !== h) setH(v); }}>{children}</Animated.View>
    </Animated.View>
  );
}

// Ашылғанда жебе серіппемен 180°-қа бұрылады
export function Chevron({ open, color = 'ink2', size = 18 }: { open: boolean; color?: ColorName; size?: number }) {
  const reduce = useReducedMotion();
  const r = useSharedValue(open ? 1 : 0);
  useEffect(() => { r.set(reduce ? withTiming(open ? 1 : 0, { duration: 0 }) : withSpring(open ? 1 : 0, OPEN)); }, [open, reduce, r]);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get() * 180}deg` }] }));
  return <Animated.View style={st}><Icon name="chevDown" size={size} color={color} /></Animated.View>;
}

// ─── 2.2 Fade Component ──────────────────────────────────────────────────────────────────────────────────────────────
// k өзгергенде (ауыстырғыш) жаңа мазмұн сәл төменнен жұмсақ пайда болады — лезде «секірмейді».
export function FadeSwap({ k, children, style }: { k: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  // бет ашылғанда — анимациясыз; бір рет ауысқан соң — әр ауысуда (React-тің «render кезінде күйді түзету» үлгісі)
  const [prev, setPrev] = useState(k);
  const [moved, setMoved] = useState(false);
  if (k !== prev) { setPrev(k); setMoved(true); }
  const enter = !moved || reduce ? undefined : FadeInDown.duration(260).withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] });
  return <Animated.View key={k} entering={enter} style={style}>{children}</Animated.View>;
}

// ─── 2.3 Pulsing Dots ────────────────────────────────────────────────────────────────────────────────────────────────
// Үш нүкте кезекпен жанып, сәл үлкейеді (iMessage «жазып жатыр» сезімі). Жүйенің айналмалы белгісінің орнына —
// iOS пен Android-та бірдей, біздің түсте.
export function PulsingDots({ color, size = 7, gap = 5, testID }: { color: string; size?: number; gap?: number; testID?: string }) {
  const reduce = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    k.set(withRepeat(withTiming(1, { duration: 1050, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(k);
  }, [reduce, k]);
  return (
    <View style={{ flexDirection: 'row', gap, alignItems: 'center', height: size * 2 }} testID={testID} accessibilityRole="progressbar" accessibilityLabel="…">
      {[0, 1, 2].map((i) => <Dot key={i} i={i} k={k} size={size} color={color} still={reduce} />)}
    </View>
  );
}
function Dot({ i, k, size, color, still }: { i: number; k: SharedValue<number>; size: number; color: string; still: boolean }) {
  const st = useAnimatedStyle(() => {
    if (still) return { opacity: 0.7 };
    const ph = (k.get() - i * 0.16 + 1) % 1; // кезекпен
    const w = ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI) : 0; // 0…1…0, сосын тыныштық
    return { opacity: 0.35 + w * 0.65, transform: [{ scale: 0.8 + w * 0.35 }] };
  });
  return <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }, st]} />;
}

// ─── 2.8 Shimmer Text ────────────────────────────────────────────────────────────────────────────────────────────────
// «Төлем тексерілуде…» сияқты күту мәтіндерінің әріптері бойымен жарық толқыны жүгіреді («slide to unlock» сезімі).
// Әр әріптің мөлдірлігі жүгірген толқынмен өзгереді — masked-view қажет емес.
export function ShimmerText({ text, ...rest }: { text: string } & TxtProps) {
  const reduce = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    k.set(withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }), -1, false));
    return () => cancelAnimation(k);
  }, [reduce, k]);
  const chars = [...text];
  if (reduce) return <Text {...rest}>{text}</Text>;
  return (
    <Text {...rest} accessibilityLabel={text}>
      {chars.map((ch, i) => <ShimmerChar key={i} ch={ch} pos={chars.length > 1 ? i / (chars.length - 1) : 0} k={k} />)}
    </Text>
  );
}
function ShimmerChar({ ch, pos, k }: { ch: string; pos: number; k: SharedValue<number> }) {
  const st = useAnimatedStyle(() => {
    const head = k.get() * 1.6 - 0.3; // толқын мәтіннен сәл сырттан басталып, сыртқа шығады
    const d = Math.abs(pos - head);
    return { opacity: 0.45 + 0.55 * Math.max(0, 1 - d / 0.22) };
  });
  return <Animated.Text style={st}>{ch}</Animated.Text>;
}

// ─── 2.9 Stagger Title ───────────────────────────────────────────────────────────────────────────────────────────────
// Сәтті экран тақырыбы әріп-әріппен төменнен серіппемен шығады (Reacticx animated-text, бірақ бұлыңғыр қабатсыз — Android-та жеңіл).
// Сөздер бүтін қалады (жол сөз ортасынан бөлінбейді).
export function StaggerTitle({ text, delay = 120, style, size = 24, weight = 'bold', align = 'center' }: { text: string; delay?: number; style?: StyleProp<TextStyle> } & Pick<TxtProps, 'size' | 'weight' | 'align'>) {
  const reduce = useReducedMotion();
  if (reduce) return <Text size={size} weight={weight} align={align} style={style} accessibilityRole="header">{text}</Text>;
  let n = 0;
  return (
    <View style={[s.words, align === 'center' ? { justifyContent: 'center' } : null]} accessible accessibilityRole="header" accessibilityLabel={text}>
      {text.split(' ').map((w, wi) => (
        <View key={wi} style={{ flexDirection: 'row' }}>
          {[...w, ...(wi < text.split(' ').length - 1 ? [' '] : [])].map((ch, i) => {
            const d = delay + (n++) * 22;
            return (
              <Animated.View key={i} entering={FadeInDown.delay(d).springify().damping(22).stiffness(200).withInitialValues({ opacity: 0, transform: [{ translateY: 14 }] })}>
                <Text size={size} weight={weight} style={style}>{ch}</Text>
              </Animated.View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// ─── 2.10 Check Box ──────────────────────────────────────────────────────────────────────────────────────────────────
// Белгі сызылып пайда болады (сызық ұзындығы бойымен), алынғанда — кері сызылып жоғалады.
const APath = Animated.createAnimatedComponent(Path);
const LEN = 12; // M4 8.3 6.8 11 12 5.5 сызығының ұзындығы ≈ 3.9 + 7.6
export function DrawCheck({ on, color, size = 16 }: { on: boolean; color: string; size?: number }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => { p.set(reduce ? withTiming(on ? 1 : 0, { duration: 0 }) : withTiming(on ? 1 : 0, { duration: on ? 260 : 140, easing: Easing.out(Easing.cubic) })); }, [on, reduce, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - p.get()) }));
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityElementsHidden importantForAccessibility="no">
      <APath d="M4 8.3 6.8 11 12 5.5" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={LEN} animatedProps={props} />
    </Svg>
  );
}

// ─── 2.11 Save Button күйлері ────────────────────────────────────────────────────────────────────────────────────────
// idle → (busy) үш нүкте → (done) ✓ + «Сақталды» серіппемен шығады. Мазмұн ауысқанда жұмсақ алмасады.
/** role — Duet мәтін стилі (мыс. «button»: 16/20 Semi Bold); берілмесе бұрынғы 16 SemiBold */
export function SaveLabel({ state, title, doneTitle, color, role }: { state: 'idle' | 'busy' | 'done'; title: string; doneTitle: string; color: string; role?: Role }) {
  const tx = role ? ({ type: role } as const) : ({ size: 16, weight: 'semibold' } as const);
  return (
    <Animated.View key={state} entering={state === 'idle' ? FadeIn.duration(160) : FadeIn.duration(180).springify()} style={s.saveRow}>
      {state === 'busy' ? <PulsingDots color={color} /> : state === 'done' ? (
        <>
          <DrawCheck on color={color} size={20} />
          <Text {...tx} style={{ color }}>{doneTitle}</Text>
        </>
      ) : <Text {...tx} style={{ color }}>{title}</Text>}
    </Animated.View>
  );
}

// ─── 2.12 Rotating Placeholder ───────────────────────────────────────────────────────────────────────────────────────
// Іздеу жолындағы мысал ауысып тұрады: ескісі жоғары жылжып ериді, жаңасы төменнен шығады (2,8 с сайын).
export function RotatingHint({ items, prefix = '', size = 16, color = 'ink3', weight }: { items: string[]; prefix?: string; size?: TxtProps['size']; color?: ColorName; weight?: TxtProps['weight'] }) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce || items.length < 2) return;
    const id = setInterval(() => setI((x) => (x + 1) % items.length), 2800);
    return () => clearInterval(id);
  }, [reduce, items.length]);
  const p = useSharedValue(1);
  useEffect(() => { if (!reduce) { p.set(0); p.set(withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) })); } }, [i, reduce, p]);
  const st = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ translateY: (1 - p.get()) * 10 }] }));
  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <Animated.View style={st}><Text size={size} weight={weight} color={color} numberOfLines={1}>{prefix + (items[i] ?? '')}</Text></Animated.View>
    </View>
  );
}

// ─── 2.13 Halo ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Бос беттегі белгіше айналасында екі жұмсақ шеңбер кезекпен толқып тарайды (Reacticx empty-* сезімі).
export function Halo({ size, color, children, radius, style }: { size: number; color: string; children: ReactNode; radius?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    k.set(withRepeat(withTiming(1, { duration: 2600, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(k);
  }, [reduce, k]);
  const r = radius ?? size / 2;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      {reduce ? null : [0, 0.5].map((off) => <Ring key={off} off={off} k={k} size={size} color={color} r={r} />)}
      {children}
    </View>
  );
}
function Ring({ off, k, size, color, r }: { off: number; k: SharedValue<number>; size: number; color: string; r: number }) {
  const st = useAnimatedStyle(() => {
    const ph = (k.get() + off) % 1;
    return { opacity: 0.5 * (1 - ph), transform: [{ scale: 1 + ph * 0.55 }] };
  });
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, borderWidth: 2, borderColor: color }, st]} />;
}

const s = StyleSheet.create({
  measure: { position: 'absolute', left: 0, right: 0, top: 0 },
  words: { flexDirection: 'row', flexWrap: 'wrap' },
  saveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

