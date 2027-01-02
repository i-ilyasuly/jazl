// Төменгі мәзірдегі «Профиль» (Патша, 2026-12-26): кірген клиенттің өз суреті дөңгелек ішінде; суреті жоқ, қонақ не жүктелмеген сурет — бұрынғы белгіше
import { fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { TabBarView, TAB_ORDER } from './TabBar';

let mockAuth: { status: string; user: { photoUrl: string | null } | null } = { status: 'guest', user: null };
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn(), dismiss: jest.fn(), canDismiss: () => false } }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => mockAuth }));
jest.mock('expo-image', () => { const { View } = jest.requireActual('react-native'); return { Image: (p: object) => <View testID="face" {...p} /> }; });

const bar = () => render(
  <GestureHandlerRootView><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <ThemeProvider><LangProvider initial="kk"><TabBarView names={[...TAB_ORDER]} active={0} onTab={jest.fn()} onScan={jest.fn()} /></LangProvider></ThemeProvider>
  </SafeAreaProvider></GestureHandlerRootView>,
);
const PHOTO = 'https://lh3.googleusercontent.com/a/AAA=s256-c';

it('кірген, суреті бар — дөңгелекте өз суреті; батырманың аты «Профиль» болып қалады', async () => {
  mockAuth = { status: 'signedIn', user: { photoUrl: PHOTO } };
  await bar();
  expect(screen.getByTestId('tab-photo')).toBeTruthy();
  expect(screen.getByTestId('face').props.source).toEqual({ uri: PHOTO });
  expect(screen.getByLabelText('Профиль')).toBeTruthy();
});
it('қонақ не суреті жоқ — белгіше', async () => {
  for (const a of [{ status: 'guest', user: null }, { status: 'signedIn', user: { photoUrl: null } }, { status: 'loading', user: { photoUrl: PHOTO } }]) {
    mockAuth = a;
    const r = await bar();
    expect(screen.queryByTestId('tab-photo')).toBeNull();
    expect(screen.getByTestId('tab-profile')).toBeTruthy();
    await r.unmount();
  }
});
it('сурет жүктелмесе — бос дөңгелек емес, белгіше шығады', async () => {
  mockAuth = { status: 'signedIn', user: { photoUrl: PHOTO } };
  await bar();
  await fireEvent(screen.getByTestId('face'), 'error');
  expect(screen.queryByTestId('tab-photo')).toBeNull();
});
