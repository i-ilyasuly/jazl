// Қосымшаның жалғыз API данасы. Мекенжай: EXPO_PUBLIC_API_URL (жергілікті әзірлеу), әйтпесе өндірістік Cloud Run.
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { createApi, type UpdateRequiredError } from './client';
import { defaultTokenStore } from './session';

export const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://medeo-api-595435045772.europe-west3.run.app';
export const APP_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0';

type Listener<T> = (v: T) => void;
const signedOutListeners = new Set<Listener<string>>();
const updateListeners = new Set<Listener<UpdateRequiredError>>();
export const onSignedOut = (l: Listener<string>) => { signedOutListeners.add(l); return () => { signedOutListeners.delete(l); }; };
export const onUpdateRequired = (l: Listener<UpdateRequiredError>) => { updateListeners.add(l); return () => { updateListeners.delete(l); }; };

export const api = createApi({
  base: API_BASE,
  store: defaultTokenStore,
  platform: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web',
  version: APP_VERSION,
  onSignedOut: (r) => signedOutListeners.forEach((l) => l(r)),
  onUpdateRequired: (e) => updateListeners.forEach((l) => l(e)),
});

export { ApiError, NetworkError, UpdateRequiredError } from './client';
