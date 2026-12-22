// Ашылу серверді күтпейді: телефондағы сессия мен соңғы профиль бойынша бірден кіреді, жаңасы фонда келеді
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ApiError, NetworkError } from '@/api';
import { LangProvider } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { AuthProvider, useAuth } from './AuthProvider';

const mockGet = jest.fn(), mockHas = jest.fn();
let mockOut: (() => void) | null = null;
jest.mock('@/api', () => ({ ...jest.requireActual('@/api'), api: { get: (...a: unknown[]) => mockGet(...a), hasSession: () => mockHas(), request: jest.fn(async () => ({})), setSession: jest.fn(), logout: jest.fn() }, onSignedOut: (f: () => void) => { mockOut = f; return () => undefined; } }));
jest.mock('expo-secure-store', () => {
  const m = new Map<string, string>();
  return { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async (k: string) => m.get(k) ?? null, setItemAsync: async (k: string, v: string) => { m.set(k, v); }, deleteItemAsync: async (k: string) => { m.delete(k); } };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const me = (firstName: string) => ({ id: 'u1', firstName, lastName: null, username: null, photoUrl: null, lang: 'kk', city: 'karaganda' });
const Probe = () => { const { status, user } = useAuth(); return <Text>{`${status}:${user?.firstName ?? '-'}`}</Text>; };
const open = () => render(<QueryClientProvider client={new QueryClient()}><LangProvider initial="kk"><AuthProvider><Probe /></AuthProvider></LangProvider></QueryClientProvider>);
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
beforeEach(async () => { mockGet.mockReset(); mockHas.mockReset().mockResolvedValue(true); await prefs.set('me', JSON.stringify(me('Айгерім'))); });

it('сервер жауап бермей тұрса да, соңғы профильмен кірген күйде ашылады', async () => {
  mockGet.mockReturnValue(new Promise(() => undefined));
  await open(); await flush();
  expect(screen.getByText('signedIn:Айгерім')).toBeTruthy();
});
it('сервер жауабы келгенде профиль жаңарады әрі телефонға сақталады', async () => {
  mockGet.mockResolvedValue({ user: me('Айгерім Жаңа') });
  await open(); await flush();
  expect(screen.getByText('signedIn:Айгерім Жаңа')).toBeTruthy();
  expect(JSON.parse((await prefs.get('me'))!).firstName).toBe('Айгерім Жаңа');
});
it('интернет жоқ болса — кірген күйінде қалады', async () => {
  mockGet.mockRejectedValue(new NetworkError());
  await open(); await flush();
  expect(screen.getByText('signedIn:Айгерім')).toBeTruthy();
});
it('сессия жарамсыз болса — қонақ, сақталған профиль өшеді', async () => {
  mockGet.mockRejectedValue(new ApiError(401, 'unauthorized'));
  await open(); await flush();
  expect(screen.getByText('guest:-')).toBeTruthy();
  expect(await prefs.get('me')).toBeNull();
});
it('шыққаннан кейін кешігіп келген жауап профильді қайтармайды', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockGet.mockReturnValue(new Promise((r) => { answer = r; }));
  await open(); await flush();
  await act(async () => { mockOut?.(); });
  await act(async () => { answer({ user: me('Кешіккен') }); });
  await flush();
  expect(screen.getByText('guest:-')).toBeTruthy();
});
it('сессиясы жоқ адам — қонақ, серверге сұрау кетпейді', async () => {
  mockHas.mockResolvedValue(false);
  await open(); await flush();
  expect(screen.getByText('guest:-')).toBeTruthy();
  expect(mockGet).not.toHaveBeenCalled();
});
