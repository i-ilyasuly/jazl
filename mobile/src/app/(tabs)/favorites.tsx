// Duet 16 — Таңдаулы (Figma 27-блок «16 · Таңдаулылар», 834:10971). Барлық өлшем Figma × k (k = min(1, ен/393)).
// • Тізім (834:11114, «түпнұсқа, түстері Duet негізіне ауыстырылды»): бет $surface; тақырып 30 Bold −2,5% + 44-тік $elevated іздеу
//   дөңгелегі (белгі 22); қойындылар — $elevated жолақ, бұрыш 12, таңдалғаны ink + $elevated жазу (13 SB); сұрыптау чиптері 32-лік
//   (таңдалғаны ink, қалғаны $elevated, жиексіз); карточкалар — басты беттегі OfferCard (Ыстық — warningSoft, ТОП — accentSoft, қалғаны —
//   elevated). Солға сырғытса — таңдаулыдан алынады.
// • Бос күй (834:11230, v1-a): бет ақ ($bg); 44-тік $surface іздеу дөңгелегі (белгі 20); үш карточкалы сурет (артқылары −10° / +8° қисық,
//   алдыңғысы accentSoft + ортасында көк жүрек); H2 тақырып, мәтін; «Сізге ұнауы мүмкін» — ең көп алынған 2 ұсыныс (♥ басса —
//   таңдаулыға қосылады да, бет тізімге ауысады); «Барлық ұсыныстар» (екінші батырма).
// • Қонақ: сол бос күй, мәтіні басқа, батырмасы «Кіру» (негізгі, экрандағы жалғыз). ♥ басса — кіру беті.
// Мәтін ескертпесі: Figma-дағы «бағасы түссе немесе ұсыныс бітуге жақындаса, хабарлаймыз» уәдесі әзірге жоқ мүмкіндік
// (ондай хабарлама жіберілмейді) — сондықтан мәтін бар мүмкіндікке сай жазылды; хабарлама қосылса, Figma мәтініне қайтарамыз.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, FadeOut, LinearTransition, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { inCity, isOfferSaleExpired, isOfferSoldOut, nameOf } from '@/catalog/model';
import { useAuth } from '@/auth/AuthProvider';
import { useCatalog, useCatalogModel } from '@/catalog/api';
import { useFavorites as useFavSet, useToggleFavorite } from '@/catalog/favorites';
import type { OfferVM } from '@/catalog/model';
import { OfferCard, photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { useCity } from '@/location/city';
import { useFavorites } from '@/profile/api';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Chip, Segmented } from '@/ui/Controls';
import { Skeleton } from '@/ui/Feedback';
import { HeartPop } from '@/ui/HeartPop';
import { Icon } from '@/ui/Icon';
import { FadeSwap } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale, useScaled } from '@/ui/scale';
import { SwipeRow } from '@/ui/SwipeRow';
import { tabBarSpace } from '@/ui/TabBar';
import { Text, TextScale } from '@/ui/Text';

type Tab = 'on' | 'off';
type Sort = 'new' | 'cheap' | 'near';

