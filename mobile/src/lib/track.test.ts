import { maskPii } from './track';
describe('maskPii (H5 · V4)', () => {
  it('нөмір мен email жасырылады, қалғаны қалады', () => {
    expect(maskPii('кофе 8 701 234 56 78')).toBe('кофе [phone]');
    expect(maskPii('a.b@mail.kz латте')).toBe('[email] латте');
    expect(maskPii('кофе 300 мл')).toBe('кофе 300 мл');
    expect(maskPii('10 кофе')).toBe('10 кофе');
    expect(maskPii('+7 701 234 5678')).toBe('[phone]');
    expect(maskPii('E2E Кофейня 58353')).toBe('E2E Кофейня 58353');
    expect(maskPii('Дом 12-45 2025')).toBe('Дом 12-45 2025');
  });
});
