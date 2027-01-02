// Жазылым карточкасы (Патша, 2026-12-18): үсті сызылған ескі баға көрсетілмейді — кіші («Көлденең») де, үлкен («Үлкен фото») де.
// Баға, жеңілдік % және бір бірлік бағасы орнында қалады; қазақша да, орысша да.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider, type Lang } from '@/i18n';
import { cyrillicLeft } from '@/i18n/cyrillic.testutil';
import { allOff, allOn } from '@/lib/features.testutil';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { TILE_R } from '@/theme/tokens';
import { OFFER_CARD_GAP, OFFER_CARD_INSET, OfferCard, OfferCardList } from './OfferCard';
import type { OfferVM } from './model';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true }, useFocusEffect: jest.fn() }));
jest.mock('@/auth/AuthProvider', () => ({ ...jest.requireActual('@/auth/AuthProvider'), useAuth: () => ({ status: 'guest', user: null, updateMe: jest.fn() }) }));

const o: OfferVM = {
  slug: 'doner', kind: 'food', venueSlug: 'damdi', venueName: 'Dämdi Doner', name: 'Тойымды', product: 'Тауық донері · 4 дана', base: 'Тауық донері', qty: '4 дана',
  unitWord: 'донер', units: 4, unitsText: '4 донер', price: 6000, oldPrice: 8000, discount: 25, unitPrice: 1500, promo: null, photo: null, sold: 48, active: 48,
  km: 1.2, createdAt: '2026-11-10T00:00:00Z', order: 0, validDays: 30, left: null, monthly: null, installment: null, rating: null, reviews: 0,
  search: { name: '', title: '', cat: '', comp: '', venue: '' },
};

const wrap = (ui: ReactNode, lang: Lang = 'kk') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider>
  </SafeAreaProvider></QueryClientProvider>,
);

describe('Жазылым карточкасы · ескі баға жоқ', () => {
  for (const variant of ['row', 'large'] as const) {
    for (const lang of ['kk', 'ru'] as const) {
      it(`${variant} · ${lang}: баға, −25% және бір бірлік бар, ескі баға жоқ`, async () => {
        await wrap(<OfferCard o={o} variant={variant} />, lang);
        expect(screen.getByText('6 000 ₸')).toBeTruthy();
        expect(screen.getByText('−25%')).toBeTruthy();
        expect(screen.getByText(/1 500 ₸ \/ /)).toBeTruthy();
        expect(screen.queryByText('8 000 ₸')).toBeNull();
      });
    }
  }
});

describe('Жазылым карточкасы · «0·0·N» белгісі', () => {
  for (const variant of ['row', 'large'] as const) {
    it(`${variant}: бөліп төлеу өшірулі — дерегі болса да белгі жоқ, жеңілдігі орнында; қосулы — ең ұзақ мерзімі шығады`, async () => {
      allOff();
      const r = await wrap(<OfferCard o={{ ...o, installment: [3, 6] }} variant={variant} />);
      expect(screen.queryByText(/0·0·/)).toBeNull();
      expect(screen.getByText('−25%')).toBeTruthy();
      await r.unmount();
      allOn();
      await wrap(<OfferCard o={{ ...o, installment: [3, 6] }} variant={variant} />);
      expect(screen.getByText('0·0·6')).toBeTruthy();
      allOff();
    });
  }
});

describe('Жазылым карточкасы · ағылшынша', () => {
  for (const variant of ['row', 'large'] as const) {
    it(`${variant} · en: 6,000 ₸, бір бірлік, кириллица тек мекеме берген атауда`, async () => {
      // Нақты қосымшада өнім мен бірлік buildOffers(lang)-тан келеді; мұнда ағылшынша карточка дерегі
      await wrap(<OfferCard o={{ ...o, product: 'Chicken doner · 4 items', base: 'Chicken doner', qty: '4 items', unitWord: 'doner', unitsText: '4 doners' }} variant={variant} />, 'en');
      expect(screen.getByText('6,000 ₸')).toBeTruthy();
      expect(screen.getByText(/1,500 ₸ \/ /)).toBeTruthy();
      expect(cyrillicLeft(screen.toJSON(), ['Тойымды'])).toEqual([]);
    });
  }
});

