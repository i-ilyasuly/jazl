import { money, plural, translate } from './index';

describe('i18n', () => {
  it('қазақша — кілттің өзі, орысша — сөздіктен', () => {
    expect(translate('kk', 'Пакеттерім')).toBe('Пакеттерім');
    expect(translate('ru', 'Пакеттерім')).toBe('Мои пакеты');
    expect(translate('ru', 'Сөздікте жоқ мәтін')).toBe('Сөздікте жоқ мәтін');
    // Мәнмәтінді кілт: қазақшада белгісіз, орысшада өз аудармасы
    expect(translate('kk', 'Жоспарлау|ctx:tile')).toBe('Жоспарлау');
    expect(translate('ru', 'Жоспарлау|ctx:tile')).toBe('План');
    expect(translate('ru', 'Жоспарлау')).toBe('Запланировать');
  });
  it('орыс көпше түрі (мини апптағыдай)', () => {
    expect([1, 2, 5, 11, 21, 22, 25, 111].map((n) => plural(n, 'день', 'дня', 'дней'))).toEqual(['день', 'дня', 'дней', 'дней', 'день', 'дня', 'дней', 'дней']);
    expect(translate('ru', '{0} күн қалды', [3])).toBe('Осталось 3 дня');
    expect(translate('kk', '{0} күн қалды', [3])).toBe('3 күн қалды');
    expect(translate('ru', '{0} ұсыныс', [21])).toBe('21 предложение');
  });
  it('ақша пішімі Figma-дағыдай', () => {
    expect(money(6000)).toBe('6 000 ₸');
    expect(money(1375)).toBe('1 375 ₸');
    expect(money(900)).toBe('900 ₸');
    expect(money(1234567)).toBe('1 234 567 ₸');
  });
});
