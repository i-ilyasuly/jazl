// Басты бет (Figma 02 «1 — Басты бет · пакеті бар», жалғыз нұсқа — Патша 2026-11-30: «Қалай жұмыс істейді» және Дүкен беті алынды).
// Тік реті (Figma «Мазмұн», аралық 18): іздеу + 🔔 (50) → 3 санат (Лавка үлгісі «1г», 191) → пакет сақиналары (62; тек белсенді пакет болса) →
// ауыспалы жарнама (156 + нүктелер) → «Апта ұсынысы» (24) + жарнама орны (238) → «Ұсыныстар» (24) → карточкалар (аралық 12, әр 3-сі үлкен фото).
// Барлық ұсыныстар осы бетте: төмен жылжыған сайын 10-нан қосылады. Сұрыптау — «Ұсыныстар» оң жағындағы сүзгі белгішесінде (Figma 02 «1б»,
// Патша 2026-12-11): басқанда парақ ашылады (Қашықтық / Бағасы төмен / Үнемі көп / Жаңа, әрқайсысының астында түсіндірмесі), тізім
// «Көрсету»-ден кейін (startTransition) ауысады. Бұрынғы чиптер (Жақын / Арзан / Тиімді / Жаңа) параққа көшті. Карточкалар экран жиегінен 8 px (ені 377), арасы 8 (Патша, 2026-11-30).
// Duet (Figma «Duet» 27-блок · 04, Патша таңдаған «түпнұсқа + жаңа түстер + v1-a пакеттер»): фон bg (ақ / #0B0B0C), өріс пен карточкалар surface,
// қоңырау elevated; барлық өлшем × k (k = ені / 393 ≤ 1) — 360-тық телефонда Figma-ның дәл кішірейтілген көшірмесі (TextScale + sc).
// Санат басылса — Іздеу сол санатпен ашылады. Пакет жоқ болса сақиналар көрсетілмейді; әзірлеу нұсқасында (Expo Go) — үлгі сақиналар (Патша көруі үшін).
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams, useScrollToTop } from 'expo-router';
import { useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NetworkError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useLocation } from '@/location/LocationProvider';
import { useCity } from '@/location/city';
import { CityPick } from '@/location/CityPick';
import { cityLabel } from '@/onboarding/cities';
import { useCatalogModel } from '@/catalog/api';
import { SORT_LABEL, SortSheet } from '@/catalog/Filters';
import { inCity, sortOffers, spacePromos, type OfferVM, type SortKey } from '@/catalog/model';
import { OFFER_CARD_GAP, OFFER_CARD_INSET, OfferCard, offerCardVariant } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { Banners } from '@/home/Banners';
import { CategoryShelf, SectionHead } from '@/home/CategoryShelf';
import { PackRings } from '@/home/PackRings';
import { useT } from '@/i18n';
import { activePacks, usePacks, type Pack } from '@/packs/api';
import { usePackVMs } from '@/packs/view';
import { useTheme } from '@/theme/ThemeProvider';
import { useUnread } from '@/profile/api';
import { BellBadge } from '@/ui/feedback/BellBadge';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import { SEARCH_FIELD, SEARCH_TEXT } from '@/ui/primitives/SearchField';
import { useRotatingSearchHint } from '@/ui/primitives/searchHint';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { OfflineState } from '@/ui/feedback/Offline';
import { ErrorBlock, HomeSkeleton } from '@/ui/feedback/States';
import { MapFab, useFabScroll } from '@/ui/layout/MapFab';
import { tabBarSpace } from '@/ui/layout/TabBar';
import { Text, TextScale } from '@/ui/primitives/Text';

const PAGE = 10;
/* 3.8 (Expo «The Grand Entrance»): карточкалар тек қосымша ашылғандағы алғашқы көрсетілуде ғана төменнен шығады.
   Бұрын тізімді жоғары-төмен айналдырғанда не сұрыптауды ауыстырғанда әр жолы қайта «билейтін». */
let entranceDone = false;
const BOOT = Date.now(); // үлгі сақиналар мерзімі үшін (рендерде Date.now() шақырылмайды)
const SORTS: SortKey[] = ['near', 'cheap', 'best', 'new'];

