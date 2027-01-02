// Duet 2 · 17 «Чек» (Figma 27-блок, v1-a 15.12: 883:16141 жарық / 883:16361 түнгі). Бәрі бет масштабымен k (Figma 393 енге салынған).
// Навигация: ‹ / «Чек» (Duet/H3) / бөлісу (44 дөңгелек). Чек қағазы навигациядан 16 төмен: dSurface, жоғарғы бұрыштары 24, шегініс 22/20/26, аралық 14, ортада:
//   1) ұсыныс суреті 64 (бұрыш 18); 2) атау (Duet/H2) + «Мекеме · пакет» (Caption ink2), аралық 4;
//   3) күй таблеткасы (successSoft, шегініс 10/5, ✓ 18 + Caption success): «Пакеттен алынды · ақша төленбеді» (сатып алу чегінде — «Төленді»);
//   4) «Пакетте қалды · 3 / 4 донер» блогы (dBg, бұрыш 16, шегініс 14/12, аралық 8): бірлік сызықтары 6 px (аралық 4) — жұмсалғаны line, қалғаны accent;
//   5) үзік сызық; 6) мәліметтер (аралық 10, Body ink2 / Body strong): Күні, Мекенжай, Чек нөмірі, Растау коды (тапсырыста), Төлем.
// Қағаздың астыңғы жиегі тісті (10 px). Одан 20 төмен — «PDF жүктеу» және «Бөлісу» (52, бұрыш 999, dSurface, Duet/Button, аралық 10);
// одан 20 төмен — «Мәселе бар ма? Бізге жазыңыз» (Body strong accentInk). Деректер — GET /v1/receipts/no/:no (тек өз чегі).
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Share, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { api } from '@/api';
import { useAppConfig } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { productName, unitWord } from '@/catalog/model';
import { money, useT } from '@/i18n';
import { SUPPORT_BOT } from '@/lib/links';
import { isSafeUrl } from '@/lib/safeUrl';
import { NavCircle, Page, st } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { ErrorBlock } from '@/ui/feedback/States';
import { Text } from '@/ui/primitives/Text';

type RcFiscal = { status: 'ok'; qrUrl: string | null; number: string | null; offline: boolean } | { status: 'pending' } | null;
type Rc = { id: string; no: string; kind: string; total: number; title?: string; status?: string; internalStatus?: string | null; dateLocal?: string; verifyUrl?: string; left?: number;
  seller?: { name?: string; address?: string | null }; item?: { title?: string; units?: number; unitName?: string }; payment?: { label?: string; ref?: string | null };
  order?: { no?: number; code?: string | null } | null; units?: number; packInfo?: { photo: string | null; unitsTotal: number } | null; fiscal?: RcFiscal };

