// Ауыстырғыш (Figma 19-C, 22-A): iOS үлгісі, қосулы — жасыл. RN Switch-тің жүйелік түрі, тек түстері токеннен.
import { Platform, Switch } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fixed } from '@/theme/tokens';

export function Toggle({ value, onChange, disabled, testID, label }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean; testID?: string; label?: string }) {
  const { c } = useTheme();
  return (
    <Switch testID={testID} accessibilityLabel={label} value={value} onValueChange={onChange} disabled={disabled}
      trackColor={{ false: c.track, true: c.green }} thumbColor={Platform.OS === 'android' ? fixed.white : undefined} ios_backgroundColor={c.track} />
  );
}
