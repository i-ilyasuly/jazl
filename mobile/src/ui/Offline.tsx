// Duet 2 · 25 «Интернет жоқ» (Figma 900:5169 жарық, 900:5182 қараңғы): толық бет — сары шеңбердегі «!», тақырып, түсіндірме,
// «Қайта көру» (негізгі) және «Пакеттерімді ашу» (мөлдір). «Байланыс оралғанда бет өзі жаңарады»: бет көрініп тұрғанда 5 с сайын
// өзі қайта сұрайды (жеке модульсіз — желі оралса, келесі сұрау сәтті өтеді).
import { useEffect } from 'react';
import { View, useWindowDimensions } from 'react-native';

import { useT } from '@/i18n';
import { BigButton } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { sc, usePageScale } from './scale';
import { Text, TextScale } from './Text';

export const OFFLINE_RETRY_MS = 5000;

export function OfflineState({ onRetry, onPacks }: { onRetry: () => void; onPacks?: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { height } = useWindowDimensions();
  useEffect(() => { const id = setInterval(onRetry, OFFLINE_RETRY_MS); return () => clearInterval(id); }, [onRetry]);
  return (
    <TextScale.Provider value={k}>
      <View testID="offline" accessibilityLiveRegion="polite" style={{ flex: 1, backgroundColor: c.dBg, paddingHorizontal: z(32), paddingTop: Math.round(height * 260 / 852) }}>
        <View style={{ alignItems: 'center', gap: z(12) }}>
          <View style={{ width: z(88), height: z(88), borderRadius: 999, backgroundColor: c.warningSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Text exact size={40} weight="bold" tracking={0} color="warning">!</Text>
          </View>
          <Text exact size={24} weight="bold" tracking={0} align="center" accessibilityRole="header">{t('Интернет жоқ')}</Text>
          <Text type="body" color="ink2" align="center">{t('Байланыс оралғанда бет өзі жаңарады. Сатып алған пакеттеріңіз бен QR сканер интернетсіз де ашылады.')}</Text>
          <View style={{ alignSelf: 'stretch', paddingTop: z(12), gap: z(10) }}>
            <BigButton testID="offline-retry" title={t('Қайта көру')} onPress={onRetry} />
            {onPacks ? <BigButton testID="offline-packs" tone="clear" title={t('Пакеттерімді ашу')} onPress={onPacks} /> : null}
          </View>
        </View>
      </View>
    </TextScale.Provider>
  );
}
