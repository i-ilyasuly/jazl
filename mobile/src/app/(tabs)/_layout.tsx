// Төрт таб + сканер батырмасы (Figma TabBar). Экрандар 2–5 кезеңдерде толтырылады.
import { Redirect, router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { useAuth } from '@/auth/AuthProvider';
import { TabBar } from '@/ui/TabBar';

export default function TabsLayout() {
  const { onboarded } = useAuth();
  // Бірінші ашылу: сәлемдесу (Figma 09). Splash onboarded анықталғанша жасырылмайды — жыпылықтау жоқ.
  if (onboarded === false) return <Redirect href="/welcome" />;
  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'fade' }}
      tabBar={(p) => <TabBar {...p} onScan={() => router.push('/scanner')} />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="map" />
      <Tabs.Screen name="packs" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
