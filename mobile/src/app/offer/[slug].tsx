// Ұсыныс беті (Figma 04 «Ұсыныс беті · толық скролл», «пакеті бар», «8 дана таңдалды», «Галерея · толық экран», күйлер).
// Тік реті: галерея 400 (нүктелер) + артқа / бөлісу → басты карточка (атауы 30, −%, ♥; өнім; баға 28 + ескі; мерзімі; көлем таңдау;
// «Қалды» және «Бөліп төлеу») немесе «Пакетіңіз белсенді» → пікірлер → «Сипаттама» → мекеме блогы (Бағыт / Байланыс) → «Қалай қолданамын?» →
// «Пакет шарттары» → «Medeo кепілдігі» → «Осы мекемеден тағы» → «Ұқсас ұсыныстар». Төменде тұрақты: «Сыйлау» + «Төлеу · X ₸»
// (пакеті бар: «Тағы алу» + «Қолдану · QR»). Айлық лимит бітсе / аяқталса — «Ашылғанда хабарлау».
// Көлем ауысқанда баға, ескі баға, жеңілдік, бөліп төлеу сомасы және «Төлеу» бірге өзгереді.
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, Modal, Platform, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, API_BASE } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useCatalogModel, useCatalog } from '@/catalog/api';
import { useFavorites, useToggleFavorite } from '@/catalog/favorites';
import { closedText, discountOf, fmtKm, isOpen, productLine, unitWord } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import type { Seg } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { openLegal } from '@/lib/links';
import { track } from '@/lib/track';
import { GlassButton } from '@/ui/Glass';
import { HeartPop } from '@/ui/HeartPop';
import { FlowMoney } from '@/ui/FlowMoney';
import { goBack } from '@/lib/nav';
import { About, ActivePack, Block, GuaranteeRow, HowTo, MiniRow, Terms } from '@/offer/parts';
import { activePacks, daysLeft, usePacks } from '@/packs/api';
import { demoReviews, ReviewsBlock, type ReviewsData } from '@/offer/Reviews';
import { choiceItems } from '@/packs/Choice';
import { BuySheet } from '@/purchase/BuySheet';
import { sizesOf } from '@/offer/sizes';
import { useUse } from '@/packs/UseSheet';
import { usePackVM } from '@/packs/view';
import { useNow } from '@/packs/time';
import { setWait, useWaits } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Skeleton, useToast } from '@/ui/Feedback';
import { BAR, HeroOverlay, ParallaxBar, ParallaxContent, useParallax } from '@/ui/Parallax';
import { HeroFly } from '@/ui/HeroFly';
import { Icon } from '@/ui/Icon';
import { VerifiedBadge, isVerified } from '@/ui/Verified';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Shine } from '@/ui/Shine';
import { Strike } from '@/ui/Strike';
import { Text, TextScale } from '@/ui/Text';
import { sc, usePageScale, useScaled } from '@/ui/scale';

// Галерея биіктігі (Патша, 2026-12-04): бірінші экранда басты карточка (баға, көлемдер, «Қалды», бөліп төлеу) ТОЛЫҚ көрінеді,
// астындағы пікірлер көрінбейді — биіктік = экран − төменгі батырмалар − басты карточка (өлшенеді). Шектері 240…560.
const HERO_MIN = 240, HERO_MAX = 560;
// Көлем, бөліп төлеу, айлық шек (Патша, 2026-12-04: «нақты деректерге сүйенудің қажеті жоқ, жасанды түрде көрсете бер»):
// серверде жоқ болса — үлгі мәндер көрсетіледі (sizesOf(raw, true) / DEMO_INST / demoLimit). Үлгі көлеммен төлеу сұралмайды — ескерту шығады.
const DEMO_INST = [3, 6];
const demoLimit = (slug: string) => { const n = [...slug].reduce((a, ch) => a + ch.charCodeAt(0), 0); return { monthly: 100, left: 18 + (n % 60) }; };

