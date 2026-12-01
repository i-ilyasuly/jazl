// Құпия емес баптаулар (тіл, тақырып, қала, сәлемдесуді көрді ме, соңғы іздеулер, каталог кэші, орналасу сұралды ма). Құпиялар (refresh токен) — тек api/session.ts → SecureStore.
import AsyncStorage from '@react-native-async-storage/async-storage';

type Keys = { theme: string; lang: string; city: string; onboarded: string; recentSearches: string; catalog: string; locAsked: string; rateHidden: string; kaspiPhone: string; bio: string; inboxHidden: string };
const P = 'medeo.';

export const prefs = {
  async get<K extends keyof Keys>(k: K): Promise<string | null> {
    try { return await AsyncStorage.getItem(P + k); } catch { return null; }
  },
  async set<K extends keyof Keys>(k: K, v: string): Promise<void> {
    try { await AsyncStorage.setItem(P + k, v); } catch { /* сақтау сәтсіз болса — тек осы сессияда */ }
  },
  async remove<K extends keyof Keys>(k: K): Promise<void> {
    try { await AsyncStorage.removeItem(P + k); } catch { /* жоқ */ }
  },
};
