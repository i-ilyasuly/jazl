import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { LangProvider } from '@/i18n';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { Button } from './primitives/Button';
import { Segmented } from './primitives/Controls';
import { ListGroup, ListRow } from './layout/List';

const wrap = async (ui: ReactNode, lang: 'kk' | 'ru' = 'kk') => render(<GestureHandlerRootView><ThemeProvider><LangProvider initial={lang}>{ui}</LangProvider></ThemeProvider></GestureHandlerRootView>);

describe('UI жиынтығы', () => {
  it('Button: басылады, жүктелуде — басылмайды және busy', async () => {
    const onPress = jest.fn();
    const { rerender } = await wrap(<Button title="Төлеу · 6 000 ₸" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Төлеу · 6 000 ₸' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    await rerender(<ThemeProvider><LangProvider initial="kk"><Button title="Төлеу" onPress={onPress} loading /></LangProvider></ThemeProvider>);
    const b = screen.getByRole('button', { name: 'Төлеу' });
    expect(b.props.accessibilityState).toMatchObject({ busy: true });
    await fireEvent.press(b);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Segmented: tab рөлі, таңдалғаны selected, басқанда onChange', async () => {
    const onChange = jest.fn();
    await wrap(<Segmented items={[{ key: 'a', label: 'Белсенді · 3' }, { key: 'b', label: 'Тарих' }]} value="a" onChange={onChange} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0].props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(tabs[1]);
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('ListRow: атауы мен түсініктемесі экран оқу құралына бірге айтылады', async () => {
    await wrap(<ListGroup title="БАПТАУЛАР"><ListRow title="Тіл" subtitle="Қазақша" icon="map" onPress={() => undefined} /></ListGroup>);
    expect(screen.getByRole('button', { name: 'Тіл, Қазақша' })).toBeTruthy();
    expect(screen.getByText('БАПТАУЛАР')).toBeTruthy();
  });
});
