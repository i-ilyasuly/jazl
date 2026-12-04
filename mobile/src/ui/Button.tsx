// Батырма (Figma 04 «Батырмалар»): биіктігі 56, бұрышы 20.
// primary — қара фон, 17 Semi Bold ақ мәтін; secondary — fill фон, 16 Semi Bold ink, ішкі шегініс 20, белгіше 20 (аралығы 8);
// danger — жою әрекеті; plain — мәтін-сілтеме (Figma: көк 15 Semi Bold, мыс. «Нөмірді өзгерту»).
// Жүктелу күйі: басылмайды, айналатын белгі (Figma 08 «Төлеу батырмасы · күйлер» — қайта басу екінші сұрау жасамайды).
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from './Icon';
import { PulsingDots } from './Motion';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'danger' | 'plain';
type Props = {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Ені: fill — ата-анасына толық, auto — мазмұнына қарай */
  width?: 'fill' | 'auto';
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
};

const V: Record<Variant, { bg: ColorName | null; fg: ColorName; size: 15 | 16 | 17 }> = {
  primary: { bg: 'ink', fg: 'bg', size: 17 },
  secondary: { bg: 'fill', fg: 'ink', size: 16 },
  danger: { bg: 'danger', fg: 'onAccent', size: 17 },
  plain: { bg: null, fg: 'blue', size: 15 },
};

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, width = 'fill', style, accessibilityHint, testID }: Props) {
  const { c, scheme } = useTheme();
  const v = V[variant];
  // primary: жарықта қара фон + ақ мәтін; қараңғыда керісінше (Figma қараңғы фреймдері)
  const fg = variant === 'primary' ? (scheme === 'dark' ? c.bg : c.onAccent) : c[v.fg];
  const busy = Boolean(loading);
  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      disabled={disabled}
      accessibilityState={{ disabled: Boolean(disabled), busy }}
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      testID={testID}
      feedback={variant === 'plain' ? 'selection' : 'light'}
      style={[
        variant === 'plain' ? s.plain : s.base,
        v.bg ? { backgroundColor: c[v.bg] } : null,
        width === 'fill' ? s.fill : null,
        variant === 'secondary' ? s.secondaryPad : null,
        style,
      ]}
    >
      {busy ? (
        <PulsingDots color={fg} />
      ) : (
        <View style={s.row}>
          {icon ? <Icon name={icon} size={20} color={variant === 'secondary' ? 'ink' : 'onAccent'} /> : null}
          <Text size={v.size} weight="semibold" style={{ color: fg }} numberOfLines={1}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  base: { height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryPad: { paddingHorizontal: 20 },
  plain: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  fill: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
