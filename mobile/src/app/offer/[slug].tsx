// Ұсыныс беті — Duet (27-блок, 05 «Ұсыныс беті» v1-a 832:6373). Бәрі Figma 393 өлшемі × k (360-та × 0,916).
// Тік реті: фото 340 (нүктелер) + жоғарыда $elevated дөңгелектер 44: артқа · бөлісу · ♥ (♥ атау қасынан осында көшті, мөлдірлігі 60%) →
// мазмұн парағы ($bg, үстіңгі бұрыштары 24, фотоның үстіне 24 кіреді, шегініс 24/20, аралық 12): атауы H1, «өнім · мекеме · км», «★ 4,8 · N бағалау · M пікір»
// → баға H1 + ескі баға + «N пакет қалды» (warningSoft) → «N күн ішінде қолданасыз» → «Пакет өлшемі» + 3 тақта (таңдалғаны accentSoft) →
// «Бөліп төлеу» жолы (features.installment қосулы болса ғана); пакеті бар болса — «Пакетіңіз белсенді». Сосын — Duet 2 · 05 v2-a «толық скролл» (900:4490, 15.12; offer/v2.tsx):
// «Пакетке не кіреді» → «Қалай қолданылады» → үнем карточкасы → «Орын» → «Пікірлер» → «Шарттар» (аккордеон) → «<мекеме>-нің басқа пакеттері» → «Сұрағыңыз бар ма?».
// Төменгі панель: парақ түсі + жоғарғы жиегі $line; «Толық батырма» (Патша, 2026-12-26): «4 донер · 1 900 ₸ / донер» … «X ₸ үнем», астында «Төлеу · баға» бүкіл енге;
// пакеті бар: «Тағы алу» + «Қолдану · QR»;
// айлық лимит бітсе / аяқталса — «Ашылғанда хабарлау».
// Көлем ауысқанда баға, ескі баға, жеңілдік, бөліп төлеу сомасы және «Төлеу» бірге өзгереді.
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, Modal, Platform, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppConfig } from '@/auth/api';
import { api, API_BASE } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useLocation } from '@/location/LocationProvider';
import { useCity } from '@/location/city';
import { cityKey, cityLabel } from '@/onboarding/cities';
import { useCatalogModel, useCatalog } from '@/catalog/api';
import { useFavorites, useToggleFavorite } from '@/catalog/favorites';
import { allowedBranches, buildOfferVM, closedText, dailyHours, discountOf, fmtKm, isOfferSaleExpired, isOfferSoldOut, isOpen, packTexts, pickOfferBranch, productLine, unitWord, untilText } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import type { Seg } from '@/catalog/types';
import { content, decimal, money, useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { openLegal, SUPPORT_BOT } from '@/lib/links';
import { isSafeUrl } from '@/lib/safeUrl';
import { track } from '@/lib/track';
import { HeartPop } from '@/ui/HeartPop';
import { FlowMoney } from '@/ui/FlowMoney';
import { goBack } from '@/lib/nav';
import { About, ActivePack } from '@/offer/parts';
import { Accordion, Contents, genitive, HelpCard, Place, SaveCard, Section, Steps, VenuePacks } from '@/offer/v2';
import { activePacks, carryUnits, daysLeft, useOrders, usePacks } from '@/packs/api';
import { demoReviews, ReviewsV2, type ReviewsData } from '@/offer/Reviews';
import { choiceItems, choiceTitle } from '@/packs/Choice';
import { BuySheet } from '@/purchase/BuySheet';
import { sizesOf } from '@/offer/sizes';
import { useUse } from '@/packs/UseSheet';
import { usePackVM } from '@/packs/view';
import { useNow } from '@/packs/time';
import { setWait, usePayConfig, useWaits } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, alpha, fixed } from '@/theme/tokens';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Button } from '@/ui/Button';
import { BAR, HeroOverlay, ParallaxBar, ParallaxContent, PullArea, useParallax } from '@/ui/Parallax';
import { HeroFly } from '@/ui/HeroFly';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Shine } from '@/ui/Shine';
import { Strike } from '@/ui/Strike';
import { Text, TextScale } from '@/ui/Text';
import { sc, usePageScale, useScaled } from '@/ui/scale';

