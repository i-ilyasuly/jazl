// P4 — Сатып алу тарихы (Figma 23, 107:164): «Сатып алу / Қолдану» қойындылары, ай бойынша топ («Қараша» 14 SemiBold ink3).
// Жол: фото 44 (бұрыш 12) · «Тойымды · 4 донер» 15 SemiBold · «22 қараша · Visa •• 4417» 13 ink2 (не «· автожаңарту») · күй белгісі
// (Төленді — жасыл ✓, Қайтарылды — сұр ↩); оң жақта сома 15 Bold, бонус шегерімі «−400 ₸ бонус» (жасыл 12); қайтарылғаны — сызылған, ink3.
// «Қолдану» — Пакеттерімдегі «Тарих» қойындысының өзі (бағалау да сонда).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { ratePack, useHistory, usePacks } from '@/packs/api';
import { HistoryTab } from '@/packs/tabs';
import { dayMonth, monthName } from '@/packs/time';
import { usePackVMs } from '@/packs/view';
import { usePurchases, type Purchase } from '@/profile/api';
import { Card, Page, Section, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Segmented } from '@/ui/Controls';
import { Skeleton, useToast } from '@/ui/Feedback';
import { FadeSwap, PulsingDots } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { Empty, ErrorBlock } from '@/ui/States';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';

type Tab = 'buy' | 'use';

export default function Purchases() {
  const { t, lang } = useT();
  const toast = useToast();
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
    <Page title={t('Сатып алу тарихы')} gap={8} testID="purchases-page"
      onScroll={(e) => { const n = e.nativeEvent; if (tab === 'buy' && q.hasNextPage && !q.isFetchingNextPage && n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 400) void q.fetchNextPage(); }} scrollEventThrottle={200}>
      <Segmented<Tab> value={tab} onChange={setTab} items={[{ key: 'buy', label: t('Сатып алу') }, { key: 'use', label: t('Қолдану') }]} />
      <FadeSwap k={tab} style={{ gap: 8 }}>
      {tab === 'use' ? (
        <HistoryTab bg="surface" all={all} items={hist.data} loading={hist.isLoading && !hist.data} onRate={(vm, n) => { void ratePack(vm.pack.id, n).then(() => toast(t('Рақмет! Бағаңыз мекемеге жетті'))).catch(() => toast(t('Сақталмады. Қайталап көріңіз'), 'error')); }} />
      ) : q.isLoading && !q.data ? (
        <><Skeleton height={25} width={80} radius={8} /><Skeleton height={277} radius={16} /></>
      ) : q.isError && !q.data ? (
        <ErrorBlock onRetry={() => void q.refetch()} />
      ) : !items.length ? (
        <Empty icon="gReceipt" title={t('Әзірге сатып алу жоқ')} text={t('Алғашқы пакетті сатып алғанда чегі осында сақталады')} />
      ) : (
        <>
          {groups.map((g) => (
            <View key={g.key} style={{ gap: 8 }}>
              <Section>{g.label}</Section>
              <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
                {g.list.map((x, i) => <Row key={x.id} x={x} last={i === g.list.length - 1} />)}
              </Card>
            </View>
          ))}
          {q.isFetchingNextPage ? <View style={{ alignItems: 'center', marginTop: 8 }}><PulsingDots color={c.ink3} /></View> : null}
        </>
      )}
      </FadeSwap>
    </Page>
  );
}

function Row({ x, last }: { x: Purchase; last: boolean }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const refunded = x.status === 'refunded';
  const title = [x.title ?? t('Пакет'), x.units ? `${x.units} ${x.unitName ?? ''}`.trim() : null].filter(Boolean).join(' · ');
  const sub = [dayMonth(new Date(x.at), lang), x.auto ? t('автожаңарту') : x.label].join(' · ');
  return (
    <Pressable testID={`purchase-${x.id}`} disabled={!x.packId} onPress={() => x.packId && router.push({ pathname: '/pack/[id]', params: { id: x.packId } })} scaleTo={0.99}
      style={[s.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <View style={[s.pic, { backgroundColor: c[photoBg[x.kind ?? 'food']] }]}>
        {x.photo ? <Image source={{ uri: x.photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={x.id} /> : null}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text size={15} weight="semibold" numberOfLines={1}>{title}</Text>
        <Text size={13} color="ink2" numberOfLines={1}>{sub}</Text>
        {refunded ? <StatusTag tone="grey" icon="gReturn" text={t('Қайтарылды')} /> : <StatusTag tone="green" icon={x.auto ? 'gRenew' : 'checkBold'} text={t('Төленді')} />}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        {refunded ? <Strike size={15} weight="bold">{money(x.total)}</Strike> : <Text size={15} weight="bold">{money(x.total)}</Text>}
        {x.bonus > 0 && !refunded ? <Text size={12} weight="semibold" color="greenInk">{`−${money(x.bonus)} ${t('бонус')}`}</Text> : null}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  pic: { width: 44, height: 44, borderRadius: 12, overflow: 'hidden' },
});
