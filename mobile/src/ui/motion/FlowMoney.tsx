// Санағыштай айналатын сома (Патша, 2026-12-01: «дана нұсқасын ауыстырғанда сызылған баға, төлеу батырмасындағы сан,
// бөліп төлеудегі сан да анимация болып ауыссын, бірақ басқа элементтерді итеріп жібермесін»).
// number-flow-react-native (NumberFlow-ның RN нұсқасы) + орын алдын ала сақталады: барлық мүмкін мәндердің ең енін
// көрінбейтін мәтінмен өлшеп, контейнерге сол енді береміз — сан ауысқанда көршілер жылжымайды. strike — үстінен сызық (ескі баға).
import { NumberFlow } from 'number-flow-react-native';
import { useEffect, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { StyleSheet, Text as RNText, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { money } from '@/i18n';

export function FlowMoney({ value, values, textStyle, strike, align = 'left', style, testID, fit }: {
  /** Ені салынған соманың өзінікі (ең ұзынынікі емес): қасындағы ескі баға әрқашан бірдей аралықта тұрады (Патша, 2026-12-28) */
  fit?: boolean; value: number; values: number[]; textStyle: TextStyle; strike?: string; align?: 'left' | 'center' | 'right'; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const [ws, setWs] = useState<Record<number, number>>({});
  const all = Array.from(new Set([value, ...values]));
  const w = Math.max(0, ...Object.values(ws));
  // Сызық ағымдағы соманың енімен бірге созылып-жиырылады
  const lw = useSharedValue(0);
  useEffect(() => { const x = ws[value]; if (x) lw.set(lw.get() === 0 ? x : withTiming(x, { duration: 380 })); }, [ws, value, lw]);
  const lineSt = useAnimatedStyle(() => ({ width: lw.get() }));
  return (
    <View style={[{ width: !fit && w ? w + 2 : undefined, alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center' }, style]} testID={testID} accessibilityLabel={money(value)}>
      {/* Өлшеу: ең ұзын мәтіннің ені (көрінбейді, орын алмайды) */}
      <View style={s.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {all.map((v) => <RNText key={v} style={textStyle} onLayout={(e) => { const x = Math.ceil(e.nativeEvent.layout.width); setWs((p) => (p[v] === x ? p : { ...p, [v]: x })); }}>{money(v)}</RNText>)}
      </View>
      <NumberFlow value={value} locales="ru-RU" format={{ maximumFractionDigits: 0 }} suffix=" ₸" style={textStyle} />
      {strike ? <Animated.View pointerEvents="none" style={[s.line, { backgroundColor: strike, height: (textStyle.fontSize ?? 15) >= 15 ? 1.5 : 1 }, align === 'right' ? { right: 0 } : align === 'center' ? { alignSelf: 'center' } : { left: 0 }, lineSt]} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  measure: { position: 'absolute', opacity: 0, left: 0, top: 0, flexDirection: 'column', alignItems: 'flex-start' },
  line: { position: 'absolute', top: '50%' },
});