export default function Home() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const { status, requireAuth } = useAuth();
  const [city, setCity] = useCity();
  const [cityOpen, setCityOpen] = useState(false);
  const { model, isLoading, isError, error, refetch, isRefetching } = useCatalogModel();
  const cityOffers = useMemo(() => inCity(model?.offers ?? [], city), [model, city]);
  const packsQ = usePacks();
  const mine = activePacks(packsQ.data);
  const mineVms = usePackVMs(mine);
  const hasPacks = status === 'signedIn' && mine.length > 0;
  const [sheet, setSheet] = useState(false); // сұрыптау парағы
  const [sort, setSort] = useState<SortKey>('near');
  const [, startTransition] = useTransition();
  const { perm, asked } = useLocation();
  // «Жақын»: орналасу әлі сұралмаған болса — алдымен түсіндірме (Figma 21-C)
  const pickSort = (k: SortKey) => { if (k === 'near' && perm !== 'granted' && !asked) router.push('/location'); startTransition(() => { setSort(k); setCount(PAGE); }); };
  const [count, setCount] = useState(PAGE);
  const unread = useUnread();
  const [focused, setFocused] = useState(true);
  const { hint, index: hintIdx, moved: hintMoved } = useRotatingSearchHint(focused);
  // Басты бетке оралғанда (сатып алудан, пакет бетінен) пакеттер жаңарады
  const refetchPacks = packsQ.refetch;
  const retryAll = useCallback(() => { void refetch(); if (status === 'signedIn') void refetchPacks(); }, [refetch, refetchPacks, status]);
  // Бетке оралғанда — өту анимациясы біткен соң ғана (артқа сырғу кезінде қайта салу кадр тастамасын)
  useFocusEffect(useCallback(() => {
    setFocused(true);
    if (status !== 'signedIn') return () => { setFocused(false); };
    const id = setTimeout(() => void refetchPacks(), 400);
    return () => { setFocused(false); clearTimeout(id); };
  }, [status, refetchPacks]));

  const counts = useMemo(() => {
    const r: Record<Kind, number> = { food: 0, coffee: 0, hair: 0 };
    for (const o of cityOffers) r[o.kind]++;
    return r;
  }, [cityOffers]);
  // 3.17: «Басты» табты қайта басқанда тізім жоғарыға оралады (туған қосымшалардағыдай)
  const listRef = useRef<FlatList<OfferVM>>(null);
  useScrollToTop(listRef);
  const fab = useFabScroll();
  // «Ұсыныстар» бөліміне өту (Таңдаулыдағы «Барлық ұсыныстар», Патша 20.12): ?to=offers — тізім сол тақырыпқа айналады
  const offersY = useRef(0);
  const { to } = useLocalSearchParams<{ to?: string }>();
  useEffect(() => {
    if (to !== 'offers' || !model) return;
    const id = setTimeout(() => { listRef.current?.scrollToOffset({ offset: offersY.current, animated: true }); router.setParams({ to: undefined }); }, 60);
    return () => clearTimeout(id);
  }, [to, model]);
  useEffect(() => { if (!model) return; const id = setTimeout(() => { entranceDone = true; }, 800); return () => clearTimeout(id); }, [model]);
  const feed = useMemo(() => {
    const list = model ? spacePromos(sortOffers(cityOffers, sort)) : [];
    // Демо/сынақ нұсқасы (Патша №14): ленивті жүктеуді тексеру үшін лента ~1000 карточкаға дейін қайталанады. Өнімде — нақты тізім.
    if (!__DEV__ || !list.length) return list;
    return Array.from({ length: Math.ceil(1000 / list.length) }, () => list).flat().slice(0, 1000);
  }, [model, cityOffers, sort]);
  // Әзірлеу нұсқасында пакет жоқ болса — блок көрінуі үшін үлгі сақиналар (өнімде көрсетілмейді)
  const demo: Pack[] = useMemo(() => (__DEV__ && model && !hasPacks ? cityOffers.slice(0, 3).map((o, i) => ({
    id: `demo-${i}`, offerSlug: o.slug, unitsTotal: [4, 12, 4][i], unitsLeft: [1, 8, 3][i], pricePaid: o.price,
    validUntil: new Date(BOOT + [3, 21, 24][i] * 86_400_000 - 3_600_000).toISOString(), status: 'active' as const, source: 'demo', createdAt: '',
  })) : []), [model, cityOffers, hasPacks]);
  const nameOf = (slug: string) => mineVms.find((x) => x.pack.offerSlug === slug)?.name ?? model?.offers.find((o) => o.slug === slug)?.name ?? t('Пакет');

  const header = (
    <View style={{ gap: sc(18, k), paddingBottom: sc(18, k), paddingHorizontal: sc(8, k) }}>
      {isLoading && !model ? <HomeSkeleton /> : isError && !model ? <ErrorBlock bg="dSurface" onRetry={() => void refetch()} /> : (
        <>
          <CategoryShelf k={k} counts={counts} onPick={(kind) => router.push({ pathname: '/category/[kind]', params: { kind } })} />
          {/* Figma: «Белсенді пакеттерім» блогы жиектен 8 (тақырып пен чиптер өз ішінде тағы 8 — экраннан 16) */}
          {hasPacks || demo.length ? <View style={{ marginHorizontal: -sc(8, k) }}><PackRings k={k} packs={hasPacks ? mine : demo} nameOf={nameOf} /></View> : null}
          <Banners k={k} />
          <View onLayout={(e) => { offersY.current = e.nativeEvent.layout.y; }}>
          <SectionHead k={k} title={t('Ұсыныстар')} filter={{ on: sort !== 'near', onPress: () => setSheet(true), label: tt('Сұрыптау: {0}', [t(SORT_LABEL[sort].sheet)]), testID: 'home-sort' }} />
          </View>
          {model && cityOffers.length === 0 ? (
            <View testID="home-city-empty" style={{ backgroundColor: c.dSurface, borderRadius: sc(16, k), padding: sc(20, k), alignItems: 'center', gap: sc(10, k) }}>
              <Icon name="pinLine" size={sc(32, k)} color="ink3" />
              <Text type="h3" align="center">{tt('{0} қаласында ұсыныстар әлі жоқ', [t(cityLabel(city))])}</Text>
              <Text type="caption" color="ink2" align="center">{t('Басқа қаланы таңдап көріңіз.')}</Text>
              <View style={{ alignSelf: 'stretch', maxWidth: sc(220, k), marginTop: sc(4, k) }}>
                <Button title={t('Қаланы ауыстыру')} onPress={() => setCityOpen(true)} testID="home-change-city" />
              </View>
            </View>
          ) : null}
        </>
      )}
    </View>
  );

  // Duet 2 · 25: интернет жоқ, каталогтың сақталған көшірмесі де жоқ — толық бет «Интернет жоқ»
  if (isError && !model && error instanceof NetworkError) return <OfflineState onRetry={retryAll} onPacks={status === 'signedIn' ? () => router.navigate('/packs') : undefined} />;
  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg }}>
      <FlatList showsVerticalScrollIndicator={false}
        ref={listRef}
        testID="home"
        data={model ? feed.slice(0, count) : []}
        keyExtractor={__DEV__ ? (o, i) => `${o.slug}-${i}` : (o) => o.slug}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <Animated.View entering={reduce || entranceDone || index >= PAGE ? undefined : FadeInDown.duration(220).delay(Math.min(index, 6) * 30)}>
            {/* Сынақ (Патша, 2026-12-01): әр 3-карточка үлкен нұсқасында */}
            <OfferCard o={item} variant={offerCardVariant(index)} />
          </Animated.View>
        )}
        ItemSeparatorComponent={Sep}
        // Әлсіз Android: алғашқы сурет аз, экраннан тыс карточкалар жадтан шығарылады
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        onEndReached={() => { if (count < feed.length) setCount((n) => n + PAGE); }}
        onEndReachedThreshold={0.8}
        onScroll={fab.onScroll}
        scrollEventThrottle={32}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); void packsQ.refetch(); }} tintColor={c.ink3} />}
        contentContainerStyle={{ paddingTop: ins.top + sc(6 + 48 + 18, k), /* Figma 1г: өрістен кейін 18 */ paddingHorizontal: sc(OFFER_CARD_INSET, k), paddingBottom: ins.bottom + 110 }}
      />
      {/* «Картада» — таб-бардың үстінде, оң жақта (Навигация 4-раунд: Карта табының орнына) */}
      {model ? <MapFab k={k} bottom={tabBarSpace(ins.bottom) + 12} testID="home-map" hide={fab.hide} /> : null}
      <SortSheet open={sheet} onClose={() => setSheet(false)} keys={SORTS} value={sort} hints onApply={(k) => { if (k !== sort) pickSort(k); }} countFor={() => cityOffers.length} />
      <CityPick open={cityOpen} value={city} onClose={() => setCityOpen(false)} onDone={(key) => { setCityOpen(false); void setCity(key); }} />
      {/* Іздеу жолағы (Duet 04): bg фонының үстінде surface іздеу өрісі (48, бұрыш 24) және elevated + line жиекті қоңырау (48), арасы 10.
          Тізім астынан өтеді: бет түсі өрістің төменгі шетіне дейін тұтас, сосын 16 нүктеде мөлдірге өшеді. */}
      <LinearGradient pointerEvents="none" colors={[c.dBg, c.dBg, `${c.dBg}00`]} locations={[0, (ins.top + sc(54, k)) / (ins.top + sc(70, k)), 1]} style={[s.fade, { height: ins.top + sc(6 + 48 + 16, k) }]} />
      <View pointerEvents="box-none" style={[s.fixedTop, { paddingTop: ins.top + sc(6, k), paddingHorizontal: sc(16, k) }]}>
        <View style={[s.top, { gap: sc(10, k) }]}>
          <Pressable testID="home-search" accessibilityRole="search" accessibilityLabel={t('Іздеу')} onPress={() => router.push('/search')} scaleTo={0.99}
            style={[s.search, { height: sc(SEARCH_FIELD.height, k), borderRadius: sc(SEARCH_FIELD.borderRadius, k), gap: sc(SEARCH_FIELD.gap, k), paddingHorizontal: sc(SEARCH_FIELD.paddingHorizontal, k), backgroundColor: c.dSurface }]}>
            {/* Figma: icon/search мөлдірлігі 50% */}
            <View style={{ opacity: 0.5 }}><Icon name="search" size={sc(20, k)} color="ink" /></View>
            {/* Іздеу кеңесі (Патша, 2026-12-30): 3,2 с сайын жұмсақ төменнен жоғары ауысып отырады; сұр түс (ink2) */}
            <View style={s.hintBox}>
              <Animated.View
                key={hintIdx}
                entering={reduce || !hintMoved ? undefined : FadeInDown.duration(260)}
                exiting={reduce ? undefined : FadeOutUp.duration(200)}
                style={s.hintRow}
              >
                <Text testID="home-search-hint" exact size={SEARCH_TEXT} color="ink2" numberOfLines={1}>{t(hint)}</Text>
              </Animated.View>
            </View>
          </Pressable>
          <Pressable testID="home-bell" accessibilityLabel={unread ? `${t('Хабарламалар')}: ${unread}` : t('Хабарламалар')} onPress={() => { if (requireAuth('/notifications')) router.push('/notifications'); }}
            style={[s.bell, { width: sc(48, k), height: sc(48, k), borderRadius: sc(24, k), backgroundColor: c.cell, borderColor: c.cellLine }]}>
            <BellBadge count={unread} size={sc(22, k)} />
          </Pressable>
        </View>
      </View>
    </View>
    </TextScale.Provider>
  );
}

// Карточкалар арасы OFFER_CARD_GAP × k (бет масштабы контекстен)
function Sep() { const k = useContext(TextScale); return <View style={{ height: sc(OFFER_CARD_GAP, k) }} />; }

const s = StyleSheet.create({
  top: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  fixedTop: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { position: 'absolute', top: 0, left: 0, right: 0 },
  // Бірыңғай өріс (48, толық дөңгелек) және қоңырау да 48 — бір қолмен, бас бармақпен қатесіз басылады (Android 48 dp, ≈7,6 мм)
  search: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  hintBox: { flex: 1, height: '100%', justifyContent: 'center', overflow: 'hidden' },
  hintRow: { position: 'absolute', left: 0, right: 0 },
  // Қоңырау: Duet 04 «Батырма» — cell дөңгелек, іздеу өрісімен бір реңк (түнде жиегі бар); көлеңкесіз
  bell: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
