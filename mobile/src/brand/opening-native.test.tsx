// Android: қабатты нативті код салады (modules/medeo-opening), JS тек «дайын» дейді
import { act, render, screen } from '@testing-library/react-native';

import { Opening, resetOpening } from './Opening';
import { opening } from './opening-store';

const mockNative = { up: true, let: (): void => undefined, calls: [] as boolean[] };
jest.mock('../../modules/medeo-opening', () => ({
  nativeOpening: {
    isUp: () => mockNative.up, isDark: () => false, setGreets: () => undefined, greetedAgo: () => 120,
    release: (stage: boolean) => { mockNative.calls.push(stage); return new Promise<void>((r) => { mockNative.let = r; }); },
  },
}));
beforeEach(() => { resetOpening(); mockNative.up = true; mockNative.calls = []; });

it('JS-тің өз қабаты салынбайды; дайын болғанда нативті қабат жіберіліп, ол кеткен соң ғана «gone» болады', async () => {
  await render(<Opening />);
  expect(screen.queryByTestId('opening', { includeHiddenElements: true })).toBeNull();
  expect(opening.get()).toBe('hold');
  expect(opening.isDark()).toBe(false);
  await act(async () => opening.release('app'));
  expect(mockNative.calls).toEqual([false]);
  expect(opening.get()).toBe('app'); // гүл әлі қол бұлғап тұр
  await act(async () => mockNative.let());
  expect(opening.get()).toBe('gone');
});

it('алғаш ашқан адамда қара сахнаға орын береді', async () => {
  await render(<Opening />);
  await act(async () => opening.release('stage'));
  expect(mockNative.calls).toEqual([true]);
});

it('жылы ашылуда (қабат жоқ) ештеңе күттірмейді', async () => {
  mockNative.up = false;
  await render(<Opening />);
  expect(opening.get()).toBe('gone');
  expect(mockNative.calls).toEqual([]);
});
