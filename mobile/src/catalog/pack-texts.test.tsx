// Мекеме жазған пакет мәтіндері тілге қарай (42-құжат, Патша 2026-12-24) және ұсыныс бетінің жоғарғы жолағы
import { render, screen } from '@testing-library/react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { BAR, ParallaxBar } from '@/ui/motion/Parallax';
import { packTexts } from './model';
import type { OfferDetails } from './types';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));

// «Сырлы кеш» (Dodo Pizza) — 0058 миграциясынан кейінгі күйі
const pizza: OfferDetails = {
  take: 'мекемеде немесе алып кету', takeRu: 'в заведении или с собой', takeEn: 'dine in or takeout',
  use: 'Кассада QR сканерлеп', useRu: 'Отсканировать QR на кассе', useEn: 'Scan the QR at the counter',
  includes: ['Ірімшікті пицца, 30 см', { g: 'Қорап бағаға кіреді' }, 'Жеткізу кірмейді'],
  includesRu: ['Пицца с сыром, 30 см', { g: 'Коробка входит в цену' }, 'Доставка не входит'],
  includesEn: ['Cheese pizza, 30 cm', { g: 'Box included in the price' }, 'Delivery not included'],
  about: [{ g: 'Ыстық, жаңа дайындалған' }, ' тағам'], aboutRu: [{ g: 'Горячая, свежеприготовленная' }, ' еда'], aboutEn: [{ g: 'Hot, freshly made' }, ' food'],
};

describe('packTexts: мекеме мәтіні тілге қарай', () => {
  it('қазақша режимде — бұрынғыдай тек қазақшасы', () => {
    expect(packTexts(pizza, 'kk')).toEqual({ about: pizza.about, take: pizza.take, use: pizza.use, service: undefined, duration: undefined, excludes: undefined, includes: pizza.includes });
  });
  it('орысша және ағылшынша режимде — сол тілдегісі', () => {
    expect(packTexts(pizza, 'ru')).toMatchObject({ take: 'в заведении или с собой', includes: pizza.includesRu, about: pizza.aboutRu });
    expect(packTexts(pizza, 'en')).toMatchObject({ take: 'dine in or takeout', use: 'Scan the QR at the counter', includes: pizza.includesEn, about: pizza.aboutEn });
  });
  it('ағылшыншасы жоқ — орысшасы, ол да жоқ — қазақшасы; бос жол мен бос тізім «жоқ» саналады', () => {
    const d: OfferDetails = { take: 'алып кету', takeRu: 'с собой', takeEn: '  ', includes: ['Лаваш'], includesRu: [], includesEn: null, about: 'Сипаттама', aboutRu: '', service: 'мекемеде' };
    expect(packTexts(d, 'en')).toMatchObject({ take: 'с собой', includes: ['Лаваш'], about: 'Сипаттама', service: 'мекемеде' });
    expect(packTexts(d, 'ru')).toMatchObject({ take: 'с собой', includes: ['Лаваш'], about: 'Сипаттама' });
  });
});

describe('Ұсыныс бетінің жоғарғы жолағы', () => {
  function Bar() {
    const y = useSharedValue(1000);
    return <ParallaxBar y={y} from={0} top={47} title="Сырлы кеш" extra="16 000 ₸" onBack={jest.fn()} />;
  }
  it('фон жолақтың өзін толық жабады, мөлдірлену тек жолақтың астында басталады', async () => {
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
        <ThemeProvider><LangProvider initial="en"><Bar /></LangProvider></ThemeProvider>
      </SafeAreaProvider>,
    );
    // градиенттің locations қасиеті бар түйінді ағаштан табамыз
    type N = { props?: Record<string, unknown>; children?: (N | string)[] | null };
    const find = (n: N | N[] | string | null): number[] | null => {
      if (!n || typeof n === 'string') return null;
      if (Array.isArray(n)) { for (const x of n) { const f = find(x); if (f) return f; } return null; }
      if (Array.isArray(n.props?.locations)) return n.props.locations as number[];
      return find((n.children ?? []) as N[]);
    };
    const loc = find(screen.toJSON() as N)!;
    const solid = 47 + BAR; // сағат жолағы + батырмалар қатары (k = 1)
    // мөлдірлену басталатын нүкте × жалпы биіктік = жолақтың төменгі шеті
    expect(loc[1]).toBeCloseTo(solid / (solid + 24), 5);
    expect(loc[1]).toBeGreaterThan(0.62);
  });
});