export default function OfferScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  useEffect(() => { if (slug) track('view', slug); }, [slug]);
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const { width, height: winH } = useWindowDimensions();
  // Масштаб (Патша 2026-12-11): Figma 393 ені → телефон ені; 360-та бәрі × 0,916 (карточкалардағыдай)
  const k = usePageScale();
  const S = useScaled(s);
  const toast = useToast();
  const { requireAuth } = useAuth();
  const cat = useCatalog();
  const { model } = useCatalogModel();
  const raw = cat.data?.offers.find((o) => o.slug === slug);
  const venue = cat.data?.venues.find((v) => v.slug === raw?.venueSlug);
  const vm = model?.offers.find((o) => o.slug === slug);
  const vvm = model?.venues.find((v) => v.slug === raw?.venueSlug);
  const packs = usePacks();
  const mine = activePacks(packs.data).find((p) => p.offerSlug === slug);
  const mineVm = usePackVM(mine);
  const { start, sheet: useSheet } = useUse();
  const favs = useFavorites();
  const toggleFav = useToggleFavorite();
  const reviews = useQuery({ queryKey: ['reviews', slug], queryFn: () => api.get<ReviewsData>(`/v1/catalog/reviews?offer=${encodeURIComponent(slug)}`, { auth: false }), enabled: Boolean(slug), staleTime: 60_000 });

  const sizes = useMemo(() => sizesOf(raw, true), [raw]);
  const barH = sc(48 + 12 + 22, k) + Math.max(ins.bottom, 12);
  const [hero, setHero] = useState(() => Math.min(HERO_MAX, Math.max(HERO_MIN, winH - barH - 330 * k)));
  const heroV = useSharedValue(hero);
  useEffect(() => { heroV.set(hero); }, [hero, heroV]);
  const onMain = (h: number) => { const v = Math.round(Math.min(HERO_MAX, Math.max(HERO_MIN, winH - barH - h))); if (Math.abs(v - hero) > 2) setHero(v); };
  const [sel, setSel] = useState(0);
  const galleryX = useSharedValue(0);
  const onGallery = useAnimatedScrollHandler((e) => { galleryX.set(e.contentOffset.x); });
  // Параллакс тақырып (ui/Parallax): созылу (Android-та да), баяу кету + қараңғылау, тақырып жолаққа кіргенде әйнек жолақ
  const px = useParallax(heroV);
  const barFrom = useDerivedValue(() => heroV.get() + 16 * k - ins.top - BAR);
  const [gallery, setGallery] = useState<number | null>(null);
  const [contact, setContact] = useState(false);
  const [buy, setBuy] = useState(false);
  const waitsQ = useWaits();
  const [waitSet, setWaiting] = useState<boolean | null>(null);
  const waiting = waitSet ?? Boolean(waitsQ.data?.includes(slug));
  // Жылдам ашылу (Патша видеосы, 2026-11-30: басқаннан ~2 с кейін ауысатын): алдымен тек көрінетін бөлік (галерея + басты карточка) салынады,
  // төмендегі блоктар (мекеме, пікірлер, шарттар, ұқсастар) — өту анимациясы біткен соң. Анимация оқиғасы келмесе — 350 мс кейін.
  const now = useNow();
  const nav = useNavigation();
  const [rest, setRest] = useState(false);
  const [moreOpen, setMore] = useState(false); // «Тағы алу» → өзіме не сыйлау (Патша, 2026-12-04)
  useEffect(() => {
    const show = () => setRest(true);
    const off = nav.addListener('transitionEnd' as never, show);
    const tm = setTimeout(show, 160); // өту 140 мс (fade) — оқиға келмесе де сол сәтте
    return () => { off(); clearTimeout(tm); };
  }, [nav]);

  if (!raw || !vm) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }} testID="offer-loading">
        {/* Қаңқа нақты беттің пішінімен (Reacticx Shimmer сабағы): сурет · атау · өнім · баға · мерзім · 3 көлем · «Қалды» + «Бөліп төлеу» —
            дерек келгенде бет секірмей, орнында толады */}
        <Skeleton height={hero} radius={0} />
        <View style={[S.main, { backgroundColor: c.surface, gap: 0 }]}>
          <Skeleton height={26} width="58%" radius={8} />
          <Skeleton height={16} width="34%" radius={6} style={{ marginTop: 8 }} />
          <Skeleton height={30} width="46%" radius={8} style={{ marginTop: 14 }} />
          <Skeleton height={14} width="22%" radius={6} style={{ marginTop: 8 }} />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>{[0, 1, 2].map((k) => <View key={k} style={{ flex: 1 }}><Skeleton height={60} radius={14} /></View>)}</View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>{[0, 1].map((k) => <View key={k} style={{ flex: 1 }}><Skeleton height={72} radius={14} /></View>)}</View>
        </View>
        <View style={{ padding: 16, gap: 10 }}><Skeleton height={88} radius={16} /></View>
        {cat.isError ? <Text size={15} color="ink2" align="center">{t('Байланыс жоқ')}</Text> : null}
        <TopButtons onShare={undefined} top={ins.top} />
      </View>
    );
  }

  const size = sizes[Math.min(sel, sizes.length - 1)];
  const m = / · (\d+) (\S+)$/.exec(raw.title);
  const qtyWord = m ? m[2] : raw.unitName; // «дана»
  const ended = raw.status === 'ended';
  const limit = raw.limit?.monthly != null ? raw.limit : ended ? null : demoLimit(raw.slug);
  const realInst = raw.rules?.installment?.length ? raw.rules.installment : null;
  const instList = realInst ?? DEMO_INST;
  const soldOut = !ended && limit?.monthly != null && (limit.left ?? 0) <= 0;
  const inst = instList ? Math.max(...instList) : null;
  // «Қалды» түсі қалған үлеске қарай (Патша, 2026-11-30): көп (> 50%) — жасыл, орташа (20–50%) — сары (бөліп төлеудегідей), аз — қызғылт сары
  const leftShare = limit?.monthly ? (limit.left ?? 0) / limit.monthly : 0;
  const leftTone = leftShare > 0.5 ? { bg: 'greenSoft' as const, ink: c.greenInk } : leftShare > 0.2 ? { bg: 'yellowSoft' as const, ink: c.yellowInk } : { bg: 'orangeSoft' as const, ink: '#D9480F' };
  const photos = raw.photos?.length ? raw.photos : [];
  const d = raw.details ?? {};
  const about = (lang === 'ru' && d.aboutRu && (typeof d.aboutRu !== 'string' || d.aboutRu.trim()) ? d.aboutRu : d.about) ?? null;
  const branch = vvm?.branch ?? venue?.branches[0] ?? null;
  const open = branch ? isOpen(branch.hours) : null;
  const venueMeta = [open == null ? null : open ? t('Ашық') : (closedText(branch!.hours, lang) ?? t('Жабық')), vvm?.km != null ? fmtKm(vvm.km) : null, venue && venue.branches.length > 1 ? tt('{0} филиал', [venue.branches.length]) : null].filter(Boolean).join(' · ');
  const rows: [string, string][] = [
    [t('Бірлік'), tt('{0} {1}, әрқайсысы бөлек', [size.units, unitWord(raw.unitName, size.units, lang)])],
    ...(d.portion ? [[raw.kind === 'hair' ? t('Ұзақтығы') : t('Порция'), `${d.portion.value} ${d.portion.unit === 'g' ? t('г') : d.portion.unit === 'ml' ? t('мл') : d.portion.unit === 'min' ? t('мин') : d.portion.unit}${raw.kind === 'hair' ? '' : tt(', бір {0}', [unitWord(raw.unitName, 1, lang)])}`] as [string, string]] : []),
    ...(d.duration ? [[t('Ұзақтығы'), d.duration] as [string, string]] : []),
    ...(d.service ? [[t('Қызмет'), d.service] as [string, string]] : d.take ? [[t('Алу'), d.take] as [string, string]] : []),
    ...(d.choices ?? []).map((ch) => [lang === 'ru' && ch.titleRu ? ch.titleRu : ch.title, `${choiceItems(ch, lang)}\n${t('Тапсырыс бергенде таңдайсыз')}`] as [string, string]),
    [t('Қолдану'), raw.rules?.planOnly ? t('Тек алдын ала жоспар бойынша: әр келуге күн мен уақыт таңдайсыз') : d.use || t('Кассада QR сканерлеп')],
    ...(inst ? [[t('Бөліп төлеу'), tt('{0} айға, бірінші жарнасыз және үстемесіз', [instList!.join(', ')])] as [string, string]] : []),
  ];
  const comp = (lang === 'ru' ? d.compositionRu || d.composition : d.composition) ?? null;
  const includes: Seg[] = comp ? [comp] : d.includes ?? [];
  const more = (model?.offers ?? []).filter((o) => o.venueSlug === raw.venueSlug && o.slug !== slug);
  const similar = (model?.offers ?? []).filter((o) => o.kind === raw.kind && o.venueSlug !== raw.venueSlug).slice(0, 6);
  const fav = favs.has(slug);
  const shareIt = () => { void Share.share({ message: `${vm.name} — ${vm.venueName}, ${money(size.price)}\n${API_BASE}/o/${slug}` }).catch(() => undefined); };
  const directions = () => {
    if (!branch?.lat || !branch.lng) return;
    const ll = `${branch.lat},${branch.lng}`;
    const url = Platform.OS === 'ios' ? `maps://?daddr=${ll}` : Platform.OS === 'android' ? `geo:0,0?q=${ll}(${encodeURIComponent(vm.venueName)})` : `https://www.google.com/maps/dir/?api=1&destination=${ll}`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${ll}`));
  };
  const onWait = async () => {
    if (!requireAuth()) return;
    try { await setWait(slug, !waiting); setWaiting(!waiting); void waitsQ.refetch(); toast(!waiting ? t('Ашылғанда хабарлаймыз') : t('Хабарлама өшірілді')); } catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); }
  };
  const onBuy = () => {
    if (size.demo) { toast(tt('Бұл көлем әзірге үлгі ретінде көрсетілген. {0} {1} көлемін таңдаңыз', [raw.units, qtyWord]), 'error'); return; }
    if (requireAuth()) setBuy(true);
  };
  const onGift = () => { if (requireAuth()) router.push({ pathname: '/gift', params: { slug, units: String(size.units) } }); };
  // «Тағы алу» таңдауы: парақ жабылып болған соң келесі бетті ашамыз (екі парақ қатар тұрмасын)
  const pickMore = (go: () => void) => { setMore(false); setTimeout(go, 260); };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} testID="offer">
      {/* 35-құжат 3.9: карточкадан басылса — фото сол орнынан осы беттің жоғарғы суретіне «ұшады» */}
      {photos.length ? <HeroFly slug={slug} width={width} height={hero} /> : null}
      <TextScale.Provider value={k}>
      <Animated.ScrollView onScroll={px.onScroll} {...px.touch} scrollEventThrottle={16} overScrollMode="never" contentContainerStyle={{ paddingBottom: sc(102 + 30, k) + ins.bottom }} showsVerticalScrollIndicator={false}>
        <ParallaxContent style={px.contentStyle}>
        {/* Галерея: 400 биік, сырғытылады; нүктелер — қара капсула. Параллакс (анимация №3): жоғары айналдырғанда фото баяу (0,45×) жылжиды,
            iOS-та төмен тартқанда фото созылып үлкейеді. */}
        <Animated.View style={[{ height: hero, backgroundColor: c[photoBg[raw.kind]] }, px.heroStyle]}>
          {photos.length ? (
            <Animated.FlatList data={photos} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(u, i) => u + i} initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3}
              onScroll={onGallery} scrollEventThrottle={16}
              renderItem={({ item, index }) => (
                <Pressable accessibilityLabel={tt('Фото {0} / {1}', [index + 1, photos.length])} feedback="none" scaleTo={1} onPress={() => setGallery(index)}>
                  <ParallaxPhoto uri={item} index={index} x={galleryX} width={width} height={hero} />
                </Pressable>
              )} />
          ) : null}
          <HeroOverlay top={ins.top} shadeStyle={px.shadeStyle} />
          {photos.length > 1 ? (
            <View style={S.dots} pointerEvents="none">
              {/* Нүктелер саусақпен бірге сырғиды (Патша, 2026-12-01: «анимациясыз ауысып жатыр») */}
              {photos.map((_, i) => <Dot key={i} i={i} x={galleryX} width={width} k={k} />)}
            </View>
          ) : null}
        </Animated.View>

        {/* Басты карточка: ақ, төменгі бұрыштары 20 */}
        <View style={[S.main, { backgroundColor: c.surface }]} onLayout={(e) => onMain(e.nativeEvent.layout.height)}>
          <View style={S.titleRow}>
            <Text size={22} weight="bold" lineHeight={28} style={{ flexShrink: 1, opacity: ended ? 0.5 : 1 }} accessibilityRole="header">{vm.name}</Text>
            <View style={{ flex: 1 }} />
            {/* ♥ қайта атаудың оң жағында (Патша, 2026-12-04: «бұрынғы орнына»); жоғарғы капсулада тек «бөлісу» */}
            <Pressable testID="offer-fav" accessibilityLabel={fav ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')} accessibilityState={{ selected: fav }}
              onPress={() => toggleFav(slug, !fav)} style={S.round44}>
              <HeartPop on={fav} size={sc(28, k)} />
            </Pressable>
          </View>
          <Text size={15} color="ink2" lineHeight={20} style={{ marginTop: sc(2, k) }}>{productLine({ title: raw.title.replace(/ · \d+ \S+$/, ''), titleRu: raw.titleRu?.replace(/ · \d+ \S+$/, '') ?? null }, lang).split(' · ')[0]}</Text>
          {mine ? (
            <View style={{ marginTop: sc(14, k) }}>
              <ActivePack left={mine.unitsLeft} total={mine.unitsTotal} meta={tt('{0}-тен {1} {2} қалды · мерзімі {3} күн', [mine.unitsTotal, mine.unitsLeft, unitWord(raw.unitName, mine.unitsLeft, lang), daysLeft(mine.validUntil)])} />
            </View>
          ) : (
            <>
              <View style={[S.priceRow, { marginTop: sc(12, k), opacity: ended || soldOut ? 0.45 : 1 }]}>
                {/* Тек негізгі баға санағыштай айналады (Патша, 2026-12-02); орны ең ұзын бағаға сақталады — ескі баға жылжымайды */}
                <FlowMoney testID="offer-price" value={size.price} values={sizes.map((x) => x.price)} textStyle={{ fontFamily: fonts.bold, fontSize: sc(26, k), lineHeight: sc(32, k), color: c.ink }} />
                {size.old > size.price ? <View style={{ paddingBottom: sc(3, k) }}><Strike size={15} testID="offer-old">{money(size.old)}</Strike></View> : null}
              </View>
              <View style={S.validRow}>
                <Icon name="clock" size={sc(16, k)} color="ink2" />
                <Text size={13} color="ink2">{ended ? t('Ұсыныс аяқталды') : tt('{0} күн', [raw.validDays])}</Text>
              </View>
              {sizes.length > 1 ? (
                <View style={[S.sizes, { opacity: ended || soldOut ? 0.45 : 1 }]} accessibilityRole="radiogroup">
                  {sizes.map((x, i) => {
                    const on = i === sel;
                    const dd = discountOf(x.price, x.old);
                    return (
                      <Pressable key={x.units} testID={`size-${x.units}`} accessibilityRole="radio" accessibilityState={{ checked: on }} disabled={ended || soldOut} scaleTo={0.97}
                        onPress={() => setSel(i)} style={[S.size, on ? { backgroundColor: c.ink, borderColor: c.ink } : { backgroundColor: c.fillWeak, borderColor: c.line }]}>
                        {/* Жеңілдік белгісі ұяшықтың үстіңгі жиегінде — жартысы сыртта (Патша, 2026-11-30); «Ұсынамыз» жоқ */}
                        {dd > 0 ? <View style={[S.sizeDisc, { backgroundColor: c.greenSoft }]}><Text size={12} weight="bold" maxFontSizeMultiplier={1.1} style={{ color: c.greenInk }}>{`−${dd}%`}</Text></View> : null}
                        <Text size={18} weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1} style={{ color: on ? c.bg : c.ink }}>{x.units}<Text size={14} weight="semibold" style={{ color: on ? c.bg : c.ink }}>{` ${qtyWord}`}</Text></Text>
                        <Text size={13} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1} style={{ color: on ? c.bg : c.ink3 }}>{`${money(Math.round(x.price / x.units))} / ${qtyWord}`}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              {limit?.monthly != null || inst ? (
                <View style={S.infoRow}>
                  {limit?.monthly != null ? (
                    <View style={[S.info, { backgroundColor: c[leftTone.bg] }]} testID="offer-left">
                      <Text size={15} weight="medium">{soldOut ? t('Осы айға таусылды') : t('Қалды')}</Text>
                      <Text size={20} weight="bold" style={{ color: leftTone.ink }}>{tt('{0} пакет', [limit.left ?? 0])}<Text size={14} weight="medium" style={{ color: leftTone.ink }}>{` / ${limit.monthly}`}</Text></Text>
                    </View>
                  ) : null}
                  {inst && !ended ? (
                    <Pressable testID="offer-installment" onPress={onBuy} scaleTo={0.98} style={[S.info, S.instBox, { backgroundColor: c.yellowSoft }]}>
                      <View style={{ flex: 1, gap: sc(6, k) }}>
                        <Text size={15} weight="medium">{t('Бөліп төлеу')}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(4, k) }}>
                          <View style={[S.instChip, { backgroundColor: c.yellow }]}><Text size={17} weight="bold" style={{ color: '#121211' }}>{money(Math.round(size.price / inst))}</Text></View>
                          <Text size={15} color="ink2">{`× ${inst}`}</Text>
                        </View>
                      </View>
                      <Icon name="chev" size={sc(20, k)} color="chev" />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </>
          )}
        </View>

        {rest ? <View style={S.blocks}>
          {/* Пікірлер — бас блоктың астында бірден (Патша, 2026-12-03); нақтысы жоқ болса — әзірлеуде үлгі пікірлер, суреттері — ұсыныстың өз фотолары */}
          <ReviewsBlock data={reviews.data && reviews.data.count > 0 ? reviews.data : __DEV__ && reviews.data ? demoReviews(now) : reviews.data} photos={photos} now={now}
            rateFrom={(packs.data ?? []).find((p) => p.offerSlug === slug && p.usedAt && p.rated == null)?.id ?? null} />

          {/* Сипаттама — пікірлерден кейін, сосын мекеме блогы (Патша, 2026-12-03: пакет атауының астында — пікірлер) */}
          {about && (typeof about !== 'string' || about.trim()) ? <Block title={t('Сипаттама')}><About about={about} /></Block> : null}

          {/* Мекеме блогы */}
          <View style={[S.venue, { backgroundColor: c.surface }]} testID="offer-venue">
            <Pressable accessibilityLabel={vm.venueName} scaleTo={0.99} onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: raw.venueSlug } })} style={S.venueRow}>
              <View style={[S.logo, { backgroundColor: c.orangeSoft }]}>
                {venue?.logoUrl ? <Image source={{ uri: venue.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text size={17} weight="bold" color="orange">{vm.venueName.charAt(0)}</Text>}
              </View>
              <View style={{ flex: 1, gap: sc(2, k) }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(5, k) }}>
                  <Text size={15} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{vm.venueName}</Text>
                  {isVerified(venue?.rating) ? <VerifiedBadge size={sc(16, k)} testID="offer-verified" /> : null}
                </View>
                {venueMeta ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(6, k) }}>
                    {open != null ? <View style={{ width: sc(7, k), height: sc(7, k), borderRadius: 4, backgroundColor: open ? c.green : c.red }} /> : null}
                    <Text size={13} color="ink2" numberOfLines={1}>{venueMeta}</Text>
                  </View>
                ) : null}
              </View>
              <Icon name="chev" size={sc(20, k)} color="chev" />
            </Pressable>
            <View style={S.actions}>
              <Pressable testID="offer-directions" onPress={directions} disabled={!branch?.lat} style={[S.act, { backgroundColor: c.fill }]}><Text size={14} weight="semibold">{t('Бағыт')}</Text></Pressable>
              <Pressable testID="offer-contact" onPress={() => setContact(true)} style={[S.act, { backgroundColor: c.fill }]}><Text size={14} weight="semibold">{t('Байланыс')}</Text></Pressable>
            </View>
          </View>

          <Block title={t('Қалай қолданамын?')}><HowTo /></Block>
          <Block title={t('Пакет шарттары')} testID="offer-terms"><Terms includes={includes} rows={rows} /></Block>
          <Block title={t('Medeo кепілдігі')}>
            <View style={{ gap: 14 }}>
              <GuaranteeRow icon="coins" title={t('Ақшаңыз күймейді')} text={t('Қолданылмаған бірлік бонус болып қайтады — осы мекемеде, 3 ай')} onPress={() => openLegal(lang, 'refund')} />
              <GuaranteeRow icon="check" title={t('Ақшаны қайтару')} text={t('14 күн ішінде не мекеме кінәлі болса')} onPress={() => openLegal(lang, 'refund')} />
            </View>
          </Block>
          <MiniRow title={t('Осы мекемеден тағы')} list={more} subOf={(o) => o.product} />
          <MiniRow title={t('Ұқсас ұсыныстар')} list={similar} subOf={(o) => [o.venueName, o.km != null ? fmtKm(o.km) : null].filter(Boolean).join(' · ')} />
        </View> : <View style={{ height: 600 }} />}
        </ParallaxContent>
      </Animated.ScrollView>
      </TextScale.Provider>

      <ParallaxBar y={px.y} from={barFrom} top={ins.top} title={vm.name} extra={money(size.price)} onBack={goBack} idPrefix="offer"
        action={{ icon: 'share', label: t('Бөлісу'), onPress: shareIt, testID: 'offer-share' }} />

      {/* Төменгі тұрақты батырмалар: ақ, үстіңгі бұрыштары 20, көлеңке жоғары */}
      <TextScale.Provider value={k}>
      <View style={[S.bottom, { backgroundColor: c.surface, paddingBottom: Math.max(ins.bottom, 12) + sc(22, k) }]}>
        {mine ? (
          <>
            <Pressable testID="offer-buy-more" onPress={() => setMore(true)} style={[S.btnSide, { backgroundColor: c.fill }]}><Text size={16} weight="semibold">{t('Тағы алу')}</Text></Pressable>
            <Pressable testID="offer-use" onPress={() => { if (mineVm) start(mineVm); }} style={[S.btnMain, { backgroundColor: c.greenInk }]}><Text size={17} weight="semibold" style={{ color: '#FFFFFF' }}>{t('Қолдану · QR')}</Text></Pressable>
          </>
        ) : ended || soldOut ? (
          <Pressable testID="offer-wait" onPress={onWait} style={[S.btnMain, { backgroundColor: c.ink }]}>
            <Text size={17} weight="semibold" style={{ color: c.bg }}>{waiting ? t('Хабарлама қосулы') : t('Ашылғанда хабарлау')}</Text>
          </Pressable>
        ) : (
          <>
            <PayBar payText={tt('Төлеу · {0}', [money(size.price)])} payMax={tt('Төлеу · {0}', [money(Math.max(...sizes.map((x) => x.price)))])} giftText={t('Сыйлау')} onBuy={onBuy}
              onGift={onGift} />
          </>
        )}
      </View>
      </TextScale.Provider>

      {/* Парақтар мен галерея — өту біткен соң ғана орнатылады (бірінші суретті жеңілдету) */}
      {rest ? <>
      {/* Толық экран галерея: «1 / 4», жабу, төменде кіші қаралар */}
      <Modal visible={gallery !== null} animationType="fade" onRequestClose={() => setGallery(null)} statusBarTranslucent>
        <Gallery photos={photos} start={gallery ?? 0} onClose={() => setGallery(null)} />
      </Modal>

      <Sheet open={contact} onClose={() => setContact(false)}>
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <Text size={22} weight="bold" accessibilityRole="header">{t('Байланыс')}</Text>
          {(venue?.branches ?? []).filter((b) => b.phone).map((b) => (
            <Pressable key={b.id} onPress={() => void Linking.openURL(`tel:${b.phone}`)} style={[s.contactRow, { backgroundColor: c.surface }]}>
              <View style={{ flex: 1 }}><Text size={16} weight="semibold">{b.phone}</Text><Text size={13} color="ink2">{b.address}</Text></View>
              <Icon name="chev" size={20} color="chev" />
            </Pressable>
          ))}
          {!(venue?.branches ?? []).some((b) => b.phone) ? <Text size={15} color="ink2">{t('Мекеме телефонын әлі қоспаған. Мекенжай:')} {branch?.address ?? ''}</Text> : null}
        </View>
      </Sheet>

      <Sheet open={moreOpen} onClose={() => setMore(false)}>
        <View style={{ gap: 10 }} testID="offer-more-menu">
          <Text size={20} weight="bold" style={{ marginBottom: 4 }}>{t('Тағы алу')}</Text>
          <MoreRow icon="bag" title={t('Өзіме алу')} sub={t('Пакет Пакеттерімге қосылады')} onPress={() => pickMore(onBuy)} testID="offer-more-self" />
          <MoreRow icon="gift" title={t('Сыйлау')} sub={t('Сілтемені досыңызға жібересіз')} onPress={() => pickMore(onGift)} testID="offer-more-gift" />
        </View>
      </Sheet>
      <BuySheet open={buy} onClose={() => setBuy(false)} offer={{ slug, name: vm.name, venueName: vm.venueName, kind: raw.kind, photo: vm.photo, validDays: raw.validDays, qtyWord, installment: realInst }} size={size} />
      </> : null}
      {useSheet}
    </View>
  );
}

// Жабысқақ жіңішке тақта (ұсыныс №7): фото өткен соң атау мен баға жоғарыда тұрады — клиент не алып жатқанын ұмытпайды
function TopButtons({ onShare, top }: { onShare?: () => void; top: number }) {
  const { t } = useT();
  return (
    <View style={[s.top, { top: top + 4 }]} pointerEvents="box-none">
      <GlassButton icon="back" label={t('Артқа')} onPress={goBack} testID="offer-back" />
      {onShare ? <GlassButton icon="share" label={t('Бөлісу')} onPress={onShare} testID="offer-share" /> : null}
    </View>
  );
}

function Gallery({ photos, start, onClose }: { photos: string[]; start: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const { t } = useT();
  const [i, setI] = useState(start);
  const list = useRef<FlatList<string>>(null);
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} testID="gallery">
      <FlatList ref={list} data={photos} horizontal pagingEnabled initialScrollIndex={start} getItemLayout={(_, k) => ({ length: width, offset: width * k, index: k })}
        showsHorizontalScrollIndicator={false} keyExtractor={(u, k) => u + k}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => <Image source={{ uri: item }} style={{ width, height }} contentFit="contain" />} />
      <View style={[g.head, { top: ins.top + 8 }]}>
        <Text size={15} weight="semibold" style={{ color: '#FFFFFF' }}>{`${i + 1} / ${photos.length}`}</Text>
        <Pressable testID="gallery-close" accessibilityLabel={t('Жабу')} onPress={onClose} style={g.close}><Icon name="x" size={22} color="onAccent" /></Pressable>
      </View>
      <View style={[g.thumbs, { bottom: ins.bottom + 16 }]}>
        {photos.map((u, k) => (
          <Pressable key={u + k} accessibilityLabel={`${k + 1}`} onPress={() => { list.current?.scrollToIndex({ index: k, animated: true }); setI(k); }} style={[g.thumb, k === i ? { borderColor: '#FFFFFF' } : null]}>
            <Image source={{ uri: u }} style={StyleSheet.absoluteFill} contentFit="cover" />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function MoreRow({ icon, title, sub, onPress, testID }: { icon: 'bag' | 'gift'; title: string; sub: string; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={[s.moreRow, { backgroundColor: c.fill }]}>
      <Icon name={icon} size={22} color={icon === 'gift' ? 'orange' : 'ink'} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={17} weight="semibold">{title}</Text>
        <Text size={13} color="ink2">{sub}</Text>
      </View>
      <Icon name="chev" size={18} color="chev" />
    </Pressable>
  );
}

/** Төлеу + Сыйлау (Патша, 2026-12-01): «Төлеу · сома» жазуы сыймаса, «Сыйлау» батырмасы анимациямен тек белгішеге (48) кішірейіп,
 *  төлеу батырмасы созылады. Сома — қарапайым мәтін (2026-12-02: анимация алынды, батырманың кез келген жерін басқанда жұмыс істейді);
 *  сыйғызу есебі — ең үлкен сомамен (көлем ауысқанда батырма секірмесін). */
function PayBar({ payText, payMax, giftText, onBuy, onGift }: { payText: string; payMax: string; giftText: string; onBuy: () => void; onGift: () => void }) {
  const { c, scheme } = useTheme();
  const { width } = useWindowDimensions();
  const k = usePageScale();
  const S = useScaled(s);
  const [payW, setPayW] = useState(0);
  const [giftW, setGiftW] = useState(0);
  const full = giftW + sc(40 + 28, k); // мәтін + шегіністер (20 × 2) + белгіше мен аралық
  const compact = payW > 0 && giftW > 0 && payW + sc(48, k) > width - sc(32 + 10, k) - full;
  const gw = useSharedValue(0);
  useEffect(() => { if (giftW > 0) gw.set(withTiming(compact ? sc(48, k) : full, { duration: 240 })); }, [compact, full, giftW, gw, k]);
  const giftStyle = useAnimatedStyle(() => (gw.get() > 0 ? { width: gw.get() } : {}));
  const labelStyle = useAnimatedStyle(() => ({ opacity: gw.get() > 0 ? Math.max(0, Math.min(1, (gw.get() - 70 * k) / Math.max(1, full - 70 * k))) : 1 }));
  return (
    <>
      <View style={S.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text size={17} weight="semibold" onLayout={(e) => setPayW(e.nativeEvent.layout.width)}>{payMax}</Text>
        <Text size={16} weight="semibold" onLayout={(e) => setGiftW(e.nativeEvent.layout.width)}>{giftText}</Text>
      </View>
      <Animated.View style={[{ overflow: 'hidden', borderRadius: 12 }, giftStyle]}>
        <Pressable testID="offer-gift" accessibilityLabel={giftText} onPress={onGift} style={[S.btnSide, { backgroundColor: c.fill, paddingHorizontal: 0 }]}>
          <Icon name="gift" size={sc(20, k)} color="orange" />
          {compact ? null : <Animated.View style={labelStyle}><Text size={16} weight="semibold" numberOfLines={1}>{giftText}</Text></Animated.View>}
        </Pressable>
      </Animated.View>
      {/* 35-құжат 2.6 + Патша 2026-12-04: «Төлеу» үстінен жұмсақ жылтыр әр 3,2 с сайын өтеді (Telegram мини-апптағыдай) */}
      <Shine delay={700} every={3200} style={S.btnShine} color={scheme === 'dark' ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.38)'}>
        <Pressable testID="offer-pay" accessibilityLabel={payText} onPress={onBuy} style={[S.btnMain, { backgroundColor: c.ink }]}>
          <Text size={17} weight="semibold" numberOfLines={1} style={{ color: c.bg }}>{payText}</Text>
        </Pressable>
      </Shine>
    </>
  );
}

/** 35-құжат 3.4 (Reacticx «Parallax Carousel»): сырғытқанда фото беттің өзінен баяу жылжиды (0,45 есе) — суреттер терезенің
 *  артында тұрғандай тереңдік пайда болады. Фото беттен 1,4 есе кең, әр бет өз шетінде кесіледі. UI-ағында. */
function ParallaxPhoto({ uri, index, x, width, height }: { uri: string; index: number; x: SharedValue<number>; width: number; height: number }) {
  const reduce = useReducedMotion();
  const st = useAnimatedStyle(() => {
    if (reduce) return { transform: [{ translateX: 0 }] };
    const d = x.get() - index * width; // беттің экраннан ығысуы
    return { transform: [{ translateX: d * 0.45 }] };
  }, [index, width, reduce]);
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: -width * 0.2, width: width * 1.4 }, st]}>
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} />
      </Animated.View>
    </View>
  );
}

/** Галерея нүктесі: ені 5 → 14, мөлдірлігі 0,6 → 1 — сырғыту үлесіне қарай (UI ағынында, Reanimated) */
function Dot({ i, x, width, k }: { i: number; x: SharedValue<number>; width: number; k: number }) {
  const a = useAnimatedStyle(() => {
    const d = Math.min(1, Math.abs(x.get() / Math.max(1, width) - i));
    return { width: (14 - 9 * d) * k, opacity: 1 - 0.4 * d };
  });
  return <Animated.View style={[{ height: sc(5, k), borderRadius: 3, backgroundColor: '#FFFFFF' }, a]} />;
}

const s = StyleSheet.create({
  // Нүктелер капсуласы тақырыпқа тәуелсіз — фото үстінде күңгірт әйнек (Патша, 2026-12-04: түнде ақ капсула ақ нүктелерді жасырған)
  dots: { position: 'absolute', bottom: 14, alignSelf: 'center', backgroundColor: 'rgba(18,18,17,0.55)', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 12 },
  main: { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 20, borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginVertical: -6 },
  disc: { borderRadius: 12, paddingVertical: 5, paddingHorizontal: 10 },
  // NumberFlow мәтін сызығын (baseline) бермейді — ескі баға төменгі жиекке тураланады (Figma 04: 28 Bold + 15 сызылған, бір сызықта)
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  validRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  sizes: { flexDirection: 'row', gap: 6, marginTop: 16 },
  // Figma 04 «Көлем: 4 дана»: 115×64 (таңдалғаны 117×66), шегініс 12/7/11/9 — биіктігі бекітулі, мәтін бір жолда (Android қаріп масштабы үлкейтпейді)
  size: { flex: 1, height: 64, borderRadius: 12, borderWidth: 1, paddingTop: 11, paddingBottom: 10, paddingLeft: 9, paddingRight: 7, gap: 3, justifyContent: 'flex-start' },
  sizeTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sizeDisc: { position: 'absolute', top: -10, right: 8, borderRadius: 8, paddingVertical: 2, paddingHorizontal: 4 },
  infoRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  info: { flex: 1, borderRadius: 12, paddingVertical: 12, paddingRight: 12, paddingLeft: 14, gap: 6 },
  instBox: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  instChip: { borderRadius: 8, paddingVertical: 2, paddingHorizontal: 6 },
  // Блоктар экран жиегіне дейін (Патша, 2026-12-04: «екі жағында бос орын көп») — басты карточкамен бір ені
  blocks: { paddingHorizontal: 0, gap: 10, marginTop: 10 },
  venue: { borderRadius: 12, gap: 10, paddingBottom: 12 },
  venueRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, paddingLeft: 14, paddingRight: 12 },
  logo: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 14 },
  act: { flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  revRow: { flexDirection: 'row', gap: 12, paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 12 },
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingTop: 12, paddingHorizontal: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16,
    boxShadow: '0 -6px 20px rgba(0,0,0,0.06)' },
  measure: { position: 'absolute', opacity: 0, left: -1000, top: 0, flexDirection: 'row' },
  round44: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 16, borderRadius: 12 },
  btnSide: { height: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  btnShine: { flex: 1, borderRadius: 12 },
  btnMain: { flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  contactRow: { borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
const g = StyleSheet.create({
  head: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  thumbs: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  thumb: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
});
