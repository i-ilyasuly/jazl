// PIN енгізу өрісі: 4 нүкте + көрінбейтін сандық TextInput.
// Пернетақта (Патша, 2026-12-04: «Жаңа PIN ойлап табыңыз — жүйелік пернетақта шықпайды»): Modal/парақ ішінде autoFocus Android-та
// парақ көрінгенге дейін іске қосылып, жоғалып қалады. Енді парақ анимациясы біткен соң (320 мс) фокус қайта қойылады, ал нүктелерді
// басқанда — пернетақта қайта ашылады. Өріс 1×1 емес, нүктелердің астында толық өлшемді (Android 1 px өріске пернетақта бермейді).
import { useEffect, useRef, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

type Props = { value: string; onChange: (digits: string) => void; editable?: boolean; testID?: string; label: string; shakeStyle?: object; dots?: ReactNode };
export function PinField({ value, onChange, editable = true, testID, label, shakeStyle }: Props) {
  const { c } = useTheme();
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const t1 = setTimeout(() => ref.current?.focus(), 60);
    const t2 = setTimeout(() => { if (!ref.current?.isFocused()) ref.current?.focus(); }, 320);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);
  const focus = () => { if (ref.current?.isFocused()) { Keyboard.dismiss(); setTimeout(() => ref.current?.focus(), 50); } else ref.current?.focus(); };
  return (
    <Pressable onPress={focus} accessible={false} style={{ alignSelf: 'center' }}>
      <Animated.View style={[s.dots, shakeStyle]} pointerEvents="none">
        {[0, 1, 2, 3].map((i) => <View key={i} style={[s.dot, { backgroundColor: i < value.length ? c.ink : c.track }]} />)}
      </Animated.View>
      <TextInput ref={ref} testID={testID} value={value} editable={editable} keyboardType="number-pad" inputMode="numeric" maxLength={4} secureTextEntry caretHidden
        contextMenuHidden autoComplete="off" importantForAutofill="no"
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, 4))}
        style={[s.input, { fontFamily: fonts.regular }]} accessibilityLabel={label} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 18, paddingVertical: 10 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  input: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.02, color: 'transparent' },
});
