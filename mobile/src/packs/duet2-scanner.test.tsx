// Duet 2 · 27 «Сканер» (Figma 916:5396 рұқсат · 5450 камера өшірулі · 5522 код · 5606 QR оқылмады · 5712 басқа мекеме · 5798 пакет таусылды)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { fixed } from '@/theme/tokens';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { CodeBody, EmptyBody, FailBody, genKk, OtherBody, PermBody } from './ScanSheets';
import type { PackVM } from './view';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));
jest.mock('@/purchase/BuySheet', () => ({ Bang: () => null, Tick: () => null }));
jest.mock('@/purchase/api', () => ({ useBonus: () => ({ data: { balance: 400, usable: 400 } }) }));
jest.mock('@/lib/features', () => ({ useFeature: () => true }));
const raw = { slug: 'toy', venueSlug: 'damdi', status: 'active', units: 4, price: 5600, regularUnitPrice: 2000, validDays: 30, sizes: [] };
jest.mock('@/catalog/api', () => ({
  useCatalog: () => ({ data: { offers: [raw], venues: [] } }),
  useCatalogModel: () => ({ model: { offers: [{ slug: 'toy', venueSlug: 'damdi', kind: 'food', name: 'Тойымды', unitsText: '4 донер', price: 5600, oldPrice: 8000, photo: null }] } }),
}));

const vm = {
  pack: { id: 'p1', offerSlug: 'toy', unitsTotal: 4, unitsLeft: 0, pricePaid: 5600, validUntil: '2027-01-17T00:00:00Z', status: 'used', source: 'buy', createdAt: '2026-12-01T00:00:00Z' },
  name: 'Тойымды', product: 'Донер', venueName: 'Dämdi Doner', venueSlug: 'damdi', kind: 'food', photo: null,
  unitWord: () => 'донер', unitPrice: 1400, price: 5600, planOnly: false, offerActive: true,
} as unknown as PackVM;

const wrap = (ui: ReactElement, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
    </SafeAreaProvider>
  </QueryClientProvider>,
);

