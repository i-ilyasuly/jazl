// Шыны беті (анимация жоспары, шешім 5): iOS 26+ — нативті Liquid Glass (expo-glass-effect);
// ескі iOS пен Android — бұлыңғыр фон (expo-blur) + жартылай мөлдір бояу; вебте — жартылай мөлдір бояу ғана.
// Тексеру: шыны мен blur тек нақты құрылғыда көрінеді (web-скриншот тек орналасуды көрсетеді).
//
// 2026-12-04 (Патша: «гласс… дәл айфондікіндей», 35-құжат 1.1, Glassy UI тәжірибесі):
//  • Нативті шыны екі тексеруден кейін ғана: isLiquidGlassAvailable() (жүйе/құрастыру/Info.plist) + isGlassEffectAPIAvailable()
//    (кейбір iOS 26 бета құрылғыларында API жоқ — құлауы мүмкін).
//  • «Мөлдірлікті азайту» (iOS Accessibility) қосулы болса — шыны да, blur да жоқ: тұтас бет (оқылуы бірінші).
//  • ЕСКЕРТУ (Expo-ның белгілі қатесі): GlassView-тің өзіне не кез келген ата-аналық View-ге opacity 0 берілсе, iOS 26 шыныны
//    мүлде салмайды, кейін 1-ге көтерсең де қайта шықпауы мүмкін. Сондықтан шыныны ешқашан opacity арқылы жасырмаймыз —
//    жылжытамыз/масштабтаймыз немесе үстіне бөлек қабат жабамыз.
import { BlurView } from 'expo-blur';
import * as Device from 'expo-device';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { alpha, fixed } from '@/theme/tokens';

function nativeGlass() {
  if (Platform.OS !== 'ios') return false;
  try { return isLiquidGlassAvailable() && isGlassEffectAPIAvailable(); } catch { return false; }
}
/** Нағыз Apple әйнегі бар құрылғы (iOS 26+). Мұндайда әйнегі бар элементті opacity 0-ден шығармаймыз (жоғарыдағы ЕСКЕРТУ) */
export const liquid = nativeGlass();
// Әлсіз Android (H11 жылдамдық, 2026-12-04): нағыз бұлдыр (dimezis) айналдырғанда әр кадрда артын қайта бұлдыратады — P30 lite сияқты
// телефондарда кадр түседі. Жады < 4,5 ГБ не Android 12-ден (API 31) төмен — бұлдырсыз жартылай мөлдір бет (оқылуы бірдей).
export const weakAndroid = Platform.OS === 'android' && ((Device.totalMemory ?? 0) < 4.5e9 || Number(Platform.Version) < 31);

// «Мөлдірлікті азайту» (iOS). Android-та мұндай жүйелік баптау жоқ — әрқашан false.
let rtNow = false;
export function useReduceTransparency() {
  const [on, setOn] = useState(rtNow);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let alive = true;
    void AccessibilityInfo.isReduceTransparencyEnabled().then((v) => { rtNow = v; if (alive) setOn(v); }).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', (v: boolean) => { rtNow = v; setOn(v); });
    return () => { alive = false; sub.remove(); };
  }, []);
  return on;
}

// Android: нағыз бұлдыр тек blurTarget берілсе (артындағы мазмұн BlurTargetView ішінде болуы керек), әйтпесе жартылай мөлдір бояу.
// clear — суреттің/түсті фонның үстіндегі мөлдір шыны (iOS 26 «clear»: артындағы түс сақталады, белгіше ақ болады).
export function Glass({ children, style, radius, interactive, blurTarget, tint, clear }: { children?: ReactNode; style?: StyleProp<ViewStyle>; radius: number; interactive?: boolean; blurTarget?: RefObject<ComponentRef<typeof View> | null>; tint?: ColorValue; clear?: boolean }) {
  const { c, scheme } = useTheme();
  const solid = useReduceTransparency();
  if (solid) {
    return <View style={[{ borderRadius: radius, overflow: 'hidden', backgroundColor: tint ?? (clear ? alpha(fixed.black, 0.45) : c.panel) }, style]}>{children}</View>;
  }
  if (liquid) {
    return (
      <GlassView glassEffectStyle={clear ? 'clear' : 'regular'} isInteractive={interactive} colorScheme={scheme} tintColor={tint} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  // Android жарық тақырып (Патша, 2026-12-02): blur ақ фонда «кір» сұр болып көрінеді — жартылай мөлдір ақ бет
  const flat = Platform.OS === 'web' || (Platform.OS === 'android' && (scheme === 'light' || weakAndroid));
  if (clear) {
    return (
      <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {Platform.OS === 'ios' ? <BlurView intensity={24} tint="light" style={StyleSheet.absoluteFill} /> : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(fixed.white, 0.18) }]} />
        {children}
      </View>
    );
  }
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      {!flat && !tint ? (
        <BlurView intensity={Platform.OS === 'android' ? 60 : 40} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill}
          {...(Platform.OS === 'android' && blurTarget ? { blurTarget, blurMethod: 'dimezisBlurView' as const } : null)} />
      ) : null}
      {/* Нағыз бұлдыр бар жерде бояу жұқа (шыны көрінсін), жоқ жерде — қалың (мәтін оқылсын); түсті шыны — тұтас түс */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint ?? (Platform.OS === 'web' ? c.panel : flat ? c.glassFlat : (Platform.OS === 'android' && blurTarget) || Platform.OS === 'ios' ? c.glassTintThin : c.glassTint) }]} />
      {children}
    </View>
  );
}

