// Duet 2 · 05 v2-a «Ұсыныс беті · толық скролл» (Figma 900:4490): бөлімдер, үнем, орын, пікірлер, шарттар аккордеоны, көмек
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { closesAt, dailyHours, untilText } from '@/catalog/model';
import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ReviewsV2, type ReviewsData } from './Reviews';
import { Accordion, Contents, genitive, HelpCard, Place, SaveCard, Steps } from './v2';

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

  it('«Пакетке не кіреді»: 6-дан көп дана болса 5 тақта + «+N», тізім жолдары', async () => {
    await wrap(<Contents units={8} word={() => 'дана'} title="8 донер · 300 г" includes={[]} bullets={['Күн сайын 10:00–22:00 аралығында', 'Алу: Залда немесе өзіңізбен']} />);
    expect(screen.getByText('8 донер · 300 г')).toBeTruthy();
    expect(screen.getByText('+3', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Алу: Залда немесе өзіңізбен')).toBeTruthy();
  });

  it('қадамдар мен үнем карточкасы', async () => {
    await wrap(<><Steps steps={[['Пакетті сатып аласыз', 'Қосымшада бірден төлейсіз'], ['Кассадағы QR-ды сканерлейсіз', 'Сосын Face ID не саусақ ізімен растайсыз'], ['Бір дана есептен шығады', 'Қалғаны «Пакеттерім» бөлімінде тұрады']]} />
      <SaveCard price={6000} old={8000} units={4} /></>);
    expect(screen.getByText('Кассадағы QR-ды сканерлейсіз')).toBeTruthy();
    expect(screen.getByText(/Пакетпен 2\s000\s₸ үнемдейсіз/)).toBeTruthy();
    expect(screen.getByText(/Әр келгенде 500\s₸ үнем · 25%/)).toBeTruthy();
  });

  it('жеңілдік жоқ болса үнем карточкасы көрінбейді', async () => {
    await wrap(<SaveCard price={6000} old={6000} units={4} />);
    expect(screen.queryByTestId('offer-save')).toBeNull();
  });

  it('«Орын»: жаяу минут, «Бағыт» мен «Қоңырау шалу» басылады', async () => {
    const go = jest.fn(), call = jest.fn(), venue = jest.fn();
    await wrap(<Place km={1.2} line="Dämdi · Ерубаев 50" open openText="бүгін 22:00-ге дейін" canGo onMap={go} onDirections={go} onCall={call} onVenue={venue} />);
    expect(screen.getByTestId('offer-walk')).toHaveTextContent(/15 мин жаяу/);
    await fireEvent.press(screen.getByTestId('offer-directions'));
    await fireEvent.press(screen.getByTestId('offer-contact'));
    await fireEvent.press(screen.getByTestId('offer-venue-open'));
    expect(go).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledTimes(1);
    expect(venue).toHaveBeenCalledTimes(1);
  });

  it('шарттар аккордеоны: біріншісі ашық, басқасын басқанда сол ашылады', async () => {
    await wrap(<Accordion items={[{ title: 'Ақшаны қайтару', body: <Text>A мәтін</Text> }, { title: 'Сыйға беру', body: <Text>B мәтін</Text> }]} />);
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
    await wrap(<><HelpCard onPress={help} /><SaveCard price={6000} old={8000} units={4} /></>, 'ru');
    expect(screen.getByText('Есть вопросы?')).toBeTruthy();
    expect(screen.getByText('Обычная цена')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('offer-help'));
    expect(help).toHaveBeenCalled();
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow: string[] = [];
  it.each([
    ['Help+Save-0', () => <><HelpCard onPress={jest.fn()} /><SaveCard price={6000} old={8000} units={4} /></>],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
