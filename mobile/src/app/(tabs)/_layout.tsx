// Төрт таб + сканер батырмасы (Figma TabBar). Экрандар 2–5 кезеңдерде толтырылады.
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { TabBar } from '@/ui/TabBar';

export default function TabsLayout() {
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
