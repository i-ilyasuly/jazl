// Medeo белгісі — бір жерде (Патша бекітті, 2026-12-22): алты жапырақты түймедақ, сары өзек.
// Оң жоғарғы жапырақ сыртқа шығып тұр — «үзіліп жатқан жапырақ». Ортадағы нүкте — пайдаланушы, жапырақтар — ұсыныстар.
// Figma «Логотип · жаңа (21.12)» → «✅ Бекітілген» (972:2029), компонент 972:2340.
// Белгіше мен ашылу экранының суреттері (assets/images): npm run brand:assets.
// • Wordmark — Duet 01 «Кіру» тақырыбы: гүл 28 + «medeo» (Duet/H2), аралық 8, биіктігі 30.
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import mark from './mark.json';
import { useTheme } from '@/theme/ThemeProvider';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

// Пішіні mark.json-да (белгіше суреттерін жасайтын скрипт те содан оқиды). Өзектің ортасы — (0, 0)
const { petals: PETALS, core: CORE_R, radius: R } = mark;
const VIEW_BOX = `${-R} ${-R} ${2 * R} ${2 * R}`;

export function Mark({ size }: { size: number }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox={VIEW_BOX} accessibilityElementsHidden importantForAccessibility="no">
      {PETALS.map((d) => (
        <Path key={d} d={d} fill={c.accent} />
      ))}
      <Circle cx={0} cy={0} r={CORE_R} fill={c.yellow} />
    </Svg>
  );
}

export function Wordmark() {
  const k = usePageScale();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(8, k), height: sc(30, k) }} accessibilityRole="image" accessibilityLabel="Medeo">
      <Mark size={sc(28, k)} />
      <Text type="h2">medeo</Text>
    </View>
  );
}
