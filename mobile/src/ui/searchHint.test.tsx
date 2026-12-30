// Басты беттегі іздеу жолағы: кеңес сөздері 3,2 с сайын ауысып отырады, іздеу беті сол сөзді алады, бет жабылса тоқтайды.
import { act, renderHook } from '@testing-library/react-native';

import { resetSearchHint, SEARCH_HINT_MS, SEARCH_HINTS, searchHint, useRotatingSearchHint } from './searchHint';

let mockReduce = false;
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated'),
  useReducedMotion: () => mockReduce,
}));

describe('Басты беттегі іздеу кеңестерінің ауысуы', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockReduce = false;
    resetSearchHint();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('3,2 секунд сайын келесі сөзге ауысып, айналып қайта басталады және searchHint() синхрондалады', async () => {
    const { result } = await renderHook(() => useRotatingSearchHint(true));
    expect(result.current).toEqual({ hint: SEARCH_HINTS[0], index: 0, moved: false });
    expect(searchHint()).toBe(SEARCH_HINTS[0]);

    await act(async () => { jest.advanceTimersByTime(SEARCH_HINT_MS); });
    expect(result.current).toEqual({ hint: SEARCH_HINTS[1], index: 1, moved: true });
    expect(searchHint()).toBe(SEARCH_HINTS[1]);

    await act(async () => { jest.advanceTimersByTime(SEARCH_HINT_MS * (SEARCH_HINTS.length - 1)); });
    expect(result.current.index).toBe(0);
    expect(result.current.hint).toBe(SEARCH_HINTS[0]);
  });

  it('бет көрінбей тұрса (active=false) не қимылды азайту қосулы болса — ауыспайды', async () => {
    const { result } = await renderHook(() => useRotatingSearchHint(false));
    await act(async () => { jest.advanceTimersByTime(SEARCH_HINT_MS * 3); });
    expect(result.current.index).toBe(0);

    mockReduce = true;
    const { result: reduced } = await renderHook(() => useRotatingSearchHint(true));
    await act(async () => { jest.advanceTimersByTime(SEARCH_HINT_MS * 3); });
    expect(reduced.current.index).toBe(0);
  });
});
