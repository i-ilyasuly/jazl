// Әлі кодқа көшпеген экран: атауы және кезең нөмірі. back — стектегі бет болса «Артқа» батырмасы.
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { IconButton, Screen } from './Surface';
import { Text } from './Text';

export function Placeholder({ title, stage, back, note }: { title: string; stage: number; back?: boolean; note?: string }) {
  const { t } = useT();
  return (
    <Screen>
      {back ? <View style={{ paddingHorizontal: 16, paddingTop: 6 }}><IconButton icon="back" label={t('Артқа')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} /></View> : null}
      <View style={s.box}>
        <Text size={28} weight="bold" accessibilityRole="header">{t(title)}</Text>
        {note ? <Text size={17} weight="semibold">{note}</Text> : null}
        <Text size={15} color="ink2">{t('Бұл бет келесі кезеңде жасалады')} · {stage}</Text>
      </View>
    </Screen>
  );
}
const s = StyleSheet.create({ box: { paddingHorizontal: 24, paddingTop: 24, gap: 8 } });
