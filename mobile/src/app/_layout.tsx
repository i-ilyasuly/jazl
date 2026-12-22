// Түбір: қаріп (Inter), тақырып, тіл, деректер (TanStack Query), қимылдар, хабарлама, «жаңарту керек» экраны.
import { Platform } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, usePathname } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Opening } from '@/brand/Opening';
import { ApiError, NetworkError, onUpdateRequired, type UpdateRequiredError } from '@/api';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { primeCatalog } from '@/catalog/api';
import { primeCamera } from '@/lib/camera';
import { installErrorReporting } from '@/lib/errors';
import { hideSplash } from '@/lib/splash';
import { track } from '@/lib/track';
import { listenPushReceived, listenPushTaps, openPushData, syncPush } from '@/lib/push';
import { LangProvider, useT } from '@/i18n';
import { LocationProvider } from '@/location/LocationProvider';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { ContextMenuProvider } from '@/ui/ContextMenu';
import { ToastProvider } from '@/ui/Feedback';
import { InAppBannerHost } from '@/ui/InAppBanner';
import { UpdateRequired } from '@/ui/UpdateRequired';

installErrorReporting();

// Түбір стектің негізі әрқашан табтар: кез келген бет (сілтеме, қалпына келтіру) ашылса да, «Артқа» Басты бетке апарады
export const unstable_settings = { initialRouteName: '(tabs)' };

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
  const { status, onboarded } = useAuth();
  const [update, setUpdate] = useState<UpdateRequiredError | null>(null);
  useEffect(() => onUpdateRequired(setUpdate), []);
  // Splash: тіл, сессия және «сәлемдесуді көрді ме» анықталғанша — бірінші экран бірден дұрыс ашылады
  // + каталог кэші жадқа оқылды (басты бет бос күтпейді); AsyncStorage оқуы — бірнеше мс, 1,5 с-тан артық күтпейміз
  const [primed, setPrimed] = useState(false);
  useEffect(() => { primeCamera(); }, []);
  useEffect(() => { void Promise.race([primeCatalog(), new Promise((r) => setTimeout(r, 1500))]).finally(() => setPrimed(true)); }, []);
  const booted = ready && status !== 'loading' && onboarded !== null && primed;
  // Күнде ашқандағы сәлем: ашылу экранындағы гүлдің өзі тіке қарап, қол бұлғайды; бет оның астында дайындала береді (brand/Opening.tsx)
  const reduce = useReducedMotion();
  // тек суық ашылуда: алғашқы таныстыруды жаңа бітірген адамға қайта ойнамайды
  const [known, setKnown] = useState<boolean | null>(null);
  if (booted && known === null) setKnown(onboarded === true);
  const greet = known === true && !reduce;
  const [greeted, setGreeted] = useState(false);
  // Ашылу экранын кім жасырады: күнде — сәлем қабаты (Opening), алғаш ашқанда — сәлемдесу беті (welcome) гүлі дайын болғанда, қалғанында — бірден.
  // Не болса да 1,5 секундтан артық тұрмайды.
  const path = usePathname();
  const stage = known === false && (path === '/' || path === '/welcome');
  const waits = !update && (greet || stage);
  useEffect(() => { if (booted && known !== null && !waits) hideSplash(); }, [booted, known, waits]);
  useEffect(() => { if (!booted) return; const id = setTimeout(hideSplash, 1500); return () => clearTimeout(id); }, [booted]);
  // Push: рұқсат бұрын берілсе — токенді серверге жаңарту; хабарламаны басқанда — тиісті бетке (lib/push.ts)
  useEffect(() => { if (status === 'signedIn') void syncPush(); }, [status]);
  // Пилот воронкасының «Ашты» сатысы + қосымша нұсқасы (Басқару · Терең талдау); қателер — H5 · K6
  useEffect(() => { if (status === 'signedIn') track('open', undefined, { platform: Platform.OS }); }, [status]);
  useEffect(() => (booted ? listenPushTaps() : undefined), [booted]);
  useEffect(() => (booted ? listenPushReceived() : undefined), [booted]);
  if (!booted) return null;
  if (update) return <UpdateRequired storeUrl={update.storeUrl} />;
  return (
    <>
      <StatusBar style={scheme === 'dark' || !onboarded || (greet && !greeted) ? 'light' : 'dark'} />
      {/* Беттер арасындағы өту: iOS — жүйенің өзінікі (оңнан сырғу, кез келген жерінен артқа сырғыту);
          Android — slide_from_right, 220 мс (Патша, 2026-12-01: «барынша тез»; бұрын 280) (кіргенде оңнан, шыққанда оңға — кері бағытта). Бұрынғы ios_from_right Android 10-да
          шығарда анимациясыз «секіретін» (Патша, 2026-11-30). Ұзақтығы 280 мс — жылдам әрі көзге тегіс. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: Platform.OS === 'android' ? 'slide_from_right' : 'default', animationDuration: 220, fullScreenGestureEnabled: true }}>
        {/* Табтар: сәлемдесуді көрмеген клиентті (tabs)/_layout өзі /welcome-ға бұрады (анық бағыт) */}
        <Stack.Screen name="(tabs)" />
        {/* Сәлемдесу (Figma 09) — аяқталған соң қайта ашылмайды */}
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="(onboarding)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Screen name="scanner" options={{ presentation: 'fullScreenModal', animation: 'fade', animationDuration: 120 }} />
        {/* Кіру (Figma 10): кез келген жерден ашылады, біткен соң next-ке оралады */}
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="playground" />
        <Stack.Screen name="flowers" />
        {/* 2-кезең: іздеу (Figma 14); ұсыныс/мекеме/пакет/хабарлама беттері — 3–5 кезеңдерде (әзірге белгі) */}
        <Stack.Screen name="search" options={{ animation: 'fade' }} />
        <Stack.Screen name="location" options={{ presentation: 'transparentModal', animation: 'fade' }} />
        {/* Ұсыныс беті (Патша, 2026-12-04: «қатып, дірілдеп ашылады… найзағайдай тез, қарапайым»): сырғу орнына қысқа fade — 140 мс,
            бет бірден орнында салынады, қатар қозғалатын қабат жоқ */}
        <Stack.Screen name="offer/[slug]" options={{ animation: 'fade', animationDuration: 140 }} />
        <Stack.Screen name="venue/[slug]" />
        <Stack.Screen name="pack/[id]" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="gift" />
        <Stack.Screen name="profile-edit" />
        <Stack.Screen name="cards" />
        <Stack.Screen name="purchases" />
        <Stack.Screen name="how" />
        <Stack.Screen name="terms" />
        <Stack.Screen name="savings" />
        <Stack.Screen name="bonus" />
        <Stack.Screen name="map" />
        <Stack.Screen name="notify-settings" />
        <Stack.Screen name="security" />
        <Stack.Screen name="help" />
        <Stack.Screen name="gifts" />
        <Stack.Screen name="gift-sent" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="gift-open/[code]" />
        <Stack.Screen name="receipt/[no]" />
        <Stack.Screen name="rebuy/[pack]" />
        <Stack.Screen name="rebuy-done" options={{ animation: 'fade', gestureEnabled: false }} />
        {/* Төлем нәтижесі: банк бетінен medeo://pay/<id> арқылы да ашылады */}
        <Stack.Screen name="pay/[id]" options={{ animation: 'fade', gestureEnabled: false }} />
        {/* 4-кезең: тапсырыс (Figma 16 O1), жоспарлау күнтізбесі (P1), билет / жоспар (O3, O4, P2) */}
        <Stack.Screen name="category/[kind]" />
        <Stack.Screen name="order/[pack]" />
        <Stack.Screen name="plan/[pack]" />
        <Stack.Screen name="ticket/[id]" options={{ animation: 'fade' }} />
      </Stack>
      {greet && !greeted ? <Opening onShown={hideSplash} onDone={() => setGreeted(true)} /> : null}
      {/* Duet 2 · 12: қосымша ашық тұрғанда келген хабар — өз баннеріміз */}
      <InAppBannerHost onOpen={openPushData} />
    </>
  );
}

