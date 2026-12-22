// Сәлемдесу — «Қара сахна» (Патша бекітті, 2026-12-22): сәлем → пакет деген не (бір кофе алып көру) → қала мен келісім → Басты бет (қонақ).
// Телефон тақырыбына қарамай қара: ашылу экранындағы гүл үзіліссіз осы бетке көшеді. Хабарландыру рұқсаты мұнда сұралмайды — алғашқы сатып алудан кейін (pay/[id]).
import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { DarkScope } from '@/theme/ThemeProvider';
import { fixed } from '@/theme/tokens';

export const unstable_settings = { initialRouteName: 'welcome' };

export default function OnboardingLayout() {
  return (
    <DarkScope>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: fixed.flowerBg }, animation: Platform.OS === 'android' ? 'slide_from_right' : 'default', animationDuration: 220, fullScreenGestureEnabled: true }} />
    </DarkScope>
  );
}