describe('Duet 2 · 27 Сканер', () => {
  it('ілік жалғауы: Tasty-нің, Dämdi Doner-дің, Qala-ның, Kofe Bar-дың', () => {
    expect(genKk('Tasty')).toBe('нің');
    expect(genKk('Dämdi Doner')).toBe('дің');
    expect(genKk('Qala')).toBe('ның');
    expect(genKk('Kofe Bar')).toBe('дың');
    expect(genKk('Coffee Boom')).toBe('дың');
    expect(genKk('Burger Hit')).toBe('тің');
  });

  it('v3-f / v3-g: рұқсат сұрау және «Камера өшірулі» — жолы Баптаулар › Medeo › Камера', async () => {
    const allow = jest.fn(), settings = jest.fn(), code = jest.fn();
    const r = await wrap(<PermBody denied={false} onAllow={allow} onSettings={settings} onCode={code} />);
    expect(screen.getByText('Камераға рұқсат беріңіз')).toBeTruthy();
    expect(screen.queryByTestId('perm-path')).toBeNull();
    // Беті әрқашан қара: батырма жарық режимде де ақ болуы керек (accent күндіз қара)
    expect(StyleSheet.flatten(screen.getByTestId('perm-main').props.style).backgroundColor).toBe(fixed.white);
    await fireEvent.press(screen.getByTestId('perm-main'));
    expect(allow).toHaveBeenCalled();
    await r.unmount();
    await wrap(<PermBody denied onAllow={allow} onSettings={settings} onCode={code} />, 'ru');
    expect(screen.getByText('Камера выключена')).toBeTruthy();
    expect(screen.getByText('Настройки')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('perm-main'));
    expect(settings).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('perm-code'));
    expect(code).toHaveBeenCalled();
  });

  it('v3-h: 4 ұяшық, «Растау» 4 таңба толғанда ғана, қате болса — қызыл мәтін және ұяшықтар тазарады', async () => {
    const onCode = jest.fn().mockResolvedValueOnce('Код табылмады').mockResolvedValueOnce(null);
    await wrap(<CodeBody pack={{ ...vm, pack: { ...vm.pack, unitsLeft: 3 } } as PackVM} onCode={onCode} />);
    expect(screen.getByText('Тойымды · Dämdi Doner')).toBeTruthy();
    expect(screen.getByText('3 / 4 қалды')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('code-ok'));
    expect(onCode).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('code-input'), '12a3');
    expect(screen.getByText('3')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('code-input'), '1234');
    await fireEvent.press(screen.getByTestId('code-ok'));
    expect(onCode).toHaveBeenCalledWith('1234');
    expect(await screen.findByTestId('code-err')).toBeTruthy();
    expect(screen.queryByText('4')).toBeNull();
  });

  it('v3-i: QR оқылмады — 3 кеңес және екі батырма', async () => {
    const scan = jest.fn(), code = jest.fn();
    await wrap(<FailBody title="QR оқылмады" text="Камера кодты тани алмады. Мыналар көмектеседі:" tone="warning" tips onScan={scan} onCode={code} />);
    expect(screen.getByText('Телефонды QR-ға 15–20 см жақындатыңыз')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('msg-second'));
    expect(code).toHaveBeenCalled();
  });

  it('v3-j: басқа мекеменің QR-ы — ілік жалғауы, сол мекеменің ұсынысы, пакет қай жерде жарайтыны', async () => {
    const offer = jest.fn();
    await wrap(<OtherBody venue={{ slug: 'damdi', name: 'Dämdi Doner' }} mine={{ ...vm, name: 'Ұқыпты', venueName: 'Qala Barber' } as PackVM} onOffer={offer} onVenue={jest.fn()} onScan={jest.fn()} />);
    expect(screen.getByText('Бұл Dämdi Doner-дің QR-ы')).toBeTruthy();
    expect(screen.getByText('Бұл мекемеде белсенді пакетіңіз жоқ. Ұқыпты тек Qala Barber-де жарайды.')).toBeTruthy();
    expect(screen.getByText('Тойымды · 4 донер')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('other-offer'));
    expect(offer).toHaveBeenCalledWith('toy');
  });

  it('v3-k: пакет таусылды — үнем, қайта алу бағасы, бонус', async () => {
    const buy = jest.fn();
    await wrap(<EmptyBody vm={vm} onBuy={buy} onSkip={jest.fn()} />);
    expect(screen.getByText('Тойымды пакеті таусылды')).toBeTruthy();
    expect(screen.getByText(/4 донер бәрін алдыңыз\. Бөлек алғаннан 2\s400\s₸ үнемдедіңіз\./)).toBeTruthy();
    expect(screen.getByText(/Medeo бонусы 400\s₸ бірден қолданылады/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('empty-buy'));
    expect(buy).toHaveBeenCalledWith(expect.objectContaining({ units: 4, price: 5600 }), 30);
  });
});

describe('Ағылшынша экранда кириллица қалмайды (42-құжат)', () => {
  // Деректің өзі (мекеме/пакет атауы — мекеме береді): ағылшыншасы жоқ болса өзгеріссіз
  const allow = ['Тойымды', 'донер']; // тест деректері: нақты қосымшада бірлік сөзі тілге қарай (packs/view.ts)
  it.each([
    ['CodeBody-0', () => <CodeBody pack={{ ...vm, pack: { ...vm.pack, unitsLeft: 3 } } as PackVM} onCode={jest.fn()} />],
    ['EmptyBody-1', () => <EmptyBody vm={vm} onBuy={jest.fn()} onSkip={jest.fn()} />],
    ['PermBody-2', () => <PermBody denied onAllow={jest.fn()} onSettings={jest.fn()} onCode={jest.fn()} />],
    ['PermBody-3', () => <PermBody denied={false} onAllow={jest.fn()} onSettings={jest.fn()} onCode={jest.fn()} />],
  ])('%s', async (_n, ui) => {
    await wrap(ui(), 'en');
    await screen.findAllByText(/./);
    expect(cyrillicLeft(screen.toJSON(), allow)).toEqual([]);
  });
});