export default function Receipt() {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const toast = useToast();
  const { status, requireAuth } = useAuth();
  const SUPPORT = useAppConfig().data?.support?.telegram ?? SUPPORT_BOT;
  const { no } = useLocalSearchParams<{ no: string }>();
  const q = useQuery({ queryKey: ['receipt', no], queryFn: () => api.get<{ receipt: Rc }>(`/v1/receipts/no/${encodeURIComponent(no)}`).then((r) => r.receipt), enabled: status === 'signedIn' && Boolean(no), retry: 1 });
  const r = q.data;
  if (status !== 'signedIn') {
    return (
      <Page title={t('Чек')} top={16} gap={12} testID="receipt-guest">
        <View style={{ alignItems: 'center', paddingVertical: z(40), gap: z(12) }}>
          <Text type="h2" align="center">{t('Көру үшін кіріңіз')}</Text>
          <Button title={t('Кіру')} onPress={() => requireAuth(`/receipt/${encodeURIComponent(no ?? '')}`)} />
        </View>
      </Page>
    );
  }
  const pdf = async () => {
    if (!r) return;
    try { const l = await api.post<{ url: string }>(`/v1/receipts/${r.id}/link`, {}); if (!isSafeUrl(l.url)) throw new Error('unsafe_url'); await WebBrowser.openBrowserAsync(l.url); } catch { toast(t('Чек ашылмады. Қайталап көріңіз'), 'error'); }
  };
  const share = () => {
    if (!r) return;
    const head = (r.item?.title ?? r.title ?? '').split(' · ')[0];
    const msg = [`${t('Чек')} ${r.no}`, head, r.seller?.name, r.dateLocal?.replace(', ', ' · '), r.verifyUrl && isSafeUrl(r.verifyUrl) ? r.verifyUrl : null].filter(Boolean).join('\n');
    void Share.share({ message: msg }).catch(() => undefined);
  };
  const use = Boolean(r && (r.kind === 'use' || r.kind === 'order'));
  const stKey = r?.internalStatus ?? null;
  const voided = Boolean(r && (stKey === 'cancelled' || stKey === 'failed' || stKey === 'missed' || r.status === 'Бас тартылды' || r.status === 'Орындалмады' || r.status === 'Келмеді'));
  const voidLabel = stKey === 'failed' || r?.status === 'Орындалмады' ? t('Орындалмады') : stKey === 'missed' || r?.status === 'Келмеді' ? t('Келмеді') : t('Бас тартылды');
  const [kkTitle, ...rest] = (r?.item?.title ?? r?.title ?? '').split(' · ');
  const title = productName(kkTitle, lang);
  const sub = [r?.seller?.name, lang === 'kk' ? rest.join(' · ') : null].filter(Boolean).join(' · '); // «4 дана» бөлігі тек қазақшада (аудармада бірлік санмен бөлек жазылады)
  const total = r?.packInfo?.unitsTotal ?? null;
  const unit = unitWord(r?.item?.unitName || 'дана', total ?? 1, lang);
  const left = r?.left ?? null;
  const fiscalUrl = r?.fiscal?.status === 'ok' && r.fiscal.qrUrl && isSafeUrl(r.fiscal.qrUrl) ? r.fiscal.qrUrl : null;
  const rows: [string, string | null | undefined][] = r ? [
    [t('Күні'), r.dateLocal?.replace(', ', ' · ')],
    [t('Мекенжай'), r.seller?.address],
    [t('Чек нөмірі'), r.no],
    [t('Растау коды'), r.order?.code],
    [t('Төлем'), use ? t('Medeo пакеті') : r.payment?.label],
    ...(r.fiscal?.status === 'ok' && r.fiscal.number ? [[t('Фискалдық нөмір'), r.fiscal.number] as [string, string]] : []),
    ...(r.fiscal?.status === 'pending' ? [[t('Фискалдық чек'), t('Дайындалуда')] as [string, string]] : []),
  ] : [];

  return (
    <Page title={t('Чек')} top={16} gap={0} testID="receipt-page"
      right={<NavCircle icon="share" size={20} label={t('Бөлісу')} testID="receipt-share" onPress={share} />}>
      {q.isLoading ? <Skeleton height={z(470)} radius={z(24)} /> : !r ? <ErrorBlock onRetry={() => void q.refetch()} /> : (
        <>
          <View testID="receipt-card" style={{ backgroundColor: c.dSurface, borderTopLeftRadius: z(24), borderTopRightRadius: z(24), paddingTop: z(22), paddingBottom: z(26), paddingHorizontal: z(20), gap: z(14), alignItems: 'center' }}>
            <View style={[st.center, { width: z(64), height: z(64), borderRadius: z(18), backgroundColor: c.surface2, overflow: 'hidden' }]}>
              {r.packInfo?.photo ? <Image source={{ uri: r.packInfo.photo }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="gReceipt" size={z(28)} color="ink2" />}
            </View>
            <View style={{ alignItems: 'center', gap: z(4) }}>
              <Text type="h2" style={{ textAlign: 'center' }} testID="receipt-main">{title || r.title}</Text>
              {sub ? <Text type="caption" color="ink2" style={{ textAlign: 'center' }}>{sub}</Text> : null}
            </View>
            <View testID="receipt-status" style={{ flexDirection: 'row', alignItems: 'center', gap: z(6), paddingHorizontal: z(10), paddingVertical: z(5), borderRadius: 999, backgroundColor: voided ? c.dangerSoft : c.successSoft }}>
              <Icon name={voided ? 'info' : 'gCheck'} size={z(18)} color={voided ? 'dDanger' : 'success'} />
              <Text type="caption" color={voided ? 'dDanger' : 'success'}>{voided ? voidLabel : use ? t('Пакеттен алынды · ақша төленбеді') : r.kind === 'purchase' ? tt('Төленді · {0}', [money(r.total)]) : t(r.status ?? 'Төленді')}</Text>
            </View>
            {use && !voided && left != null && total ? <Left left={left} total={total} unit={unit} /> : null}
            <Svg height={2} style={{ alignSelf: 'stretch' }}><Line x1="0" y1="1" x2="100%" y2="1" stroke={c.line} strokeWidth={1.5} strokeDasharray="6 5" /></Svg>
            <View style={{ alignSelf: 'stretch', gap: z(10) }}>
              {rows.filter(([, v]) => v).map(([key, v]) => (
                <View key={key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: z(12) }} accessible accessibilityLabel={`${key}: ${v}`}>
                  <Text type="body" color="ink2">{key}</Text>
                  <Text type="bodyStrong" style={{ flexShrink: 1, textAlign: 'right' }} selectable>{v}</Text>
                </View>
              ))}
              {fiscalUrl ? (
                <Pressable testID="receipt-ofd" accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(fiscalUrl).catch(() => undefined)}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: z(12) }} hitSlop={6}>
                  <Text type="body" color="ink2">{t('ОФД')}</Text>
                  <Text type="bodyStrong" color="accentInk">{`${t('ОФД-да тексеру')} ›`}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          <Teeth />
          <View style={{ flexDirection: 'row', gap: z(10), marginTop: z(20) }}>
            <Btn testID="receipt-pdf" label={t('PDF жүктеу')} onPress={() => void pdf()} />
            <Btn testID="receipt-share2" label={t('Бөлісу')} onPress={share} />
          </View>
          <Pressable testID="receipt-help" accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(isSafeUrl(SUPPORT) ? SUPPORT : SUPPORT_BOT).catch(() => undefined)} style={{ alignSelf: 'center', marginTop: z(20) }} hitSlop={8}>
            <Text type="bodyStrong" color="accentInk">{t('Мәселе бар ма? Бізге жазыңыз')}</Text>
          </Pressable>
        </>
      )}
    </Page>
  );
}

