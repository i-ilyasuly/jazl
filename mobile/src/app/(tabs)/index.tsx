// Басты бет (Figma 02 «1 — Басты бет · пакеті бар», жалғыз нұсқа — Патша 2026-11-30: «Қалай жұмыс істейді» және Дүкен беті алынды).
// Тік реті (Figma «Мазмұн», аралық 18): іздеу + 🔔 (50) → 3 санат (Лавка үлгісі «1г», 191) → пакет сақиналары (62; тек белсенді пакет болса) →
// ауыспалы жарнама (156 + нүктелер) → «Апта ұсынысы» (24) + жарнама орны (238) → «Ұсыныстар» (24) → карточкалар (аралық 12, әр 3-сі үлкен фото).
// Барлық ұсыныстар осы бетте: төмен жылжыған сайын 10-нан қосылады. Сұрыптау — «Ұсыныстар» оң жағындағы сүзгі белгішесінде (Figma 02 «1б»,
// Патша 2026-12-11): басқанда парақ ашылады (Қашықтық / Бағасы төмен / Үнемі көп / Жаңа, әрқайсысының астында түсіндірмесі), тізім
// «Көрсету»-ден кейін (startTransition) ауысады. Бұрынғы чиптер (Жақын / Арзан / Тиімді / Жаңа) параққа көшті. Карточкалар экран жиегінен 8 px (ені 377), арасы 8 (Патша, 2026-11-30).
// Санат басылса — Іздеу сол санатпен ашылады. Пакет жоқ болса сақиналар көрсетілмейді; әзірлеу нұсқасында (Expo Go) — үлгі сақиналар (Патша көруі үшін).
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useScrollToTop } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useLocation } from '@/location/LocationProvider';
import { useCatalogModel } from '@/catalog/api';
import { SORT_LABEL, SortSheet } from '@/catalog/Filters';
import { sortOffers, spacePromos, type OfferVM, type SortKey } from '@/catalog/model';
import { OfferCard } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { Banners, CategoryShelf, PackRings, SectionHead } from '@/home/parts';
import { useT } from '@/i18n';
import { activePacks, usePacks, type Pack } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import { useUnread } from '@/profile/api';
import { BellBadge } from '@/ui/BellBadge';
import { Icon } from '@/ui/Icon';
import { SEARCH_FIELD, SEARCH_TEXT } from '@/ui/SearchField';
import { searchHint } from '@/ui/searchHint';
import { Pressable } from '@/ui/Pressable';
import { ErrorBlock, HomeSkeleton } from '@/ui/States';
import { MapFab } from '@/ui/MapFab';
import { tabBarSpace } from '@/ui/TabBar';
import { Text } from '@/ui/Text';

const PAGE = 10;
/* 3.8 (Expo «The Grand Entrance»): карточкалар тек қосымша ашылғандағы алғашқы көрсетілуде ғана төменнен шығады.
   Бұрын тізімді жоғары-төмен айналдырғанда не сұрыптауды ауыстырғанда әр жолы қайта «билейтін». */
let entranceDone = false;
const BOOT = Date.now(); // үлгі сақиналар мерзімі үшін (рендерде Date.now() шақырылмайды)
const SORTS: SortKey[] = ['near', 'cheap', 'best', 'new'];

