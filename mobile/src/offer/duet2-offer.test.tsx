// Duet 2 · 05 v2-a «Ұсыныс беті · толық скролл» (Figma 900:4490): бөлімдер, үнем, орын, пікірлер, шарттар аккордеоны, көмек
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { closesAt, dailyHours, statusLine, untilText } from '@/catalog/model';
import type { SrvBranch } from '@/catalog/types';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ReviewsV2, type ReviewsData } from './Reviews';
import { Accordion, Contents, Facts, genitive, HelpCard, KeyTerms, Place, Steps } from './OfferSections';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));

const wrap = (ui: ReactElement, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient()}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);

// 2026-12-17 15:00 Алматы (UTC+5)
const NOW = new Date('2026-12-17T10:00:00Z');
const week = (open: string, close: string) => ({ days: Array.from({ length: 7 }, () => ({ on: true, open, close })) });

describe('Duet 2 · 05 v2-a ұсыныс беті', () => {
  it('ілік септігі: қазақша жалғау, латын атауға сызықша', () => {
    expect(genitive('Dämdi')).toBe('Dämdi-нің');
    expect(genitive('Brew Point')).toBe('Brew Point-тың');
    expect(genitive('Тойхана')).toBe('Тойхананың');
    expect(genitive('Береке')).toBe('Берекенің');
    expect(genitive('Алтын')).toBe('Алтынның');
    expect(genitive('Кофе Хаус')).toBe('Кофе Хаустың');
    expect(genitive('Айдар')).toBe('Айдардың');
    expect(genitive('Абай')).toBe('Абайдың');
    expect(genitive('Ару')).toBe('Арудың');
    expect(genitive('Қанат')).toBe('Қанаттың');
  });

  it('жұмыс уақыты: «бүгін 22:00-ге дейін», түнгі ауысым, апта бойы бірдей уақыт', () => {
    expect(untilText(week('10:00', '22:00'), 'kk', NOW)).toBe('бүгін 22:00-ге дейін');
    expect(untilText(week('10:00', '22:00'), 'ru', NOW)).toBe('сегодня до 22:00');
    expect(untilText(week('08:00', '20:30'), 'kk', NOW)).toBe('бүгін 20:30-ға дейін');
    expect(closesAt(week('12:00', '02:00'), new Date('2026-12-17T20:00:00Z'))).toBe('02:00'); // 01:00 Алматы — кешегі ауысым
    expect(untilText(week('22:00', '23:00'), 'kk', NOW)).toBeNull(); // жабық
    expect(dailyHours(week('10:00', '22:00'))).toEqual(['10:00', '22:00']);
    expect(dailyHours({ days: [...week('10:00', '22:00').days.slice(0, 6), { on: false, open: '10:00', close: '22:00' }] })).toBeNull();
  });

  it('«Пакетке не кіреді»: кіретіні ✓, кірмейтіні ✕; сипаттама «Толығырақ» басылғанша жабық; басылатын сияқты 1-2-3 тақталары жоқ', async () => {
    await wrap(<Contents data={{ title: '10 кесе · Латте 300 мл', yes: ['Алып кету немесе орында', 'Шамамен 3–5 минут ішінде дайын'], no: ['Сироп кірмейді'] }} about={<Text>Мекеме сипаттамасы</Text>} />);
    expect(screen.getByTestId('contents-title')).toHaveTextContent('10 кесе · Латте 300 мл');
    expect(screen.getAllByTestId('contents-yes')).toHaveLength(2);
    expect(screen.getByTestId('contents-no')).toHaveTextContent('Сироп кірмейді');
    expect(screen.getByLabelText('Кірмейді: Сироп кірмейді')).toBeTruthy(); // экран оқығыш ✕ белгісін сөзбен айтады
    expect(screen.getByTestId('about-more')).toHaveProp('accessibilityState', { expanded: false });
    await fireEvent.press(screen.getByTestId('about-more'));
    expect(screen.getByTestId('about-more')).toHaveProp('accessibilityState', { expanded: true });
    expect(screen.queryByText('1', { exact: true })).toBeNull();
  });

  it('тізім жоқ, тек сипаттама болса — ол бірден ашық, «Толығырақ» жоқ', async () => {
    await wrap(<Contents data={{ title: '4 донер', yes: [], no: [] }} about={<Text>Мекеме сипаттамасы</Text>} />);
    expect(screen.getByText('Мекеме сипаттамасы')).toBeTruthy();
    expect(screen.queryByTestId('about-more')).toBeNull();
  });

  it('қадамдар', async () => {
    await wrap(<Steps steps={[['Пакетті сатып аласыз', 'Қосымшада бірден төлейсіз'], ['Уақытқа жазыласыз', 'Күнтізбеден өзіңізге ыңғайлысын таңдайсыз'], ['Келгенде кассирге кодты айтасыз', 'Қалғаны «Пакеттерім» бөлімінде тұрады']]} />);
    expect(screen.getByText('Уақытқа жазыласыз')).toBeTruthy();
  });

  it('рейтинг жолы: баға, бағалау саны, ашық не жабық; пікір жоқ болса — тек күйі; екеуі де жоқ болса — жол жоқ', async () => {
    const r = await wrap(<Facts avg="4,9" count="212 бағалау" status={{ open: true, label: 'Ашық', rest: '22:00-ге дейін' }} />);
    expect(screen.getByLabelText('Рейтинг 4,9')).toBeTruthy();
    expect(screen.getByTestId('offer-open')).toHaveTextContent(/Ашық 22:00-ге дейін/);
    await r.unmount();
    const r2 = await wrap(<Facts avg={null} count={null} status={{ open: false, label: 'Жабық,', rest: 'ертең 10:00-да ашылады' }} />);
    expect(screen.queryByTestId('offer-rating')).toBeNull();
    expect(screen.getByTestId('offer-open')).toHaveTextContent(/Жабық, ертең 10:00-да ашылады/);
    await r2.unmount();
    await wrap(<Facts avg={null} count={null} status={null} />);
    expect(screen.queryByTestId('offer-facts')).toBeNull();
  });

  it('ашық / жабық күйі үш тілде, қайталанбайды', () => {
    const b = (o: object) => ({ id: 'b', address: '', lat: null, lng: null, hours: week('10:00', '22:00'), is247: false, closedUntil: null, ...o }) as unknown as SrvBranch;
    expect(statusLine(b({}), 'kk', NOW)).toEqual({ open: true, label: 'Ашық', rest: '22:00-ге дейін' });
    expect(statusLine(b({}), 'ru', NOW)).toEqual({ open: true, label: 'Открыто', rest: 'до 22:00' });
    expect(statusLine(b({ is247: true }), 'kk', NOW)).toEqual({ open: true, label: 'Ашық', rest: '24/7' });
    const night = new Date('2026-12-17T18:00:00Z'); // 23:00 Алматы
    expect(statusLine(b({}), 'kk', night)).toEqual({ open: false, label: 'Жабық,', rest: 'ертең 10:00-да ашылады' });
    expect(statusLine(b({}), 'ru', night)).toEqual({ open: false, label: 'Закрыто,', rest: 'откроется завтра в 10:00' });
    expect(statusLine(b({}), 'en', night)).toEqual({ open: false, label: 'Closed,', rest: 'opens tomorrow at 10:00' });
    expect(statusLine(b({ closedUntil: '2026-12-17T12:00:00Z' }), 'ru', NOW)).toEqual({ open: false, label: 'Закрыто до 17:00', rest: null });
    expect(statusLine(b({ hours: null }), 'kk', NOW)).toEqual({ open: false, label: 'Жабық', rest: null });
  });

  it('бірінші экрандағы екі дерек: мерзімі және 14 күндік қайтару; екіншісі толық ережені ашады', async () => {
    const go = jest.fn();
    await wrap(<KeyTerms days="30 күн ішінде қолданасыз" onRefund={go} />);
    expect(screen.getByTestId('offer-days')).toHaveTextContent('30 күн ішінде қолданасыз');
    await fireEvent.press(screen.getByTestId('offer-refund'));
    expect(screen.getByTestId('offer-refund')).toHaveTextContent('Қолданбаған пакетті 14 күн ішінде қайтара аласыз');
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('«Орын»: жаяу минут, «Бағыт» мен «Қоңырау шалу» басылады', async () => {
    const go = jest.fn(), call = jest.fn(), venue = jest.fn();
    await wrap(<Place km={1.2} name="Dämdi" address="Ерубаев 50" canGo onDirections={go} onCall={call} onVenue={venue} />);
    expect(screen.getByTestId('offer-walk')).toHaveTextContent(/15 мин жаяу/);
    await fireEvent.press(screen.getByTestId('offer-directions'));
    await fireEvent.press(screen.getByTestId('offer-contact'));
    await fireEvent.press(screen.getByTestId('offer-venue-open'));
    expect(go).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledTimes(1);
    expect(venue).toHaveBeenCalledTimes(1);
  });

  it('шарттар аккордеоны: бәрі жабық тұрады, біреуін басқанда сол ғана ашылады', async () => {
    const Box = () => { const [open, setOpen] = useState(-1); return <Accordion open={open} onOpen={setOpen} items={[{ title: 'Ақшаны қайтару', body: <Text>A мәтін</Text> }, { title: 'Сыйға беру', body: <Text>B мәтін</Text> }]} />; };
    await wrap(<Box />);
    expect(screen.getByTestId('terms-0')).toHaveProp('accessibilityState', { expanded: false });
    await fireEvent.press(screen.getByTestId('terms-0'));
    expect(screen.getByTestId('terms-0')).toHaveProp('accessibilityState', { expanded: true });
    await fireEvent.press(screen.getByTestId('terms-1'));
    expect(screen.getByTestId('terms-1')).toHaveProp('accessibilityState', { expanded: true });
    expect(screen.getByTestId('terms-0')).toHaveProp('accessibilityState', { expanded: false });
  });

  it('пікірлер: орташа баға, жолақтар тек барлық баға тізімде болса', async () => {
    const at = '2026-12-10T10:00:00Z';
    const data: ReviewsData = { count: 3, avg: 4.7, reviews: [
      { name: 'Айгерім', stars: 5, tags: [], text: 'Өте дәмді', reply: null, at },
      { name: 'Ерлан', stars: 5, tags: [], text: null, reply: null, at },
      { name: 'Дана', stars: 4, tags: [], text: 'Жақсы', reply: null, at },
    ] };
    await wrap(<ReviewsV2 data={data} now={NOW.getTime()} />);
    expect(screen.getByTestId('reviews-summary')).toBeTruthy();
    expect(screen.getByTestId('reviews-bar-5')).toHaveTextContent(/2/);
    expect(screen.getByText('Өте дәмді')).toBeTruthy();
    expect(screen.queryByText('Ерлан')).toBeNull(); // мәтінсіз пікір карточкаға шықпайды
  });

  it('көмек карточкасы мен орысша мәтіндер', async () => {
    const help = jest.fn();
    await wrap(<><HelpCard onPress={help} /><KeyTerms days="" onRefund={help} /></>, 'ru');
    expect(screen.getByText('Есть вопросы?')).toBeTruthy();
    expect(screen.getByText('14 дней на возврат неиспользованного пакета')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('offer-help'));
    expect(help).toHaveBeenCalled();
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow: string[] = [];
  it.each([
    ['Help+Terms-0', () => <><HelpCard onPress={jest.fn()} /><KeyTerms days="Use within 30 days" onRefund={jest.fn()} /><Contents data={{ title: '10 cups', yes: ['Latte'], no: ['Syrup not included'] }} about={<Text>About</Text>} /><Place km={1.2} name="Dämdi" address={null} canGo onDirections={jest.fn()} onCall={jest.fn()} onVenue={jest.fn()} /></>],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
