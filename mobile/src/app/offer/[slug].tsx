// Ұсыныс беті — Duet (27-блок, 05 «Ұсыныс беті» v1-a 832:6373). Бәрі Figma 393 өлшемі × k (360-та × 0,916).
// Тік реті: фото 340 (нүктелер) + жоғарыда $elevated дөңгелектер 44: артқа · бөлісу · ♥ (♥ атау қасынан осында көшті, мөлдірлігі 60%) →
// мазмұн парағы ($bg, үстіңгі бұрыштары 24, фотоның үстіне 24 кіреді, шегініс 24/20, аралық 12): атауы H1, «өнім · мекеме · км», «★ 4,8 · N бағалау · M пікір»
// → баға H1 + ескі баға + «N пакет қалды» (warningSoft) → «N күн ішінде қолданасыз» → «Пакет өлшемі» + 3 тақта (таңдалғаны accentSoft) →
// «Бөліп төлеу» жолы; пакеті бар болса — «Пакетіңіз белсенді». Сосын (Duet-те салынбаған, бірақ қалды): пікірлер → «Сипаттама» → мекеме блогы →
// «Қалай қолданамын?» → «Пакет шарттары» → «Medeo кепілдігі» → «Осы мекемеден тағы» → «Ұқсас ұсыныстар».
// Төменгі панель: $elevated + жоғарғы жиегі $line; «Сыйлау» (Екінші) + «Төлеу · X ₸» (Негізгі); пакеті бар: «Тағы алу» + «Қолдану · QR»;
// айлық лимит бітсе / аяқталса — «Ашылғанда хабарлау».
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
import { Button } from '@/ui/Button';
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

