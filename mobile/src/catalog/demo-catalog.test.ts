// 40 үлгі карточка (backend/seed/demo.json, Патша 2026-12-27) қосымша сөздігімен: үш тілде де дұрыс оқылады, бөтен сөз клиентке шықпайды.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PRODUCTS, UNIT_EN, UNIT_RU } from './dict';
import { productLine, unitWord } from './model';

type O = { slug: string; title: string; titleRu: string; titleEn: string; kind: string; unitName: string; units: number; details: { packName: string; packNameRu: string; packNameEn: string } };
const offers = (JSON.parse(readFileSync(join(__dirname, '../../../backend/seed/demo.json'), 'utf8')) as { offers: O[] }).offers;

describe('Үлгі каталог ↔ қосымша сөздігі', () => {
  it('әр бірліктің орысшасы мен ағылшыншасы бар', () => {
    for (const o of offers) { expect([o.slug, Boolean(UNIT_RU[o.unitName]), Boolean(UNIT_EN[o.unitName])]).toEqual([o.slug, true, true]); }
  });
  it('әр өнім сөздікте бар, аудармасы сервердегімен бірдей (сыйлық, чек пен хабарламада титул тек қазақша келеді)', () => {
    for (const o of offers) { const p = PRODUCTS.find((x) => x[0] === o.title.split(' · ')[0]); expect([o.slug, p?.[1], p?.[2], p?.[3]]).toEqual([o.slug, o.titleRu, o.kind, o.titleEn]); }
  });
  it('өнім жолы: «Плов · 4 порции», «Sushi set · 3 sets»; ағылшыншада кириллица жоқ', () => {
    for (const o of offers) {
      expect(productLine(o, 'ru')).toBe(`${o.titleRu} · ${o.units} ${unitWord(o.unitName, o.units, 'ru')}`);
      expect(productLine(o, 'en')).not.toMatch(/[а-яёәғқңөұүһі]/i);
    }
    const line = (s: string, l: 'ru' | 'en') => productLine(offers.find((o) => o.slug === s)!, l);
    expect(line('saturday-shashlik', 'ru')).toBe('Шашлык · 4 порции');
    expect(line('homestyle-lunch', 'ru')).toBe('Курица с рисом · 5 порций');
    expect(line('sushi-for-two', 'ru')).toBe('Суши сет · 3 сета');
    expect(line('sushi-for-two', 'en')).toBe('Sushi set · 3 sets');
  });
  it('пакет атауы карточкаға сыяды: ең көбі 20 таңба', () => {
    for (const o of offers) for (const n of [o.details.packName, o.details.packNameRu, o.details.packNameEn]) expect([n, n.length <= 20]).toEqual([n, true]);
  });
});