// Патша, 2027-01-01: барлық бетте (Басты бет, Санат, Мекеме, Іздеу, Таңдаулы, «Басқа пакеттер») жазылым карточкасы ДӘЛ БІРДЕЙ.
// Бір жерден (OfferCard.tsx) өзгертсек, бүкіл қосымшада бірден жаңарады.
describe('Жазылым карточкасы · барлық жерде бір стандарт', () => {
  it('мекеме бетіндегі карточка (hideVenueLink) ұсыныстар бетіндегі карточкадан еш айырмашылығы жоқ', async () => {
    const rich = { ...o, rating: 4.9, reviews: 50 };
    const feed = await wrap(<OfferCard o={rich} />);
    const feedJson = JSON.stringify(feed.toJSON());
    await feed.unmount();

    const venue = await wrap(<OfferCard o={rich} hideVenueLink />);
    expect(JSON.stringify(venue.toJSON())).toBe(feedJson);
    expect(screen.getByTestId('offer-doner')).toBeTruthy();
    expect(screen.getByText('4,9')).toBeTruthy();
    expect(screen.getByText('48')).toBeTruthy();
    expect(screen.getByText('Dämdi Doner · 1,2 км')).toBeTruthy();
    expect(screen.queryByText('Ең көп алынады')).toBeNull();
    expect(screen.queryByText('30 күн жарамды')).toBeNull();
  });

  it('OfferCardList: бірыңғай аралық (OFFER_CARD_GAP) пен шегініс (bleed) береді', async () => {
    await wrap(<OfferCardList offers={[o, { ...o, slug: 'latte' }]} bleed={16 - OFFER_CARD_INSET} testID="std-list" />);
    expect(StyleSheet.flatten(screen.getByTestId('std-list').props.style)).toMatchObject({ gap: OFFER_CARD_GAP, marginHorizontal: -8 });
    expect(screen.getByTestId('offer-doner')).toBeTruthy();
    expect(screen.getByTestId('offer-latte')).toBeTruthy();
  });

  it('барлық бет жазылым карточкасын тек catalog/OfferCard арқылы салады (қолдан жазылған бөлек карточка жоқ)', () => {
    const screens = [
      'app/(tabs)/index.tsx',
      'app/category/[kind].tsx',
      'app/venue/[slug].tsx',
      'app/search.tsx',
      'app/(tabs)/favorites.tsx',
      'offer/OfferSections.tsx',
    ];
    for (const rel of screens) {
      const src = readFileSync(join(__dirname, '..', rel), 'utf8');
      expect(src).toMatch(/from '@\/catalog\/OfferCard'/);
      expect(src).toMatch(/<OfferCard(List)?\b/);
    }
    expect(readFileSync(join(__dirname, '..', 'app', 'venue', '[slug].tsx'), 'utf8')).not.toContain('inVenue');
    expect(readFileSync(join(__dirname, '..', 'offer', 'v2.tsx'), 'utf8')).not.toContain('mini-');
    expect(readFileSync(join(__dirname, '..', 'app', '(tabs)', 'favorites.tsx'), 'utf8')).not.toContain('fav-pick-');
  });
});

// Патша бекіткен «Үлкен» жүрек (2026-12-26): үлкен карточкада дөңгелексіз, басу аймағы кемі 44; кіші карточкада жүрек 30.
// Патша, 2026-12-28: карточканың бұрышы жоғарыдағы санат ұяшығымен бір саннан (TILE_R = 18); фотоның ішкі бұрыштары тік күйінде
describe('Жазылым карточкасы · бұрышы 18', () => {
  type J = { props?: { style?: unknown }; children?: unknown };
  const styles = (n: unknown): Record<string, unknown>[] => Array.isArray(n) ? n.flatMap(styles) : n && typeof n === 'object' ? [StyleSheet.flatten((n as J).props?.style as never) ?? {}, ...styles((n as J).children)] : [];
  const cases = { large: { borderTopLeftRadius: 18, borderTopRightRadius: 18 }, row: { borderTopLeftRadius: 18, borderBottomLeftRadius: 18 } };
  for (const variant of ['large', 'row'] as const) {
    it(`${variant}: карточка мен фотоның сыртқы бұрышы 18, фотоның қалған бұрышы тік`, async () => {
      const r = await wrap(<OfferCard o={{ ...o, photo: 'https://x/a.jpg' }} variant={variant} />);
      expect(TILE_R).toBe(18);
      expect(StyleSheet.flatten(screen.getByTestId('offer-doner').props.style)).toMatchObject({ borderRadius: TILE_R, borderCurve: 'continuous' });
      const photo = styles(r.toJSON()).filter((x) => 'borderTopLeftRadius' in x && !('borderRadius' in x));
      expect(photo.length).toBeGreaterThan(0);
      for (const x of photo) expect(Object.fromEntries(Object.entries(x).filter(([k]) => /^border(Top|Bottom)(Left|Right)Radius$/.test(k)))).toEqual(cases[variant]);
    });
  }
});

