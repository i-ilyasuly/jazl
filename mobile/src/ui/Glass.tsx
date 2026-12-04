// Шыны беті (анимация жоспары, шешім 5): iOS 26+ — нативті Liquid Glass (expo-glass-effect);
// ескі iOS пен Android — бұлыңғыр фон (expo-blur) + жартылай мөлдір бояу; вебте — жартылай мөлдір бояу ғана.
// Тексеру: шыны мен blur тек нақты құрылғыда көрінеді (web-скриншот тек орналасуды көрсетеді).
import { BlurView } from 'expo-blur';
import * as Device from 'expo-device';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

const liquid = Platform.OS === 'ios' && isLiquidGlassAvailable();
// Әлсіз Android (H11 жылдамдық, 2026-12-04): нағыз бұлдыр (dimezis) айналдырғанда әр кадрда артын қайта бұлдыратады — P30 lite сияқты
// телефондарда кадр түседі. Жады < 4,5 ГБ не Android 12-ден (API 31) төмен — бұлдырсыз жартылай мөлдір бет (оқылуы бірдей).
export const weakAndroid = Platform.OS === 'android' && ((Device.totalMemory ?? 0) < 4.5e9 || Number(Platform.Version) < 31);

// Android: нағыз бұлдыр тек blurTarget берілсе (артындағы мазмұн BlurTargetView ішінде болуы керек), әйтпесе жартылай мөлдір бояу.
export function Glass({ children, style, radius, interactive, blurTarget }: { children?: ReactNode; style?: StyleProp<ViewStyle>; radius: number; interactive?: boolean; blurTarget?: RefObject<ComponentRef<typeof View> | null> }) {
  const { c, scheme } = useTheme();
  if (liquid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} colorScheme={scheme} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  // Android жарық тақырып (Патша, 2026-12-02): blur ақ фонда «кір» сұр болып көрінеді — жартылай мөлдір ақ бет
  const flat = Platform.OS === 'web' || (Platform.OS === 'android' && (scheme === 'light' || weakAndroid));
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      {!flat ? (
        <BlurView intensity={Platform.OS === 'android' ? 60 : 40} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill}
          {...(Platform.OS === 'android' && blurTarget ? { blurTarget, blurMethod: 'dimezisBlurView' as const } : null)} />
      ) : null}
      {/* Нағыз бұлдыр бар жерде бояу жұқа (шыны көрінсін), жоқ жерде — қалың (мәтін оқылсын) */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'web' ? c.surface : flat ? c.glassFlat : (Platform.OS === 'android' && blurTarget) || Platform.OS === 'ios' ? c.glassTintThin : c.glassTint }]} />
      {children}
    </View>
  );
}

export const hasLiquidGlass = liquid;
