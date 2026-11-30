// Түбір: қаріп (Inter), тақырып, тіл, деректер (TanStack Query), қимылдар, хабарлама, «жаңарту керек» экраны.
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError, NetworkError, onUpdateRequired, type UpdateRequiredError } from '@/api';
import { LangProvider, useT } from '@/i18n';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { ToastProvider } from '@/ui/Feedback';
import { UpdateRequired } from '@/ui/UpdateRequired';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Желі қатесі мен 5xx — 2 рет қайталау; 4xx (қате сұрау, кіру керек) — қайталамаймыз
      retry: (n, e) => n < 2 && (e instanceof NetworkError || (e instanceof ApiError && e.status >= 500)),
    },
  },
});

function Shell() {
  const { scheme, c } = useTheme();
  const { ready } = useT();
  const [update, setUpdate] = useState<UpdateRequiredError | null>(null);
  useEffect(() => onUpdateRequired(setUpdate), []);
  useEffect(() => { if (ready) void SplashScreen.hideAsync().catch(() => undefined); }, [ready]);
  if (!ready) return null;
  if (update) return <UpdateRequired storeUrl={update.storeUrl} />;
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="scanner" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="playground" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  if (!fontsLoaded && !fontError) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <LangProvider>
              <ToastProvider>
                <Shell />
              </ToastProvider>
            </LangProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
