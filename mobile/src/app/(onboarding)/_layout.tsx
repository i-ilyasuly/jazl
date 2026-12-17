// Сәлемдесу (Duet 27-блок): интро (03) → хабарландыру (Duet 2 · 03 v2-b) → «Medeo-ны баптайық» — тіл мен қала (02, 1 / 2) → шарттар (2 / 2) → Басты бет (қонақ ретінде).
// Фон — Duet bg (беттер арасында өткенде жыпылықтамайды).
import { Stack } from 'expo-router';

import { useTheme } from '@/theme/ThemeProvider';
import { Platform } from 'react-native';

export const unstable_settings = { initialRouteName: 'welcome' };

export default function OnboardingLayout() {
  const { c } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.dBg }, animation: Platform.OS === 'android' ? 'slide_from_right' : 'default', animationDuration: 220, fullScreenGestureEnabled: true }} />;
}