// Фото биіктігі — Duet 340 × k. Бірінші экранда мазмұн парағы (баға, өлшемдер, бөліп төлеу) толық көрінуі керек (Патша, 2026-12-04):
// аласа экранда фото сонша кішірейеді (биіктік = экран − төменгі панель − парақ + 24 кіру), бірақ 240-тан кем емес.
/** Төлеу блогы: мәтін жолының биіктігі, батырмаға дейінгі аралық, астыңғы шегініс (қауіпсіз аймақ одан үлкен болса — сол) */
const PAY = { line: 21, gap: 10, bottom: 22 };
const HERO_MIN = 240;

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
  const { coords } = useLocation();
  const [userCity] = useCity();
  const raw = cat.data?.offers.find((o) => o.slug === slug);
  const venue = cat.data?.venues.find((v) => v.slug === raw?.venueSlug);
  const vm = model?.offers.find((o) => o.slug === slug) ?? (raw && venue ? buildOfferVM(raw, venue, lang, coords) : undefined);
  const packs = usePacks();
  const orders = useOrders();
  const supportUrl = useAppConfig().data?.support?.telegram ?? SUPPORT_BOT;
  const mine = activePacks(packs.data).find((p) => p.offerSlug === slug);
  const busyPackIds = useMemo(() => new Set((orders.data ?? []).filter((o) => ['sent', 'accepted', 'ready'].includes(o.status)).map((o) => o.packId)), [orders.data]);
  const carryFrom = mine && !busyPackIds.has(mine.id) && !mine.offPeak ? mine.id : undefined;
  const carryEligiblePacks = useMemo(() => (packs.data ?? []).filter((p) => !busyPackIds.has(p.id)), [packs.data, busyPackIds]);
  const giftsOn = useFeature('gifts');
  const bonusOn = useFeature('bonus');
  const extendOn = useFeature('extendFree');
  const extendPaidOn = useFeature('extendPaid');
  const instOn = useFeature('installment');
  const payCfg = usePayConfig();
  const halykRow = payCfg.data?.hosted.find((h) => h.id === 'halyk');
  const halykInst = !payCfg.data ? true : Boolean(halykRow && halykRow.installment !== false);
  const mineVm = usePackVM(mine);
  const { start, sheet: useSheet } = useUse();
  const favs = useFavorites();
  const toggleFav = useToggleFavorite();
  const reviews = useQuery({ queryKey: ['reviews', slug], queryFn: () => api.get<ReviewsData>(`/v1/catalog/reviews?offer=${encodeURIComponent(slug)}`, { auth: false }), enabled: Boolean(slug), staleTime: 60_000 });

  const sizes = sizesOf(raw, false);
  // Төменгі панель: жиек 1 + 12 + батырма 52 + астыңғы шегініс (Figma 34 — қауіпсіз аймақпен бірге). Сатып алуға болатын ұсыныста батырманың үстінде мәтін жолы бар
  const buying = !mine && raw?.status !== 'ended' && !(raw && (isOfferSaleExpired(raw) || isOfferSoldOut(raw)));
  const padB = Math.max(ins.bottom, sc(buying ? PAY.bottom : 34, k));
  const barH = 1 + sc(12 + 52 + (buying ? PAY.line + PAY.gap : 0), k) + padB;
  const heroTop = sc(340, k);
  const [hero, setHero] = useState(() => Math.min(heroTop, Math.max(HERO_MIN, winH - barH - sc((instOn ? 408 : 408 - 82) - 24, k))));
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
  const [buyMethod, setBuyMethod] = useState<string | undefined>(undefined);
  const waitsQ = useWaits();
  const [waitSet, setWaiting] = useState<boolean | null>(null);
  const waiting = waitSet ?? Boolean(waitsQ.data?.includes(slug));
  // Жылдам ашылу (Патша видеосы, 2026-11-30: басқаннан ~2 с кейін ауысатын): алдымен тек көрінетін бөлік (галерея + басты карточка) салынады,
  // төмендегі блоктар (мекеме, пікірлер, шарттар, ұқсастар) — өту анимациясы біткен соң. Анимация оқиғасы келмесе — 350 мс кейін.
  const now = useNow();
  const nav = useNavigation();
  const [rest, setRest] = useState(false);
  const [moreOpen, setMore] = useState(false); // «Тағы алу» → өзіме не сыйлау (Патша, 2026-12-04); сыйлау өшірулі болса — бірден төлем парағы
  useEffect(() => {
    const show = () => setRest(true);
    const off = nav.addListener('transitionEnd' as never, show);
    const tm = setTimeout(show, 160); // өту 140 мс (fade) — оқиға келмесе де сол сәтте
    return () => { off(); clearTimeout(tm); };
  }, [nav]);

  if (!raw || !vm) {
    if (cat.data && !cat.isLoading) {
      return (
        <View style={{ flex: 1, backgroundColor: c.dBg, justifyContent: 'center', alignItems: 'center', paddingHorizontal: sc(24, k), gap: sc(14, k) }} testID="offer-unavailable">
          <ParallaxBar y={px.y} from={1e6} top={ins.top} title="" onBack={goBack} idPrefix="offer" k={k} />
          <Icon name="info" size={sc(40, k)} color="ink3" />
          <Text type="h2" align="center">{t('Ұсыныс уақытша қолжетімсіз')}</Text>
          <Text type="body" color="ink2" align="center">{t('Сатып алған пакеттеріңіз «Пакеттерім» бөлімінде қалады.')}</Text>
          <View style={{ width: sc(240, k), marginTop: sc(4, k) }}>
            <Button title={t('Артқа')} onPress={goBack} testID="offer-unavailable-back" />
          </View>
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: c.dBg }} testID="offer-loading">
        {/* Қаңқа нақты беттің пішінімен (Reacticx Shimmer сабағы): фото · атау · мета · баға · мерзім · 3 өлшем · бөліп төлеу (қосулы болса) —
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
          {instOn ? <Skeleton height={sc(70, k)} radius={sc(16, k)} /> : null}
        </View>
        {cat.isError ? <Text type="body" color="ink2" align="center">{t('Байланыс жоқ')}</Text> : null}
        <ParallaxBar y={px.y} from={1e6} top={ins.top} title="" onBack={goBack} idPrefix="offer" k={k} />
      </View>
    );
  }

  const size = sizes[Math.min(sel, sizes.length - 1)];
  const m = / · (\d+) (\S+)$/.exec(raw.title);
  const unitKk = m ? m[2] : raw.unitName; // «кесе»; тілі мен санына қарай: орысша «12 чашек», «850 ₸ / чашка»
  const words = (n: number) => unitWord(unitKk, n, lang);
  const ended = raw.status === 'ended' || isOfferSaleExpired(raw, new Date(now));
  const limit = raw.limit?.monthly != null ? raw.limit : null;
  // Бөліп төлеу өшірулі болса — жол, қадам мәтіні, төлем тәсілі де жоқ (HALYK_INSTALLMENT=off болса да #36)
  const realInst = instOn && halykInst && raw.rules?.installment?.length ? raw.rules.installment : null;
  const instList = realInst;
  const soldOut = !ended && isOfferSoldOut(raw);
  const inst = instList ? Math.max(...instList) : null;
  // Пікірлер: нақтысы жоқ болса — әзірлеуде үлгі (ReviewsBlock-тағыдай); рейтинг жолы осыдан («★ 4,8 · N бағалау · M пікір»)
  const rv = reviews.data && reviews.data.count > 0 ? reviews.data : __DEV__ && reviews.data ? demoReviews(now) : reviews.data;
  const rvTexts = rv?.reviews.filter((r) => r.text?.trim()).length ?? 0;
  const product = productLine({ title: raw.title.replace(/ · \d+ \S+$/, ''), titleRu: raw.titleRu?.replace(/ · \d+ \S+$/, '') ?? null, titleEn: raw.titleEn?.replace(/ · \d+ \S+$/, '') ?? null }, lang).split(' · ')[0];
  const meta = [product, vm.venueName, vm.km != null ? fmtKm(vm.km) : null].filter(Boolean).join(' · ');
  const h1 = sc(30, k);
  const priceStyle = { fontFamily: fonts.bold, fontSize: h1, lineHeight: sc(36, k), letterSpacing: Math.round(h1 * -1.5) / 100, color: c.ink };
  const photos = raw.photos?.length ? raw.photos : [];
  const d = raw.details ?? {};
  // Мекеме жазған жолдар тілге қарай: ағылшыншасы жоқ болса — орысшасы, ол да жоқ болса — қазақшасы (catalog/model packTexts)
  const { about, take, use, service, duration, includes: incl } = packTexts(d, lang);
  const offerBranches = venue ? allowedBranches(venue, raw) : [];
  const restricted = Boolean(venue && raw.rules?.branches?.length && offerBranches.length < venue.branches.length);
  const nowDate = new Date(now);
  const branch = pickOfferBranch(offerBranches, coords, nowDate).branch;
  const open = branch ? isOpen(branch, nowDate) : null;
  const openText = !branch || open == null ? null : open ? untilText(branch, lang, nowDate) : closedText(branch, lang, nowDate);
  const rows: [string, string][] = [
    [t('Бірлік'), tt('{0} {1}, әрқайсысы бөлек', [size.units, unitWord(raw.unitName, size.units, lang)])],
    ...(d.portion ? [[raw.kind === 'hair' ? t('Ұзақтығы') : t('Порция'), `${d.portion.value} ${d.portion.unit === 'g' ? t('г') : d.portion.unit === 'ml' ? t('мл') : d.portion.unit === 'min' ? t('мин') : d.portion.unit}${raw.kind === 'hair' ? '' : tt(', бір {0}', [unitWord(raw.unitName, 1, lang)])}`] as [string, string]] : []),
    ...(duration ? [[t('Ұзақтығы'), duration] as [string, string]] : []),
    ...(service ? [[t('Қызмет'), service] as [string, string]] : take ? [[t('Алу'), take] as [string, string]] : []),
    ...(d.choices ?? []).map((ch) => [choiceTitle(ch, lang), `${choiceItems(ch, lang)}\n${t('Тапсырыс бергенде таңдайсыз')}`] as [string, string]),
    [t('Қолдану'), raw.rules?.planOnly ? t('Тек алдын ала жоспар бойынша: әр келуге күн мен уақыт таңдайсыз') : use || t('Кассада QR сканерлеп')],
    ...(inst ? [[t('Бөліп төлеу'), tt('{0} айға, бірінші жарнасыз және үстемесіз', [instList!.join(', ')])] as [string, string]] : []),
  ];
  const comp = content(lang, d.composition, d.compositionRu, d.compositionEn) || null;
  const includes: Seg[] = comp ? [] : incl ?? [];
  // «Пакетке не кіреді» (v2-a): тақырып — мекеме жазған құрамы, болмаса «4 донер · 300 г»; тізім — жұмыс уақыты және «Пакет шарттары» жолдары
  const portionRow = rows.find(([key]) => key === t('Порция'));
  const contentsTitle = comp || [tt('{0} {1}', [size.units, unitWord(raw.unitName, size.units, lang)]), portionRow ? portionRow[1] : null].filter(Boolean).join(' · ');
  const skip = new Set([t('Бірлік'), t('Бөліп төлеу'), ...(comp ? [] : [t('Порция')]), ...(!raw.rules?.planOnly && !use ? [t('Қолдану')] : [])]);
  const every = branch ? dailyHours(branch) : null;
  const bullets = [
    ...(branch?.is247 ? ['24/7'] : every ? [tt('Күн сайын {0}–{1} аралығында', every)] : []),
    ...(restricted ? [offerBranches.length === 1 ? tt('Тек осы филиалда жарамды: {0}', [offerBranches[0].address]) : tt('Тек {0} филиалда жарамды', [offerBranches.length])] : []),
    ...rows.filter(([key]) => !skip.has(key)).map(([key, v]) => `${key}: ${v.replace('\n', '. ')}`),
  ];
  const steps: [string, string][] = [
    [t('Пакетті сатып аласыз'), inst ? t('Картамен немесе бөліп төлеп') : t('Қосымшада бірден төлейсіз')],
    raw.rules?.planOnly ? [t('Күн мен уақытты таңдайсыз'), t('Мекеме дәл сол уақытқа дайындайды')] : [t('Кассадағы QR-ды сканерлейсіз'), t('Сосын Face ID не саусақ ізімен растайсыз')],
    [t('Бір дана есептен шығады'), t('Қалғаны «Пакеттерім» бөлімінде тұрады')],
  ];
  const more = (model?.offers ?? []).filter((o) => o.venueSlug === raw.venueSlug && o.slug !== slug);
  const phones = offerBranches.filter((b) => b.phone);
  const call = () => { if (phones.length === 1) void Linking.openURL(`tel:${phones[0].phone}`); else setContact(true); };
  const terms = [
    { title: t('Ақшаны қайтару'), body: (
      <>
        <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{t('Пакеттен бір де бірлік жұмсалмаса, сатып алғаннан кейін 14 күн ішінде ақшаны толық қайтарамыз. Пакет бетінде «Ақшаны қайтару» батырмасы бар, себеп сұралмайды. Мекеме кінәлі болса, шағым арқылы қайтарамыз.')}</Text>
        <Pressable testID="terms-refund-more" accessibilityRole="link" onPress={() => openLegal(lang, 'refund')} hitSlop={6}><Text exact size={14} weight="semibold" tracking={0} color="accentInk">{`${t('Толық ереже')} ›`}</Text></Pressable>
      </>
    ) },
    { title: (extendOn || extendPaidOn) && raw.rules?.extend !== false ? t('Мерзімі және ұзарту') : t('Мерзімі'), body: <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{[
      tt('Пакет {0} күн жарамды.', [raw.validDays]),
      raw.rules?.extend !== false
        ? (extendOn && extendPaidOn ? t('Мерзімін бір рет 7 күнге тегін ұзартуға болады, кейін ақылы (14 күн — 1 000 ₸, 30 күн — 2 000 ₸).')
          : extendOn ? t('Мерзімін бір рет 7 күнге тегін ұзартуға болады.')
            : extendPaidOn ? t('Мерзімін ақылы ұзартуға болады: 14 күн — 1 000 ₸, 30 күн — 2 000 ₸.') : null)
        : null,
      bonusOn ? t('Мерзімі біткен соң 3 күн ішінде қайта алсаңыз, қалған бірліктер жаңа пакетке көшеді. Әйтпесе олардың құны осы мекемеде 3 ай жарамды бонус болып қайтады.')
        : t('Мерзімі біткен соң 3 күн ішінде қайта алсаңыз, қалған бірліктер жаңа пакетке көшеді. Әйтпесе күйеді.'),
    ].filter(Boolean).join(' ')}</Text> },
    ...(giftsOn ? [{ title: t('Сыйға беру'), body: <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{t('«Сыйлау» батырмасымен пакетті досыңызға жібересіз. Досыңыз 7 күнде қабылдамаса, пакет өзіңізге қайтады.')}</Text> }] : []),
    { title: t('Жиі қойылатын сұрақтар'), body: (
      <>
        <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{giftsOn ? t('Төлем, мерзім, сыйлық және ақшаны қайтару туралы жауаптар «Көмек» бөлімінде.') : t('Төлем, мерзім және ақшаны қайтару туралы жауаптар «Көмек» бөлімінде.')}</Text>
        <Pressable testID="terms-faq" accessibilityRole="link" onPress={() => router.push('/help')} hitSlop={6}><Text exact size={14} weight="semibold" tracking={0} color="accentInk">{`${t('Көмекті ашу')} ›`}</Text></Pressable>
      </>
    ) },
  ];
  const fav = favs.has(slug);
  const left = carryUnits(carryEligiblePacks, slug, carryFrom, now); // қайта алса, жаңа пакетке көшетін бірлік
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
  const onBuy = (method?: string) => {
    if (ended || soldOut) return;
    if (requireAuth()) { setBuyMethod(method); setBuy(true); }
  };
  const onGift = () => {
    if (ended || soldOut) return;
    if (requireAuth()) router.push({ pathname: '/gift', params: { slug, units: String(size.units) } });
  };
  // «Тағы алу» таңдауы: парақ жабылып болған соң келесі бетті ашамыз (екі парақ қатар тұрмасын)
  const pickMore = (go: () => void) => { setMore(false); setTimeout(go, 260); };

  return (
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="offer">
      {/* 35-құжат 3.9: карточкадан басылса — фото сол орнынан осы беттің жоғарғы суретіне «ұшады» */}
      {photos.length ? <HeroFly slug={slug} width={width} height={hero} /> : null}
      <TextScale.Provider value={k}>
      <PullArea px={px}>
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
                <Text type="bodyStrong" color="warning">{`★ ${decimal(rv.avg)}`}</Text>
                <Text type="caption" color="ink2" numberOfLines={1} style={{ flexShrink: 1 }}>{`· ${tt('{0} бағалау', [rv.count])} · ${tt('{0} пікір', [rvTexts])}`}</Text>
              </View>
            ) : null}
          </View>
          {venue?.city && cityKey(venue.city) !== cityKey(userCity) ? (
            <View testID="offer-other-city" style={[S.row, { gap: sc(10, k), padding: sc(12, k), borderRadius: sc(14, k), backgroundColor: c.warningSoft }]}>
              <Icon name="info" size={sc(18, k)} color="warning" />
              <Text type="caption" color="warning" style={{ flex: 1 }}>
                {tt('Назар аударыңыз: бұл мекеме {0} қаласында орналасқан.', [t(cityLabel(venue.city))])}
              </Text>
            </View>
          ) : null}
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
                          onPress={() => setSel(i)} style={[S.size, sizes.length > 2 && S.sizeTight, { backgroundColor: on ? c.accent : c.dSurface }]}>
                          {/* Таңдалған күй — тұтас қара, түнде ақ (4-нұсқа, 2026-12-25); жеңілдік — Micro success, санның қасында */}
                          {/* Figma-да «12 дана −35%» жолы оң жақ шегіністің ішіне сәл кіреді (97 > 88) — сол үшін жол оң шегіністі алады;
                              бәрібір сыймаса (ұзын сөз), сан жолы кішірейеді (нативте) не қысқарады, жеңілдік әрқашан толық.
                              Үш көлем қатар тұрса (2026-12-27) — sizeTight: жазуы сәл кіші, «−15%» ұяшықтың шетіне тақалмайды */}
                          <View style={[S.row, sizes.length > 2 ? { gap: sc(4, k) } : { gap: sc(6, k), marginRight: -sc(12, k) }]}>
                            <Text type="bodyStrong" color={on ? 'dOnAccent' : 'ink'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1} style={[{ flexShrink: 1 }, sizes.length > 2 && { fontSize: sc(13, k) }]}>{`${x.units} ${words(x.units)}`}</Text>
                            {dd > 0 ? <Text type="micro" color={on ? 'successOnAccent' : 'success'} maxFontSizeMultiplier={1.1} style={{ flexShrink: 0 }}>{`−${dd}%`}</Text> : null}
                          </View>
                          {/* «1 000 ₸ / кесе» 360-та 0,5 px-ке сыймай қалды — бұл жол да оң шегіністі алады (View арқылы: вебте бір жолды Text ені 100%-бен шектеледі),
                              нативте қажет болса кішірейеді */}
                          <View style={sizes.length > 2 ? null : { marginRight: -sc(12, k) }}>
                            <Text type="caption" color={on ? 'dOnAccent' : 'ink2'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.1} style={sizes.length > 2 ? { fontSize: sc(12, k) } : undefined}>{`${money(Math.round(x.price / x.units))} / ${words(1)}`}</Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
              {inst && !ended && !soldOut ? (
                <Pressable testID="offer-installment" onPress={() => onBuy('installment')} scaleTo={0.98} style={[S.row, S.inst, { backgroundColor: c.dSurface }]}>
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
          <Section title={t('Пакетке не кіреді')}>
            <Contents units={size.units} word={(n) => unitWord(raw.unitName, n, lang)} title={contentsTitle} includes={includes} bullets={bullets}
              extra={about && (typeof about !== 'string' || about.trim()) ? <><View style={{ height: 1, backgroundColor: c.line }} /><About about={about} /></> : null} />
          </Section>
          <Section title={t('Қалай қолданылады')}><Steps steps={steps} /></Section>
          {!mine ? <SaveCard price={size.price} old={size.old} units={size.units} /> : null}
          <Section title={t('Орын')}>
            <Place km={vm.km} line={[vm.venueName, branch?.address].filter(Boolean).join(' · ')} open={open} openText={openText}
              canGo={Boolean(branch?.lat && branch?.lng)} onMap={directions} onDirections={directions} onCall={call}
              onVenue={() => router.push({ pathname: '/venue/[slug]', params: { slug: raw.venueSlug } })} />
            {restricted && offerBranches.length > 1 ? (
              <Text type="caption" color="ink2">{tt('Жарамды филиалдар: {0}', [offerBranches.map((b) => b.address).join(', ')])}</Text>
            ) : null}
          </Section>
          {/* Пікірлер: нақтысы жоқ болса — әзірлеуде үлгі пікірлер */}
          <ReviewsV2 data={rv} now={now} rateFrom={(packs.data ?? []).find((p) => p.offerSlug === slug && p.usedAt && p.rated == null)?.id ?? null} />
          <Section title={t('Шарттар')}><Accordion items={terms} /></Section>
          {more.length ? (
            <Section title={tt('{0} басқа пакеттері', [lang === 'kk' ? genitive(vm.venueName) : vm.venueName])} testID="offer-more">
              <VenuePacks list={more} qty={(o) => { const q = / · (\d+) (\S+)$/.exec(o.name); return q ? `${q[1]} ${q[2]}` : o.product; }} />
            </Section>
          ) : null}
          <HelpCard onPress={() => void WebBrowser.openBrowserAsync(isSafeUrl(supportUrl) ? supportUrl : SUPPORT_BOT).catch(() => undefined)} />
        </View> : <View style={{ height: 600 }} />}
        </ParallaxContent>
      </Animated.ScrollView>
      </PullArea>
      </TextScale.Provider>

      {/* Duet: артқа · бөлісу · ♥ — $elevated дөңгелектер 44, арасы 8; ♥ белгісі 20, мөлдірлігі 60% (Figma icon/heart o60) */}
      <ParallaxBar y={px.y} from={barFrom} top={ins.top} title={vm.name} extra={money(size.price)} onBack={goBack} idPrefix="offer" k={k} photo
        actions={[
          { icon: 'share', label: t('Бөлісу'), onPress: shareIt, testID: 'offer-share' },
          { icon: 'heart', label: fav ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу'), onPress: () => toggleFav(slug, !fav), testID: 'offer-fav', selected: fav,
            render: <HeartPop on={fav} size={sc(20, k)} offOpacity={0.6} /> },
        ]} />

      {/* Төменгі панель (Duet «Төменгі панель»): $elevated, жоғарғы жиегі $line 1, шегініс 12/16/34(қауіпсіз аймақ)/16, батырмалар арасы 8; сатып алу кезінде — PayBar */}
      <TextScale.Provider value={k}>
      <View style={[S.bottom, { backgroundColor: c.sheet, borderTopColor: c.line, paddingBottom: padB }]}>
        {mine ? (
          <>
            {ended || soldOut || mine.rebuyClosed ? null : <Button variant="secondary" width="auto" title={t('Тағы алу')} onPress={() => (giftsOn ? setMore(true) : onBuy())} testID="offer-buy-more" />}
            <Button title={mineVm?.planOnly ? t('Жазылу') : t('Қолдану · QR')} onPress={() => { if (mineVm) start(mineVm); }} testID="offer-use" style={{ flex: 1 }} />
          </>
        ) : ended || soldOut ? (
          <Button variant={waiting ? 'secondary' : 'primary'} title={waiting ? t('Хабарлама қосулы') : t('Ашылғанда хабарлау')} onPress={onWait} testID="offer-wait" style={{ flex: 1 }} />
        ) : (
          <>
            <PayBar line={`${size.units} ${unitWord(raw.unitName, size.units, lang)} · ${tt('{0} / {1}', [money(Math.round(size.price / size.units)), vm.unitWord])}`} price={money(size.price)}
              save={size.old && size.old > size.price ? tt('{0} үнем', [money(size.old - size.price)]) : null} onBuy={() => onBuy()} onGift={giftsOn ? onGift : undefined} />
          </>
        )}
      </View>
      </TextScale.Provider>

      {/* Парақтар мен галерея — өту біткен соң ғана орнатылады (бірінші суретті жеңілдету) */}
      {rest ? <>
      {/* Толық экран галерея: «1 / 4», жабу, төменде кіші қаралар */}
      <Modal visible={gallery !== null} animationType="fade" transparent onRequestClose={() => setGallery(null)} statusBarTranslucent>
        <Gallery photos={photos} start={gallery ?? 0} onClose={() => setGallery(null)} />
      </Modal>

      <Sheet open={contact} onClose={() => setContact(false)}>
        <View style={{ gap: sc(10, k) }}>
          <Text type="h2" accessibilityRole="header">{t('Байланыс')}</Text>
          {phones.map((b) => (
            <Pressable key={b.id} onPress={() => void Linking.openURL(`tel:${b.phone}`)} style={[S.contactRow, { backgroundColor: c.dSurface }]}>
              <View style={{ flex: 1 }}><Text type="bodyStrong">{b.phone}</Text><Text type="caption" color="ink2">{b.address}</Text></View>
              <Icon name="chev" size={sc(20, k)} color="ink3" />
            </Pressable>
          ))}
          {!phones.length ? <Text type="body" color="ink2">{t('Мекеме телефонын әлі қоспаған. Мекенжай:')} {branch?.address ?? ''}</Text> : null}
        </View>
      </Sheet>

      {giftsOn ? (
        <Sheet open={moreOpen} onClose={() => setMore(false)}>
          <View style={{ gap: sc(10, k) }} testID="offer-more-menu">
            <Text type="h2" accessibilityRole="header" style={{ marginBottom: sc(4, k) }}>{t('Тағы алу')}</Text>
            <MoreRow icon="bag" title={t('Өзіме алу')} sub={t('Пакет Пакеттерімге қосылады')} onPress={() => pickMore(() => onBuy())} testID="offer-more-self" />
            <MoreRow icon="gift" title={t('Сыйлау')} sub={t('Сілтемені досыңызға жібересіз')} onPress={() => pickMore(onGift)} testID="offer-more-gift" />
          </View>
        </Sheet>
      ) : null}
      <BuySheet open={buy} onClose={() => setBuy(false)} initialMethod={buyMethod} offer={{ slug, name: vm.name, venueName: vm.venueName, venueCity: venue?.city, kind: raw.kind, photo: vm.photo, validDays: raw.validDays, qtyWord: words(size.units), installment: realInst, planOnly: Boolean(raw.rules?.planOnly) }} size={size}
        fromPackId={carryFrom} carry={{ n: left, word: unitWord(raw.unitName, left, lang) }} />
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
  // Төмен (не жоғары) сырғытса — сурет саусақпен бірге жылжып, фон ағарады; жеткілікті тартса не тез сілтесе — жабылады (Патша, 20.12)
  const dy = useSharedValue(0);
  const close = () => onClose();
  const pan = useMemo(() => Gesture.Pan().activeOffsetY([-12, 12]).failOffsetX([-12, 12])
    .onUpdate((e) => { dy.set(e.translationY); })
    .onEnd((e) => {
      if (Math.abs(e.translationY) > 110 || Math.abs(e.velocityY) > 900) {
        dy.set(withTiming(Math.sign(e.translationY || e.velocityY) * height, { duration: 180 }, (done) => { if (done) scheduleOnRN(close); }));
      } else dy.set(withTiming(0, { duration: 200 }));
    }), [height]); // eslint-disable-line react-hooks/exhaustive-deps
  const bgSt = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(dy.get()), [0, height * 0.5], [1, 0.25], 'clamp') }));
  const photoSt = useAnimatedStyle(() => ({ transform: [{ translateY: dy.get() }, { scale: interpolate(Math.abs(dy.get()), [0, height], [1, 0.85], 'clamp') }] }));
  const chromeSt = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(dy.get()), [0, 80], [1, 0], 'clamp') }));
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <View style={{ flex: 1 }} testID="gallery">
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fixed.black }, bgSt]} />
      <GestureDetector gesture={pan}>
      <Animated.View style={[{ flex: 1 }, photoSt]}>
      <FlatList ref={list} data={photos} horizontal pagingEnabled initialScrollIndex={start} getItemLayout={(_, k) => ({ length: width, offset: width * k, index: k })}
        showsHorizontalScrollIndicator={false} keyExtractor={(u, k) => u + k}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => <Image source={{ uri: item }} style={{ width, height }} contentFit="contain" />} />
      </Animated.View>
      </GestureDetector>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, chromeSt]}>
      <View style={[g.head, { top: ins.top + 8 }]}>
        <Text size={15} weight="semibold" style={{ color: fixed.white }}>{`${i + 1} / ${photos.length}`}</Text>
        <Pressable testID="gallery-close" accessibilityLabel={t('Жабу')} onPress={onClose} style={g.close}><Icon name="x" size={22} color="onAccent" /></Pressable>
      </View>
      <View style={[g.thumbs, { bottom: ins.bottom + 16 }]}>
        {photos.map((u, k) => (
          <Pressable key={u + k} accessibilityLabel={`${k + 1}`} onPress={() => { list.current?.scrollToIndex({ index: k, animated: true }); setI(k); }} style={[g.thumb, k === i ? { borderColor: fixed.white } : null]}>
            <Image source={{ uri: u }} style={StyleSheet.absoluteFill} contentFit="cover" />
          </Pressable>
        ))}
      </View>
      </Animated.View>
    </View>
    </GestureHandlerRootView>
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

