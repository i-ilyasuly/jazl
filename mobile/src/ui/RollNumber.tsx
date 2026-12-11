// Айналатын сан (Reacticx «Rolling Counter» идеясы; Патша, 2026-12-04): сан өзгергенде әр цифр спидометрдей тігінен айналып,
// жаңа мәнге тоқтайды. Негізі — number-flow-react-native (FlowMoney-мен бір қозғалтқыш, бір сезім).
// • from0 — бет ашылғанда 0-ден нақты мәнге дейін айналып шығады (үнем, бонус: «жинағаным өсіп келеді» сезімі);
// • money — «₸» жұрнағымен сома; әйтпесе таза сан (мыс. «8 / 12» ішіндегі 8);
// • Reduce Motion — бірден соңғы мән (NumberFlow өзі де ескереді, from0 өшеді).
// Экран оқитын құралға — дайын мәтін (accessibilityLabel), цифрлар жасырын.
import { NumberFlow } from 'number-flow-react-native';
import { useEffect, useState } from 'react';
import { View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { money as fmtMoney } from '@/i18n';

export function RollNumber({ value, textStyle, money, from0, prefix, suffix, style, testID }: {
  value: number; textStyle: TextStyle; money?: boolean; from0?: boolean; prefix?: string; suffix?: string; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(from0 && !reduce ? 0 : value);
  // from0: бірінші кадрда 0 салынады, сосын нақты мән — айналу көрінеді
  useEffect(() => {
    const tm = setTimeout(() => setShown(value), shown === value ? 0 : 120);
    return () => clearTimeout(tm);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = `${prefix ?? ''}${money ? fmtMoney(value) : String(value)}${suffix ?? ''}`;
  return (
    <View style={[{ flexDirection: 'row' }, style]} testID={testID} accessible accessibilityLabel={label} aria-label={label}>
      <NumberFlow value={shown} locales="ru-RU" format={{ maximumFractionDigits: 0 }} prefix={prefix} suffix={money ? ` ₸${suffix ?? ''}` : suffix} style={textStyle} />
    </View>
  );
}
