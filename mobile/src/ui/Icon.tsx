// Белгіше: Figma icon/* (icon-data.ts). Монохромдары color токенімен боялады; «on» — ішкі ойық түсі (мыс. толтырылған үйдің сызығы).
import { memo } from 'react';
import { SvgXml } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { ICONS, type IconName } from './icon-data';

/** strokePx — сызық жуандығы экрандағы нүктемен (Figma-дағыдай белгіше кішірейгенде сызық жіңішкермейді) */
type Props = { name: IconName; size?: number; color?: ColorName; on?: ColorName; strokePx?: number };

export const Icon = memo(function Icon({ name, size = 24, color = 'ink', on = 'surface', strokePx }: Props) {
  const { c } = useTheme();
  let xml = ICONS[name].replaceAll('currentColor', c[color]).replaceAll('var(--on)', c[on]);
  if (strokePx) {
    const vb = Number(/viewBox="0 0 ([\d.]+)/.exec(xml)?.[1] ?? 24);
    xml = xml.replace(/stroke-width="[\d.]+"/g, `stroke-width="${Math.round(((strokePx * vb) / size) * 100) / 100}"`);
  }
  return <SvgXml xml={xml} width={size} height={size} accessibilityElementsHidden importantForAccessibility="no" />;
});
