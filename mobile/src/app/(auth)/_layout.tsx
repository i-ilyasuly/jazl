// Кіру (Figma 10): Кіру → телефон (E1) → код (E2/E3, E5 парағы) · Telegram (E4). Біткен соң — next-ке не артқа.
import { Stack } from 'expo-router';

import { useTheme } from '@/theme/ThemeProvider';

export default function AuthLayout() {
  const { c } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'ios_from_right', fullScreenGestureEnabled: true }} />;
}
