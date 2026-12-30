// «Пакетке не кіреді»: 40 үлгі жазылымның бәрі үш тілде, мекеме панельде жазған ұсыныс, ескі сервердің дерегі
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { unitWord } from '@/catalog/model';
import type { OfferDetails, SrvOffer } from '@/catalog/types';
import type { Lang } from '@/i18n';
import { offerContents } from './contents';

const demo = (JSON.parse(readFileSync(join(__dirname, '../../../backend/seed/demo.json'), 'utf8')) as { offers: SrvOffer[] }).offers;
const of = (o: SrvOffer, lang: Lang, units = o.units) => offerContents({ details: o.details, kind: o.kind, units, word: unitWord(o.unitName, units, lang), lang });
const bySlug = (s: string) => demo.find((o) => o.slug === s)!;
const own = (details: OfferDetails, kind: SrvOffer['kind'] = 'food', lang: Lang = 'kk') => offerContents({ details, kind, units: 4, word: 'донер', lang });

describe('«Пакетке не кіреді» мәтіні', () => {
  it('Патша бекіткен үлгі: латте мен шаштараз', () => {
    expect(of(bySlug('morning-coffee'), 'kk')).toEqual({ title: '10 кесе · Латте 300 мл', yes: ['Сүт таңдауыңызша: сиыр сүті, бадам сүті, сұлы сүті', 'Алып кету немесе орында', 'Шамамен 3–5 минут ішінде дайын'], no: ['Сироп кірмейді'] });
    expect(of(bySlug('always-neat'), 'kk')).toEqual({ title: '4 рет · Шаш қию, жуу және сәндеу', yes: ['Мойын қыру бағаға кіреді', 'Бір келу ≈ 45 минут'], no: ['Сақал түзету кірмейді'] });
    expect(of(bySlug('morning-coffee'), 'ru', 20)).toEqual({ title: '20 чашек · Латте 300 мл', yes: ['Молоко на выбор: коровье, миндальное, овсяное', 'С собой или на месте', 'Готово примерно за 3–5 минут'], no: ['Сироп не входит'] });
  });

  it.each(['kk', 'ru', 'en'] as const)('40 үлгі жазылым (%s): ✓ та, ✕ та бар, қайталанбайды, «кірмейді» ешқашан ✓ емес, тақырыбы бір жол', (lang) => {
    for (const o of demo) {
      const x = of(o, lang);
      expect({ slug: o.slug, no: x.no.length }).toEqual({ slug: o.slug, no: 1 });
      expect(x.yes.length).toBeGreaterThanOrEqual(1);
      expect(new Set([x.title, ...x.yes, ...x.no]).size).toBe(1 + x.yes.length + x.no.length);
      expect(x.yes.join('|')).not.toMatch(/кірмейді|не вход|not included/i);
      expect(x.title.length).toBeLessThanOrEqual(34);
      expect([x.title, ...x.yes, ...x.no].join('|')).not.toMatch(/undefined|null|\{\d\}|\s{2}/);
    }
  });

  it('мекеме панельде жазғаны: құрамының әр жолы ✓, «кірмейдісі» ✕, порциясы тақырыпта', () => {
    expect(own({ composition: 'Тауық еті, лаваш\n• Үй соусы', excludes: 'Сусын кірмейді\nФри кірмейді', portion: { value: 350, unit: 'g' } }))
      .toEqual({ title: '4 донер · 350 г', yes: ['Тауық еті, лаваш', 'Үй соусы'], no: ['Сусын кірмейді', 'Фри кірмейді'] });
    expect(own({ portion: { value: 0.4, unit: 'l' } }).title).toBe('4 донер · 0,4 л');
    expect(own({ portion: { value: 45, unit: 'min' } }, 'hair')).toEqual({ title: '4 донер', yes: ['Бір келу ≈ 45 мин'], no: [] });
    expect(own({ about: 'Тек сипаттама' })).toEqual({ title: '4 донер', yes: [], no: [] });
    expect(offerContents({ details: null, kind: 'food', units: 4, word: 'донер', lang: 'kk' })).toEqual({ title: '4 донер', yes: [], no: [] });
  });

  it('ұзын құрам тақырыпқа сыймаса — ✓ жолына түседі; латын атауы кіші әріпке айналмайды', () => {
    expect(own({ composition: 'Лаваш, тауық еті, көкөніс, үй соусы' })).toEqual({ title: '4 донер', yes: ['Лаваш, тауық еті, көкөніс, үй соусы'], no: [] });
    expect(own({ choices: [{ key: 'd', title: 'Сусын', items: ['Coca-Cola', 'Шай'] }] }).yes).toEqual(['Сусын таңдауыңызша: Coca-Cola, шай']);
  });

  it('ескі сервер: «кірмейді» жолы includes ішінде келсе де ✕ болады', () => {
    const old: OfferDetails = { includes: ['Латте 300 мл', { g: 'Сүтін таңдауға болады' }, 'Сироп кірмейді'], includesRu: ['Латте 300 мл', 'Сироп и добавки не входят'], includesEn: ['Latte', 'Syrup not included'] };
    expect(own(old, 'coffee')).toEqual({ title: '4 донер · Латте 300 мл', yes: ['Сүтін таңдауға болады'], no: ['Сироп кірмейді'] });
    expect(own(old, 'coffee', 'ru').no).toEqual(['Сироп и добавки не входят']);
    expect(own(old, 'coffee', 'en').no).toEqual(['Syrup not included']);
  });

  it('AUD-042: excludes ішіндегі регистрі бөлек қайталанулар алынып тасталады', () => {
    expect(own({ excludes: 'Сироп кірмейді\nсироп кірмейді\nСИРОП КІРМЕЙДІ' }).no).toEqual(['Сироп кірмейді']);
  });
});
