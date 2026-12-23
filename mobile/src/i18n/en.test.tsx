// Ағылшын тілі (42-құжат, 6-кезең): сөздік, көпше түр, сан пішімі, күн, өнім/бірлік, іздеу, телефон тілі, бұрынғы клиенттің тілі.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render } from '@testing-library/react-native';
import * as Localization from 'expo-localization';
import { Text } from 'react-native';

import { buildOffers, closedText, enOf, fmtKm, nameOf, productLine, score, unitWord, untilText } from '@/catalog/model';
import type { Catalog } from '@/catalog/types';
import { dayMonth, dayTo, dayWord, monthIn, monthName, monthShort } from '@/packs/time';
import { siteUrl } from '@/lib/links';
import { byLang, content, decimal, deviceLang, LangProvider, legacyDeviceLang, money, translate, useT } from './index';

const locale = (languageCode: string) => jest.spyOn(Localization, 'getLocales').mockReturnValue([{ languageCode } as Localization.Locale]);
afterEach(() => jest.restoreAllMocks());

describe('ағылшын сөздігі', () => {
  it('аударма, мәнмәтінді кілт, сөздікте жоқ кілт', () => {
    expect(translate('en', 'Пакеттерім')).toBe('My packs');
    expect(translate('en', 'Жоспарлау|ctx:tile')).toBe('Schedule');
    expect(translate('en', 'Сөздікте жоқ мәтін')).toBe('Сөздікте жоқ мәтін');
  });
  it('көпше түр: 1 → one, қалғаны мен 0 → other', () => {
    expect(translate('en', '{0} ұсыныс', [1])).toBe('1 offer');
    expect(translate('en', '{0} ұсыныс', [2])).toBe('2 offers');
    expect(translate('en', '{0} ұсыныс', [0])).toBe('0 offers');
    expect(translate('en', '{0} күн қалды', [21])).toBe('21 days left');
  });
  it('орыс көпше түрі бұзылмады', () => {
    expect(translate('ru', '{0} ұсыныс', [21])).toBe('21 предложение');
    expect(translate('ru', '{0} рет алдыңыз', [2])).toBe('куплено 2 раза');
    expect(translate('ru', '{0} рет алдыңыз', [5])).toBe('куплено 5 раз');
  });
});

describe('сан, ақша, күн', () => {
  it('ақша: 6 000 ₸ / 6,000 ₸', () => {
    expect(money(6000, 'kk')).toBe('6 000 ₸');
    expect(money(6000, 'ru')).toBe('6 000 ₸');
    expect(money(6000, 'en')).toBe('6,000 ₸');
    expect(money(1234567, 'en')).toBe('1,234,567 ₸');
    expect(money(900, 'en')).toBe('900 ₸');
  });
  it('ондық бөлшек: 4,8 / 4.8; қашықтық 1,2 км / 1.2 km', () => {
    expect(decimal(4.8, 'kk')).toBe('4,8');
    expect(decimal(4.8, 'en')).toBe('4.8');
    expect(fmtKm(1.24, 'kk')).toBe('1,2 км');
    expect(fmtKm(1.24, 'en')).toBe('1.2 km');
  });
  it('күн: ай алдымен келеді (Dec 23), «until Dec 23», «in December»', () => {
    const d = new Date(2026, 11, 23, 10, 0);
    expect(dayMonth(d, 'kk')).toBe('23 желтоқсан');
    expect(dayMonth(d, 'ru')).toBe('23 декабря');
    expect(dayMonth(d, 'en')).toBe('Dec 23');
    expect(translate('en', '{0} дейін', [dayTo(d, 'en')])).toBe('until Dec 23');
    expect(translate('kk', '{0} дейін', [dayTo(d, 'kk')])).toBe('23 желтоқсанға дейін');
    expect(monthName(11, 'en')).toBe('December');
    expect(monthIn(11, 'en')).toBe('in December');
    expect(translate('en', '{0} үнемдедіңіз', [monthIn(11, 'en')])).toBe('Saved in December');
    expect(monthShort(11, 'en')).toBe('DEC');
    const t = (k: string) => translate('en', k);
    expect(dayWord(d, 'en', t, d)).toBe('today');
    expect(dayWord(new Date(2026, 11, 24), 'en', t, d)).toBe('tomorrow');
  });
  it('жұмыс уақыты: today until 22:00, Opens tomorrow at 10:00', () => {
    const h = { days: Array.from({ length: 7 }, () => ({ on: true, open: '10:00', close: '22:00' })) };
    const noon = new Date('2026-12-23T07:00:00Z'); // Алматы 12:00
    const night = new Date('2026-12-23T18:00:00Z'); // Алматы 23:00
    expect(untilText(h, 'en', noon)).toBe('today until 22:00');
    expect(untilText(h, 'kk', noon)).toBe('бүгін 22:00-ге дейін');
    expect(closedText(h, 'en', night)).toBe('Opens tomorrow at 10:00');
    expect(closedText(h, 'ru', night)).toBe('Откроется завтра в 10:00');
  });
});

