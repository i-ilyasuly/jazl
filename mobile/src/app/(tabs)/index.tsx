// Басты бет (Figma 02-1 «пакеті бар», 02-2 «пакеті жоқ (жаңа клиент)»):
// іздеу өрісі + 🔔 → 3 санат → [пакеті бар: сақиналар, ауыспалы жарнама, «Апта ұсынысы», «Ұсыныстар» (8 карточка, әр 3-сі үлкен фото),
// «Дүкенге өту — N ұсыныс"] / [пакеті жоқ: «Қалай жұмыс істейді?», «Ең тиімділері» (жеңілдігі ең үлкен 4 ұсыныс)].
// Қонақ — пакеті жоқ нұсқа. Ұсыныстар реті: орналасу болса — жақыны алдымен, болмаса — сервер реті (жарнама алдымен).
import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useCatalogModel } from '@/catalog/api';
import { sortOffers, weekPick } from '@/catalog/model';
import { OfferCard, OfferRow } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { Banners, CategoryTiles, HowItWorks, PackRings, SectionHead, WeekCard } from '@/home/parts';
import { useT } from '@/i18n';
import { activePacks, usePacks } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { ErrorBlock, HomeSkeleton } from '@/ui/States';
import { TAB_BAR_HEIGHT } from '@/ui/TabBar';
import { Text } from '@/ui/Text';

const FEED = 8;

export default function Home() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { status, requireAuth } = useAuth();
  const { model, isLoading, isError, refetch, isRefetching } = useCatalogModel();
  const packsQ = usePacks();
  const mine = activePacks(packsQ.data);
  const hasPacks = status === 'signedIn' && mine.length > 0;
  // Басты бетке оралғанда (сатып алудан, пакет бетінен) пакеттер жаңарады
  const refetchPacks = packsQ.refetch;
  useFocusEffect(useCallback(() => { if (status === 'signedIn') void refetchPacks(); }, [status, refetchPacks]));

  const counts = useMemo(() => {
    const r: Record<Kind, number> = { food: 0, coffee: 0, hair: 0 };
    for (const o of model?.offers ?? []) r[o.kind]++;
    return r;
  }, [model]);
  const feed = useMemo(() => (model ? sortOffers(model.offers, 'near').slice(0, FEED) : []), [model]);
  const best = useMemo(() => (model ? sortOffers(model.offers, 'best').slice(0, 4) : []), [model]);
  const week = useMemo(() => (model ? weekPick(model.offers) : null), [model]);
  const nameOf = (slug: string) => model?.offers.find((o) => o.slug === slug)?.name ?? t('Пакет');
  const total = model?.offers.length ?? 0;
  const toShop = (kind?: Kind) => router.push({ pathname: '/shop', params: kind ? { kind } : {} });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingTop: ins.top + 6, paddingHorizontal: 16, paddingBottom: ins.bottom + TAB_BAR_HEIGHT + 40, gap: 18 }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); void packsQ.refetch(); }} tintColor={c.ink3} />}
      testID="home"
    >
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
          <CategoryTiles counts={counts} onPick={toShop} />
          {hasPacks ? (
            <>
              <PackRings packs={mine} nameOf={nameOf} />
              <Banners />
              {week ? (
                <View style={{ gap: 18 }}>
                  <SectionHead title={t('Апта ұсынысы')} />
                  <WeekCard o={week} />
                </View>
              ) : null}
              <SectionHead title={t('Ұсыныстар')} action={t('Дүкенде')} onAction={() => toShop()} testID="home-to-shop" />
              <View style={{ gap: 12, marginTop: -6 }}>
                {feed.map((o, i) => (
                  <Fragment key={o.slug}>
                    <Animated.View entering={reduce ? undefined : FadeInDown.duration(220).delay(Math.min(i, 6) * 30)}>
                      <OfferCard o={o} variant={i % 3 === 0 ? 'large' : 'row'} />
                    </Animated.View>
                  </Fragment>
                ))}
              </View>
              <Pressable testID="home-shop-all" onPress={() => toShop()} style={[s.shopAll, { backgroundColor: c.ink }]}>
                <Text size={16} weight="semibold" style={{ color: c.bg }}>{tt('Дүкенге өту — {0} ұсыныс', [total])}</Text>
                <Icon name="arrow" size={20} color="bg" />
              </Pressable>
            </>
          ) : (
            <>
              <HowItWorks />
              <SectionHead title={t('Ең тиімділері')} action={t('Дүкенде')} onAction={() => router.push({ pathname: '/shop', params: { sort: 'best' } })} testID="home-to-shop" />
              <View style={[s.bestCard, { backgroundColor: c.surface }]}>
                {best.map((o, i) => (
                  <Fragment key={o.slug}>
                    {i > 0 ? <View style={[s.sep, { backgroundColor: c.line }]} /> : null}
                    <OfferRow o={o} />
                  </Fragment>
                ))}
              </View>
              {total > best.length ? (
                <Pressable testID="home-shop-all" onPress={() => toShop()} style={[s.shopAll, { backgroundColor: c.ink }]}>
                  <Text size={16} weight="semibold" style={{ color: c.bg }}>{tt('Дүкенге өту — {0} ұсыныс', [total])}</Text>
                  <Icon name="arrow" size={20} color="bg" />
                </Pressable>
              ) : null}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  search: { flex: 1, height: 44, borderRadius: 26, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  shopAll: { height: 56, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  bestCard: { borderRadius: 28, paddingHorizontal: 16, paddingVertical: 4, marginTop: -6 },
  sep: { height: 1 },
});
