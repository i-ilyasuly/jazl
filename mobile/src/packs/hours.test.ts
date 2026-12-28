// Жоспарлау уақыттары (Патша, 2026-12-25): сервер қабылдамайтын уақыт ұсынылмайды. Нәтиже телефон белдеуіне тәуелді емес (тест кез келген TZ-да өтеді).
import { rangeText, slotsFor, type SlotRules } from './hours';
import { unwall, wall } from './time';

const day = (iso: string) => { const d = wall(`${iso}T12:00:00+05:00`); d.setHours(0, 0, 0, 0); return d; };
const t = (iso: string, hm: string) => Date.parse(`${iso}T${hm}:00+05:00`);
const FAR = t('2027-12-31', '00:00'), NOW = t('2027-01-10', '08:00');
const week = { days: Array.from({ length: 7 }, (_, i) => ({ on: i !== 6, open: '10:00', close: '13:00' })) };
const R = (x: Partial<SlotRules> = {}): SlotRules => ({ hours: week, ...x });
const ok = (r: SlotRules, iso: string, until = FAR, now = NOW) => slotsFor(r, day(iso), until, now).filter((x) => x.ok).map((x) => x.time);

describe('жоспарлау уақыттары', () => {
  it('кесте: әр 30 минут, жабылардан 30 минут бұрынға дейін; демалыс күні — жоқ', () => {
    expect(ok(R(), '2027-01-15')).toEqual(['10:00', '10:30', '11:00', '11:30', '12:00', '12:30']);
    expect(ok(R(), '2027-01-17')).toEqual([]); // жексенбі
    expect(rangeText(R(), day('2027-01-15'))).toBe('10:00–13:00');
  });
  it('уақыт — Алматының сәті: 10:00 дегеніміз әрқашан +05:00', () => {
    expect(slotsFor(R(), day('2027-01-15'), FAR, NOW)[0].at.toISOString()).toBe('2027-01-15T05:00:00.000Z');
    const x = new Date('2027-01-15T19:45:00Z'); expect(wall(x).getDate()).toBe(16); expect(wall(x).getHours()).toBe(0); expect(unwall(wall(x)).getTime()).toBe(x.getTime());
  });
  it('мереке: жабық күн — бос; қысқартылған күн — өз сағатымен; 24/7 филиалда да жүреді', () => {
    const h = [{ name: 'Наурыз', from: '2027-01-14', to: '2027-01-15', closed: true }, { name: 'Қысқа күн', from: '2027-01-16', to: '2027-01-16', closed: false, open: '11:00', close: '12:00' }];
    expect(ok(R({ holidays: h }), '2027-01-15')).toEqual([]); expect(rangeText(R({ holidays: h }), day('2027-01-15'))).toBeNull();
    expect(ok(R({ holidays: h, hours: '247' }), '2027-01-16')).toEqual(['11:00', '11:30']);
  });
  it('уақытша жабық: ашылғанға дейінгісі таңдалмайды, кейінгісі — болады', () => {
    expect(ok(R({ closedUntil: '2027-01-15T06:00:00.000Z' }), '2027-01-15')).toEqual(['11:00', '11:30', '12:00', '12:30']);
  });
  it('орны толғаны көрінеді, бірақ таңдалмайды', () => {
    const s = slotsFor(R({ busy: ['2027-01-15T06:00:00.000Z'] }), day('2027-01-15'), FAR, NOW);
    expect(s.filter((x) => x.busy).map((x) => [x.time, x.ok])).toEqual([['11:00', false]]); expect(s).toHaveLength(6);
  });
  it('бос сағат пакеті: тек терезесі мен күндері', () => {
    const offPeak = { days: [5], from: '09:00', to: '11:30' }; // жұма
    expect(ok(R({ offPeak }), '2027-01-15')).toEqual(['10:00', '10:30', '11:00']); expect(ok(R({ offPeak }), '2027-01-14')).toEqual([]);
    expect(ok(R({ offPeak: { days: [5], from: '12:30', to: '24:00' } }), '2027-01-15')).toEqual(['12:30']);
  });
  it('бүгін кемі 1 сағаттан кейін; пакет мерзімінен кейінгісі жоқ', () => {
    expect(ok(R(), '2027-01-15', FAR, t('2027-01-15', '10:20'))).toEqual(['11:30', '12:00', '12:30']);
    expect(ok(R(), '2027-01-15', t('2027-01-15', '11:00'))).toEqual(['10:00', '10:30', '11:00']);
  });
  it('кестесіз немесе қате hours → бос тізім және null аралық', () => {
    expect(slotsFor({ hours: null }, day('2027-01-15'), FAR, NOW)).toEqual([]);
    expect(rangeText({ hours: null }, day('2027-01-15'))).toBeNull();
    expect(slotsFor({ hours: {} }, day('2027-01-15'), FAR, NOW)).toEqual([]);
  });
});