describe('Жазылым карточкасы · жүрек', () => {
  const box = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style) as { width: number; height: number; backgroundColor?: string };
  it('үлкен: фоны (дөңгелегі) жоқ, басу аймағы 44', async () => {
    await wrap(<OfferCard o={o} variant="large" />);
    const b = box('fav-doner');
    expect(b.backgroundColor).toBeUndefined();
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44 * 0.9); // карточка масштабы экран еніне қарай (k ≤ 1)
  });
  it('кіші: жүрек 30, фоны жоқ', async () => {
    await wrap(<OfferCard o={o} />);
    const b = box('fav-doner');
    expect(b.backgroundColor).toBeUndefined();
    expect(b.width).toBeGreaterThanOrEqual(30 * 0.9);
  });
});

// Патша, 2026-12-27: белгілер әйнек. Фотода — мөлдір, жазуы ақ, реңкі БАРЛЫҚ фотода бірдей (ашық фотода қоюлатпаймыз); ақ бөлікте — ақ әйнек, жазуы түсті.
describe('Жазылым карточкасы · әйнек белгілер', () => {
  type N = { props: { style?: unknown; children?: unknown } };
  const flat = (n: N) => StyleSheet.flatten(n.props.style as never) as { color?: string; backgroundColor?: string };
  const fills = () => screen.getAllByTestId('glass-photo').map((n) => flat(n).backgroundColor);
  const full = { ...o, promo: 'hot' as const, rating: 4.9, reviews: 50, photo: 'https://x/white.jpg' };
  for (const variant of ['row', 'large'] as const) {
    it(`${variant}: жұлдыз бен адам саны мөлдір әйнекте ақ жазумен, реңкі ашық фотода да 20% ғана`, async () => {
      await wrap(<OfferCard o={{ ...full, promo: null }} variant={variant} />); // кіші карточкада белгі үшеуден аспайды
      for (const t of ['4,9', '48']) expect(flat(screen.getByText(t)).color).toBe('#FFFFFF');
      expect(fills()).toEqual(['rgba(11,13,20,0.20)', 'rgba(11,13,20,0.20)']);
    });
    it(`${variant}: «Ыстық» пен −25% ақ әйнекте, жазуы сол түстің қоюы`, async () => {
      await wrap(<OfferCard o={full} variant={variant} />);
      expect(screen.getByTestId('glass-hot')).toBeTruthy();
      expect(screen.getByTestId('glass-off')).toBeTruthy();
      expect(flat(screen.getByText('Ыстық')).color).toBe('#B33C0B');
      expect(flat(screen.getByText('−25%')).color).toBe('#0F7A3D');
    });
  }
  it('«қалды» белгісі де фотода тұр — сол мөлдір әйнек, ақ жазу', async () => {
    await wrap(<OfferCard o={{ ...full, left: 3, monthly: 30 }} />);
    expect(flat(screen.getByText('Соңғы 3')).color).toBe('#FFFFFF');
    expect(new Set(fills())).toEqual(new Set(['rgba(11,13,20,0.20)']));
  });
  // Патша: «қатпауы керек» — белгі бір рет салынады. Тірі әйнек пен бұлдыр тізім жылжыған сайын қайта салынады, ішкі көлеңке де ауыр
  it('белгілерде тірі әйнек, бұлдыр және ішкі көлеңке жоқ', async () => {
    await wrap(<><OfferCard o={full} variant="large" /><OfferCard o={{ ...full, slug: 'b' }} /></>);
    const tree = JSON.stringify(screen.toJSON());
    expect(tree).not.toMatch(/GlassView|GlassEffect|BlurView|ExpoBlur/);
    expect(tree).not.toContain('inset ');
    expect(readFileSync(join(__dirname, '..', 'ui', 'primitives', 'GlassBadge.tsx'), 'utf8')).not.toMatch(/from 'expo-(glass-effect|blur)'/);
  });
});
