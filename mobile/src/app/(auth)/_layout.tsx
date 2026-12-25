// Кіру (Duet 01 v1-b): Кіру → Google / ресми Telegram OIDC (tglogin) / iOS fallback (telegram). Біткен соң — next-ке не артқа.
// Кіру беті — сәлемдесудің өзі (onboarding/Stage.tsx), телефон тақырыбына қарамай қара.
// Фон — Duet bg (беттер арасында өткенде жыпылықтамайды).
import { Stack } from 'expo-router';

import { useTheme } from '@/theme/ThemeProvider';
import { fixed } from '@/theme/tokens';
import { Platform } from 'react-native';

export default function AuthLayout() {
  const { c } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.dBg }, animation: Platform.OS === 'android' ? 'slide_from_right' : 'default', animationDuration: 220, fullScreenGestureEnabled: true }}><Stack.Screen name="login" options={{ contentStyle: { backgroundColor: fixed.flowerBg } }} /></Stack>;
}
