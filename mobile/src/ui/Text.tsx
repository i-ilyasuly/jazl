// Мәтін: Figma өлшемі (size) + салмағы (weight) + түс токені (color). Жол биіктігі Figma «auto»-ға тең (tokens.lineHeightFor).
// Android: includeFontPadding өшірулі — Figma-дағыдай тығыз жол. Өлшем шкалаға (snapSize), салмақ ережеге (weightFor) түседі — бүкіл қосымшада бірдей.
// Қолжетімділік: жүйелік үлкен қаріп ескеріледі, бірақ 1,4 есеге дейін (карточкалар мен батырмалар биіктігі бекітілген — одан үлкенде мәтін кесіледі).
import { Text as RNText, type TextProps, type TextStyle, Platform } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts, lineHeightFor, snapSize, weightFor, type ColorName, type FontSize, type Weight } from '@/theme/tokens';

export type TxtProps = TextProps & {
  size?: FontSize;
  weight?: Weight;
  color?: ColorName;
  align?: TextStyle['textAlign'];
  /** Figma-да жол биіктігі нақты берілген жерлер (мыс. 14/20) */
  lineHeight?: number;
  tabular?: boolean;
};

export function Text({ size = 15, weight = 'regular', color = 'ink', align, lineHeight, tabular, style, ...rest }: TxtProps) {
  const { c } = useTheme();
  const fs = snapSize(size); // 6 өлшемді шкала; берілген жол биіктігі сол қатынаспен
  const lh = lineHeight != null ? Math.round((lineHeight * fs) / size) : lineHeightFor(fs);
  return (
    <RNText
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[
        {
          fontFamily: fonts[weightFor(fs, weight)],
          fontSize: fs,
          lineHeight: lh,
          color: c[color],
          textAlign: align,
          ...(tabular ? { fontVariant: ['tabular-nums'] as TextStyle['fontVariant'] } : null),
          ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
        },
        style,
      ]}
    />
  );
}
