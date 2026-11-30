import { parseTgReturn } from './telegram';

const H = 'a'.repeat(64);
describe('Telegram қайту сілтемесі', () => {
  it('7 өріс алынады, сандар — сан', () => {
    const d = parseTgReturn(`medeo://auth/telegram?id=123&first_name=%D0%90%D0%B9%D0%B3%D0%B5%D1%80%D1%96%D0%BC&username=aigerim&auth_date=1800000000&hash=${H}&evil=1`);
    expect(d).toEqual({ id: 123, first_name: 'Айгерім', username: 'aigerim', auth_date: 1800000000, hash: H });
  });
  it('hash жоқ не бұрыс — null', () => {
    expect(parseTgReturn('medeo://auth/telegram?id=1&first_name=A&auth_date=1')).toBeNull();
    expect(parseTgReturn('medeo://auth/telegram?id=1&first_name=A&auth_date=1&hash=zz')).toBeNull();
    expect(parseTgReturn(`medeo://auth/telegram?id=x&first_name=A&auth_date=1&hash=${H}`)).toBeNull();
  });
});
