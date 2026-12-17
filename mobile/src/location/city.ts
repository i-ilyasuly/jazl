// Таңдалған қала — барлық экранға ортақ: кірген клиентте сервердегі мәні (user.city), әйтпесе телефондағы prefs.city, ол да жоқ болса Қарағанды.
// Ауыстырғанда prefs-ке жазылады, кірген болса серверге де жіберіледі, ашық экрандар бірден жаңарады.
import { useEffect, useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { prefs } from '@/lib/prefs';
import { useRefetchLocalized } from '@/profile/api';

const DEFAULT = 'karaganda';
let local: string | null = null;
const subs = new Set<(v: string) => void>();
void prefs.get('city').then((v) => { if (v) { local = v; subs.forEach((f) => f(v)); } }).catch(() => undefined);

export function useCity(): [string, (key: string) => Promise<boolean>] {
  const { status, user, updateMe } = useAuth();
  const relocalize = useRefetchLocalized();
  const [mine, setMine] = useState(local);
  useEffect(() => { subs.add(setMine); return () => { subs.delete(setMine); }; }, []);
  const city = (status === 'signedIn' ? user?.city : null) ?? mine ?? DEFAULT;
  const set = async (key: string) => {
    local = key; subs.forEach((f) => f(key));
    await prefs.set('city', key);
    if (status !== 'signedIn') { relocalize(); return true; }
    try { await updateMe({ city: key }); relocalize(); return true; } catch { return false; }
  };
  return [city, set];
}
