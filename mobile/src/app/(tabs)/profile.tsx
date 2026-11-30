// Профиль (5-кезеңде Figma 06 бойынша толық жасалады). 1-кезеңде: қонақ — «Кіру», кірген — аты және «Шығу».
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Surface';
import { Text } from '@/ui/Text';

export default function Profile() {
  const { t } = useT();
  const { status, user, signOut } = useAuth();
  const signed = status === 'signedIn';
  return (
    <Screen>
      <View style={s.box}>
        <Text size={28} weight="bold" accessibilityRole="header">{t('Профиль')}</Text>
        {signed ? (
          <>
            <Text size={17} weight="semibold" testID="profile-name">{[user?.firstName, user?.lastName].filter(Boolean).join(' ') || t('Medeo клиенті')}</Text>
            <Text size={15} color="ink2">{t('Бұл бет келесі кезеңде жасалады')} · 5</Text>
            <Button title={t('Шығу')} variant="secondary" onPress={() => void signOut()} style={{ marginTop: 16 }} testID="profile-logout" />
          </>
        ) : (
          <>
            <Text size={15} color="ink2">{t('Пакет сатып алу және қолдану үшін кіріңіз')}</Text>
            <Button title={t('Кіру')} onPress={() => router.push('/login')} style={{ marginTop: 16 }} testID="profile-login" />
          </>
        )}
      </View>
    </Screen>
  );
}
const s = StyleSheet.create({ box: { paddingHorizontal: 24, paddingTop: 24, gap: 8 } });
