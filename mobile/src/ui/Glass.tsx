// Шыны беті (анимация жоспары, шешім 5): iOS 26+ — нативті Liquid Glass (expo-glass-effect);
// ескі iOS пен Android — бұлыңғыр фон (expo-blur) + жартылай мөлдір бояу; вебте — жартылай мөлдір бояу ғана.
// Тексеру: шыны мен blur тек нақты құрылғыда көрінеді (web-скриншот тек орналасуды көрсетеді).
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

const liquid = Platform.OS === 'ios' && isLiquidGlassAvailable();

export function Glass({ children, style, radius, interactive }: { children?: ReactNode; style?: StyleProp<ViewStyle>; radius: number; interactive?: boolean }) {
  const { c, scheme } = useTheme();
  if (liquid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} colorScheme={scheme} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      {Platform.OS !== 'web' ? <BlurView intensity={40} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'web' ? c.surface : c.glassTint }]} />
      {children}
    </View>
  );
}

export const hasLiquidGlass = liquid;
