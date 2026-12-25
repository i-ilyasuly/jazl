// Құпия емес баптаулар (тіл, тақырып, қала, сәлемдесуді көрді ме, соңғы іздеулер, каталог кэші, орналасу сұралды ма). Құпиялар (refresh токен) — тек api/session.ts → SecureStore.
// H5 · S3 (2026-12-06): клиенттің Kaspi нөмірі (kaspiPhone) — жеке дерек, AsyncStorage-те емес, SecureStore-да (Keychain/Keystore, сақтық көшірмеге түспейді).
// H5 · S5: шыққанда жеке кілттер (нөмір, соңғы іздеулер, жасырылған хабарламалар, биометрия белгісі, пакеттер көшірмесі) өшіріледі — clearPersonal().
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

type Keys = { me: string; theme: string; lang: string; city: string; cityChosen: string; onboarded: string; recentSearches: string; catalog: string; locAsked: string; rateHidden: string; kaspiPhone: string; bio: string; bioSet: string; inboxHidden: string; packsCache: string; /** осы телефонда бұрын кірген аккаунт болды ма (шыққанда да қалады) */ hadAccount: string; /** қай жарнамадан келді {s, at} (lib/source.ts) */ source: string; /** Google Play орнату коды оқылды */ sourceRead: string; /** Telegram-да растап жатқан сәттің бір реттік кілті (PKCE) */ tgLogin: string; /** қосымша мүмкіндіктер: {at, v} (lib/feature-store.ts) */ features: string; /** кіру батырмаларының кэші (құпия емес, auth/api.ts) */ authCfg: string };
const P = 'medeo.';
const SECURE = new Set<keyof Keys>(['kaspiPhone', 'me', 'tgLogin']); // me — соңғы профиль (аты, нөмірі): ашылғанда серверді күтпеу үшін
const native = Platform.OS === 'ios' || Platform.OS === 'android';
const sk = (k: string) => `medeo.p.${k}`; // SecureStore кілтінде тек [A-Za-z0-9._-]
const SOPT: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
/** Аккаунтқа тиесілі кілттер — шыққанда өшеді (тіл, тақырып, қала, каталог кэші қалады) */
const PERSONAL: (keyof Keys)[] = ['me', 'kaspiPhone', 'recentSearches', 'inboxHidden', 'rateHidden', 'bioSet', 'packsCache', 'cityChosen'];

export const prefs = {
  async get<K extends keyof Keys>(k: K): Promise<string | null> {
    if (native && SECURE.has(k)) {
      try {
        const v = await SecureStore.getItemAsync(sk(k), SOPT);
        if (v != null) return v;
        // Ескі нұсқадан көшіру: AsyncStorage → SecureStore, ашық көшірме өшіріледі
        const old = await AsyncStorage.getItem(P + k);
        if (old != null) { await SecureStore.setItemAsync(sk(k), old, SOPT); await AsyncStorage.removeItem(P + k); }
        return old;
      } catch { return null; }
    }
    try { return await AsyncStorage.getItem(P + k); } catch { return null; }
  },
  async set<K extends keyof Keys>(k: K, v: string): Promise<void> {
    if (native && SECURE.has(k)) { try { await SecureStore.setItemAsync(sk(k), v, SOPT); } catch { /* сақталмаса — тек осы сессияда */ } return; }
    try { await AsyncStorage.setItem(P + k, v); } catch { /* сақтау сәтсіз болса — тек осы сессияда */ }
  },
  async remove<K extends keyof Keys>(k: K): Promise<void> {
    if (native && SECURE.has(k)) { try { await SecureStore.deleteItemAsync(sk(k), SOPT); } catch { /* жоқ */ } }
    try { await AsyncStorage.removeItem(P + k); } catch { /* жоқ */ }
  },
  /** H5 · S5: шыққанда — аккаунтқа тиесілі жергілікті деректер */
  async clearPersonal(): Promise<void> {
    await Promise.all(PERSONAL.map((k) => prefs.remove(k)));
  },
};