describe('тілге қарай мән', () => {
  it('byLang: үш тілдің мәні', () => {
    expect(byLang('en', { kk: 'а', ru: 'б', en: 'c' })).toBe('c');
  });
  it('мекеме мазмұны: ағылшыншасы жоқ болса — орысшасы, ол да жоқ болса — қазақшасы', () => {
    expect(content('en', 'Тойымды', 'Сытный', 'Hearty')).toBe('Hearty');
    expect(content('en', 'Тойымды', 'Сытный', ' ')).toBe('Сытный');
    expect(content('en', 'Тойымды', null, null)).toBe('Тойымды');
    expect(content('ru', 'Тойымды', 'Сытный', 'Hearty')).toBe('Сытный');
    expect(content('kk', 'Тойымды', 'Сытный', 'Hearty')).toBe('Тойымды');
  });
  it('сайт: /, /ru, /en', () => {
    expect(siteUrl('kk', '/docs/terms')).toMatch(/[^u]\/docs\/terms$/);
    expect(siteUrl('ru', '/docs/terms')).toMatch(/\/ru\/docs\/terms$/);
    expect(siteUrl('en', '/docs/terms')).toMatch(/\/en\/docs\/terms$/);
  });
});

describe('өнім мен бірлік', () => {
  it('бірлік: doner/doners, клиентке кириллица не «unit» шықпайды', () => {
    expect(unitWord('донер', 1, 'en')).toBe('doner');
    expect(unitWord('донер', 4, 'en')).toBe('doners');
    expect(unitWord('бірлік', 2, 'en')).toBe('uses');
    expect(unitWord('шашлық', 3, 'en')).toBe('uses');
    expect(unitWord('донер', 4, 'kk')).toBe('донер');
    expect(unitWord('донер', 4, 'ru')).toBe('донера');
    expect(unitWord('донер', 5, 'ru')).toBe('донеров');
  });
  it('өнім жолы: titleEn, жоқ болса сөздік, жоқ болса орысшасы', () => {
    expect(productLine({ title: 'Тауық донері · 4 дана', titleRu: null }, 'en')).toBe('Chicken doner · 4 items');
    expect(productLine({ title: 'Тауық донері · 4 дана', titleRu: null, titleEn: 'Classic doner' }, 'en')).toBe('Classic doner · 4 items');
    expect(productLine({ title: 'Ерекше тағам · 2 дана', titleRu: 'Особое блюдо' }, 'en')).toBe('Особое блюдо · 2 items');
    expect(enOf('Бәліш')).toBe('Balish');
    expect(nameOf({ title: 'Латте · 10 кесе', titleRu: 'Латте' }, 'en')).toBe('Latte');
    expect(nameOf({ title: 'Латте · 10 кесе', titleRu: 'Латте' }, 'kk')).toBe('Латте');
  });
});

