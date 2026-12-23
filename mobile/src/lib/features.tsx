// Қосқыштарды экрандарда қолдану (дерегі — lib/feature-store.ts). Екі ғана жол бар:
// • useFeature('gifts') — батырма, жол, мәтін көрсету керек пе;
// • withFeature('gifts', Бет) — беттің өзі: өшірулі болса, қайдан ашылса да (сілтеме, хабарлама) Басты бетке апарады.
import { useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { AppState, View } from 'react-native';

import { useAppConfig } from '@/auth/api';
import { useTheme } from '@/theme/ThemeProvider';
import { featureStore, type Feature } from './feature-store';

export function useFeature(k: Feature): boolean {
  return useSyncExternalStore(featureStore.subscribe, () => featureStore.get(k));
}

/** Түбірде бір рет: серверден алу, қосымшаға қайта оралғанда жаңарту */
export function useKeepFeatures() {
  const qc = useQueryClient();
  const { data, isError, fetchStatus } = useAppConfig();
  const offline = isError || fetchStatus === 'paused';
  useEffect(() => { if (offline) featureStore.off(); else if (data) featureStore.set(data.features); }, [data, offline]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void qc.refetchQueries({ queryKey: ['app-config'], stale: true }); });
    return () => sub.remove();
  }, [qc]);
}

export function withFeature<P extends object>(k: Feature, Screen: ComponentType<P>) {
  return function Gated(props: P) {
    const { c } = useTheme();
    const on = useFeature(k);
    const known = useSyncExternalStore(featureStore.subscribe, featureStore.known);
    if (on) return <Screen {...props} />;
    // Суық ашылу, сервер әлі жауап бермеді: бос бет (бір сәт), сосын — бет не Басты бет
    return known ? <Redirect href="/" /> : <View style={{ flex: 1, backgroundColor: c.dBg }} testID="feature-wait" />;
  };
}