// Бірнеше шыны элемент жақын тұрса, iOS 26-да бір «сұйық» материалға қосылады (Apple-дің GlassEffectContainer-і).
// Басқа платформада — қарапайым View.
export function GlassGroup({ children, style, spacing = 10 }: { children: ReactNode; style?: StyleProp<ViewStyle>; spacing?: number }) {
  const solid = useReduceTransparency();
  if (liquid && !solid) return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>;
  return <View style={style}>{children}</View>;
}

// Шыны жиегінің жарығы (тек fallback-та: нативті шыныда жүйе өзі салады) — жоғарғы шетте ақшыл жарқыл, айналасы жұқа сызық.
function Rim({ radius, clear }: { radius: number; clear?: boolean }) {
  const { scheme } = useTheme();
  const dark = scheme === 'dark' || clear;
  return (
    <>
      <LinearGradient pointerEvents="none" colors={[dark ? alpha(fixed.white, 0.14) : alpha(fixed.white, 0.85), alpha(fixed.white, 0)]} locations={[0, 0.55]}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: dark ? alpha(fixed.white, 0.16) : alpha(fixed.black, 0.08) }]} />
    </>
  );
}

// ─── iOS 26 навигация батырмасы ───────────────────────────────────────────────────────────────────────────────────────
// 44×44 шыны дөңгелек («артқа», «бөлісу», «♥» …). iOS 26: нативті Liquid Glass, isInteractive — басқанда жүйе өзі сәл
// үлкейтіп, саусақ тиген жерден жарқыратады (біз масштабты қоспаймыз — екі есе болмас үшін).
// Fallback: бұлыңғыр/жартылай мөлдір бет + жиек жарығы + жұмсақ көлеңке; басқанда iOS-тағыдай сәл ҮЛКЕЙЕДІ (1.08), кішіреймейді.
type BtnProps = {
  icon: IconName; label: string; onPress: () => void; testID?: string; size?: number; iconSize?: number;
  iconColor?: ColorName; tint?: ColorValue; style?: StyleProp<ViewStyle>; children?: ReactNode; disabled?: boolean;
  /** суреттің/камераның/түсті фонның үстінде — мөлдір шыны, ақ белгіше */
  clear?: boolean;
};
export function GlassButton({ icon, label, onPress, testID, size = 44, iconSize = 22, iconColor, tint, style, children, disabled, clear }: BtnProps) {
  const r = size / 2;
  const solid = useReduceTransparency();
  return (
    <Pressable testID={testID} accessibilityLabel={label} onPress={onPress} disabled={disabled} hitSlop={6}
      scaleTo={liquid && !solid ? 1 : 1.08} style={[{ width: size, height: size, borderRadius: r }, liquid || solid || tint ? null : s.shadow, style]}>
      <Glass radius={r} interactive tint={tint} clear={clear} style={StyleSheet.absoluteFill}>
        {liquid || solid || tint ? null : <Rim radius={r} clear={clear} />}
      </Glass>
      <View pointerEvents="none" style={s.center}>{children ?? <Icon name={icon} size={iconSize} color={iconColor ?? (clear ? 'onAccent' : 'ink')} />}</View>
    </Pressable>
  );
}

// Бірнеше әрекет бір капсулада (iOS 26 toolbar: «бөлісу · ♥»): бір шыны, ішінде 44×44 батырмалар.
export function GlassPill({ items, style }: { items: { icon: IconName; label: string; onPress: () => void; testID?: string; render?: ReactNode; selected?: boolean }[]; style?: StyleProp<ViewStyle> }) {
  const solid = useReduceTransparency();
  const h = 44;
  return (
    <View style={[{ height: h, borderRadius: h / 2, flexDirection: 'row' }, liquid || solid ? null : s.shadow, style]}>
      <Glass radius={h / 2} interactive style={StyleSheet.absoluteFill}>
        {liquid || solid ? null : <Rim radius={h / 2} />}
      </Glass>
      {items.map((it) => (
        <Pressable key={it.icon} testID={it.testID} accessibilityLabel={it.label} accessibilityState={it.selected != null ? { selected: it.selected } : undefined} onPress={it.onPress} hitSlop={4} scaleTo={liquid && !solid ? 1 : 0.9} style={s.seg}>
          {it.render ?? <Icon name={it.icon} size={22} />}
        </Pressable>
      ))}
    </View>
  );
}

export const hasLiquidGlass = liquid;

const s = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  shadow: { boxShadow: `0 4px 20px ${alpha(fixed.black, 0.12)}` },
  seg: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
