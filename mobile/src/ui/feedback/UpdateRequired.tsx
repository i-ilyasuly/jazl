// Бэкенд 426 update_required қайтарса (ескі нұсқа): толық экран, дүкенге сілтеме.
import { Linking, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { isSafeUrl } from '@/lib/safeUrl';
import { Button } from '../primitives/Button';
import { Screen } from '../primitives/Surface';
import { Text } from '../primitives/Text';

export function UpdateRequired({ storeUrl }: { storeUrl: string | null }) {
  const { t } = useT();
  return (
    <Screen>
      <View style={s.box}>
        <Text size={24} weight="bold" align="center">{t('Қосымшаны жаңарту керек')}</Text>
        <Text size={15} color="ink2" align="center">{t('Бұл нұсқа ескірді. Жаңа нұсқасын орнатыңыз.')}</Text>
        {storeUrl && isSafeUrl(storeUrl) ? <Button title={t('Жаңарту')} onPress={() => void Linking.openURL(storeUrl)} style={{ marginTop: 16 }} /> : null}
      </View>
    </Screen>
  );
}
const s = StyleSheet.create({ box: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 10 } });
