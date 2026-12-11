// Төрт таб (Басты · Таңдаулы · Пакеттерім · Профиль) + ортада QR (Figma 02 «Навигация — 4-раунд»).
// Табтар арасы — анимациясыз, бірден (iOS қосымшаларындағыдай; Патша 2026-11-30: «баяу өтіп жатыр»).
// Таб-бар (2-раунд, 2026-12-10) — тұтас қалқымалы капсула, бұлдыр жоқ. Tabs-тың өз таб-бары бос, TabBar экрандардың үстінде (қасиеттері көпір арқылы).
import { Redirect, router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { TabBar } from '@/ui/TabBar';

function Bridge({ p, set }: { p: BottomTabBarProps; set: (p: BottomTabBarProps) => void }) {
  // Тек навигация күйі өзгергенде жаңартамыз (әр рендерде емес — шексіз цикл болмасын)
  useEffect(() => { set(p); }, [p.state, set]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function TabsLayout() {
  const { onboarded } = useAuth();
  const [bar, setBar] = useState<BottomTabBarProps | null>(null);
  // Бірінші ашылу: сәлемдесу (Figma 09). Splash onboarded анықталғанша жасырылмайды — жыпылықтау жоқ.
  if (onboarded === false) return <Redirect href="/welcome" />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Tabs screenOptions={{ headerShown: false, animation: 'none', lazy: false }} tabBar={(p) => <Bridge p={p} set={setBar} />}>
          <Tabs.Screen name="index" />
          {/* Навигация 4-раунд (2026-12-11): Карта табы алынды (карта — «Картада» батырмасынан), орнына Таңдаулы */}
          <Tabs.Screen name="favorites" />
          <Tabs.Screen name="packs" />
          <Tabs.Screen name="profile" />
        </Tabs>
      </View>
      {bar ? <TabBar {...bar} onScan={() => router.push('/scanner')} /> : null}
    </View>
  );
}
