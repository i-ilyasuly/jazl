// Картаны қауіпсіз жүктеу: нативті модуль (react-native-maps) жинақта болмаса (мыс. Expo Go нұсқасында жоқ болса),
// импорт қатесі бүкіл қосымшаны құлатпауы үшін — талап етіп көреміз, болмаса карта беті тізім түрінде ғана ашылады.
// Android: Google Maps API кілті жинаққа енбесе (app.config.js → extra.androidMaps), MapView ашылған сәтте қосымша құлайды
// (P30 lite, 2026-12-01: «Картада» / «Карта» табы) — сондықтан кілтсіз жинақта карта тізім түрінде. Expo Go-ның өз кілті бар.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { ForwardRefExoticComponent, RefAttributes } from 'react';
import { Platform } from 'react-native';

import type { MapCanvasHandle, MapCanvasProps } from './types';

type Canvas = ForwardRefExoticComponent<MapCanvasProps & RefAttributes<MapCanvasHandle>>;
const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const androidKey = Boolean((Constants.expoConfig?.extra as { androidMaps?: boolean } | undefined)?.androidMaps);
const allowed = Platform.OS !== 'android' || expoGo || androidKey;
let impl: Canvas | null = null;
if (allowed) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    impl = (require('./MapCanvas') as { MapCanvas: Canvas }).MapCanvas;
  } catch { impl = null; }
}

export const MapCanvas = impl;
export const mapAvailable = impl !== null;
