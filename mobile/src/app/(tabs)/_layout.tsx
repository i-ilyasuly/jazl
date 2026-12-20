// Төрт таб (Басты · Таңдаулы · Пакеттерім · Профиль) + ортада QR (Figma 02 «Навигация — 4-раунд»).
// Табтар арасы — анимациясыз, бірден (iOS қосымшаларындағыдай; Патша 2026-11-30: «баяу өтіп жатыр»).
// Таб-бар (2-раунд, 2026-12-10) — тұтас қалқымалы капсула, бұлдыр жоқ. Tabs-тың өз таб-бары бос, TabBar экрандардың үстінде (қасиеттері көпір арқылы).
// Жылдамдық (Патша, 2026-12-20: «батырма бірден ауысады, бет кейін келеді»): бұрын көпір қасиеттерді осы макеттің күйіне жазатын —
// әр таб ауысқанда бүкіл макет (Tabs + төрт беттің бәрі, lazy=false) екінші рет қайта салынатын, оның үстіне screenOptions пен tabBar
// әр рендерде жаңа нысан еді. Енді қасиеттер шағын сыртқы қоймада, оны тек TabBar оқиды; макет пен беттер қайта салынбайды.
import { Redirect, router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useSyncExternalStore } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { TabBar } from '@/ui/TabBar';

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
const OPTIONS = { headerShown: false, animation: 'none', lazy: false } as const;
const openScan = () => router.push('/scanner');

function BarHost() {
  const bar = useSyncExternalStore(barStore.sub, barStore.get, barStore.get);
  return bar ? <TabBar {...bar} onScan={openScan} /> : null;
}

export default function TabsLayout() {
  const { onboarded } = useAuth();
  // Бірінші ашылу: сәлемдесу (Figma 09). Splash onboarded анықталғанша жасырылмайды — жыпылықтау жоқ.
  if (onboarded === false) return <Redirect href="/welcome" />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Tabs screenOptions={OPTIONS} tabBar={renderBar}>
          <Tabs.Screen name="index" />
          {/* Навигация 4-раунд (2026-12-11): Карта табы алынды (карта — «Картада» батырмасынан), орнына Таңдаулы */}
          <Tabs.Screen name="favorites" />
          <Tabs.Screen name="packs" />
          <Tabs.Screen name="profile" />
        </Tabs>
      </View>
      <BarHost />
    </View>
  );
}
