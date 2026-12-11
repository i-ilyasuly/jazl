// Мәтін: Figma өлшемі (size) + салмағы (weight) + түс токені (color). Жол биіктігі Figma «auto»-ға тең (tokens.lineHeightFor).
// Қаріп — Figma-дағы Inter 3.19; әріп аралығы Figma-дағыдай (12–20: −0,6%, 26+: −2,5%; tokens.trackingFor).
// Android: includeFontPadding өшірулі — Figma-дағыдай тығыз жол. Өлшем шкалаға (snapSize), салмақ ережеге (weightFor) түседі — бүкіл қосымшада бірдей.
// Қолжетімділік: жүйелік үлкен қаріп ескеріледі, бірақ 1,4 есеге дейін (карточкалар мен батырмалар биіктігі бекітілген — одан үлкенде мәтін кесіледі).
import { createContext, useContext } from 'react';
import { Text as RNText, type TextProps, type TextStyle, Platform } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts, lineHeightFor, snapSize, trackingFor, weightFor, type ColorName, type FontSize, type Weight } from '@/theme/tokens';

/** Бет масштабы (Патша 2026-12-11): Figma 393 енге салынған беттер тар телефонда (мыс. 360) бүтіндей k = ені / 393 есе кішірейеді —
 *  мәтін де, шегіністер де бірге (ui/scale.ts). Бет өз ағашын <TextScale.Provider value={k}> ішіне алады; парақтар (Sheet) — 1. */
export const TextScale = createContext(1);
const half = (n: number) => Math.round(n * 2) / 2;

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
  const k = useContext(TextScale);
  const base = snapSize(size); // 6 өлшемді шкала; берілген жол биіктігі сол қатынаспен
  const fs = k === 1 ? base : half(base * k);
  const lh = k === 1 ? (lineHeight != null ? Math.round((lineHeight * base) / size) : lineHeightFor(base)) : half((lineHeight != null ? (lineHeight * base) / size : base * 1.21) * k);
  return (
    <RNText
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[
        {
          fontFamily: fonts[weightFor(base, weight)],
          fontSize: fs,
          lineHeight: lh,
          letterSpacing: trackingFor(base, fs),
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
