// Дүкен (Figma 02-3): «Дүкен» + Тізім/Карта ауыстырғышы → іздеу өрісі + «Сүзгі» (сұрыптау парағы) → санат чиптері (Барлығы · N)
// → ТОП жарнамасы (нүктелі күлгін блок) → «N ұсыныс» + сұрыптау чиптері (Жақын / Арзан / Тиімді / Жаңа) → тізім (әр 3-сі үлкен фото).
// Төмен жылжыған сайын 10-нан қосылады. Басты беттен ашылады: ?kind=food|coffee|hair, ?sort=best.
// «Жақын» — орналасу рұқсаты жоқ болса, алдымен түсіндірме (Figma 21-C) ашылады.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogModel } from '@/catalog/api';
import { ChipRow, FilterChip, SortSheet } from '@/catalog/Filters';
import { sortOffers, type OfferVM, type SortKey } from '@/catalog/model';
import { OfferCard, photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { KIND_LABEL } from '@/home/parts';
import { money, useT } from '@/i18n';
import { useLocation } from '@/location/LocationProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { ErrorBlock, ListSkeleton } from '@/ui/States';
import { Text } from '@/ui/Text';

const PAGE = 10;
const SORTS: SortKey[] = ['near', 'cheap', 'best', 'new'];
const SHOP_CHIP: Record<string, string> = { near: 'Жақын', cheap: 'Арзан', best: 'Тиімді', new: 'Жаңа' };

export default function Shop() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const p = useLocalSearchParams<{ kind?: Kind; sort?: SortKey }>();
  const { model, isLoading, isError, refetch } = useCatalogModel();
  const { perm, asked } = useLocation();
  const [kind, setKind] = useState<Kind | 'all'>(p.kind && ['food', 'coffee', 'hair'].includes(p.kind) ? p.kind : 'all');
  const [sort, setSort] = useState<SortKey>(p.sort && SORTS.includes(p.sort) ? p.sort : 'near');
  const [count, setCount] = useState(PAGE);
  const [sheet, setSheet] = useState(false);

  const all = useMemo(() => model?.offers ?? [], [model]);
  const filtered = useMemo(() => all.filter((o) => kind === 'all' || o.kind === kind), [all, kind]);
  const list = useMemo(() => sortOffers(filtered, sort), [filtered, sort]);
  const top = useMemo(() => [...filtered].filter((o) => o.promo === 'top').sort((a, b) => b.sold - a.sold)[0] ?? null, [filtered]);

  const pickSort = (k: SortKey) => {
    if (k === 'near' && perm !== 'granted' && !asked) router.push('/location');
    setSort(k); setCount(PAGE);
  };

  const header = (
    <View style={{ gap: 18, paddingBottom: 12 }}>
      <View style={s.title}>
        <Text size={32} weight="bold" accessibilityRole="header" style={{ flex: 1 }}>{t('Дүкен')}</Text>
        <View style={[s.toggle, { backgroundColor: c.surface }]} accessibilityRole="tablist">
          <View style={[s.toggleOn, { backgroundColor: c.ink }]} accessibilityRole="tab" accessibilityState={{ selected: true }}>
            <Text size={13} weight="semibold" style={{ color: c.bg }}>{t('Тізім')}</Text>
          </View>
          <Pressable testID="shop-to-map" accessibilityRole="tab" accessibilityState={{ selected: false }} onPress={() => router.navigate('/map')} style={s.toggleOff}>
            <Text size={13} weight="semibold" color="ink2">{t('Карта')}</Text>
          </Pressable>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable testID="shop-search" accessibilityRole="search" accessibilityLabel={t('Іздеу')} onPress={() => router.push('/search')} scaleTo={0.99} style={[s.search, { backgroundColor: c.surface }]}>
          <View style={{ opacity: 0.5 }}><Icon name="search" size={20} /></View>
          <Text size={16} color="ink3">{t('Іздеу…')}</Text>
        </Pressable>
        <Pressable testID="shop-filter" onPress={() => setSheet(true)} style={[s.filter, { backgroundColor: c.surface }]}>
          <Text size={15} weight="medium">{t('Сүзгі')}</Text>
        </Pressable>
      </View>
      <ChipRow label={t('Санаттар')}>
        <FilterChip testID="kind-all" label={tt('Барлығы · {0}', [all.length])} on={kind === 'all'} onPress={() => { setKind('all'); setCount(PAGE); }} />
        {(['food', 'coffee', 'hair'] as Kind[]).map((k) => (
          <FilterChip key={k} testID={`kind-${k}`} label={t(KIND_LABEL[k])} on={kind === k} onPress={() => { setKind(k); setCount(PAGE); }} />
        ))}
      </ChipRow>
      {top ? <TopPromo o={top} /> : null}
      <Text size={20} weight="semibold" accessibilityRole="header" testID="shop-count">{tt('{0} ұсыныс', [list.length])}</Text>
      <ChipRow label={t('Сұрыптау')}>
        {SORTS.map((k) => <FilterChip key={k} testID={`shop-sort-${k}`} label={t(SHOP_CHIP[k])} on={sort === k} onPress={() => pickSort(k)} />)}
      </ChipRow>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        testID="shop"
        data={isLoading || isError ? [] : list.slice(0, count)}
        keyExtractor={(o) => o.slug}
        renderItem={({ item, index }) => <OfferCard o={item} variant={index % 3 === 0 ? 'large' : 'row'} />}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={isLoading ? <ListSkeleton /> : isError ? <ErrorBlock onRetry={() => void refetch()} /> : (
          <Text size={15} color="ink2" align="center" style={{ paddingTop: 24 }}>{t('Бұл санатта әзірге ұсыныс жоқ')}</Text>
        )}
        ListFooterComponent={count < list.length ? (
          <Text size={14} color="ink2" align="center" style={{ paddingTop: 20 }}>{t('Төмен қарай жылжытсаңыз, тағы ұсыныстар жүктеледі')}</Text>
        ) : undefined}
        onEndReached={() => { if (count < list.length) setCount((n) => n + PAGE); }}
        onEndReachedThreshold={0.6}
        contentContainerStyle={{ paddingTop: ins.top + 6, paddingHorizontal: 16, paddingBottom: ins.bottom + 40 }}
      />
      <SortSheet open={sheet} onClose={() => setSheet(false)} keys={SORTS} value={sort} onApply={pickSort} countFor={() => list.length} />
    </View>
  );
}

