// Таңдалған қала — барлық экранға ортақ: кірген клиентте сервердегі мәні (user.city), әйтпесе телефондағы prefs.city, ол да жоқ болса Қарағанды.
// Ауыстырғанда prefs-ке жазылады, кірген болса серверге де жіберіледі, ашық экрандар бірден жаңарады.
import { useEffect, useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { prefs } from '@/lib/prefs';
import { cityKey } from '@/onboarding/cities';
import { useRefetchLocalized } from '@/profile/api';

const DEFAULT = 'karaganda';
let local: string | null = null;
const subs = new Set<(v: string) => void>();
void prefs.get('city').then((v) => { if (v) { local = cityKey(v); subs.forEach((f) => f(local!)); } }).catch(() => undefined);

export function syncLocalCity(key: string) {
  const k = cityKey(key);
  local = k;
  subs.forEach((f) => f(k));
}

export function useCity(): [string, (key: string) => Promise<boolean>] {
  const { status, user, updateMe } = useAuth();
  const relocalize = useRefetchLocalized();
  const [mine, setMine] = useState(local);
  useEffect(() => { subs.add(setMine); return () => { subs.delete(setMine); }; }, []);
  const city = cityKey((status === 'signedIn' ? user?.city : null) ?? mine ?? DEFAULT);
  const set = async (key: string) => {
    const k = cityKey(key);
    syncLocalCity(k);
    await prefs.set('city', k);
    await prefs.set('cityChosen', '1');
    if (status !== 'signedIn') { relocalize(); return true; }
    try { await updateMe({ city: k }); void prefs.remove('cityChosen'); relocalize(); return true; } catch { return false; }
  };
  return [city, set];
}
