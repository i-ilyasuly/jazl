import { dativeKk } from './kk';

describe('dativeKk', () => {
  it('үндестік заңы бойынша барыс жалғауы', () => {
    expect(dativeKk('Әсем')).toBe('Әсемге');
    expect(dativeKk('Айгерім')).toBe('Айгерімге');
    expect(dativeKk('Ерлан')).toBe('Ерланға');
    expect(dativeKk('Асқат')).toBe('Асқатқа');
    expect(dativeKk('Дәулет')).toBe('Дәулетке');
    expect(dativeKk('Аружан')).toBe('Аружанға');
    expect(dativeKk('Нұрсұлтан')).toBe('Нұрсұлтанға');
  });
  it('латынша есімге жалғау жалғанбайды', () => {
    expect(dativeKk('Alex')).toBeNull();
    expect(dativeKk('')).toBeNull();
  });
});