// ТОП жарнамасы (Figma 02-3 «Жарнама (ТОП, нүктелі)»): күлгін 176 биік блок, ақ «ТОП · −23%» белгісі, ақ хабарлама-карточка
function TopPromo({ o }: { o: OfferVM }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <Pressable testID="shop-top" accessibilityLabel={`${t('ТОП')}. ${o.name} · ${o.qty}. ${money(o.price)}`} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } })} scaleTo={0.98}
      style={[s.promo, { backgroundColor: c.violet }]}>
      {[[30, 24], [60, 34], [300, 28], [330, 40], [120, 150], [250, 152], [40, 150], [310, 150]].map(([x, y], k) => (
        <View key={k} style={{ position: 'absolute', left: x, top: y, width: 4, height: 4, borderRadius: 2, backgroundColor: '#FFFFFF', opacity: 0.5 }} />
      ))}
      <View style={s.promoTag}><Text size={12} weight="semibold" color="violet">{tt('ТОП · −{0}%', [o.discount])}</Text></View>
      <View style={[s.promoCard, { backgroundColor: c.surface }]}>
        <View style={[s.promoPhoto, { backgroundColor: c[photoBg[o.kind]] }]}>
          {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text size={15} weight="semibold" numberOfLines={1}>{`${o.name} · ${o.qty}`}</Text>
          <Text size={12} color="ink2" numberOfLines={1}>{o.sold > 0 ? tt('{0} · {1} адам алды', [o.venueName, o.sold]) : o.venueName}</Text>
        </View>
        <Text size={15} weight="semibold">{money(o.price)}</Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 6 },
  toggle: { flexDirection: 'row', borderRadius: 22, padding: 4, height: 40 },
  toggleOn: { borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center' },
  toggleOff: { borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center' },
  search: { flex: 1, height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  filter: { height: 52, borderRadius: 26, paddingHorizontal: 16, justifyContent: 'center' },
  promo: { height: 176, borderRadius: 28, overflow: 'hidden', alignItems: 'center' },
  promoTag: { position: 'absolute', top: 36, backgroundColor: '#FFFFFF', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 5 },
  promoCard: { position: 'absolute', top: 74, left: 23, right: 23, height: 68, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingRight: 16,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  promoPhoto: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden' },
});
