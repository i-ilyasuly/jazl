import { closedText, spacePromos } from './model';

// 2026-12-02 (сәрсенбі) Алматы уақыты = UTC+5
const at = (hhmm: string) => new Date(`2026-12-02T${hhmm}:00+05:00`);
const week = (open: string, close: string, offDow: number[] = []) => ({ days: Array.from({ length: 7 }, (_, i) => ({ on: !offDow.includes(i), open, close })) });

describe('closedText', () => {
  it('бүгін кейінірек ашылады', () => expect(closedText(week('10:00', '22:00'), 'kk', at('08:00'))).toBe('10:00-да ашылады'));
  it('ертең ашылады', () => expect(closedText(week('09:00', '22:00'), 'kk', at('23:00'))).toBe('Ертең 09:00-да ашылады'));
  it('жалғау: 08:30 → -да, 11:15 → -те, 12:00 → -де', () => {
    expect(closedText(week('08:30', '22:00'), 'kk', at('07:00'))).toBe('08:30-да ашылады');
    expect(closedText(week('11:15', '22:00'), 'kk', at('07:00'))).toBe('11:15-те ашылады');
    expect(closedText(week('12:00', '22:00'), 'kk', at('07:00'))).toBe('12:00-де ашылады');
  });
  it('демалыс күнін өткізеді (бейсенбі жабық → жұма)', () => expect(closedText(week('10:00', '20:00', [3]), 'kk', at('21:00'))).toBe('Жұма 10:00-да ашылады'));
  it('орысша', () => expect(closedText(week('10:00', '22:00'), 'ru', at('23:00'))).toBe('Откроется завтра в 10:00'));
  it('кесте жоқ — null', () => expect(closedText(null, 'kk', at('08:00'))).toBeNull());
});

describe('spacePromos', () => {
  const o = (id: string, promo: 'hot' | 'top' | null) => ({ id, promo });
  it('қатар «Ыстық» болмайды, бәрі сақталады', () => {
    const r = spacePromos([o('a', 'hot'), o('b', 'hot'), o('c', null), o('d', 'hot'), o('e', null)]);
    expect(r.map((x) => x.id)).toEqual(['a', 'c', 'b', 'e', 'd']);
    for (let i = 1; i < r.length; i++) expect(r[i].promo === 'hot' && r[i - 1].promo === 'hot').toBe(false);
    expect(r.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});