export default function Favorites() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const S = useScaled(base);
  const z = (n: number) => sc(n, k);
  const { status, requireAuth } = useAuth();
  const [city] = useCity();
  const q = useFavorites();
  const favSet = useFavSet();
  const toggleFav = useToggleFavorite();
  const cat = useCatalog();
  const { model } = useCatalogModel();
  const [tab, setTab] = useState<Tab>('on');
  const [sort, setSort] = useState<Sort>('new');
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const live = useMemo(() => {
    const by = new Map((model?.offers ?? []).map((o) => [o.slug, o] as const));
    const list = items.map((x) => by.get(x.slug)).filter((o): o is OfferVM => Boolean(o));
    if (sort === 'cheap') list.sort((a, b) => a.price - b.price || a.order - b.order);
    if (sort === 'near') list.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9) || a.order - b.order);
    return list;
  }, [items, model, sort]);
  const ended = items.filter((x) => !live.some((o) => o.slug === x.slug));
  const total = items.length;
  const guest = status !== 'signedIn';
  const loading = !guest && ((q.isLoading && !q.data) || (!model && cat.isLoading));
  const blank = !loading && (guest || !total);
  // «Сізге ұнауы мүмкін»: тек таңдалған қаладағы ең көп алынған екі ұсыныс (Option A, 47-құжат №31)
  const picks = useMemo(() => [...inCity(model?.offers ?? [], city)].sort((a, b) => b.sold - a.sold || a.order - b.order).slice(0, 2), [model, city]);
  // Үлкен тақырып (анимация №2, Патша 2026-12-01): айналдырғанда 30 → ~19 пт-ке кішірейеді (iOS large title), астында жұқа сызық шығады
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.set(e.contentOffset.y); });
  const titleSt = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(y.get(), [-60, 0, 48], [1.08, 1, 0.62], Extrapolation.CLAMP) }] }));
  const edgeSt = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [24, 48], [0, 1], Extrapolation.CLAMP) }));

  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top }} testID="favorites-page">
      {/* Figma: тізімде тақырып жолы 60-та (дөңгелек $elevated, белгі 22), бос күйде 58-де (дөңгелек $surface, белгі 20) */}
      <View>
      <View style={[S.head, { marginTop: z(blank ? 4 : 6) }]}>
        <Animated.View style={[{ flex: 1, transformOrigin: 'left center' }, titleSt]}>
          <Text exact size={30} weight="bold" tracking={-2.5} numberOfLines={1} accessibilityRole="header">{t('Таңдаулы')}</Text>
        </Animated.View>
        <Pressable testID="favorites-search" accessibilityRole="button" accessibilityLabel={t('Іздеу')} onPress={() => router.push('/search')} scaleTo={0.94}
          style={[S.round, { backgroundColor: blank ? c.dSurface : c.cell }]}>
          <Icon name="search" size={z(blank ? 20 : 22)} color="ink" strokePx={blank ? 1.67 : 1.83} />
        </Pressable>
      </View>
      {/* Айналдырғанда шығатын жұқа сызық — үстінен (absolute), орын алмайды: әйтпесе астындағының бәрі 1 px төмен түседі */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: c.line }, edgeSt]} />
      </View>
      {loading ? (
        <View style={{ padding: z(16), gap: z(12) }}><Skeleton height={z(44)} radius={z(12)} /><Skeleton height={z(156)} radius={z(16)} /><Skeleton height={z(156)} radius={z(16)} /></View>
      ) : blank ? (
        <ScrollView testID={guest ? 'favorites-guest' : 'favorites-empty'} showsVerticalScrollIndicator={false}
          contentContainerStyle={[S.blank, { paddingBottom: tabBarSpace(ins.bottom) + z(24) }]}>
          <SavedArt />
          <Text type="h2" align="center" accessibilityRole="header" style={{ marginTop: z(10) }}>{guest ? t('Таңдаулыларыңыз осында') : t('Ұнағанын сақтап қойыңыз')}</Text>
          <Text type="body" color="ink2" align="center" style={{ marginTop: z(10) }}>
            {guest ? t('Ұнаған ұсыныстарды сақтау үшін кіріңіз') : t('Жүрекшені басыңыз: ұнаған ұсыныстар осында сақталады, қайта іздемейсіз.')}
          </Text>
          {picks.length ? (
            <View style={{ marginTop: z(42), gap: z(10) }}>
              <Text type="h3" accessibilityRole="header">{t('Сізге ұнауы мүмкін')}</Text>
              {picks.map((o) => <Pick key={o.slug} o={o} on={favSet.has(o.slug)} onHeart={() => toggleFav(o.slug, !favSet.has(o.slug))} />)}
            </View>
          ) : null}
          <View style={{ marginTop: z(picks.length ? 16 : 32) }}>
            {guest ? <Button title={t('Кіру')} onPress={() => requireAuth('/favorites')} testID="favorites-login" />
              : <Button variant="secondary" title={t('Барлық ұсыныстар')} onPress={() => router.navigate({ pathname: '/', params: { to: 'offers' } })} testID="favorites-all" />}
          </View>
        </ScrollView>
      ) : (
        <Animated.ScrollView showsVerticalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingTop: z(12), paddingBottom: tabBarSpace(ins.bottom) + z(24) }}>
          <View style={{ paddingHorizontal: z(16) }}>
            <Segmented<Tab> variant="ink" track="cell" value={tab} onChange={setTab}
              items={[{ key: 'on', label: `${t('Қолжетімді')} · ${live.length}` }, { key: 'off', label: `${t('Аяқталған')} · ${ended.length}` }]} />
          </View>
          <FadeSwap k={tab}>
            {tab === 'on' ? (
              <>
                <View style={S.chips}>
                  <Chip duet testID="fav-sort-new" label={t('Жуырдағы')} selected={sort === 'new'} onPress={() => setSort('new')} />
                  <Chip duet testID="fav-sort-cheap" label={t('Арзан')} selected={sort === 'cheap'} onPress={() => setSort('cheap')} />
                  <Chip duet testID="fav-sort-near" label={t('Жақын')} selected={sort === 'near'} onPress={() => setSort('near')} />
                </View>
                <View style={S.list}>
                  {live.map((o) => (
                    <Animated.View key={o.slug} exiting={FadeOut.duration(180)} layout={LinearTransition.duration(240)}>
                      <SwipeRow label={t('Өшіру')} icon="gTrash" onAction={() => toggleFav(o.slug, false)}><OfferCard o={o} /></SwipeRow>
                    </Animated.View>
                  ))}
                </View>
              </>
            ) : (
              <View style={S.list}>
                {ended.map((x) => {
                  const raw = cat.data?.offers.find((o) => o.slug === x.slug);
                  const soldOut = Boolean(raw && raw.status === 'active' && !isOfferSaleExpired(raw) && isOfferSoldOut(raw));
                  return (
                    <Pressable key={x.slug} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: x.slug } })} style={[S.ended, { backgroundColor: c.cell }]}>
                      <View style={[S.pic, { backgroundColor: c[photoBg[x.venue.kind]] }]}>{x.photo ? <Image source={{ uri: x.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
                      <View style={{ flex: 1, gap: z(2) }}>
                        <Text type="bodyStrong" color="ink2" numberOfLines={1}>{nameOf(x, lang)}</Text>
                        <Text type="caption" color="ink3" numberOfLines={1}>{`${x.venue.name} · ${money(x.price)}`}</Text>
                      </View>
                      <Text type="micro" color={soldOut ? 'warning' : 'ink3'}>{soldOut ? t('Осы айға таусылды') : t('Аяқталды')}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </FadeSwap>
        </Animated.ScrollView>
      )}
    </View>
    </TextScale.Provider>
  );
}

// Figma «Сурет» 160×110: артқы карточкалар 84×96 (бұрыш 16, $surface + $line жиек), Figma-да −10° пен +8° бұрылған (ортасы (57,7; 54,0)
// және (102,9; 63,4)); RN бұрышы ортадан, оң мәні — сағат тілімен. Алдыңғысы (38; 6) accentSoft, ортасында 36-лық $elevated дөңгелек + 22-лік көк жүрек.
function SavedArt() {
  const { c } = useTheme();
  const S = useScaled(base);
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const back = { backgroundColor: c.dSurface, borderColor: c.line };
  return (
    <View style={S.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[S.artCard, back, { left: z(15.7), top: z(6), transform: [{ rotate: '-10deg' }] }]} />
      <View style={[S.artCard, back, { left: z(60.9), top: z(15.4), transform: [{ rotate: '8deg' }] }]} />
      <View style={[S.artCard, { left: z(38), top: z(6), backgroundColor: c.accentSoft, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }]}>
        <View style={[S.artDot, { backgroundColor: c.cell }]}><Icon name="heartFill" size={z(22)} color="accent" /></View>
      </View>
    </View>
  );
}

// «Сізге ұнауы мүмкін» жолы: $surface, бұрыш 16, шегініс 10; фото 56 (бұрыш 12); атауы мен бағасы Body strong, «4 донер · Мекеме» Caption ink2;
// оң жақта 40-тық $elevated дөңгелек, ішінде жүрек (ink2, 45%; таңдалса — қызыл).
function Pick({ o, on, onHeart }: { o: OfferVM; on: boolean; onHeart: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const S = useScaled(base);
  const k = usePageScale();
  return (
    <Pressable testID={`fav-pick-${o.slug}`} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } })} scaleTo={0.98}
      accessibilityRole="button" accessibilityLabel={`${o.name}, ${o.unitsText}, ${o.venueName}, ${money(o.price)}`} style={[S.pick, { backgroundColor: c.dSurface }]}>
      <View style={[S.pickPic, { backgroundColor: c[photoBg[o.kind]] }]}>{o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
      <View style={S.pickText}>
        <Text type="bodyStrong" numberOfLines={1}>{o.name}</Text>
        <Text type="caption" color="ink2" numberOfLines={1}>{`${o.unitsText} · ${o.venueName}`}</Text>
        <Text type="bodyStrong" numberOfLines={1}>{money(o.price)}</Text>
      </View>
      <Pressable testID={`fav-pick-heart-${o.slug}`} accessibilityRole="button" accessibilityState={{ selected: on }}
        accessibilityLabel={on ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')} feedback="selection" hitSlop={4} onPress={onHeart}
        style={[S.save, { backgroundColor: c.surface2 }]}>
        <HeartPop on={on} size={sc(22, k)} offColor="ink2" offOpacity={0.45} />
      </Pressable>
    </Pressable>
  );
}

const base = StyleSheet.create({
  head: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 14 },
  list: { paddingHorizontal: 16, gap: 12, marginTop: 16 },
  ended: { borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pic: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden', opacity: 0.6 },
  blank: { paddingHorizontal: 16, paddingTop: 48 },
  art: { width: 160, height: 110, alignSelf: 'center' },
  artCard: { position: 'absolute', width: 84, height: 96, borderRadius: 16, borderWidth: 1 },
  artDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  pick: { borderRadius: 16, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pickPic: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden' },
  pickText: { flex: 1, minWidth: 0, gap: 2 },
  save: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
