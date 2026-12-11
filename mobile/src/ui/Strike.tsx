// Сызылған баға (ескі баға). Android-та (Fabric + жеке қаріп + бекітілген жол биіктігі) textDecorationLine кейде салынбайды —
// P30 lite, 2026-12-01: ұсыныс бетіндегі «16 000 ₸» сызылмаған. Сондықтан сызықты өзіміз саламыз: мәтін ортасынан 1,5 px.
import { View, type TextStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName, FontSize, Weight } from '@/theme/tokens';
import { Text } from './Text';

export function Strike({ children, size = 15, color = 'ink3', weight = 'regular', testID, textStyle }: { children: string; size?: FontSize; color?: ColorName; weight?: Weight; testID?: string; textStyle?: TextStyle }) {
  const { c } = useTheme();
  return (
    <View style={{ alignSelf: 'flex-start', justifyContent: 'center' }} testID={testID} accessibilityLabel={children}>
      <Text size={size} color={color} weight={weight} style={textStyle} accessibilityElementsHidden>{children}</Text>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: size >= 15 ? 1.5 : 1, marginTop: size >= 15 ? 0 : 0.5, backgroundColor: c[color] }} />
    </View>
  );
}
