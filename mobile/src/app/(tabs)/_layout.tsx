// Төрт таб (Басты · Таңдаулы · Пакеттерім · Профиль) + ортада QR (Figma 02 «Навигация — 4-раунд»).
// Табтар арасы — анимациясыз, бірден (iOS қосымшаларындағыдай; Патша 2026-11-30: «баяу өтіп жатыр»).
// Таб-бар (2-раунд, 2026-12-10) — тұтас қалқымалы капсула, бұлдыр жоқ. Tabs-тың өз таб-бары бос, TabBar экрандардың үстінде (қасиеттері көпір арқылы).
// Ашылу (Патша бейнесі, 2026-12-23: «анимация қатып-қатып болып жатыр»): бұрын төрт бет те қосымша ашылған сәтте, ашылу гүлінің астында
// бірден салынатын (lazy=false) — телефонның негізгі ағыны 2 секундтай бос болмайтын. Енді тек ашылған бет салынады; қалғандары адам кіріп,
// экранға тимей тұрғанда бір-бірлеп дайындалады, сондықтан батырма бұрынғыдай бірден ауысады. Дайындалмаған бет басылса — сол сәтте салынады.
// Жылдамдық (Патша, 2026-12-20: «батырма бірден ауысады, бет кейін келеді»): бұрын көпір қасиеттерді осы макеттің күйіне жазатын —
// әр таб ауысқанда бүкіл макет (Tabs + төрт беттің бәрі, lazy=false) екінші рет қайта салынатын, оның үстіне screenOptions пен tabBar
// әр рендерде жаңа нысан еді. Енді қасиеттер шағын сыртқы қоймада, оны тек TabBar оқиды; макет пен беттер қайта салынбайды.
import { Redirect, router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useOpening } from '@/brand/openingStore';
import { touchWatch, whenIdle } from '@/lib/idle';
import { TabBar } from '@/ui/layout/TabBar';

// Таб-бар қасиеттерінің қоймасы (тек TabBar жазылады)
let barProps: BottomTabBarProps | null = null;
const subs = new Set<() => void>();
const barStore = {
  set(p: BottomTabBarProps) { barProps = p; subs.forEach((f) => f()); },
  sub(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  get: () => barProps,
};

function Bridge({ p }: { p: BottomTabBarProps }) {
  // Тек навигация күйі өзгергенде жаңартамыз (әр рендерде емес — шексіз цикл болмасын)
  useEffect(() => { barStore.set(p); }, [p.state]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
const renderBar = (p: BottomTabBarProps) => <Bridge p={p} />;
const OPTIONS = { headerShown: false, animation: 'none' } as const;
const LAZY = { lazy: true } as const, READY = { lazy: false } as const;
/** Ашылған соң алғашқы бет дайындалғанша, сосын әр келесісіне дейінгі үзіліс, мс */
const WARM_FIRST = 1500, WARM_NEXT = 700;
/** Жасырын табтардың нешеуі дайындалды (0–3) */
function useWarm(on: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => (on && n < 3 ? whenIdle(() => setN(n + 1), n ? WARM_NEXT : WARM_FIRST) : undefined), [on, n]);
  return n;
}
const openScan = () => router.push('/scanner');

function BarHost() {
  const bar = useSyncExternalStore(barStore.sub, barStore.get, barStore.get);
  return bar ? <TabBar {...bar} onScan={openScan} /> : null;
}

export default function TabsLayout() {
  const { onboarded } = useAuth();
  const warm = useWarm(useOpening() === 'gone' && onboarded === true);
  // Бірінші ашылу: сәлемдесу (Figma 09). Splash onboarded анықталғанша жасырылмайды — жыпылықтау жоқ.
  if (onboarded === false) return <Redirect href="/welcome" />;
  return (
    <View style={{ flex: 1 }} {...touchWatch}>
      <View style={{ flex: 1 }}>
        <Tabs screenOptions={OPTIONS} tabBar={renderBar}>
          <Tabs.Screen name="index" />
          {/* Навигация 4-раунд (2026-12-11): Карта табы алынды (карта — «Картада» батырмасынан), орнына Таңдаулы */}
          <Tabs.Screen name="favorites" options={warm > 1 ? READY : LAZY} />
          {/* Ең жиі ашылатыны — бірінші дайындалады */}
          <Tabs.Screen name="packs" options={warm > 0 ? READY : LAZY} />
          <Tabs.Screen name="profile" options={warm > 2 ? READY : LAZY} />
        </Tabs>
      </View>
      <BarHost />
    </View>
  );
}
