// Белгіше: Figma icon/* (icon-data.ts). Монохромдары color токенімен боялады; «on» — ішкі ойық түсі (мыс. толтырылған үйдің сызығы).
import { memo } from 'react';
import { SvgXml } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { ICONS, type IconName } from './icon-data';

type Props = { name: IconName; size?: number; color?: ColorName; on?: ColorName };

export const Icon = memo(function Icon({ name, size = 24, color = 'ink', on = 'surface' }: Props) {
  const { c } = useTheme();
  const xml = ICONS[name].replaceAll('currentColor', c[color]).replaceAll('var(--on)', c[on]);
  return <SvgXml xml={xml} width={size} height={size} accessibilityElementsHidden importantForAccessibility="no" />;
});
