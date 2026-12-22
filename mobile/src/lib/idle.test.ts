// Жасырын беттер адам экранды түртіп жатқанда дайындалмайды
import { touchWatch, whenIdle } from './idle';

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(1_000_000); });
afterEach(() => { jest.useRealTimers(); });

it('саусақ тимесе — үзілістен кейін бірден', () => {
  const fn = jest.fn(); whenIdle(fn, 700);
  jest.advanceTimersByTime(699); expect(fn).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1); expect(fn).toHaveBeenCalledTimes(1);
});

it('түртіп жатса — тоқтағанынан 1,2 с өткенше күтеді', () => {
  const fn = jest.fn(); whenIdle(fn, 700);
  jest.advanceTimersByTime(600); touchWatch.onTouchMove();
  jest.advanceTimersByTime(1199); expect(fn).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1); expect(fn).toHaveBeenCalledTimes(1);
});

it('бет жабылса — шақырылмайды', () => {
  const fn = jest.fn(); whenIdle(fn, 700)();
  jest.advanceTimersByTime(5000); expect(fn).not.toHaveBeenCalled();
});
