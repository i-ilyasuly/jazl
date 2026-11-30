// Картаны қауіпсіз жүктеу: нативті модуль (react-native-maps) жинақта болмаса (мыс. Expo Go нұсқасында жоқ болса),
// импорт қатесі бүкіл қосымшаны құлатпауы үшін — талап етіп көреміз, болмаса карта беті тізім түрінде ғана ашылады.
import type { ForwardRefExoticComponent, RefAttributes } from 'react';

import type { MapCanvasHandle, MapCanvasProps } from './types';

type Canvas = ForwardRefExoticComponent<MapCanvasProps & RefAttributes<MapCanvasHandle>>;
let impl: Canvas | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  impl = (require('./MapCanvas') as { MapCanvas: Canvas }).MapCanvas;
} catch { impl = null; }

export const MapCanvas = impl;
export const mapAvailable = impl !== null;
