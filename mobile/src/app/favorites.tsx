// 18-A — Таңдаулылар (Figma 97:3): сол жақта ‹ + «Таңдаулы» 30 Bold + саны (ink3), қойындылар «Қолжетімді · N / Аяқталған · N»,
// чиптер «Жуырдағы / Арзан / Жақын», астында басты беттегі жазылым карточкалары (♥ қызыл). Аяқталғаны — API деректерімен қарапайым жол.
// 18-E — бос: қызыл жүрек (redSoft дөңгелек), «Әзірге таңдаулы жоқ», «Ұсыныстарды көру».
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogModel } from '@/catalog/api';
import { OfferCard, photoBg } from '@/catalog/OfferCard';
import type { OfferVM } from '@/catalog/model';
import { money, useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useFavorites } from '@/profile/api';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, Segmented } from '@/ui/Controls';
import { Skeleton } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';

type Tab = 'on' | 'off';
type Sort = 'new' | 'cheap' | 'near';

export default function Favorites() {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const q = useFavorites();
  const { model } = useCatalogModel();
  const [tab, setTab] = useState<Tab>('on');
  const [sort, setSort] = useState<Sort>('new');
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const live = useMemo(() => {
    const by = new Map((model?.offers ?? []).map((o) => [o.slug, o] as const));
    const list = items.map((x) => by.get(x.slug)).filter((o): o is OfferVM => Boolean(o));
    if (sort === 'cheap') list.sort((a, b) => a.unitPrice - b.unitPrice);
    if (sort === 'near') list.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
    return list;
  }, [items, model, sort]);
  const ended = items.filter((x) => !live.some((o) => o.slug === x.slug));
  const total = items.length;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top }} testID="favorites-page">
      <View style={s.head}>
        <Pressable testID="nav-back" accessibilityLabel={t('Артқа')} onPress={goBack} style={[s.round, { backgroundColor: c.surface }]}><Icon name="back" size={22} /></Pressable>
        <Text size={30} weight="bold" accessibilityRole="header">{t('Таңдаулы')}</Text>
        {total ? <Text size={15} weight="semibold" color="ink3" style={{ marginTop: 6 }}>{String(total)}</Text> : null}
        <View style={{ flex: 1 }} />
        <Pressable accessibilityLabel={t('Іздеу')} onPress={() => router.push('/search')} style={[s.round, { backgroundColor: c.surface }]}><Icon name="search" size={22} /></Pressable>
      </View>
      {q.isLoading && !q.data ? (
        <View style={{ padding: 12, gap: 12 }}><Skeleton height={45} radius={14} /><Skeleton height={156} radius={16} /><Skeleton height={156} radius={16} /></View>
      ) : !total ? (
        <View style={s.empty} testID="favorites-empty">
          <View style={[s.heart, { backgroundColor: c.redSoft }]}><Icon name="heartFill" size={34} color="red" /></View>
          <Text size={22} weight="bold" style={{ textAlign: 'center' }}>{t('Әзірге таңдаулы жоқ')}</Text>
          <Text size={15} color="ink2" style={{ textAlign: 'center' }}>{t('Ұнаған ұсыныстың жүрегін басып, оны осында сақтаңыз')}</Text>
          <Button title={t('Ұсыныстарды көру')} width="auto" onPress={() => router.navigate('/')} style={{ marginTop: 4, paddingHorizontal: 22 }} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: ins.bottom + 30, gap: 12 }}>
          <Segmented<Tab> value={tab} onChange={setTab} items={[{ key: 'on', label: `${t('Қолжетімді')} · ${live.length}` }, { key: 'off', label: `${t('Аяқталған')} · ${ended.length}` }]} />
          {tab === 'on' ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Chip label={t('Жуырдағы')} selected={sort === 'new'} onPress={() => setSort('new')} />
                <Chip label={t('Арзан')} selected={sort === 'cheap'} onPress={() => setSort('cheap')} />
                <Chip label={t('Жақын')} selected={sort === 'near'} onPress={() => setSort('near')} />
              </View>
              {live.map((o) => <OfferCard key={o.slug} o={o} />)}
            </>
          ) : ended.map((x) => (
            <Pressable key={x.slug} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: x.slug } })} style={[s.ended, { backgroundColor: c.surface }]}>
              <View style={[s.pic, { backgroundColor: c[photoBg[x.venue.kind]] }]}>{x.photo ? <Image source={{ uri: x.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={15} weight="semibold" color="ink2" numberOfLines={1}>{x.title.split(' · ')[0]}</Text>
                <Text size={13} color="ink3" numberOfLines={1}>{`${x.venue.name} · ${money(x.price)}`}</Text>
              </View>
              <Text size={12} weight="semibold" color="ink3">{t('Аяқталды')}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  head: { height: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 40, paddingBottom: 120 },
  heart: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  ended: { borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pic: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden', opacity: 0.6 },
});