// Фото биіктігі — Duet 340 × k. Бірінші экранда мазмұн парағы (баға, өлшемдер, бөліп төлеу) толық көрінуі керек (Патша, 2026-12-04):
// аласа экранда фото сонша кішірейеді (биіктік = экран − төменгі панель − парақ + 24 кіру), бірақ 240-тан кем емес.
const HERO_MIN = 240;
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
  // Төменгі панель: жиек 1 + 12 + батырма 52 + астыңғы шегініс (Figma 34 — қауіпсіз аймақпен бірге)
  const padB = Math.max(ins.bottom, sc(34, k));
  const barH = 1 + sc(12 + 52, k) + padB;
  const heroTop = sc(340, k);
  const [hero, setHero] = useState(() => Math.min(heroTop, Math.max(HERO_MIN, winH - barH - sc(408 - 24, k))));
  const heroV = useSharedValue(hero);
  useEffect(() => { heroV.set(hero); }, [hero, heroV]);
  const onMain = (h: number) => { const v = Math.round(Math.min(heroTop, Math.max(HERO_MIN, winH - barH - h + sc(24, k)))); if (Math.abs(v - hero) > 2) setHero(v); };
  const [sel, setSel] = useState(0);
  const galleryX = useSharedValue(0);
  const onGallery = useAnimatedScrollHandler((e) => { galleryX.set(e.contentOffset.x); });
  // Параллакс тақырып (ui/Parallax): созылу (Android-та да), баяу кету + қараңғылау, тақырып жолаққа кіргенде әйнек жолақ
  const px = useParallax(heroV);
  const barFrom = useDerivedValue(() => heroV.get() - ins.top - BAR); // атау парақтың басында: фото − 24 кіру + 24 шегініс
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
      <View style={{ flex: 1, backgroundColor: c.dBg }} testID="offer-loading">
        {/* Қаңқа нақты беттің пішінімен (Reacticx Shimmer сабағы): фото · атау · мета · баға · мерзім · 3 өлшем · бөліп төлеу —
            дерек келгенде бет секірмей, орнында толады */}
        <Skeleton height={hero} radius={0} />
        <View style={[S.sheet, { backgroundColor: c.dBg }]}>
          <View style={{ gap: sc(8, k) }}>
            <Skeleton height={sc(30, k)} width="58%" radius={8} />
            <Skeleton height={sc(16, k)} width="72%" radius={6} />
          </View>
          <Skeleton height={sc(30, k)} width="46%" radius={8} />
          <Skeleton height={sc(14, k)} width="40%" radius={6} />
          <View style={{ flexDirection: 'row', gap: sc(8, k) }}>{[0, 1, 2].map((i) => <View key={i} style={{ flex: 1 }}><Skeleton height={sc(66, k)} radius={sc(16, k)} /></View>)}</View>
          <Skeleton height={sc(70, k)} radius={sc(16, k)} />
        </View>
        {cat.isError ? <Text type="body" color="ink2" align="center">{t('Байланыс жоқ')}</Text> : null}
        <ParallaxBar y={px.y} from={1e6} top={ins.top} title="" onBack={goBack} idPrefix="offer" k={k} />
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
  // Пікірлер: нақтысы жоқ болса — әзірлеуде үлгі (ReviewsBlock-тағыдай); рейтинг жолы осыдан («★ 4,8 · N бағалау · M пікір»)
  const rv = reviews.data && reviews.data.count > 0 ? reviews.data : __DEV__ && reviews.data ? demoReviews(now) : reviews.data;
  const rvTexts = rv?.reviews.filter((r) => r.text?.trim()).length ?? 0;
  const product = productLine({ title: raw.title.replace(/ · \d+ \S+$/, ''), titleRu: raw.titleRu?.replace(/ · \d+ \S+$/, '') ?? null }, lang).split(' · ')[0];
  const meta = [product, vm.venueName, vvm?.km != null ? fmtKm(vvm.km) : null].filter(Boolean).join(' · ');
  const h1 = sc(30, k);
  const priceStyle = { fontFamily: fonts.bold, fontSize: h1, lineHeight: sc(36, k), letterSpacing: Math.round(h1 * -1.5) / 100, color: c.ink };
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
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="offer">
      {/* 35-құжат 3.9: карточкадан басылса — фото сол орнынан осы беттің жоғарғы суретіне «ұшады» */}
      {photos.length ? <HeroFly slug={slug} width={width} height={hero} /> : null}
      <TextScale.Provider value={k}>
      <Animated.ScrollView onScroll={px.onScroll} {...px.touch} scrollEventThrottle={16} overScrollMode="never" contentContainerStyle={{ paddingBottom: barH + sc(24, k) }} showsVerticalScrollIndicator={false}>
        <ParallaxContent style={px.contentStyle}>
        {/* Фото: 340 × k, сырғытылады; нүктелер — қара капсула (парақтың 24 кіруінен жоғары). Параллакс (анимация №3): жоғары айналдырғанда фото баяу (0,45×) жылжиды,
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

        {/* Мазмұн парағы (Duet «Мазмұн»): $bg, үстіңгі бұрыштары 24, фотоның үстіне 24 кіреді; шегініс 24/20, аралық 12 */}
        <View style={[S.sheet, { backgroundColor: c.dBg }]} onLayout={(e) => onMain(e.nativeEvent.layout.height)} testID="offer-main">
          <View style={{ gap: sc(4, k) }}>
            <Text type="h1" style={{ opacity: ended ? 0.5 : 1 }} accessibilityRole="header">{vm.name}</Text>
            <Text type="body" color="ink2" numberOfLines={1}>{meta}</Text>
            {rv && rv.count > 0 && rv.avg != null ? (
              <View style={[S.row, { gap: sc(6, k) }]} testID="offer-rating">
                <Text type="bodyStrong" color="warning">{`★ ${String(rv.avg).replace('.', ',')}`}</Text>
                <Text type="caption" color="ink2" numberOfLines={1} style={{ flexShrink: 1 }}>{`· ${tt('{0} бағалау', [rv.count])} · ${tt('{0} пікір', [rvTexts])}`}</Text>
              </View>
            ) : null}
          </View>
          {mine ? (
            <ActivePack left={mine.unitsLeft} total={mine.unitsTotal} meta={tt('{0}-тен {1} {2} қалды · мерзімі {3} күн', [mine.unitsTotal, mine.unitsLeft, unitWord(raw.unitName, mine.unitsLeft, lang), daysLeft(mine.validUntil)])} />
          ) : (
            <>
              <View style={[S.row, { gap: sc(8, k) }]}>
                <View style={[S.row, { gap: sc(8, k), opacity: ended || soldOut ? 0.45 : 1 }]}>
                  {/* Тек негізгі баға санағыштай айналады (Патша, 2026-12-02); орны ең ұзын бағаға сақталады — ескі баға жылжымайды */}
                  <FlowMoney testID="offer-price" value={size.price} values={sizes.map((x) => x.price)} textStyle={priceStyle} />
                  {/* Strike өзі alignSelf: flex-start — жолдың ортасына (Figma: баға 36 биік жолда ескі баға 7 төмен) орау арқылы */}
                  {size.old > size.price ? <View><Strike type="body" testID="offer-old">{money(size.old)}</Strike></View> : null}
                </View>
                <View style={{ flex: 1 }} />
                {/* Айлық шек (Duet: шұғылдық — тек сары/warning): «7 пакет қалды»; таусылса — «Осы айға таусылды» */}
                {limit?.monthly != null && !ended ? (
                  <View style={[S.pill, { backgroundColor: c.warningSoft }]} testID="offer-left">
                    <Text type="caption" color="warning" numberOfLines={1}>{soldOut ? t('Осы айға таусылды') : tt('{0} пакет қалды', [limit.left ?? 0])}</Text>
                  </View>
                ) : null}
              </View>
              <Text type="caption" color="ink2">{ended ? t('Ұсыныс аяқталды') : tt('{0} күн ішінде қолданасыз', [raw.validDays])}</Text>
              {sizes.length > 1 ? (
                <>
                  <Text type="bodyStrong">{t('Пакет өлшемі')}</Text>
                  <View style={[S.row, { gap: sc(8, k), opacity: ended || soldOut ? 0.45 : 1 }]} accessibilityRole="radiogroup">
                    {sizes.map((x, i) => {
                      const on = i === sel;
                      const dd = discountOf(x.price, x.old);
                      return (
                        <Pressable key={x.units} testID={`size-${x.units}`} accessibilityRole="radio" accessibilityState={{ checked: on }} disabled={ended || soldOut} scaleTo={0.97}
                          onPress={() => setSel(i)} style={[S.size, { backgroundColor: on ? c.accentSoft : c.dSurface }]}>
                          {/* Duet: таңдалған күй — бренд жұмсақ фоны + бренд мәтіні; жеңілдік — Micro success, санның қасында */}
                          {/* Figma-да «12 дана −35%» жолы оң жақ шегіністің ішіне сәл кіреді (97 > 88) — сол үшін жол оң шегіністі алады;
                              бәрібір сыймаса (ұзын сөз), сан жолы кішірейеді (нативте) не қысқарады, жеңілдік әрқашан толық */}
                          <View style={[S.row, { gap: sc(6, k), marginRight: -sc(12, k) }]}>
                            <Text type="bodyStrong" color={on ? 'accentInk' : 'ink'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1} style={{ flexShrink: 1 }}>{`${x.units} ${qtyWord}`}</Text>
                            {dd > 0 ? <Text type="micro" color="success" maxFontSizeMultiplier={1.1} style={{ flexShrink: 0 }}>{`−${dd}%`}</Text> : null}
                          </View>
                          {/* «1 000 ₸ / кесе» 360-та 0,5 px-ке сыймай қалды — бұл жол да оң шегіністі алады (View арқылы: вебте бір жолды Text ені 100%-бен шектеледі),
                              нативте қажет болса кішірейеді */}
                          <View style={{ marginRight: -sc(12, k) }}>
                            <Text type="caption" color={on ? 'accentInk' : 'ink2'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.1}>{`${money(Math.round(x.price / x.units))} / ${qtyWord}`}</Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
              {inst && !ended ? (
                <Pressable testID="offer-installment" onPress={onBuy} scaleTo={0.98} style={[S.row, S.inst, { backgroundColor: c.dSurface }]}>
                  <View style={{ flex: 1, gap: sc(2, k) }}>
                    <Text type="bodyStrong">{t('Бөліп төлеу')}</Text>
                    <Text type="caption" color="ink2">{tt('{0} × {1}, үстемесіз', [inst, money(Math.round(size.price / inst))])}</Text>
                  </View>
                  <Text type="h3" color="ink3">›</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>

        {rest ? <View style={S.blocks}>
          {/* Пікірлер — бас блоктың астында бірден (Патша, 2026-12-03); нақтысы жоқ болса — әзірлеуде үлгі пікірлер, суреттері — ұсыныстың өз фотолары */}
          <ReviewsBlock data={rv} photos={photos} now={now}
            rateFrom={(packs.data ?? []).find((p) => p.offerSlug === slug && p.usedAt && p.rated == null)?.id ?? null} />

          {/* Сипаттама — пікірлерден кейін, сосын мекеме блогы (Патша, 2026-12-03: пакет атауының астында — пікірлер) */}
          {about && (typeof about !== 'string' || about.trim()) ? <Block title={t('Сипаттама')}><About about={about} /></Block> : null}

          {/* Мекеме блогы */}
          <View style={[S.venue, { backgroundColor: c.dSurface }]} testID="offer-venue">
            <Pressable accessibilityLabel={vm.venueName} scaleTo={0.99} onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: raw.venueSlug } })} style={S.venueRow}>
              <View style={[S.logo, { backgroundColor: c.warningSoft }]}>
                {venue?.logoUrl ? <Image source={{ uri: venue.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text type="h3" color="warning">{vm.venueName.charAt(0)}</Text>}
              </View>
              <View style={{ flex: 1, gap: sc(2, k) }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(5, k) }}>
                  <Text type="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{vm.venueName}</Text>
                  {isVerified(venue?.rating) ? <VerifiedBadge size={sc(16, k)} testID="offer-verified" /> : null}
                </View>
                {venueMeta ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(6, k) }}>
                    {open != null ? <View style={{ width: sc(7, k), height: sc(7, k), borderRadius: 4, backgroundColor: open ? c.success : c.dDanger }} /> : null}
                    <Text type="caption" color="ink2" numberOfLines={1}>{venueMeta}</Text>
                  </View>
                ) : null}
              </View>
              <Icon name="chev" size={sc(20, k)} color="ink3" />
            </Pressable>
            <View style={S.actions}>
              <Pressable testID="offer-directions" onPress={directions} disabled={!branch?.lat} style={[S.act, { backgroundColor: c.elevated }]}><Text type="bodyStrong">{t('Бағыт')}</Text></Pressable>
              <Pressable testID="offer-contact" onPress={() => setContact(true)} style={[S.act, { backgroundColor: c.elevated }]}><Text type="bodyStrong">{t('Байланыс')}</Text></Pressable>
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

      {/* Duet: артқа · бөлісу · ♥ — $elevated дөңгелектер 44, арасы 8; ♥ белгісі 20, мөлдірлігі 60% (Figma icon/heart o60) */}
      <ParallaxBar y={px.y} from={barFrom} top={ins.top} title={vm.name} extra={money(size.price)} onBack={goBack} idPrefix="offer" k={k}
        actions={[
          { icon: 'share', label: t('Бөлісу'), onPress: shareIt, testID: 'offer-share' },
          { icon: 'heart', label: fav ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу'), onPress: () => toggleFav(slug, !fav), testID: 'offer-fav', selected: fav,
            render: <HeartPop on={fav} size={sc(20, k)} offOpacity={0.6} /> },
        ]} />

      {/* Төменгі панель (Duet «Төменгі панель»): $elevated, жоғарғы жиегі $line 1, шегініс 12/16/34(қауіпсіз аймақ)/16, батырмалар арасы 8 */}
      <TextScale.Provider value={k}>
      <View style={[S.bottom, { backgroundColor: c.elevated, borderTopColor: c.line, paddingBottom: padB }]}>
        {mine ? (
          <>
            <Button variant="secondary" width="auto" title={t('Тағы алу')} onPress={() => setMore(true)} testID="offer-buy-more" />
            <Button title={t('Қолдану · QR')} onPress={() => { if (mineVm) start(mineVm); }} testID="offer-use" style={{ flex: 1 }} />
          </>
        ) : ended || soldOut ? (
          <Button variant={waiting ? 'secondary' : 'primary'} title={waiting ? t('Хабарлама қосулы') : t('Ашылғанда хабарлау')} onPress={onWait} testID="offer-wait" style={{ flex: 1 }} />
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
        <View style={{ gap: sc(10, k) }}>
          <Text type="h2" accessibilityRole="header">{t('Байланыс')}</Text>
          {(venue?.branches ?? []).filter((b) => b.phone).map((b) => (
            <Pressable key={b.id} onPress={() => void Linking.openURL(`tel:${b.phone}`)} style={[S.contactRow, { backgroundColor: c.dSurface }]}>
              <View style={{ flex: 1 }}><Text type="bodyStrong">{b.phone}</Text><Text type="caption" color="ink2">{b.address}</Text></View>
              <Icon name="chev" size={sc(20, k)} color="ink3" />
            </Pressable>
          ))}
          {!(venue?.branches ?? []).some((b) => b.phone) ? <Text type="body" color="ink2">{t('Мекеме телефонын әлі қоспаған. Мекенжай:')} {branch?.address ?? ''}</Text> : null}
        </View>
      </Sheet>

      <Sheet open={moreOpen} onClose={() => setMore(false)}>
        <View style={{ gap: sc(10, k) }} testID="offer-more-menu">
          <Text type="h2" accessibilityRole="header" style={{ marginBottom: sc(4, k) }}>{t('Тағы алу')}</Text>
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
  const k = usePageScale();
  const S = useScaled(s);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={[S.moreRow, { backgroundColor: c.dSurface }]}>
      <Icon name={icon} size={sc(22, k)} color="ink" />
      <View style={{ flex: 1, gap: sc(2, k) }}>
        <Text type="bodyStrong">{title}</Text>
        <Text type="caption" color="ink2">{sub}</Text>
      </View>
      <Icon name="chev" size={sc(18, k)} color="ink3" />
    </Pressable>
  );
}

/** Төлеу + Сыйлау (Duet: «Сыйлау» — Екінші, мазмұнына қарай; «Төлеу · X ₸» — Негізгі, қалған енге). Патша, 2026-12-01: «Төлеу · сома»
 *  сыймаса, «Сыйлау» анимациямен тек белгішеге (52 дөңгелек) кішірейіп, төлеу батырмасы созылады; есеп — ең үлкен сомамен (көлем ауысқанда
 *  батырма секірмесін). «Төлеу» үстінен жұмсақ жылтыр әр 3,2 с сайын өтеді (35-құжат 2.6). */
function PayBar({ payText, payMax, giftText, onBuy, onGift }: { payText: string; payMax: string; giftText: string; onBuy: () => void; onGift: () => void }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const k = usePageScale();
  const [payW, setPayW] = useState(0);
  const [giftW, setGiftW] = useState(0);
  const full = giftW + sc(48, k); // мәтін + шегініс 24 × 2
  const compact = payW > 0 && giftW > 0 && payW + sc(48, k) > width - sc(32 + 8, k) - full;
  const gw = useSharedValue(0);
  useEffect(() => { if (giftW > 0) gw.set(withTiming(compact ? sc(52, k) : full, { duration: 240 })); }, [compact, full, giftW, gw, k]);
  const giftStyle = useAnimatedStyle(() => (gw.get() > 0 ? { width: gw.get() } : {}));
  return (
    <>
      <View style={s.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text type="button" onLayout={(e) => setPayW(e.nativeEvent.layout.width)}>{payMax}</Text>
        <Text type="button" onLayout={(e) => setGiftW(e.nativeEvent.layout.width)}>{giftText}</Text>
      </View>
      <Animated.View style={[{ overflow: 'hidden', borderRadius: 999 }, giftStyle]}>
        {compact ? (
          <Pressable testID="offer-gift" accessibilityLabel={giftText} onPress={onGift} style={{ height: sc(52, k), borderRadius: 999, backgroundColor: c.dSurface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="gift" size={sc(20, k)} color="ink" />
          </Pressable>
        ) : <Button variant="secondary" width="auto" title={giftText} onPress={onGift} testID="offer-gift" />}
      </Animated.View>
      <Shine delay={700} every={3200} style={{ flex: 1, borderRadius: 999 }} color="rgba(255,255,255,0.32)">
        <Button title={payText} onPress={onBuy} testID="offer-pay" />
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
  // Нүктелер капсуласы тақырыпқа тәуелсіз — фото үстінде күңгірт әйнек (Патша, 2026-12-04: түнде ақ капсула ақ нүктелерді жасырған);
  // мазмұн парағы фотоның үстіне 24 кіретіндіктен нүктелер 24 + 14 жоғары
  dots: { position: 'absolute', bottom: 24 + 14, alignSelf: 'center', backgroundColor: 'rgba(18,18,17,0.55)', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 12 },
  sheet: { marginTop: -24, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 24, paddingBottom: 24, paddingHorizontal: 20, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: { borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
  // Duet өлшем тақтасы: 3 тең, биіктігі 66, бұрышы 16, шегініс 12, аралық 2
  size: { flex: 1, height: 66, borderRadius: 16, padding: 12, gap: 2 },
  inst: { borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  // Төменгі блоктар Duet торымен: шетінен 20 (мазмұн парағымен бір сызықта), аралық 12
  blocks: { paddingHorizontal: 20, gap: 12 },
  venue: { borderRadius: 16, gap: 10, paddingBottom: 12 },
  venueRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, paddingLeft: 14, paddingRight: 12 },
  logo: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 14 },
  act: { flex: 1, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 8, paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1 },
  measure: { position: 'absolute', opacity: 0, left: -1000, top: 0, flexDirection: 'row' },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 16, borderRadius: 16 },
  contactRow: { borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
const g = StyleSheet.create({
  head: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  thumbs: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  thumb: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
});