export default function RootLayout() {
  // Inter 3.19 — Figma-дағы қаріптің дәл өзі (Патша, 2026-12-11): Google Fonts-тағы Inter 4.0 цифрлары мен кириллицасы басқаша (жол 2%-ға дейін тар).
  // Тек қолданылатын 4 салмақ, assets/fonts/ ішінде (OFL лицензиясы қасында).
  const [fontsLoaded, fontError] = useFonts({
    [fonts.regular]: require('../../assets/fonts/Inter-Regular.ttf'),
    [fonts.medium]: require('../../assets/fonts/Inter-Medium.ttf'),
    [fonts.semibold]: require('../../assets/fonts/Inter-SemiBold.ttf'),
    [fonts.bold]: require('../../assets/fonts/Inter-Bold.ttf'),
  });
  if (!fontsLoaded && !fontError) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Пернетақтаның нақты қозғалысы (3.7): бет пернетақтамен бірге, бір қозғалыспен жылжиды — Android-та да */}
        <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <LangProvider>
              <AuthProvider>
                <LocationProvider>
                <ToastProvider>
                  <ContextMenuProvider>
                    <Shell />
                  </ContextMenuProvider>
                </ToastProvider>
                </LocationProvider>
              </AuthProvider>
            </LangProvider>
          </ThemeProvider>
        </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
