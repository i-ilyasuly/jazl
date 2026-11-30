import { displayPhone, formatNational, isComplete, nationalDigits, toE164 } from './phone';

describe('телефон нөмірі', () => {
  it('теру кезінде пішімделеді', () => {
    expect(formatNational('7')).toBe('7');
    expect(formatNational('7012')).toBe('701 2');
    expect(formatNational('70123445')).toBe('701 234 45');
    expect(formatNational('7012344512')).toBe('701 234 45 12');
  });
  it('көшіріп қойылған нөмір: +7, 8, бос орын, жақша', () => {
    expect(nationalDigits('+7 (701) 234-45-12')).toBe('7012344512');
    expect(nationalDigits('87012344512')).toBe('7012344512');
    expect(nationalDigits('7012344512999')).toBe('7012344512');
  });
  it('толықтығы: 10 цифр және 7-ден басталады (ұялы)', () => {
    expect(isComplete('7012344512')).toBe(true);
    expect(isComplete('701234451')).toBe(false);
    expect(isComplete('6012344512')).toBe(false);
  });
  it('серверге және экранға', () => {
    expect(toE164('7012344512')).toBe('+77012344512');
    expect(displayPhone('7012344512')).toBe('+7 701 234 45 12');
  });
});
