// Medeo белгілері — бір жерде (Патша кейін логотипті ауыстырғанда тек осы файл өзгереді).
// • Mark — Duet 24 «A · Мұз шыңы» (уақытша, Патша: «кейін міндетті түрде ауыстырылады»): екі шың бір сызықпен — «m» әрпі, тау және мұз.
//   Figma 834:16974: жақтау 88×88, сызық 11,92, ұштары мен бұрыштары дөңгелек; жол нүктелері Figma векторынан (834:16975) дәл көшірілді.
// • DotWordmark — Duet 01 «Кіру» v1-b тақырыбындағыдай: нүкте 18 (accent) + «medeo» (Duet/H2), аралық 8, биіктігі 30.
//   Figma-да кіру беті әлі нүктелі белгімен салынған, 24-бөлімде — «М» белгісі; қайсысы қалатынын Патша шешеді (есепте сұрақ).
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

export const MARK_PATH = 'M7.333 66 27.5 22 44 51.333 60.5 22 80.667 66';
export const MARK_STROKE = 11.917;

export function Mark({ size, color = 'accent' }: { size: number; color?: ColorName }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 88 88" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={MARK_PATH} stroke={c[color]} strokeWidth={MARK_STROKE} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

export function DotWordmark() {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(8, k), height: sc(30, k) }} accessibilityRole="image" accessibilityLabel="Medeo">
      <View style={{ width: sc(18, k), height: sc(18, k), borderRadius: sc(9, k), backgroundColor: c.accent }} />
      <Text type="h2">medeo</Text>
    </View>
  );
}
