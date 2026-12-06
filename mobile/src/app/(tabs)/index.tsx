// Басты бет (Figma 02 «1 — Басты бет · пакеті бар», жалғыз нұсқа — Патша 2026-11-30: «Қалай жұмыс істейді» және Дүкен беті алынды).
// Тік реті (Figma «Мазмұн», аралық 18): іздеу + 🔔 (50) → 3 санат (125) → пакет сақиналары (62; тек белсенді пакет болса) →
// ауыспалы жарнама (156 + нүктелер) → «Апта ұсынысы» (24) + жарнама орны (238) → «Ұсыныстар» (24) → карточкалар (аралық 12, әр 3-сі үлкен фото).
// Барлық ұсыныстар осы бетте: төмен жылжыған сайын 10-нан қосылады. «Ұсыныстар» астында сұрыптау чиптері (Жақын / Арзан / Тиімді / Жаңа):
// басқанда чип бірден боялады, тізім содан кейін (startTransition) ауысады. Карточкалар экран жиегінен 8 px (ені 377), арасы 8 (Патша, 2026-11-30).
// Санат басылса — Іздеу сол санатпен ашылады. Пакет жоқ болса сақиналар көрсетілмейді; әзірлеу нұсқасында (Expo Go) — үлгі сақиналар (Патша көруі үшін).
import { router, useFocusEffect, useScrollToTop } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useLocation } from '@/location/LocationProvider';
import { useCatalogModel } from '@/catalog/api';
import { ChipRow, FilterChip } from '@/catalog/Filters';
import { sortOffers, spacePromos, type OfferVM, type SortKey } from '@/catalog/model';
import { OfferCard } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { Banners, CategoryMosaic, PackRings, SectionHead } from '@/home/parts';
import { useT } from '@/i18n';
import { activePacks, usePacks, type Pack } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import { useUnread } from '@/profile/api';
import { BellBadge } from '@/ui/BellBadge';
import { Glass, hasLiquidGlass } from '@/ui/Glass';
import { LinearGradient } from 'expo-linear-gradient';
import { Icon } from '@/ui/Icon';
import { RotatingHint } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { ErrorBlock, HomeSkeleton } from '@/ui/States';

const PAGE = 10;
/* 3.8 (Expo «The Grand Entrance»): карточкалар тек қосымша ашылғандағы алғашқы көрсетілуде ғана төменнен шығады.
   Бұрын тізімді жоғары-төмен айналдырғанда не сұрыптауды ауыстырғанда әр жолы қайта «билейтін». */
let entranceDone = false;
const BOOT = Date.now(); // үлгі сақиналар мерзімі үшін (рендерде Date.now() шақырылмайды)
const SORTS: SortKey[] = ['near', 'cheap', 'best', 'new'];
const SORT_CHIP: Record<string, string> = { near: 'Жақын', cheap: 'Арзан', best: 'Тиімді', new: 'Жаңа' };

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
  const [chip, setChip] = useState<SortKey>('near'); // бірден боялады
  const [sort, setSort] = useState<SortKey>('near'); // тізім — кейін
  const [, startTransition] = useTransition();
  const { perm, asked } = useLocation();
  // «Жақын»: орналасу әлі сұралмаған болса — алдымен түсіндірме (Figma 21-C)
  const pickSort = (k: SortKey) => { if (k === 'near' && perm !== 'granted' && !asked) router.push('/location'); setChip(k); startTransition(() => { setSort(k); setCount(PAGE); }); };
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
      {isLoading && !model ? <HomeSkeleton /> : isError && !model ? <ErrorBlock onRetry={() => void refetch()} /> : (
        <>
          <CategoryMosaic counts={counts} onPick={(k) => router.push({ pathname: '/category/[kind]', params: { kind: k } })} />
          {hasPacks ? <PackRings packs={mine} nameOf={nameOf} /> : demo.length ? <PackRings packs={demo} nameOf={nameOf} /> : null}
          <Banners />
          <SectionHead title={t('Ұсыныстар')} />
          <ChipRow label={t('Сұрыптау')}>
            {SORTS.map((k) => <FilterChip key={k} testID={`home-sort-${k}`} label={t(SORT_CHIP[k])} on={chip === k} onPress={() => pickSort(k)} />)}
          </ChipRow>
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        ref={listRef}
        testID="home"
        data={model ? feed.slice(0, count) : []}
        keyExtractor={__DEV__ ? (o, i) => `${o.slug}-${i}` : (o) => o.slug}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <Animated.View entering={reduce || entranceDone || index >= PAGE ? undefined : FadeInDown.duration(220).delay(Math.min(index, 6) * 30)}>
            {/* Сынақ (Патша, 2026-12-01): әр 3-карточка 1В нұсқасында — салыстыру үшін */}
            <OfferCard o={item} variant={index % 3 === 0 ? 'large' : 'row'} />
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
        contentContainerStyle={{ paddingTop: ins.top + 6 + 44 + 18, paddingHorizontal: 8, paddingBottom: ins.bottom + 110 }}
      />
      {/* Іздеу жолағының астындағы баяу өшетін фон (ұсыныс №1): баннер мәтіні шыны артынан шатастырмасын */}
      <LinearGradient pointerEvents="none" colors={[c.bg, c.bg, `${c.bg}00`]} locations={[0, 0.72, 1]} style={[s.fade, { height: ins.top + 6 + 44 + 22 }]} />
      {/* Іздеу жолағы мен қоңырау — тұрақты, шыны (таб-бардағыдай): тізім астынан өтеді (Патша, 2026-12-01) */}
      <View pointerEvents="box-none" style={[s.fixedTop, { paddingTop: ins.top + 6 }]}>
        <View style={s.top}>
          <Glass radius={26} interactive style={[s.search, { borderColor: hasLiquidGlass ? 'transparent' : c.line }]}>
            <Pressable testID="home-search" accessibilityRole="search" accessibilityLabel={t('Іздеу')} onPress={() => router.push('/search')} scaleTo={0.99} style={s.searchIn}>
              <View style={{ opacity: 0.5 }}><Icon name="search" size={20} /></View>
              {/* 35-құжат 2.12: кеңес 2,8 с сайын жұмсақ ауысады (төменнен шығады) — не іздеуге болатынын көрсетеді */}
              <RotatingHint items={[t('Донер, кофе, шаштараз…'), t('Тауық донері, лаваш…'), t('Американо, латте…'), t('Шаштараз, барбершоп…')]} />
            </Pressable>
          </Glass>
          <Glass radius={22} interactive style={[s.bell, { borderColor: hasLiquidGlass ? 'transparent' : c.line }]}>
            <Pressable testID="home-bell" accessibilityLabel={unread ? `${t('Хабарламалар')}: ${unread}` : t('Хабарламалар')} onPress={() => { if (requireAuth('/notifications')) router.push('/notifications'); }} style={s.bellIn}>
              <BellBadge count={unread} />
            </Pressable>
          </Glass>
        </View>
      </View>
    </View>
  );
}

const Sep = () => <View style={{ height: 8 }} />;

const s = StyleSheet.create({
  top: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  fade: { position: 'absolute', top: 0, left: 0, right: 0 },
  fixedTop: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16 },
  search: { flex: 1, height: 44, borderWidth: StyleSheet.hairlineWidth },
  searchIn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  bell: { width: 44, height: 44, borderWidth: StyleSheet.hairlineWidth },
  bellIn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
