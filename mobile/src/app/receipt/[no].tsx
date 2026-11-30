// 19-F — Чек (Figma 98:352): ақ карточка — жасыл ✓ дөңгелегі (greenSoft 56), «Төлем чегі» 14 ink2, басты мән 34 Bold (сома не «1 бірлік»),
// «Төленді» белгісі, үзік сызық, жолдар (Мекеме, Пакет, Күні, Транзакция №, Банк референсі, Төлем тәсілі — 14, ink2 / ink SemiBold);
// төменде «Чекті жүктеу · PDF» (қара) және «Мәселе туралы жазу» (ақ). Деректер — GET /v1/receipts/no/:no (тек өз чегі).
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { money, useT } from '@/i18n';
import { Card, Page, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { ErrorBlock } from '@/ui/States';
import { Text } from '@/ui/Text';

type Rc = { id: string; no: string; kind: string; total: number; title?: string; status?: string; dateLocal?: string;
  seller?: { name?: string }; item?: { title?: string; units?: number }; payment?: { label?: string; ref?: string | null }; units?: number };

export default function Receipt() {
  const { c, scheme } = useTheme();
  const { t, tt } = useT();
  const toast = useToast();
  const { no } = useLocalSearchParams<{ no: string }>();
  const q = useQuery({ queryKey: ['receipt', no], queryFn: () => api.get<{ receipt: Rc }>(`/v1/receipts/no/${encodeURIComponent(no)}`).then((r) => r.receipt), enabled: Boolean(no), retry: 1 });
  const r = q.data;
  const pdf = async () => {
    if (!r) return;
    try { const l = await api.post<{ url: string }>(`/v1/receipts/${r.id}/link`, {}); await WebBrowser.openBrowserAsync(l.url); } catch { toast(t('Чек ашылмады. Қайталап көріңіз'), 'error'); }
  };
  const use = r && (r.kind === 'use' || r.kind === 'order');
  const units = r?.units ?? r?.item?.units ?? 1;
  const rows: [string, string | null | undefined][] = r ? [
    [t('Мекеме'), r.seller?.name], [t('Пакет'), r.item?.title?.split(' · ').join(' · ')], [t('Күні'), r.dateLocal],
    [t('Транзакция №'), r.no], [t('Банк референсі'), r.payment?.ref], [t('Төлем тәсілі'), use ? t('Medeo пакеті · Бірыңғай QR') : r.payment?.label],
  ] : [];
  const fg = scheme === 'dark' ? 'bg' : 'onAccent';
  return (
    <Page title={t('Чек')} gap={8} testID="receipt-page">
      {q.isLoading ? <Skeleton height={400} radius={20} /> : !r ? <ErrorBlock onRetry={() => void q.refetch()} /> : (
        <>
          <Card r={20} style={{ padding: 20, gap: 12 }}>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <View style={[s.ok, { backgroundColor: c.greenSoft }]}><Icon name="gCheck" size={28} color="greenInk" /></View>
              <Text size={14} color="ink2">{t('Төлем чегі')}</Text>
              <Text size={34} weight="bold" testID="receipt-main">{use ? tt('{0} бірлік', [units]) : money(r.total)}</Text>
              <StatusTag tone="green" icon="checkBold" text={t(r.status ?? 'Төленді')} style={{ alignSelf: 'center' }} />
            </View>
            <View style={[s.dash, { borderColor: c.line }]} />
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <View key={k} style={s.row}>
                <Text size={14} color="ink2">{k}</Text>
                <Text size={14} weight="semibold" style={{ flex: 1, textAlign: 'right' }} numberOfLines={2}>{v!}</Text>
              </View>
            ))}
          </Card>
          <Pressable testID="receipt-pdf" onPress={() => void pdf()} style={[s.btn, { backgroundColor: c.ink }]} accessibilityRole="button">
            <Icon name="arrow" size={18} color={fg} />
            <Text size={16} weight="semibold" color={fg}>{t('Чекті жүктеу · PDF')}</Text>
          </Pressable>
          <Pressable onPress={() => void WebBrowser.openBrowserAsync('https://t.me/Mmedeo_bot').catch(() => undefined)} style={[s.btn, { backgroundColor: c.surface }]} accessibilityRole="button">
            <Text size={16} weight="semibold">{t('Мәселе туралы жазу')}</Text>
          </Pressable>
        </>
      )}
    </Page>
  );
}

const s = StyleSheet.create({
  ok: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  dash: { borderTopWidth: 1, borderStyle: 'dashed', marginVertical: 4 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  btn: { height: 51, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
