// Төлем нәтижесі (Figma 08 «Сәтті · пакет қосылды»): жасыл белгі → «Пакет сіздікі!» → не төленді, үнем, жарамдылығы, тәсіл →
// «Пакетке өту» және «Чекті жүктеу». Банк бетінен medeo://pay/<id> арқылы оралғанда да осы бет ашылады —
// төлем әлі расталмаса, күйін бірнеше рет сұраймыз.
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { api, ApiError } from '@/api';
import { useCatalogModel } from '@/catalog/api';
import { MONTHS_KK, MONTHS_RU } from '@/catalog/dict';
import { money, useT } from '@/i18n';
import { askPush } from '@/lib/push';
import { paymentStatus, payError, type PayResult } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Confetti } from '@/ui/Confetti';
import { useToast } from '@/ui/Feedback';
import { Text } from '@/ui/Text';


export default function PayResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const { model } = useCatalogModel();
  const q = useQuery<PayResult, ApiError>({
    queryKey: ['payment', id],
    queryFn: () => paymentStatus(id),
    refetchInterval: (query) => (query.state.data?.status === 'paid' || query.state.error ? false : 1500),
    retry: false,
  });
  const r = q.data;
  const paid = r?.status === 'paid' ? r : null;
  // Алғашқы сатып алудан кейін — хабарлама рұқсаты (мерзім ескертуі, тапсырыс дайын): жүйелік терезе бір рет қана шығады
  const isPaid = Boolean(paid);
  useEffect(() => { if (!isPaid) return; const id = setTimeout(() => void askPush(), 1200); return () => clearTimeout(id); }, [isPaid]);
  const offer = paid ? model?.offers.find((o) => o.slug === paid.pack.offerSlug) : undefined;

  if (q.error) {
    return (
      <View style={[s.wrap, { backgroundColor: c.bg, paddingTop: ins.top + 80 }]} testID="pay-failed">
        <View style={[s.badge, { backgroundColor: c.redSoft }]}><Text size={34} weight="bold" color="red">!</Text></View>
        <Text size={28} weight="bold" align="center">{t('Төлем өтпеді')}</Text>
        <Text size={15} color="ink2" align="center">{`${t(payError(q.error.code, (q.error.data as { reason?: string }).reason))}. ${t('Ақша алынған жоқ.')}`}</Text>
        <Button title={t('Артқа')} onPress={() => router.back()} style={{ marginTop: 12 }} />
      </View>
    );
  }
  if (!paid) {
    return (
      <View style={[s.wrap, { backgroundColor: c.bg, paddingTop: ins.top + 120 }]} testID="pay-pending">
        <Text size={20} weight="semibold" align="center">{t('Төлем тексерілуде…')}</Text>
        <Text size={15} color="ink2" align="center">{t('Банктен жауап күтудеміз. Бетті жаппасаңыз болады.')}</Text>
      </View>
    );
  }
  const units = paid.pack.unitsTotal;
  const until = new Date(paid.pack.validUntil);
  const untilText = lang === 'ru' ? `до ${until.getDate()} ${MONTHS_RU[until.getMonth()]}` : `${until.getDate()} ${MONTHS_KK[until.getMonth()]} дейін`;
  const name = offer ? `${offer.name} · ${units} ${offer.qty.replace(/^\d+ /, '')}` : t('Пакет');
  const saved = offer ? Math.max(0, Math.round((offer.oldPrice / offer.units) * units) - paid.pack.pricePaid) : 0;
  const receipt = async () => {
    if (!paid.receipt) return;
    try { const l = await api.post<{ url: string }>(`/v1/receipts/${paid.receipt.id}/link`, {}); await WebBrowser.openBrowserAsync(l.url); } catch { toast(t('Чек ашылмады. Қайталап көріңіз'), 'error'); }
  };
  return (
    <View style={[s.wrap, { backgroundColor: c.surface, paddingTop: ins.top + 108, paddingBottom: ins.bottom + 24 }]} testID="pay-success">
      <View style={[s.badge, { backgroundColor: c.green }]}>
        <Svg width={44} height={44} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
      </View>
      <Text size={30} weight="bold" align="center" accessibilityRole="header">{t('Пакет сіздікі!')}</Text>
      <Text size={15} color="ink2" align="center" style={{ marginTop: -8 }}>{tt('{0} «Пакеттерім» бөліміне қосылды', [name])}</Text>
      <View style={[s.card, { backgroundColor: c.fill }]}>
        <Row k={t('Төленді')} v={money(paid.pack.pricePaid)} />
        {saved > 0 ? <Row k={t('Үнем')} v={money(saved)} /> : null}
        <Row k={t('Жарамды')} v={untilText} />
        {paid.receipt ? <Row k={t('Чек')} v={paid.receipt.no} /> : null}
      </View>
      <Button title={t('Пакетке өту')} onPress={() => router.replace({ pathname: '/pack/[id]', params: { id: paid.pack.id } })} testID="pay-to-pack" style={{ height: 52, borderRadius: 14 }} />
      {paid.receipt ? <Button title={t('Чекті жүктеу')} variant="secondary" onPress={() => void receipt()} testID="pay-receipt" style={{ height: 52, borderRadius: 14 }} /> : null}
      <Confetti />
    </View>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text size={14} color="ink2">{k}</Text>
      <Text size={14} weight="semibold">{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 24, gap: 16 },
  badge: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 8 },
  card: { borderRadius: 14, padding: 16, gap: 10 },
});
