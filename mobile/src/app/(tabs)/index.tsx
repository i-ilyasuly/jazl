// Басты бет (Figma 02 «1 — Басты бет · пакеті бар», жалғыз нұсқа — Патша 2026-11-30: «Қалай жұмыс істейді» және Дүкен беті алынды).
// Тік реті (Figma «Мазмұн», аралық 18): іздеу + 🔔 (50) → 3 санат (125) → пакет сақиналары (62; тек белсенді пакет болса) →
// ауыспалы жарнама (156 + нүктелер) → «Апта ұсынысы» (24) + жарнама орны (238) → «Ұсыныстар» (24) → карточкалар (аралық 12, әр 3-сі үлкен фото).
// Барлық ұсыныстар осы бетте: төмен жылжыған сайын 10-нан қосылады. Төменде фон түсіне өтетін 150 px көлеңке (Figma «Төменгі көлеңке»).
// Санат басылса — Іздеу сол санатпен ашылады.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useAuth } from '@/auth/AuthProvider';
import { useCatalogModel } from '@/catalog/api';
import { sortOffers, weekPick } from '@/catalog/model';
import { OfferCard } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { Banners, CategoryTiles, PackRings, SectionHead, WeekCard } from '@/home/parts';
import { useT } from '@/i18n';
import { activePacks, usePacks } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { ErrorBlock, HomeSkeleton } from '@/ui/States';
import { Text } from '@/ui/Text';

const PAGE = 10;

export default function Home() {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { status, requireAuth } = useAuth();
  const { model, isLoading, isError, refetch, isRefetching } = useCatalogModel();
  const packsQ = usePacks();
  const mine = activePacks(packsQ.data);
  const hasPacks = status === 'signedIn' && mine.length > 0;
  const [count, setCount] = useState(PAGE);
  // Басты бетке оралғанда (сатып алудан, пакет бетінен) пакеттер жаңарады
  const refetchPacks = packsQ.refetch;
  useFocusEffect(useCallback(() => { if (status === 'signedIn') void refetchPacks(); }, [status, refetchPacks]));

  const counts = useMemo(() => {
    const r: Record<Kind, number> = { food: 0, coffee: 0, hair: 0 };
    for (const o of model?.offers ?? []) r[o.kind]++;
    return r;
  }, [model]);
  const feed = useMemo(() => (model ? sortOffers(model.offers, 'near') : []), [model]);
  const week = useMemo(() => (model ? weekPick(model.offers) : null), [model]);
  const nameOf = (slug: string) => model?.offers.find((o) => o.slug === slug)?.name ?? t('Пакет');

  const header = (
    <View style={{ gap: 18, paddingBottom: 18 }}>
      <View style={s.top}>
        <Pressable testID="home-search" accessibilityRole="search" accessibilityLabel={t('Іздеу')} onPress={() => router.push('/search')} scaleTo={0.99} style={[s.search, { backgroundColor: c.surface }]}>
          <View style={{ opacity: 0.5 }}><Icon name="search" size={20} /></View>
          <Text size={16} color="ink3" numberOfLines={1}>{t('Донер, кофе, шаштараз…')}</Text>
        </Pressable>
        <Pressable testID="home-bell" accessibilityLabel={t('Хабарламалар')} onPress={() => { if (requireAuth('/notifications')) router.push('/notifications'); }} style={[s.bell, { backgroundColor: c.surface }]}>
          <Icon name="bell" size={22} />
        </Pressable>
      </View>
      {isLoading && !model ? <HomeSkeleton /> : isError && !model ? <ErrorBlock onRetry={() => void refetch()} /> : (
        <>
          <CategoryTiles counts={counts} onPick={(k) => router.push({ pathname: '/search', params: { kind: k } })} />
          {hasPacks ? <PackRings packs={mine} nameOf={nameOf} /> : null}
          <Banners />
          {week ? <SectionHead title={t('Апта ұсынысы')} /> : null}
          {week ? <WeekCard o={week} /> : null}
          <SectionHead title={t('Ұсыныстар')} />
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        testID="home"
        data={model ? feed.slice(0, count) : []}
        keyExtractor={(o) => o.slug}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <Animated.View entering={reduce || index >= PAGE ? undefined : FadeInDown.duration(220).delay(Math.min(index, 6) * 30)}>
            <OfferCard o={item} variant={index % 3 === 0 ? 'large' : 'row'} />
          </Animated.View>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        onEndReached={() => { if (count < feed.length) setCount((n) => n + PAGE); }}
        onEndReachedThreshold={0.8}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); void packsQ.refetch(); }} tintColor={c.ink3} />}
        contentContainerStyle={{ paddingTop: ins.top + 6, paddingHorizontal: 16, paddingBottom: ins.bottom + 150 }}
      />
      <BottomFade color={c.bg} />
    </View>
  );
}

// Figma «Төменгі көлеңке»: 150 px, фон түсі 0 → 100% (60%-да толық), таб-бар астында; басуды өткізеді
function BottomFade({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={s.fade}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="f" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="0.6" stopColor={color} stopOpacity={1} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#f)" />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  search: { flex: 1, height: 44, borderRadius: 26, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 150 },
});
