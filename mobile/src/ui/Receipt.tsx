// 35-құжат 3.6 (Reacticx «Receipt Card»): нағыз қағаз чек сезімі — жоғарғы бөлік пен жолдардың арасында екі жақта жарты дөңгелек
// «тесік» және үзік сызық, төменгі жиегі тісті (ара), жолдарда кілт пен мәннің арасы нүктемен толады. Бет ашылғанда чек
// принтерден шыққандай жоғарыдан сәл төмен жылжып шығады. Сызықтар SVG-мен (iOS бір жақты dashed жиекті салмайды).
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import Svg, { Line, Path } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

const NOTCH = 10; // тесік радиусы
const TOOTH = 14; // бір тістің ені

export function ReceiptCard({ head, children, testID }: { head: ReactNode; children: ReactNode; testID?: string }) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => { const v = Math.round(e.nativeEvent.layout.width); if (v !== w) setW(v); };
  const n = w > 0 ? Math.max(4, Math.round(w / TOOTH)) : 0;
  const tw = n ? w / n : 0;
  // Тістер: жоғарғы жиек тегіс, астыңғысы — ∨∨∨ (әр тіс ортасында 8 px төмен)
  const teeth = n ? `M0 0 H${w} ` + Array.from({ length: n }, (_, i) => `L${w - (i + 0.5) * tw} 8 L${w - (i + 1) * tw} 0`).join(' ') + ' Z' : '';
  return (
    <Animated.View testID={testID} onLayout={onLayout} entering={reduce ? undefined : FadeInDown.duration(420).withInitialValues({ opacity: 0, transform: [{ translateY: -18 }] })}>
      <View style={[s.top, { backgroundColor: c.surface }]}>{head}</View>
      <View style={[s.cut, { backgroundColor: c.surface }]}>
        <View style={[s.notch, { left: -NOTCH, backgroundColor: c.bg }]} />
        <Svg height={2} style={s.cutLine}><Line x1="0" y1="1" x2="100%" y2="1" stroke={c.line} strokeWidth={1.5} strokeDasharray="6 5" /></Svg>
        <View style={[s.notch, { right: -NOTCH, backgroundColor: c.bg }]} />
      </View>
      <View style={[s.body, { backgroundColor: c.surface }]}>{children}</View>
      {w > 0 ? <Svg width={w} height={8} accessibilityElementsHidden importantForAccessibility="no"><Path d={teeth} fill={c.surface} /></Svg> : null}
    </Animated.View>
  );
}

/** Кілт ······ мән (мән ұзын болса, 2 жолға бөлінеді, нүктелер астыңғы жолда қалады) */
export function ReceiptRow({ k, v }: { k: string; v: string }) {
  const { c } = useTheme();
  return (
    <View style={s.row} accessible accessibilityLabel={`${k}: ${v}`}>
      <Text size={14} color="ink2">{k}</Text>
      <Svg height={2} style={s.leader}><Line x1="0" y1="1" x2="100%" y2="1" stroke={c.ink3} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="1.5 4" strokeLinecap="round" /></Svg>
      <Text size={14} weight="semibold" style={s.val} numberOfLines={2} selectable>{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  top: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 14 },
  cut: { height: NOTCH * 2, justifyContent: 'center' },
  notch: { position: 'absolute', top: 0, width: NOTCH * 2, height: NOTCH * 2, borderRadius: NOTCH },
  cutLine: { marginHorizontal: NOTCH + 8, alignSelf: 'stretch' },
  body: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 18, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  leader: { flex: 1, minWidth: 16, marginBottom: 5 },
  val: { maxWidth: '62%', textAlign: 'right' },
});