/** «Пакетте қалды · 3 / 4 донер» + бірлік сызықтары (жұмсалғаны line, қалғаны accent) */
function Left({ left, total, unit }: { left: number; total: number; unit: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const many = total > 24; // көп бірлікте жеке сызықтар тым жіңішке — бір жолақ
  return (
    <View style={{ alignSelf: 'stretch', backgroundColor: c.inset, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12), gap: z(8) }} testID="receipt-left">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text type="caption" color="ink2">{t('Пакетте қалды')}</Text>
        <Text type="bodyStrong">{`${left} / ${total} ${unit}`}</Text>
      </View>
      {many ? (
        <View style={{ height: z(6), borderRadius: z(3), backgroundColor: c.off, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round((left / total) * 100)}%`, height: '100%', backgroundColor: c.accent, alignSelf: 'flex-end' }} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: z(4) }}>
          {Array.from({ length: total }, (_, i) => <View key={i} style={{ flex: 1, height: z(6), borderRadius: z(3), backgroundColor: i < total - left ? c.off : c.accent }} />)}
        </View>
      )}
    </View>
  );
}

/** Қағаздың тісті жиегі (10 px, тіс ені ~14) */
function Teeth() {
  const { c } = useTheme();
  const k = usePageScale();
  const h = sc(10, k);
  const [w, setW] = useState(0);
  const n = w > 0 ? Math.max(4, Math.round(w / sc(14, k))) : 0;
  const tw = n ? w / n : 0;
  const d = n ? `M0 0 H${w} ` + Array.from({ length: n }, (_, i) => `L${w - (i + 0.5) * tw} ${h} L${w - (i + 1) * tw} 0`).join(' ') + ' Z' : '';
  return (
    <View style={{ height: h }} onLayout={(e) => { const v = Math.round(e.nativeEvent.layout.width); if (v !== w) setW(v); }} accessibilityElementsHidden importantForAccessibility="no">
      {w > 0 ? <Svg width={w} height={h}><Path d={d} fill={c.dSurface} /></Svg> : null}
    </View>
  );
}

function Btn({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress}
      style={[st.center, { flex: 1, height: sc(52, k), borderRadius: 999, backgroundColor: c.dSurface, paddingHorizontal: sc(24, k) }]}>
      <Text type="button">{label}</Text>
    </Pressable>
  );
}
