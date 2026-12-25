// Кіру күйі (1-кезең). Figma бойынша сәлемдесу (тіл → қала → шарттар) біткен соң клиент Басты бетке ҚОНАҚ ретінде өтеді;
// кіру тек қажет кезде сұралады (сатып алу, пакеттер, профиль) — requireAuth(next).
// • status: loading (қоймадан оқылып жатыр) | guest | signedIn
// • onboarded: сәлемдесу аяқталды ма (prefs) — splash жасырылмас бұрын анықталады
// • Кірген соң: таңдалған тіл мен қала серверге жазылады (PATCH /v1/me — бот/push хабарламаларының тілі осыдан), кэш тазаланады
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { api, ApiError, NetworkError, onSignedOut } from '@/api';
import type { Tokens } from '@/api/tokens';
import { useT, type Lang } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { syncLocalCity } from '@/location/city';
import { cityKey } from '@/onboarding/cities';
import { clearPacks } from '@/packs/cache';

export type Notify = { expiry: boolean; rating: boolean; offers: boolean; promo: boolean };
/** phone, telegram, notify — сервердің жаңа нұсқасынан (ескі серверде жоқ болуы мүмкін — сондықтан міндетті емес) */
export type User = { id: string; firstName: string; lastName: string | null; username: string | null; photoUrl: string | null; lang: Lang | null; city: string | null; hasPin: boolean;
  phone?: string | null; telegram?: boolean; notify?: Notify };
export type MePatch = { firstName?: string; lastName?: string | null; lang?: Lang; city?: string; notify?: Partial<Notify> };
type Status = 'loading' | 'guest' | 'signedIn';
type Ctx = {
  status: Status;
  user: User | null;
  onboarded: boolean | null;
  finishOnboarding: () => Promise<void>;
  signIn: (session: Tokens, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  /** PATCH /v1/me: жауап келгенше-ақ жергілікті күй жаңарады (сәтсіз болса — кері қайтады) */
  updateMe: (p: MePatch) => Promise<void>;
  /** Аккаунт жойылды не сессия біржола жабылды — жергілікті тазалау */
  forget: () => Promise<void>;
  /** Кіру керек әрекет: кірген болса — true, әйтпесе кіру бетін ашып false қайтарады (кейін next-ке оралады) */
  requireAuth: (next?: string) => boolean;
};

const AuthCtx = createContext<Ctx | null>(null);

async function readMe(): Promise<User | null> {
  try { const u = JSON.parse((await prefs.get('me')) ?? 'null') as User | null; return u && typeof u.id === 'string' ? u : null; } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { lang } = useT();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    let session = true;
    (async () => {
      // Ашылу серверді КҮТПЕЙДІ (Патша, 2026-12-22): телефондағы сессия мен соңғы профиль бойынша бірден кіреміз, жаңасы фонда келеді
      const [seen, has, last] = await Promise.all([prefs.get('onboarded'), api.hasSession(), readMe()]);
      if (!alive) return;
      setOnboarded(seen === '1');
      if (!has) { setStatus('guest'); return; }
      if (last) setUser(last);
      setStatus('signedIn');
      try {
        const r = await api.get<{ user: User }>('/v1/me');
        if (alive && session) setUser(r.user);
      } catch (e) {
        // Желі жоқ, сервер қатесі — кірген күйінде қаламыз; сессия жарамсыз (401) — қонақ
        if (!alive || e instanceof NetworkError || (e instanceof ApiError && e.status >= 500)) return;
        setUser(null); setStatus('guest'); void prefs.remove('me');
      }
    })();
    const off = onSignedOut(() => { session = false; clearPacks(); setUser(null); setStatus('guest'); qc.clear(); void prefs.clearPersonal(); /* H5 · S5 */ });
    return () => { alive = false; off(); };
  }, [qc]);

  useEffect(() => { if (user) { void prefs.set('me', JSON.stringify(user)); void prefs.set('hadAccount', '1'); } }, [user]);

  const finishOnboarding = useCallback(async () => { await prefs.set('onboarded', '1'); setOnboarded(true); }, []);

  const signIn = useCallback(async (session: Tokens, u: User) => {
    await api.setSession(session);
    qc.clear();
    setUser(u);
    setStatus('signedIn');
    // Сәлемдесуде таңдалған тіл мен қаланы аккаунтқа жазамыз (ескі аккаунт қаласын онбординг әдепкісі өшірмейді — 47-құжат №18)
    const [city, chosen] = await Promise.all([prefs.get('city'), prefs.get('cityChosen')]);
    const patch: Record<string, string> = {};
    if (u.lang !== lang) patch.lang = lang;
    if (u.city && chosen !== '1') {
      const k = cityKey(u.city);
      syncLocalCity(k);
      void prefs.set('city', k);
    } else if (city && cityKey(u.city) !== cityKey(city)) {
      patch.city = cityKey(city);
    }
    if (Object.keys(patch).length) {
      api.request<{ user: User }>('/v1/me', { method: 'PATCH', body: patch })
        .then((r) => { setUser(r.user); if (chosen === '1') void prefs.remove('cityChosen'); })
        .catch(() => undefined);
    } else if (chosen === '1') {
      void prefs.remove('cityChosen');
    }
  }, [qc, lang]);

  const signOut = useCallback(async () => { await api.logout(); }, []);

  const updateMe = useCallback(async (p: MePatch) => {
    const prev = user;
    if (prev) setUser({ ...prev, ...p, notify: p.notify && prev.notify ? { ...prev.notify, ...p.notify } : prev.notify } as User);
    // Бос p — тек серверден қайта оқу (мыс. PIN қойылғаннан кейін hasPin)
    try { const r = Object.keys(p).length ? await api.request<{ user: User }>('/v1/me', { method: 'PATCH', body: p }) : await api.get<{ user: User }>('/v1/me'); setUser(r.user); } catch (e) { setUser(prev); throw e; }
  }, [user]);

  const forget = useCallback(async () => { await api.logout(); }, []); // сервер сессияны жойған — logout жергілікті тазалайды

  const requireAuth = useCallback((next?: string) => {
    if (status === 'signedIn') return true;
    if (status === 'loading') return false; // сессия әлі оқылып жатыр — кіру бетіне бұрмаймыз
    router.push({ pathname: '/login', params: next ? { next } : {} });
    return false;
  }, [status]);

  const value = useMemo<Ctx>(() => ({ status, user, onboarded, finishOnboarding, signIn, signOut, updateMe, forget, requireAuth }), [status, user, onboarded, finishOnboarding, signIn, signOut, updateMe, forget, requireAuth]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const v = useContext(AuthCtx);
  if (!v) throw new Error('useAuth: AuthProvider жоқ');
  return v;
}
