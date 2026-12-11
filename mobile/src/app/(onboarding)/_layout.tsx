// Сәлемдесу (Figma 09): слайдтар → тіл (1/3) → қала (2/3) → шарттар (3/3) → Басты бет (қонақ ретінде).
import { Stack } from 'expo-router';

import { useTheme } from '@/theme/ThemeProvider';
import { Platform } from 'react-native';

export const unstable_settings = { initialRouteName: 'welcome' };

export default function OnboardingLayout() {
  const { c } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: Platform.OS === 'android' ? 'slide_from_right' : 'default', animationDuration: 220, fullScreenGestureEnabled: true }} />;
}
