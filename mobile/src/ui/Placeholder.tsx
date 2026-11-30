// Әлі кодқа көшпеген экран (0-кезең): атауы және кезең нөмірі.
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { Screen } from './Surface';
import { Text } from './Text';

export function Placeholder({ title, stage }: { title: string; stage: number }) {
  const { t } = useT();
  return (
    <Screen>
      <View style={s.box}>
        <Text size={28} weight="bold">{t(title)}</Text>
        <Text size={15} color="ink2">{t('Бұл бет келесі кезеңде жасалады')} · {stage}</Text>
      </View>
    </Screen>
  );
}
const s = StyleSheet.create({ box: { paddingHorizontal: 24, paddingTop: 24, gap: 8 } });
