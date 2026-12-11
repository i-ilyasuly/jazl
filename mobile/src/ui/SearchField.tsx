// iOS іздеу жолы (Reacticx «Search Bar» сабағы; Патша, 2026-12-04): өрісті басқанда ол тегіс тарылып, оң жақтан «Болдырмау» жылжып шығады;
// «Болдырмау» — мәтін тазаланып, пернетақта жабылып, бәрі орнына қайтады. Ені анимацияланады (көршілер секірмейді), 240 мс ease-out.
// Бір өріс, төрт жерде (Патша, B + C, 2026-12-11): басты бет, іздеу беті, карта, санат беті — бір өлшем, бір белгіше, бір мәтін.
import { useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useDerivedValue, useReducedMotion, withTiming } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

/** Бірыңғай іздеу өрісі: 48 dp (Android 48×48, ≈7,6 мм), толық дөңгелек, ішкі шегініс 16, белгіше 20 мен мәтін арасы 10. */
export const SEARCH_FIELD = { height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 } as const;
/** Өріс мәтіні: 15 Regular; кеңес түсі — ink2 (сұр, 5,1:1), енгізілген сөз — ink (қара): кеңес «жазылып қойған сөз» болып көрінбейді. */
export const SEARCH_TEXT = 15;

export function SearchField({ value, onChange, placeholder, label, testID, style, onSubmit }: {
  value: string; onChange: (v: string) => void; placeholder: string; label: string; testID?: string; style?: StyleProp<ViewStyle>; onSubmit?: () => void;
}) {
  const { c } = useTheme();
  const { t } = useT();
  const reduce = useReducedMotion();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focus, setFocus] = useState(false);
  const [cw, setCw] = useState(0); // «Болдырмау» мәтінінің ені (өлшенеді)
  const open = useDerivedValue(() => withTiming(focus ? 1 : 0, { duration: reduce ? 0 : 240, easing: Easing.out(Easing.cubic) }), [focus, reduce]);
  const cancelSt = useAnimatedStyle(() => ({ width: open.get() * (cw + 12), opacity: open.get(), transform: [{ translateX: (1 - open.get()) * 16 }] }), [cw]);
  const cancel = () => { onChange(''); input.current?.blur(); setFocus(false); };
  return (
    <View style={[s.row, style]}>
      <View style={[s.field, { backgroundColor: c.surface }]}>
        <Icon name="search" size={20} color="ink" />
        <TextInput ref={input} testID={testID} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.ink2} accessibilityLabel={label}
          onFocus={() => setFocus(true)} onBlur={() => { if (!value) setFocus(false); }} onSubmitEditing={onSubmit}
          selectionColor={c.green} cursorColor={c.green} returnKeyType="search" autoCorrect={false}
          style={[s.input, { color: c.ink }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]} />
        {value ? <Pressable accessibilityLabel={t('Тазалау')} hitSlop={12} onPress={() => { onChange(''); input.current?.focus(); }}><Icon name="clear" size={20} color="ink3" on="onAccent" /></Pressable> : null}
      </View>
      <Animated.View style={[s.cancelBox, cancelSt]} pointerEvents={focus ? 'auto' : 'none'}>
        <Pressable testID={testID ? `${testID}-cancel` : undefined} accessibilityRole="button" onPress={cancel} hitSlop={8} feedback="none" scaleTo={1} style={{ paddingLeft: 12 }}>
          <Text size={15} weight="semibold" color="ink2" numberOfLines={1} style={{ width: cw || undefined }}>{t('Болдырмау')}</Text>
        </Pressable>
      </Animated.View>
      {/* Өлшеу: контейнер 0 ені кезінде мәтін қысылмас үшін — бөлек, көрінбейтін */}
      <Text size={15} weight="semibold" style={s.measure} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        onLayout={(e) => { const w = Math.ceil(e.nativeEvent.layout.width); if (w !== cw) setCw(w); }}>{t('Болдырмау')}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  field: { flex: 1, ...SEARCH_FIELD },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: SEARCH_TEXT, padding: 0 },
  measure: { position: 'absolute', opacity: 0, left: 0, top: 0 },
  cancelBox: { overflow: 'hidden', alignItems: 'flex-start', justifyContent: 'center' },
});
