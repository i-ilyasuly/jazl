// Күйлер: жүктелу қаңқасы (мазмұн пішінімен), желі қатесі (қайталау батырмасымен), бос нәтиже.
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { TILE_R, type ColorName } from '@/theme/tokens';
import { Button } from './Button';
import { Skeleton } from './Feedback';
import { Halo } from '@/ui/Motion';
import { Sway } from '@/ui/Sway';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Text } from './Text';

export function HomeSkeleton() {
  return (
    <View style={{ gap: 18 }} accessibilityLabel="…" accessibilityState={{ busy: true }}>
      {/* Санаттар 1г: сол жақта 2 аласа тақтайша, оң жақта биік — атаулары астында (блок 191) */}
      <View style={{ flexDirection: 'row', gap: 43, paddingTop: 14, paddingBottom: 19 }}>
        <View style={{ flex: 1, gap: 44 }}><Skeleton height={57} radius={TILE_R} /><Skeleton height={57} radius={TILE_R} /></View>
        <View style={{ flex: 1 }}><Skeleton height={158} radius={TILE_R} /></View>
      </View>
      <Skeleton height={120} radius={TILE_R} />
      <Skeleton height={285} radius={TILE_R} />
    </View>
  );
}

export function ListSkeleton({ n = 3 }: { n?: number }) {
  return <View style={{ gap: 12 }} accessibilityState={{ busy: true }}>{Array.from({ length: n }, (_, k) => <Skeleton key={k} height={136} radius={TILE_R} />)}</View>;
}

// bg — блок фоны. Күндіз блок ақ, сондықтан «Қайталау» батырмасы сұрғылт (surface2): әйтпесе фонға сіңіп кетеді; түнде өзгеріссіз.
export function ErrorBlock({ onRetry, bg = 'surface' }: { onRetry: () => void; bg?: ColorName }) {
  const { c, scheme } = useTheme();
  const { t } = useT();
  return (
    <View style={[s.box, { backgroundColor: c[bg] }]} accessibilityLiveRegion="polite">
      <Text size={17} weight="semibold" align="center">{t('Байланыс жоқ')}</Text>
      <Text size={14} color="ink2" align="center">{t('Интернетті тексеріп, қайталап көріңіз')}</Text>
      <Button title={t('Қайталау')} variant="secondary" onPress={onRetry} width="auto" testID="retry"
        style={scheme === 'dark' ? undefined : { backgroundColor: c.surface2 }} />
    </View>
  );
}

// bg — белгіше шеңберінің түсі: бет үстіндегі ұяшық (surface).
export function Empty({ icon = 'searchX', title, text, children, bg = 'surface' }: { icon?: IconName; title: string; text?: string; children?: React.ReactNode; bg?: ColorName }) {
  const { c } = useTheme();
  return (
    <View style={s.empty} accessibilityLiveRegion="polite">
      {/* 35-құжат 2.13: тербелген белгіше айналасынан жұмсақ шеңберлер тарайды — бет «тірі», бірақ тыныш */}
      <Halo size={88} color={`${c.ink3}40`} style={s.halo}><Sway style={[s.circle, { backgroundColor: c[bg] }]}><Icon name={icon} size={88} color="ink3" /></Sway></Halo>
      <Text size={22} weight="bold" align="center" accessibilityRole="header">{title}</Text>
      {text ? <Text size={15} color="ink2" align="center" style={{ maxWidth: 300 }}>{text}</Text> : null}
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: 16, padding: 24, gap: 10, alignItems: 'center' },
  empty: { alignItems: 'center', gap: 10, paddingTop: 56, paddingHorizontal: 24 },
  circle: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  halo: { marginBottom: 14 },
});
