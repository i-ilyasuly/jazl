// Тақырып: жүйе / жарық / қараңғы (Figma 23-бет P8 «Тақырып»). Таңдау құрылғыда сақталады (SecureStore емес — құпия емес дерек).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { prefs } from '@/lib/prefs';
import { palette, type Colors, type Scheme } from './tokens';

export type ThemeChoice = 'system' | 'light' | 'dark';
type Ctx = { scheme: Scheme; c: Colors; choice: ThemeChoice; setChoice: (v: ThemeChoice) => void };

const ThemeCtx = createContext<Ctx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [choice, setChoiceState] = useState<ThemeChoice>('system');
  useEffect(() => {
    prefs.get('theme').then((v) => { if (v === 'light' || v === 'dark' || v === 'system') setChoiceState(v); });
  }, []);
  const scheme: Scheme = choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice;
  const value = useMemo<Ctx>(() => ({
    scheme, c: palette[scheme], choice,
    setChoice: (v) => { setChoiceState(v); void prefs.set('theme', v); },
  }), [scheme, choice]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

/** Ішіндегі бет телефон тақырыбына қарамай әрдайым түнгі түспен салынады (сәлемдесудің «Қара сахнасы») */
export function DarkScope({ children }: { children: ReactNode }) {
  const v = useTheme();
  const value = useMemo<Ctx>(() => ({ ...v, scheme: 'dark', c: palette.dark }), [v]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme() {
  const v = useContext(ThemeCtx);
  if (!v) throw new Error('useTheme: ThemeProvider жоқ');
  return v;
}
