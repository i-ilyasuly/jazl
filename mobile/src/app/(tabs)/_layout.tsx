// Төрт таб + сканер батырмасы (Figma TabBar).
// Табтар арасы — анимациясыз, бірден (iOS қосымшаларындағыдай; Патша 2026-11-30: «баяу өтіп жатыр»).
// Шыны: таб-бар экрандардың сыртында салынады — Android-та нағыз бұлдыр (BlurTargetView) экран мазмұнын бұлдыратуы үшін
// таб-бар нысананың ішінде болмауы керек. Сондықтан Tabs-тың өз таб-бары бос, ал TabBar — нысананың жанында (қасиеттері көпір арқылы).
import { BlurTargetView } from 'expo-blur';
import { weakAndroid } from '@/ui/Glass';
import { Redirect, router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { TabBar } from '@/ui/TabBar';

function Bridge({ p, set }: { p: BottomTabBarProps; set: (p: BottomTabBarProps) => void }) {
  // Тек навигация күйі өзгергенде жаңартамыз (әр рендерде емес — шексіз цикл болмасын)
  useEffect(() => { set(p); }, [p.state, set]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function TabsLayout() {
  const { onboarded } = useAuth();
  const target = useRef<ComponentRef<typeof View>>(null);
  const [bar, setBar] = useState<BottomTabBarProps | null>(null);
  // Бірінші ашылу: сәлемдесу (Figma 09). Splash onboarded анықталғанша жасырылмайды — жыпылықтау жоқ.
  if (onboarded === false) return <Redirect href="/welcome" />;
  // Әлсіз Android-та бұлдыр жоқ — мазмұнды текстураға қосымша салу (BlurTargetView) да керек емес
  const Target = Platform.OS === 'android' && !weakAndroid ? BlurTargetView : View;
  return (
    <View style={{ flex: 1 }}>
      <Target ref={target} style={{ flex: 1 }}>
        <Tabs screenOptions={{ headerShown: false, animation: 'none', lazy: false }} tabBar={(p) => <Bridge p={p} set={setBar} />}>
          <Tabs.Screen name="index" />
          {/* Карта құрылғыда әлі расталмаған — алдын ала жүктемейміз (ашылғанда ғана) */}
          <Tabs.Screen name="map" options={{ lazy: true }} />
          <Tabs.Screen name="packs" />
          <Tabs.Screen name="profile" />
        </Tabs>
      </Target>
      {bar ? <TabBar {...bar} blurTarget={target} onScan={() => router.push('/scanner')} /> : null}
    </View>
  );
}