/** Төлеу блогы «Толық батырма» (Патша бекіткен, 2026-12-26): жоғарыда «4 донер · 1 900 ₸ / донер» 14 medium ink2 + «X ₸ үнем» белгісі (successSoft, 12 bold success),
 *  астында «Төлеу · 7 600 ₸» — бүкіл енге, 52. «Сыйлау» қосулы болса (features.gifts) — батырманың сол жағында, Екінші, ені 96.
 *  «Төлеу» үстінен жұмсақ жылтыр әр 3,2 с сайын өтеді (35-құжат 2.6). */
function PayBar({ line, save, price, onBuy, onGift }: { line: string; save: string | null; price: string; onBuy: () => void; onGift?: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  return (
    <View style={{ flex: 1, gap: sc(PAY.gap, k) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: sc(PAY.line, k), justifyContent: 'space-between', gap: sc(8, k) }} testID="offer-pay-line">
        <Text exact size={14} lineHeight={20} weight="medium" tracking={0} tabular color="ink2" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.1} style={{ flexShrink: 1 }}>{line}</Text>
        {save ? (
          <View style={{ backgroundColor: c.successSoft, borderRadius: sc(11, k), paddingHorizontal: sc(8, k), paddingVertical: sc(3, k), flexShrink: 0 }}>
            <Text exact size={12} lineHeight={15} weight="bold" tracking={0} color="success" numberOfLines={1} maxFontSizeMultiplier={1.1} testID="offer-pay-save">{save}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: sc(8, k) }}>
        {onGift ? <Button variant="secondary" title={t('Сыйлау')} onPress={onGift} testID="offer-gift" style={{ width: sc(96, k), paddingHorizontal: 0 }} /> : null}
        <Shine delay={700} every={3200} style={{ flex: 1, borderRadius: 999 }} color={alpha(fixed.white, 0.32)}>
          <Button title={`${t('Төлеу')} · ${price}`} onPress={onBuy} testID="offer-pay" />
        </Shine>
      </View>
    </View>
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
  return <Animated.View style={[{ height: sc(5, k), borderRadius: 3, backgroundColor: fixed.white }, a]} />;
}

const s = StyleSheet.create({
  // Нүктелер капсуласы тақырыпқа тәуелсіз — фото үстінде күңгірт әйнек (Патша, 2026-12-04: түнде ақ капсула ақ нүктелерді жасырған);
  // мазмұн парағы фотоның үстіне 24 кіретіндіктен нүктелер 24 + 14 жоғары
  dots: { position: 'absolute', bottom: 24 + 14, alignSelf: 'center', backgroundColor: alpha(fixed.dim, 0.55), flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 12 },
  sheet: { marginTop: -24, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 24, paddingBottom: 12, paddingHorizontal: 20, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: { borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
  // Duet өлшем тақтасы: 3 тең, биіктігі 66, бұрышы 16, шегініс 12, аралық 2
  size: { flex: 1, height: 66, borderRadius: 16, padding: 12, gap: 2 },
  sizeTight: { paddingHorizontal: 8 },
  inst: { borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  // Төменгі бөлімдер (v2-a): шетінен 20 (мазмұн парағымен бір сызықта), аралық 12 + әр бөлімнің жоғары шегінісі 20, соңында 32
  blocks: { paddingHorizontal: 20, paddingBottom: 32, gap: 12 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 16, borderRadius: 16 },
  contactRow: { borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
const g = StyleSheet.create({
  head: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: alpha(fixed.white, 0.18), alignItems: 'center', justifyContent: 'center' },
  thumbs: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  thumb: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
});
