import { fmtFull, fmtNational, nationalDigits } from './phone';

/* Пайдаланушы өріске бір-бірлеп санды тергендегі әрекетті қайталайды. */
function type(keys: string) {
  let nat = '';
  for (const k of keys) nat = nationalDigits(fmtNational(nat) + k, nat);
  return nat;
}

describe('phone input', () => {
  it('typing 10 digits gives exactly those digits (no extra 7)', () => {
    expect(type('7012345678')).toBe('7012345678');
    expect(type('7777777777')).toBe('7777777777');
    expect(type('7071234567')).toBe('7071234567');
  });
  it('extra key on a full field does not shift digits', () => {
    expect(type('70123456789')).toBe('7012345678');
  });
  it('pasting a full number strips country code', () => {
    expect(nationalDigits('+7 701 234 56 78')).toBe('7012345678');
    expect(nationalDigits('87012345678')).toBe('7012345678');
    expect(nationalDigits('7012345678')).toBe('7012345678');
  });
  it('backspace works', () => {
    expect(nationalDigits('701 234 5', '70123456')).toBe('7012345');
  });
  it('formats', () => {
    expect(fmtFull('77012345678')).toBe('+7 701 234 56 78');
    expect(fmtFull('7')).toBe('+7');
  });
});
