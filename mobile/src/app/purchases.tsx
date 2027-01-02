// Сатып алу тарихы — Duet (Figma 27-блок, 21 бөлім, v1-a 834:14818): «Сатып алу / Қолдану» қойындылары (жолақ surface2 бұрышы 12, таңдалғаны elevated бұрышы 9),
// ай бойынша топ — атауы Duet/H3; жолдар тобы dSurface, бұрыш 24, жол шегінісі 12/14, аралық 12, жолдар арасы 1 px line.
// Жол: фото 44 (бұрыш 12) · «Тойымды · 4 донер» Duet/Body strong · «22 қараша · Visa •• 4417» Caption ink2; оң жақта сома Body strong,
// астында белгі (аралық 4): бонус шегерімі «−400 ₸ бонус» (successSoft), «Автожаңарту» (infoSoft); қайтарылғаны — сома сызылған ink3 + «Қайтарылды» (surface2).
// Беттің аралығы 14. Figma-дағы ай жиыны («20 800 ₸ · 400 ₸ үнем») мен «Түбіртекті ашу үшін жолды басыңыз» салынбады:
// тізім беттеп жүктеледі (жиын толық болмауы мүмкін), ал жол пакетке апарады (есепте айтылады).
// «Қолдану» — Пакеттерімдегі «Тарих» қойындысының өзі (бағалау да сонда).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { ratePack, useHistory, usePacks } from '@/packs/api';
import { HistoryTab } from '@/packs/tabs';
import { dayMonth, monthName } from '@/packs/time';
import { usePackVMs } from '@/packs/view';
import { usePurchases, type Purchase } from '@/profile/api';
import { Card, Page, Sep, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Segmented } from '@/ui/primitives/Controls';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { FadeSwap, PulsingDots } from '@/ui/motion/Motion';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Empty, ErrorBlock } from '@/ui/feedback/States';
import { Strike } from '@/ui/motion/Strike';
import { Text } from '@/ui/primitives/Text';

type Tab = 'buy' | 'use';

export default function Purchases() {
  const { t, lang } = useT();
  const toast = useToast();
  const k = usePageScale();
  const [tab, setTab] = useState<Tab>('buy');
  const q = usePurchases();
  const hist = useHistory();
  const { c } = useTheme();
  const packs = usePacks();
  const all = usePackVMs(packs.data);
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const groups = useMemo(() => {
    const out: { key: string; label: string; list: Purchase[] }[] = [];
    const nowY = new Date().getFullYear();
    for (const x of items) {
      const d = new Date(x.at);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      let g = out.find((y) => y.key === key);
      if (!g) { g = { key, label: monthName(d.getMonth(), lang) + (d.getFullYear() !== nowY ? ` ${d.getFullYear()}` : ''), list: [] }; out.push(g); }
      g.list.push(x);
    }
    return out;
  }, [items, lang]);

  return (
    <Page title={t('Сатып алу тарихы')} gap={14} testID="purchases-page"
      onScroll={(e) => { const n = e.nativeEvent; if (tab === 'buy' && q.hasNextPage && !q.isFetchingNextPage && n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 400) void q.fetchNextPage(); }} scrollEventThrottle={200}>
      <Segmented<Tab> variant="rect" value={tab} onChange={setTab} items={[{ key: 'buy', label: t('Сатып алу') }, { key: 'use', label: t('Қолдану') }]} />
      <FadeSwap k={tab} style={{ gap: sc(14, k) }}>
      {tab === 'use' ? (
        <HistoryTab all={all} items={hist.data} loading={hist.isLoading && !hist.data} onRate={(vm, n) => { void ratePack(vm.pack.id, n).then(() => { void packs.refetch(); void hist.refetch(); toast(t('Рақмет! Бағаңыз мекемеге жетті')); }).catch(() => toast(t('Сақталмады. Қайталап көріңіз'), 'error')); }} />
      ) : q.isLoading && !q.data ? (
        <><Skeleton height={sc(26, k)} width={sc(80, k)} radius={sc(8, k)} /><Skeleton height={sc(214, k)} radius={sc(24, k)} /></>
      ) : q.isError && !q.data ? (
        <ErrorBlock onRetry={() => void q.refetch()} />
      ) : !items.length ? (
        <Empty icon="gReceipt" title={t('Әзірге сатып алу жоқ')} text={t('Алғашқы пакетті сатып алғанда чегі осында сақталады')} />
      ) : (
        <>
          {groups.map((g) => (
            <View key={g.key} style={{ gap: sc(14, k) }}>
              <Text type="h3" accessibilityRole="header">{g.label}</Text>
              <Card style={{ overflow: 'hidden' }}>
                {g.list.map((x, i) => <View key={x.id}>{i > 0 ? <Sep /> : null}<Row x={x} /></View>)}
              </Card>
            </View>
          ))}
          {q.isFetchingNextPage ? <View style={{ alignItems: 'center', marginTop: sc(8, k) }}><PulsingDots color={c.ink3} /></View> : null}
        </>
      )}
      </FadeSwap>
    </Page>
  );
}

function Row({ x }: { x: Purchase }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const bonusOn = useFeature('bonus');
  const refunded = x.status === 'refunded';
  const refunding = x.status === 'refunding';
  const refundFailed = x.status === 'refund_failed';
  const title = [x.title ?? t('Пакет'), x.units ? `${x.units} ${x.unitName ?? ''}`.trim() : null].filter(Boolean).join(' · ');
  const sub = [dayMonth(new Date(x.at), lang), x.label].filter(Boolean).join(' · ');
  const tag = refunded ? <StatusTag tone="grey" text={t('Қайтарылды')} />
    : refunding ? <StatusTag tone="grey" text={t('Қайтару өңделуде')} />
    : refundFailed ? <StatusTag tone="grey" text={t('Қайтаруда қате')} />
    : bonusOn && x.bonus > 0 ? <StatusTag tone="green" text={`−${money(x.bonus)} ${t('бонус')}`} />
    : x.auto ? <StatusTag tone="grey" text={t('Автожаңарту')} /> : null;
  const rowStyle = [s.row, { paddingVertical: z(12), paddingHorizontal: z(14), gap: z(12) }];
  const body = (
    <>
      <View style={[s.pic, { width: z(44), height: z(44), borderRadius: z(12), backgroundColor: c[photoBg[x.kind ?? 'food']] }]}>
        {x.photo ? <Image source={{ uri: x.photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={x.id} /> : null}
      </View>
      <View style={{ flex: 1, gap: z(2) }}>
        <Text type="bodyStrong" numberOfLines={1}>{title}</Text>
        <Text type="caption" color="ink2" numberOfLines={1}>{sub}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: z(4) }}>
        {refunded ? <Strike type="bodyStrong" color="ink3">{money(x.total)}</Strike> : <Text type="bodyStrong">{money(x.total)}</Text>}
        {tag ? <View style={{ alignItems: 'flex-end' }}>{tag}</View> : null}
      </View>
    </>
  );
  // Пакеті жоқ (қайтарылған, ескі) сатып алу басылмайды, бірақ бозармайды — Figma 21-де қалыпты түсте
  const { packId } = x;
  return packId
    ? <Pressable testID={`purchase-${x.id}`} onPress={() => router.push({ pathname: '/pack/[id]', params: { id: packId } })} scaleTo={0.99} style={rowStyle}>{body}</Pressable>
    : <View testID={`purchase-${x.id}`} style={rowStyle}>{body}</View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  pic: { overflow: 'hidden' },
});
