// Duet 2 · 29 v3-o «Белсенді пакет жоқ» (Figma 916:6429)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { lastEnd, PastPacks, pastRows } from './PastPacks';
import type { PackVM } from './view';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));

const mk = (id: string, slug: string, name: string, venue: string, created: string, left: number, active = true, usedAt: string | null = null) => ({
  pack: { id, offerSlug: slug, unitsTotal: 4, unitsLeft: left, pricePaid: 5600, validUntil: '2026-12-30T00:00:00Z', status: left ? 'expired' : 'used', source: 'buy', createdAt: created, usedAt },
  name, product: '', venueName: venue, venueSlug: null, kind: 'food', photo: null, unitWord: () => '', unitPrice: 1400, price: 6000, planOnly: false, offerActive: active,
}) as unknown as PackVM;

const all = [
  mk('a', 'toy', 'Тойымды', 'Dämdi Doner', '2026-11-01T00:00:00Z', 0, true, '2026-11-20T10:00:00Z'),
  mk('b', 'toy', 'Тойымды', 'Dämdi Doner', '2026-12-01T00:00:00Z', 0, true, '2026-12-12T10:00:00Z'),
  mk('c', 'morning', 'Таңғы серпін', 'Brew Point', '2026-10-01T00:00:00Z', 0, false, '2026-10-20T10:00:00Z'),
];

const wrap = (ui: ReactElement, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient()}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);

describe('Duet 2 · 29 Белсенді пакет жоқ', () => {
  it('ұсыныс бойынша топтайды, соңғысы бірінші', () => {
    const r = pastRows(all);
    expect(r.map((x) => [x.vm.pack.offerSlug, x.times])).toEqual([['toy', 2], ['morning', 1]]);
    expect(lastEnd(all)).toEqual({ used: true, at: new Date('2026-12-12T10:00:00Z') });
  });

  it('қазақша: «12 желтоқсанда», «2 рет алдыңыз», жабылған ұсыныста «Қайта алу» жоқ', async () => {
    await wrap(<PastPacks all={all} />);
    expect(screen.getByText('Белсенді пакет жоқ')).toBeTruthy();
    expect(screen.getByText('Соңғы пакетіңіз 12 желтоқсанда толық қолданылды')).toBeTruthy();
    expect(screen.getByText('Dämdi Doner · 2 рет алдыңыз')).toBeTruthy();
    expect(screen.queryByTestId('past-rebuy-morning')).toBeNull();
    await fireEvent.press(screen.getByTestId('past-rebuy-toy'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/offer/[slug]', params: { slug: 'toy' } });
  });

  it('орысша', async () => {
    await wrap(<PastPacks all={all} />, 'ru');
    expect(screen.getByText('Ваш последний пакет полностью использован 12 декабря')).toBeTruthy();
    expect(screen.getByText('Вы покупали раньше')).toBeTruthy();
    expect(screen.getByText('Смотреть новые предложения')).toBeTruthy();
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы, мекенжай — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow = ['Тойымды', 'Таңғы серпін'];
  it.each([
    ['PastPacks', () => <PastPacks all={all} />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