export default function Home() {
  const { c, scheme } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { status, requireAuth } = useAuth();
  const { model, isLoading, isError, refetch, isRefetching } = useCatalogModel();
  const packsQ = usePacks();
  const mine = activePacks(packsQ.data);
  const hasPacks = status === 'signedIn' && mine.length > 0;
  const [sheet, setSheet] = useState(false); // сұрыптау парағы
  const [sort, setSort] = useState<SortKey>('near');
  const [, startTransition] = useTransition();
  const { perm, asked } = useLocation();
  // «Жақын»: орналасу әлі сұралмаған болса — алдымен түсіндірме (Figma 21-C)
  const pickSort = (k: SortKey) => { if (k === 'near' && perm !== 'granted' && !asked) router.push('/location'); startTransition(() => { setSort(k); setCount(PAGE); }); };
  const [count, setCount] = useState(PAGE);
  const unread = useUnread();
  // Басты бетке оралғанда (сатып алудан, пакет бетінен) пакеттер жаңарады
  const refetchPacks = packsQ.refetch;
  // Бетке оралғанда — өту анимациясы біткен соң ғана (артқа сырғу кезінде қайта салу кадр тастамасын)
  useFocusEffect(useCallback(() => { if (status !== 'signedIn') return; const id = setTimeout(() => void refetchPacks(), 400); return () => clearTimeout(id); }, [status, refetchPacks]));

  const counts = useMemo(() => {
    const r: Record<Kind, number> = { food: 0, coffee: 0, hair: 0 };
    for (const o of model?.offers ?? []) r[o.kind]++;
    return r;
  }, [model]);
  // 3.17: «Басты» табты қайта басқанда тізім жоғарыға оралады (туған қосымшалардағыдай)
  const listRef = useRef<FlatList<OfferVM>>(null);
  useScrollToTop(listRef);
  useEffect(() => { if (!model) return; const id = setTimeout(() => { entranceDone = true; }, 800); return () => clearTimeout(id); }, [model]);
  const feed = useMemo(() => {
    const list = model ? spacePromos(sortOffers(model.offers, sort)) : [];
    // Демо/сынақ нұсқасы (Патша №14): ленивті жүктеуді тексеру үшін лента ~1000 карточкаға дейін қайталанады. Өнімде — нақты тізім.
    if (!__DEV__ || !list.length) return list;
    return Array.from({ length: Math.ceil(1000 / list.length) }, () => list).flat().slice(0, 1000);
  }, [model, sort]);
  // Әзірлеу нұсқасында пакет жоқ болса — блок көрінуі үшін үлгі сақиналар (өнімде көрсетілмейді)
  const demo: Pack[] = useMemo(() => (__DEV__ && model && !hasPacks ? model.offers.slice(0, 3).map((o, i) => ({
    id: `demo-${i}`, offerSlug: o.slug, unitsTotal: [4, 12, 4][i], unitsLeft: [1, 8, 3][i], pricePaid: o.price,
    validUntil: new Date(BOOT + [3, 21, 24][i] * 86_400_000 - 3_600_000).toISOString(), status: 'active' as const, source: 'demo', createdAt: '',
  })) : []), [model, hasPacks]);
  const nameOf = (slug: string) => model?.offers.find((o) => o.slug === slug)?.name ?? t('Пакет');

  const header = (
    <View style={{ gap: 18, paddingBottom: 18, paddingHorizontal: 8 }}>
      {isLoading && !model ? <HomeSkeleton /> : isError && !model ? <ErrorBlock bg="homeContainer" onRetry={() => void refetch()} /> : (
        <>
          <CategoryShelf counts={counts} onPick={(k) => router.push({ pathname: '/category/[kind]', params: { kind: k } })} />
          {hasPacks ? <PackRings packs={mine} nameOf={nameOf} /> : demo.length ? <PackRings packs={demo} nameOf={nameOf} /> : null}
          <Banners />
          <SectionHead title={t('Ұсыныстар')} filter={{ on: sort !== 'near', onPress: () => setSheet(true), label: tt('Сұрыптау: {0}', [t(SORT_LABEL[sort].sheet)]), testID: 'home-sort' }} />
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.homeBg }}>
      <FlatList
        ref={listRef}
        testID="home"
        data={model ? feed.slice(0, count) : []}
        keyExtractor={__DEV__ ? (o, i) => `${o.slug}-${i}` : (o) => o.slug}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <Animated.View entering={reduce || entranceDone || index >= PAGE ? undefined : FadeInDown.duration(220).delay(Math.min(index, 6) * 30)}>
            {/* Сынақ (Патша, 2026-12-01): әр 3-карточка 1В нұсқасында; D шешімі (Figma 1д): барлық карточка бірыңғай сұр #F4F4F2 */}
            <OfferCard o={item} variant={index % 3 === 0 ? 'large' : 'row'} tone="flat" />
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
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); void packsQ.refetch(); }} tintColor={c.ink3} />}
        contentContainerStyle={{ paddingTop: ins.top + 6 + 48 + 18, /* Figma 1г: өрістен кейін 18 */ paddingHorizontal: 8, paddingBottom: ins.bottom + 110 }}
      />
      {/* «Картада» — таб-бардың үстінде, оң жақта (Навигация 4-раунд: Карта табының орнына) */}
      {model ? <MapFab bottom={tabBarSpace(ins.bottom) + 12} testID="home-map" /> : null}
      <SortSheet open={sheet} onClose={() => setSheet(false)} keys={SORTS} value={sort} hints onApply={(k) => { if (k !== sort) pickSort(k); }} countFor={() => model?.offers.length ?? 0} />
      {/* Іздеу жолағы (Figma 1д · D шешімі): ақ бет фонының үстінде #F4F4F2 іздеу өрісі және #FFFFFF + #ECECEA жиекті қоңырау.
          Тізім астынан өтеді: ақ бет түсі өрістің төменгі шетіне дейін тұтас, сосын 16 нүктеде мөлдірге өшеді. */}
      <LinearGradient pointerEvents="none" colors={[c.homeBg, c.homeBg, `${c.homeBg}00`]} locations={[0, (ins.top + 54) / (ins.top + 70), 1]} style={[s.fade, { height: ins.top + 6 + 48 + 16 }]} />
      <View pointerEvents="box-none" style={[s.fixedTop, { paddingTop: ins.top + 6 }]}>
        <View style={s.top}>
          <Pressable testID="home-search" accessibilityRole="search" accessibilityLabel={t('Іздеу')} onPress={() => router.push('/search')} scaleTo={0.99} style={[s.search, { backgroundColor: c.homeContainer }]}>
            <Icon name="search" size={20} color="ink" />
            {/* B (Патша, 2026-12-11): кеңес сұр (ink2, 5,1:1) — енгізілген сөз деп ойламайды; бір ашылуға бір кеңес, ауыспайды (WCAG 2.2.2) */}
            <Text size={SEARCH_TEXT} color="ink2" numberOfLines={1} style={{ flex: 1 }}>{t(searchHint())}</Text>
          </Pressable>
          <Pressable testID="home-bell" accessibilityLabel={unread ? `${t('Хабарламалар')}: ${unread}` : t('Хабарламалар')} onPress={() => { if (requireAuth('/notifications')) router.push('/notifications'); }} style={[s.bell, { backgroundColor: c.surface, borderColor: c.line, shadowColor: c.shadow, shadowOpacity: scheme === 'dark' ? 0.3 : 0.06 }]}>
            <BellBadge count={unread} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const Sep = () => <View style={{ height: 8 }} />;

const s = StyleSheet.create({
  top: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  fixedTop: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16 },
  fade: { position: 'absolute', top: 0, left: 0, right: 0 },
  // Бірыңғай өріс (48, толық дөңгелек) және қоңырау да 48 — бір қолмен, бас бармақпен қатесіз басылады (Android 48 dp, ≈7,6 мм)
  search: { flex: 1, ...SEARCH_FIELD },
  // Қоңырау: Figma 1д «Батырма» — ақ дөңгелек + #ECECEA 1px жиек, жұмсақ көлеңке; өрістің өзінде көлеңке жоқ
  bell: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', shadowRadius: 7, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
});