describe('ағылшынша іздеу қазақша/орысша ұсынысты табады', () => {
  const cat: Catalog = {
    venues: [
      { slug: 'v1', name: 'Dämdi Doner', kind: 'food', city: 'karaganda', rating: null, reviewsCount: 0, acceptsPreorder: false, about: null, trust: null, branches: [] },
      { slug: 'v2', name: 'Qala Coffee', kind: 'coffee', city: 'karaganda', rating: null, reviewsCount: 0, acceptsPreorder: false, about: null, trust: null, branches: [] },
      { slug: 'v3', name: 'Barber Pro', kind: 'hair', city: 'karaganda', rating: null, reviewsCount: 0, acceptsPreorder: false, about: null, trust: null, branches: [] },
    ],
    offers: [
      { slug: 'burger', venueSlug: 'v1', title: 'Чизбургер · 4 дана', titleRu: null, category: null, kind: 'food', unitName: 'бургер', units: 4, price: 6000, regularUnitPrice: 2000, validDays: 30,
        sizes: null, details: { packName: 'Үлкен аппетит' }, rules: null, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 0, active: 0 }, saleUntil: null, createdAt: '2026-12-01T00:00:00Z' },
      { slug: 'latte', venueSlug: 'v2', title: 'Латте · 10 кесе', titleRu: null, category: null, kind: 'coffee', unitName: 'кесе', units: 10, price: 9000, regularUnitPrice: 1100, validDays: 30,
        sizes: null, details: { packName: 'Таңғы серпін' }, rules: null, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 0, active: 0 }, saleUntil: null, createdAt: '2026-12-01T00:00:00Z' },
      { slug: 'cut', venueSlug: 'v3', title: 'Ерлердің шашын қию · 3 қию', titleRu: 'Мужская стрижка', category: null, kind: 'hair', unitName: 'қию', units: 3, price: 12000, regularUnitPrice: 5000, validDays: 60,
        sizes: null, details: { packName: 'Жігіт сәні' }, rules: null, limit: null, photos: [], promoted: false, status: 'active', stats: { sold: 0, active: 0 }, saleUntil: null, createdAt: '2026-12-01T00:00:00Z' },
    ],
  };
  const offers = buildOffers(cat, 'en', null);
  const find = (q: string) => offers.filter((o) => score(o, q) > 0).map((o) => o.slug);
  it.each([['burger', ['burger']], ['coffee', ['latte']], ['latte', ['latte']], ['haircut', ['cut']], ['barber', ['cut']]])('«%s»', (q, want) => {
    expect(find(q)).toEqual(want);
  });
  it('ағылшынша карточка: пакет атауының ағылшыншасы жоқ — қазақшасы (мекеме береді), өнім — сөздіктен', () => {
    expect(offers[0]).toMatchObject({ name: 'Үлкен аппетит', product: 'Cheeseburger · 4 items', unitsText: '4 burgers' });
    expect(offers[2]).toMatchObject({ product: "Men's haircut · 3 haircuts" });
  });
});

describe('телефон тілі', () => {
  it('қазақша → kk, орысша → ru, ағылшынша → en, қалғаны → kk', () => {
    locale('kk'); expect(deviceLang()).toBe('kk');
    locale('ru'); expect(deviceLang()).toBe('ru');
    locale('uk'); expect(deviceLang()).toBe('ru');
    locale('en'); expect(deviceLang()).toBe('en');
    locale('de'); expect(deviceLang()).toBe('kk');
  });
  it('бұрынғы ереже (тіл таңдамаған бұрынғы клиент үшін): ағылшынша телефон → kk', () => {
    locale('en'); expect(legacyDeviceLang()).toBe('kk');
    locale('ru'); expect(legacyDeviceLang()).toBe('ru');
  });
});

describe('бұрынғы клиенттің тілі өздігінен ауыспайды', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });
  const load = async () => {
    const Show = () => { const { lang, ready } = useT(); return ready ? <Text testID="lang">{lang}</Text> : null; };
    const r = await render(<LangProvider><Show /></LangProvider>);
    return (await r.findByTestId('lang')).props.children as string;
  };
  it('жаңа клиент, ағылшынша телефон → ағылшынша', async () => {
    locale('en');
    expect(await load()).toBe('en');
  });
  it('бұрыннан қолданған, тіл таңдамаған клиент, ағылшынша телефон → қазақша қалады және сақталады', async () => {
    locale('en');
    await AsyncStorage.setItem('medeo.onboarded', '1');
    expect(await load()).toBe('kk');
    expect(await AsyncStorage.getItem('medeo.lang')).toBe('kk');
  });
  it('таңдалған тіл сақталады', async () => {
    locale('kk');
    await AsyncStorage.setItem('medeo.lang', 'en');
    expect(await load()).toBe('en');
  });
});
