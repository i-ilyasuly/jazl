// Сессия токендерін сақтау. Нативте — SecureStore (Keychain / Keystore), вебте (тек әзірлеу/скриншот) және тестте — жадта.
// Сақталатыны бэкендтің Tokens пішімі (backend/src/auth/native.ts): accessToken, accessExpiresAt, refreshToken, refreshExpiresAt.
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { memoryTokenStore, type TokenStore, type Tokens } from './tokens';
export { memoryTokenStore, type TokenStore, type Tokens };

const KEY = 'medeo.session.v1';

const isTokens = (v: unknown): v is Tokens =>
  !!v && typeof v === 'object' && ['accessToken', 'accessExpiresAt', 'refreshToken', 'refreshExpiresAt'].every((k) => typeof (v as Record<string, unknown>)[k] === 'string');

export const secureTokenStore: TokenStore = {
  async load() {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      const v: unknown = raw ? JSON.parse(raw) : null;
      return isTokens(v) ? v : null;
    } catch { return null; }
  },
  async save(t) {
    // Құрылғы құлпы ашылғаннан кейін ғана оқылады; iCloud-қа көшірілмейді
    await SecureStore.setItemAsync(KEY, JSON.stringify(t), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  },
  async clear() {
    try { await SecureStore.deleteItemAsync(KEY); } catch { /* жоқ */ }
  },
};


/** Платформаға сай қойма: вебте SecureStore жоқ — жадта (бет жабылса — шығады) */
export const defaultTokenStore: TokenStore = Platform.OS === 'web' ? memoryTokenStore() : secureTokenStore;
