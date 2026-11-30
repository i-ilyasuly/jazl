// Орналасу (Figma 21-C «Орналасу рұқсаты»): алдымен өз түсіндірмеміз, сосын жүйе сұрауы. Бас тартса — карта бәрібір ашылады,
// тек қашықтық көрсетілмейді, тізім А–Я бойынша. Түсіндірме бір рет көрсетіледі (prefs.locAsked); кейін жүйе баптауынан қосуға болады.
// Координата тек телефонда қолданылады — серверге жіберілмейді.
import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { prefs } from '@/lib/prefs';
import type { LatLng } from '@/catalog/model';

type Perm = 'unknown' | 'undetermined' | 'granted' | 'denied';
type Ctx = { perm: Perm; coords: LatLng | null; asked: boolean; request: () => Promise<boolean>; markAsked: () => void };
const LocCtx = createContext<Ctx | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [perm, setPerm] = useState<Perm>('unknown');
  const [coords, setCoords] = useState<LatLng | null>(null);
  const [asked, setAsked] = useState(true);

  const locate = useCallback(async () => {
    try {
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      if (last) setCoords({ lat: last.coords.latitude, lng: last.coords.longitude });
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCoords({ lat: p.coords.latitude, lng: p.coords.longitude });
    } catch { /* орналасу анықталмады — қашықтықсыз жұмыс істейміз */ }
  }, []);

  useEffect(() => {
    void prefs.get('locAsked').then((v) => setAsked(v === '1'));
    Location.getForegroundPermissionsAsync().then((r) => {
      const p: Perm = r.granted ? 'granted' : r.canAskAgain ? 'undetermined' : 'denied';
      setPerm(p);
      if (p === 'granted') void locate();
    }).catch(() => setPerm('denied'));
  }, [locate]);

  const markAsked = useCallback(() => { setAsked(true); void prefs.set('locAsked', '1'); }, []);
  const request = useCallback(async () => {
    markAsked();
    try {
      const r = await Location.requestForegroundPermissionsAsync();
      setPerm(r.granted ? 'granted' : 'denied');
      if (r.granted) { void locate(); return true; }
    } catch { setPerm('denied'); }
    return false;
  }, [locate, markAsked]);

  const value = useMemo(() => ({ perm, coords, asked, request, markAsked }), [perm, coords, asked, request, markAsked]);
  return <LocCtx.Provider value={value}>{children}</LocCtx.Provider>;
}

export function useLocation() {
  const v = useContext(LocCtx);
  if (!v) throw new Error('useLocation: LocationProvider жоқ');
  return v;
}
