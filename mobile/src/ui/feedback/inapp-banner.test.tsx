// Duet 2 · 12: қосымша ашық тұрғанда келген хабарландыру баннері (Figma 883:12012) — мазмұны, «Көру», қазақша/орысша.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LangProvider } from '@/i18n';
import { bannerFrom, splitFirst } from '@/lib/pushBanner';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { InAppBannerHost, showInApp } from './InAppBanner';

const wrap = (ui: ReactNode, lang: 'kk' | 'ru' = 'kk') => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 54, left: 0, right: 0, bottom: 34 } }}>
    <GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>
  </SafeAreaProvider>,
);

describe('Duet 2 · 12 ішкі баннер', () => {
  it('мәтінді тақырып пен жолға бөледі', () => {
    expect(splitFirst('Тойымды: 2 донер қалды. Қалғаны жаңа пакетке көшеді.')).toEqual(['Тойымды: 2 донер қалды.', 'Қалғаны жаңа пакетке көшеді.']);
    expect(splitFirst('Пакетке 3 күн қалды')).toEqual(['Пакетке 3 күн қалды', undefined]);
    const b = bannerFrom({ title: 'Medeo', body: 'Тойымды: 2 донер қалды. Қалғаны жаңа пакетке көшеді.', data: { start: 'pack_1' } });
    expect(b).toMatchObject({ kicker: 'MEDEO', title: 'Тойымды: 2 донер қалды.', sub: 'Қалғаны жаңа пакетке көшеді.' });
    const c = bannerFrom({ title: 'Medeo', body: '9 600 ₸ · 1 донер 1 600 ₸', data: { kicker: 'Жаңа ұсыныс · Dämdi Doner', title: 'Донер комбо · 6 дана', image: 'http://x/y.png' } });
    expect(c).toMatchObject({ kicker: 'ЖАҢА ҰСЫНЫС · DÄMDI DONER', title: 'Донер комбо · 6 дана', sub: '9 600 ₸ · 1 донер 1 600 ₸', image: undefined });
    expect(bannerFrom({ title: 'Medeo', body: ' ' })).toBeNull();
  });

  it('көрсетеді, «Көру» тиісті бетті ашады (kk/ru)', async () => {
    for (const lang of ['kk', 'ru'] as const) {
      const onOpen = jest.fn();
      const r = await wrap(<InAppBannerHost onOpen={onOpen} />, lang);
      await act(async () => { showInApp(bannerFrom({ title: 'Medeo', body: 'Пакетке 3 күн қалды. Тойымды: 2 донер қалды.', data: { start: 'pack_7' } })!); });
      expect(screen.getByTestId('inapp-banner')).toBeTruthy();
      expect(screen.getByText('MEDEO')).toBeTruthy();
      expect(screen.getByText('Пакетке 3 күн қалды.')).toBeTruthy();
      expect(screen.getByText(lang === 'kk' ? 'Көру' : 'Смотреть')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('inapp-banner-view'));
      expect(onOpen).toHaveBeenCalledWith({ start: 'pack_7' });
      await r.unmount();
    }
  });
});
