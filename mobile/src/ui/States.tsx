// Күйлер: жүктелу қаңқасы (мазмұн пішінімен), желі қатесі (қайталау батырмасымен), бос нәтиже.
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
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
        <View style={{ flex: 1, gap: 44 }}><Skeleton height={57} radius={18} /><Skeleton height={57} radius={18} /></View>
        <View style={{ flex: 1 }}><Skeleton height={158} radius={18} /></View>
      </View>
      <Skeleton height={120} radius={24} />
      <Skeleton height={156} radius={28} />
    </View>
  );
}

export function ListSkeleton({ n = 3 }: { n?: number }) {
  return <View style={{ gap: 12 }} accessibilityState={{ busy: true }}>{Array.from({ length: n }, (_, k) => <Skeleton key={k} height={156} radius={28} />)}</View>;
}

// bg — блок фоны: әдетте ақ (сұр бетте); басты бет ақ болғандықтан онда homeContainer (Figma 1д · D: барлық контейнер #F4F4F2).
// Сұр блокта «Қайталау» батырмасы да сұр болып жоғалмасын: жарықта ақ + жұқа жиек (D: батырмалар ақ + #ECECEA), қараңғыда өзгеріссіз.
export function ErrorBlock({ onRetry, bg = 'surface' }: { onRetry: () => void; bg?: ColorName }) {
  const { c, scheme } = useTheme();
  const { t } = useT();
  const onGrey = bg !== 'surface' && scheme !== 'dark';
  return (
    <View style={[s.box, { backgroundColor: c[bg] }]} accessibilityLiveRegion="polite">
      <Text size={17} weight="semibold" align="center">{t('Байланыс жоқ')}</Text>
      <Text size={14} color="ink2" align="center">{t('Интернетті тексеріп, қайталап көріңіз')}</Text>
      <Button title={t('Қайталау')} variant="secondary" onPress={onRetry} width="auto" testID="retry"
        style={onGrey ? { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line } : undefined} />
    </View>
  );
}

// bg — белгіше шеңберінің түсі: әдетте surface (сұр бетте ақ); ақ бетте (D шешімі) — homeContainer.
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
