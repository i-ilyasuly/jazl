// Сканер (4-кезең: камера, QR, растау). 0-кезеңде — орын ғана.
import { router } from 'expo-router';
import { View } from 'react-native';

import { useT } from '@/i18n';
import { Button } from '@/ui/Button';
import { Placeholder } from '@/ui/Placeholder';

export default function Scanner() {
  const { t } = useT();
  return (
    <View style={{ flex: 1 }}>
      <Placeholder title="Сканер" stage={4} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 40 }}>
        <Button title={t('Жабу')} variant="secondary" onPress={() => router.back()} />
      </View>
    </View>
  );
}
