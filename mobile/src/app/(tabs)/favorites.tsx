// 18-A — Таңдаулылар (Figma 97:3): сол жақта ‹ + «Таңдаулы» 30 Bold + саны (ink3), қойындылар «Қолжетімді · N / Аяқталған · N»,
// чиптер «Жуырдағы / Арзан / Жақын», астында басты беттегі жазылым карточкалары (♥ қызыл). Аяқталғаны — API деректерімен қарапайым жол.
// Навигация 4-раунд (2026-12-11): бет енді таб — артқа батырмасы жоқ, астында таб-бар орны; кірмеген қонаққа — «Кіру».
// D түс шешімі (Патша 2026-12-14, Figma 18 «· D»): бет ақ (homeBg), карточкалар мен аяқталған жолдар homeContainer, қойындылар жолағы
// homeContainer + ақ таңдау, чиптер ақ + жұқа жиек; ТОП/Ыстық бояуысыз (OfferCard tone="flat").
// 18-E — бос: қызыл жүрек (redSoft дөңгелек), «Әзірге таңдаулы жоқ», «Ұсыныстарды көру».
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, FadeOut, LinearTransition, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogModel } from '@/catalog/api';
import { OfferCard, photoBg } from '@/catalog/OfferCard';
import type { OfferVM } from '@/catalog/model';
import { money, useT } from '@/i18n';
import { useAuth } from '@/auth/AuthProvider';
import { tabBarSpace } from '@/ui/TabBar';
import { useFavorites } from '@/profile/api';
import { useToggleFavorite } from '@/catalog/favorites';
import { useTheme } from '@/theme/ThemeProvider';
import { Sway } from '@/ui/Sway';
import { Chip, Segmented } from '@/ui/Controls';
import { FadeSwap, Halo } from '@/ui/Motion';
import { Skeleton } from '@/ui/Feedback';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Button } from '@/ui/Button';
import { SwipeRow } from '@/ui/SwipeRow';
import { Text } from '@/ui/Text';

type Tab = 'on' | 'off';
type Sort = 'new' | 'cheap' | 'near';

export default function Favorites() {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const { status, requireAuth } = useAuth();
  const q = useFavorites();
  const toggleFav = useToggleFavorite();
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
  // Үлкен тақырып (анимация №2, Патша 2026-12-01): айналдырғанда 30 → ~19 пт-ке кішірейеді (iOS large title), астында жұқа сызық шығады
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.set(e.contentOffset.y); });
  const titleSt = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(y.get(), [-60, 0, 48], [1.08, 1, 0.62], Extrapolation.CLAMP) }] }));
  const edgeSt = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [24, 48], [0, 1], Extrapolation.CLAMP) }));

  return (
    <View style={{ flex: 1, backgroundColor: c.homeBg, paddingTop: ins.top }} testID="favorites-page">
      <View style={s.head}>
        <Animated.View style={[{ transformOrigin: 'left center' }, titleSt]}><Text size={30} weight="bold" accessibilityRole="header">{t('Таңдаулы')}</Text></Animated.View>
        <View style={{ flex: 1 }} />
        <GlassButton icon="search" label={t('Іздеу')} onPress={() => router.push('/search')} />
      </View>
      <Animated.View pointerEvents="none" style={[{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }, edgeSt]} />
      {q.isLoading && !q.data ? (
        <View style={{ padding: 12, gap: 12 }}><Skeleton height={45} radius={14} /><Skeleton height={156} radius={16} /><Skeleton height={156} radius={16} /></View>
      ) : status !== 'signedIn' ? (
        <View style={s.empty} testID="favorites-guest">
          <Halo size={96} color={c.redSoft} style={{ marginBottom: 6 }}><Sway style={[s.heart, { backgroundColor: c.redSoft }]}><Icon name="heartFill" size={34} color="red" /></Sway></Halo>
          <Text size={22} weight="bold" style={{ textAlign: 'center' }}>{t('Таңдаулыларыңыз осында')}</Text>
          <Text size={15} color="ink2" style={{ textAlign: 'center' }}>{t('Ұнаған ұсыныстарды сақтау үшін кіріңіз')}</Text>
          <Button title={t('Кіру')} width="auto" onPress={() => requireAuth('/favorites')} style={{ marginTop: 4, paddingHorizontal: 22 }} />
        </View>
      ) : !total ? (
        <View style={s.empty} testID="favorites-empty">
          <Halo size={96} color={c.redSoft} style={{ marginBottom: 6 }}><Sway style={[s.heart, { backgroundColor: c.redSoft }]}><Icon name="heartFill" size={34} color="red" /></Sway></Halo>
          <Text size={22} weight="bold" style={{ textAlign: 'center' }}>{t('Әзірге таңдаулы жоқ')}</Text>
          <Text size={15} color="ink2" style={{ textAlign: 'center' }}>{t('Ұнаған ұсыныстың жүрегін басып, оны осында сақтаңыз')}</Text>
          <Button title={t('Ұсыныстарды көру')} width="auto" onPress={() => router.navigate('/')} style={{ marginTop: 4, paddingHorizontal: 22 }} />
        </View>
      ) : (
        <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: tabBarSpace(ins.bottom) + 24, gap: 12 }}>
          <Segmented<Tab> track="homeContainer" value={tab} onChange={setTab} items={[{ key: 'on', label: `${t('Қолжетімді')} · ${live.length}` }, { key: 'off', label: `${t('Аяқталған')} · ${ended.length}` }]} />
          <FadeSwap k={tab} style={{ gap: 12 }}>
          {tab === 'on' ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Chip outline label={t('Жуырдағы')} selected={sort === 'new'} onPress={() => setSort('new')} />
                <Chip outline label={t('Арзан')} selected={sort === 'cheap'} onPress={() => setSort('cheap')} />
                <Chip outline label={t('Жақын')} selected={sort === 'near'} onPress={() => setSort('near')} />
              </View>
              {live.map((o) => (
                <Animated.View key={o.slug} exiting={FadeOut.duration(180)} layout={LinearTransition.duration(240)}>
                  <SwipeRow label={t('Өшіру')} icon="gTrash" onAction={() => toggleFav(o.slug, false)}><OfferCard o={o} tone="flat" /></SwipeRow>
                </Animated.View>
              ))}
            </>
          ) : ended.map((x) => (
            <Pressable key={x.slug} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: x.slug } })} style={[s.ended, { backgroundColor: c.homeContainer }]}>
              <View style={[s.pic, { backgroundColor: c[photoBg[x.venue.kind]] }]}>{x.photo ? <Image source={{ uri: x.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={15} weight="semibold" color="ink2" numberOfLines={1}>{x.title.split(' · ')[0]}</Text>
                <Text size={13} color="ink3" numberOfLines={1}>{`${x.venue.name} · ${money(x.price)}`}</Text>
              </View>
              <Text size={12} weight="semibold" color="ink3">{t('Аяқталды')}</Text>
            </Pressable>
          ))}
          </FadeSwap>
        </Animated.ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  head: { height: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 40, paddingBottom: 160 },
  heart: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  ended: { borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pic: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden', opacity: 0.6 },
});
