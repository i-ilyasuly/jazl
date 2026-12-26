// Жазылым карточкалары — Патша бекіткен дизайн (2026-12-26): Figma «Жазылым карточкасы · Толық жиекті фото», «Тіке бұрыш», жеңіл белгілер.
// Барлық сан — Figma-дағы нүкте × k (k = экран ені / 393, ≤ 1; useCardScale). Карточка ақ (dSurface), бұрышы 16, жұмсақ көлеңкесі бар (cardShadow).
// • row (377×136): фото 128, үсті-асты мен сол жағы шетіне дейін, оң бұрыштары тік; фотода ★ (сол 8, үсті 8) пен 👥 (сол 8, асты 8).
//   Мәтін бағаны (шегініс 12/14) екі шетке тартылған: жоғарғы топ (аралық 4) — [атау 15 Semi Bold + ТОП/Ыстық ОҢ жағында] + ♥ 30; өнім 13;
//   мекеме · км 13; төменгі топ — сол жақта баға 20 Bold (ескі баға жоқ, Патша 2026-12-18); оң жақта −N% үстінде, бір бірлік 12 Medium астында.
// • large (377×285): фото 188, үш жағынан шетіне дейін, төменгі бұрыштары тік; ★ (сол 11, үсті 11), ♥ 28 (дөңгелексіз, ақ сызық; басу аймағы 44), 👥 (сол 11, асты 11).
//   Мәтін (шегініс 12/15, аралық 4): [атау 17 Semi Bold + ТОП/Ыстық оңында] … 0·0·N, −N% оң шетте; өнім · мекеме · км 13 (сыймаса 2-жолға);
//   баға 20 … бір бірлік.
// • ТОП/Ыстық белгісі — әрқашан атаудың ОҢ жағында (Патша, 2026-12-11). Белгілердің фоны ашық, жазуы сол түстің қоюы; карточканың фоны
//   барлық жерде бірдей (бұрын іздеу мен таңдаулыда Ыстық сары, ТОП көк карточка еді).
// • Белгі ережелері (catalog/badges.ts): бюджет row 3 / large 4; артығы мәтінге; рейтинг 4,7+ және ≥10 пікір; «қалды» тек ≤30% қалғанда.
// • Мәтін әріп аралығы −0,6%.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useRef, type ComponentRef } from 'react';
import { Share, StyleSheet, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { api, API_BASE } from '@/api';
import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { trackingFor, type ColorName, alpha, cardShadow, chipShadow, fixed } from '@/theme/tokens';
import { useContextMenu } from '@/ui/ContextMenu';
import { setHeroSource } from '@/ui/HeroFly';
import { Icon } from '@/ui/Icon';
import { haptic } from '@/lib/haptics';
import { useFeature } from '@/lib/features';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { useFavorites, useToggleFavorite } from './favorites';
import { HeartPop } from '@/ui/HeartPop';
import { Shine } from '@/ui/Shine';
import { BUDGET, fmtRating, pickBadges, type BadgeKey, type Scarcity } from './badges';
import { fmtKm, type OfferVM } from './model';
import type { Kind } from './types';

// Duet 04: фото жүктелгенше — warningSoft (тағам, кофе), accentSoft (шаштараз)
export const photoBg: Record<Kind, ColorName> = { food: 'photoTile', coffee: 'photoTile', hair: 'accentSoft' };

/** Карточка масштабы (Патша 2026-12-11): Figma 393 ені бойынша салынған — тар экранда бәрі (мәтін, белгі, фото, шегініс)
 *  бірдей пропорциямен кішірейеді: k = экран ені / 393 (≤ 1). 360-тық телефонда k ≈ 0,92 — Figma-ны телефон еніне
 *  жақындатқандағы көрініспен пиксельге дейін бірдей. */
export function useCardScale() {
  const { width } = useWindowDimensions();
  return Math.min(1, width / 393);
}
/** Figma мәтін өлшемі → нақты fontSize/lineHeight/letterSpacing (Text компонентінің 6 өлшемді шкаласын айналып өтеміз — масштаб бұзылмасын).
 *  Әріп аралығы Figma «А»-дағыдай −0,6%. */
const fz = (size: number, k: number): TextStyle => ({ fontSize: size * k, lineHeight: Math.round(size * 1.21) * k, letterSpacing: trackingFor(size, size * k) });

const cache = new Map<number, ReturnType<typeof makeStyles>>();
function useS() {
  const k = useCardScale();
  let v = cache.get(k);
  if (!v) { v = makeStyles(k); cache.set(k, v); }
  return v;
}

/** «ТОП» — ашық көкте қою көк, «Ыстық» — ашық қызғылт сарыда қою қызғылт сары */
export function PromoTag({ promo }: { promo: OfferVM['promo'] }) {
  const { c } = useTheme();
  const { t } = useT();
  const S = useS();
  if (!promo) return null;
  return (
    <View style={[S.tag, { backgroundColor: promo === 'hot' ? c.orangeSoft : c.promoTopSoft }]}>
      <Text size={12} weight="bold" style={[S.f12, { color: promo === 'hot' ? c.orangeInk : c.promoTop }]}>{promo === 'hot' ? t('Ыстық') : t('ТОП')}</Text>
    </View>
  );
}

/** Жеңілдік: «−23%» (төмен жебе «нашарлады» деп оқылатын, Патша 2026-12-02). Figma «А»: 12 Bold, шегініс 3/8, бұрыш 10 */
export function DiscountPill({ pct }: { pct: number }) {
  const { c } = useTheme();
  const S = useS();
  if (pct <= 0) return null;
  return (
    <Shine style={[S.disc, { backgroundColor: c.successSoft }]}>
      <Text size={12} weight="bold" color="success" style={S.f12}>{`−${pct}%`}</Text>
    </Shine>
  );
}

function People({ n }: { n: number }) {
  const { c, scheme } = useTheme();
  const { tt } = useT();
  const S = useS();
  if (n <= 0) return null;
  return (
    <View style={[S.chip, { backgroundColor: c.elevated, boxShadow: chipShadow(scheme) }]} accessibilityLabel={tt('{0} белсенді пакет', [n])}>
      <Icon name="people" size={S.k * 14} />
      <Text size={12} weight="bold" style={S.f12}>{n}</Text>
    </View>
  );
}

function Photo({ o, style, children, boxRef }: { o: OfferVM; style: StyleProp<ViewStyle>; children?: React.ReactNode; boxRef?: React.Ref<ComponentRef<typeof View>> }) {
  const { c } = useTheme();
  return (
    <View ref={boxRef} collapsable={false} style={[style, { backgroundColor: c[photoBg[o.kind]], overflow: 'hidden' }]}>
      {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} recyclingKey={o.slug} accessibilityIgnoresInvertColors /> : null}
      {/* Ортақ жұмсақ реңк «А» (Патша 2026-12-11): қараңғы фотолар сәл ашылып, тізім біркелкі көрінеді */}
      {o.photo ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.tint]} /> : null}
      {children}
    </View>
  );
}

function Heart({ o, photo }: { o: OfferVM; photo?: boolean }) {
  const { t } = useT();
  const S = useS();
  const favs = useFavorites();
  const toggle = useToggleFavorite();
  const on = favs.has(o.slug);
  // Патша бекіткен «Үлкен» жүрек (2026-12-26): кіші карточкада — 30; үлкенінде — 28, фотоның үстінде дөңгелексіз
  return (
    <Pressable
      testID={`fav-${o.slug}`}
      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')}
      feedback="selection" hitSlop={photo ? 4 : 9} onPress={() => toggle(o.slug, !on)} // басу аймағы ≥ 48 (30 + 9·2; 44 + 4·2)
      style={photo ? S.heartPhoto : S.heartRow}
    >
      <HeartPop on={on} size={(photo ? 28 : 30) * S.k} offOpacity={0.6} photo={photo} />
    </Pressable>
  );
}

const open = (o: OfferVM) => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } });
// Саусақ тиген сәтте (pressIn) ұсыныс бетінің пікірлерін алдын ала жүктеу — бет ашылғанда дайын тұрады (H11 жылдамдық)
const prefetchOffer = (qc: QueryClient, slug: string) => void qc.prefetchQuery({ queryKey: ['reviews', slug], queryFn: () => api.get(`/v1/catalog/reviews?offer=${encodeURIComponent(slug)}`, { auth: false }), staleTime: 60_000 });

/** ★ 4,8 — мекеме рейтингі (суреттің сол үсті; тек 4,7+ және ≥10 пікір — badges.ts) */
function RatingPill({ value }: { value: number }) {
  const { c, scheme } = useTheme();
  const { t } = useT();
  const S = useS();
  return (
    <View style={[S.chip, { backgroundColor: c.elevated, boxShadow: chipShadow(scheme) }]} accessibilityLabel={`${t('Рейтинг')} ${fmtRating(value)}`}>
      <Icon name="starFill" size={S.k * 14} color="yellow" />
      <Text size={12} weight="bold" style={S.f12}>{fmtRating(value)}</Text>
    </View>
  );
}

/** «6 қалды» / «Соңғы 3»: түс + белгіше (сағат 12) + сан — түс жалғыз белгі емес (WCAG 1.4.1). Азы ≤30% ғана көрінеді (badges.ts) */
function ScarcePill({ sc }: { sc: Scarcity }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const S = useS();
  const red = sc.tone === 'red';
  // Duet ережесі: шұғылдық — сары-қоңыр (warning), қызыл тек қате/қауіпке
  const bg = c.warningSoft;
  const fg = c.warning;
  const text = sc.left <= 0 ? t('Таусылды') : red ? tt('Соңғы {0}', [sc.left]) : tt('{0} қалды', [sc.left]);
  return (
    <View style={[S.xPill, { backgroundColor: bg }]}>
      <Icon name="clock" size={S.k * 12} color="warning" />
      <Text size={12} weight="semibold" style={[S.f12, { color: fg }]}>{text}</Text>
    </View>
  );
}

/** «0·0·6» — бірінші жарна 0, үстеме 0, N ай; сары БЕЛГІ тек осы (Патша, 2026-12-01 / 12-06): ашық сарыда қоңыр жазу. Figma: 12 Semi Bold, 3/7 */
function InstPill({ months }: { months: number }) {
  const { c } = useTheme();
  const { tt } = useT();
  const S = useS();
  return (
    <View style={[S.pill, { backgroundColor: c.instSoft }]} accessibilityLabel={tt('Бөліп төлеу · {0} ай', [months])}>
      <Text size={12} weight="semibold" style={[S.f12, { color: c.yellowInk }]}>{`0·0·${months}`}</Text>
    </View>
  );
}

/** Бюджетке сыймаған белгілер — қарапайым мәтін жолы: «★ 4,8 (96) · 2 белсенді пакет · 0·0·6» (12 Medium) */
function PlainLine({ o, keys }: { o: OfferVM; keys: BadgeKey[] }) {
  const { tt } = useT();
  const S = useS();
  const bits: string[] = [];
  if (keys.includes('rating') && o.rating != null) bits.push(`★ ${fmtRating(o.rating)} (${o.reviews})`);
  if (keys.includes('active')) bits.push(tt('{0} белсенді пакет', [o.active]));
  if (!bits.length) return null;
  return <Text size={12} weight="medium" color="ink3" style={S.f12}>{bits.join(' · ')}</Text>;
}

/** Суреттің сол асты: «қалды» және/немесе 👥 (қолжетімділік аймағы). Кішкентай карточкада орын аз — «қалды» басым */
function PhotoBottom({ o, shown, sc, both, style }: { o: OfferVM; shown: BadgeKey[]; sc: Scarcity | null; both: boolean; style: StyleProp<ViewStyle> }) {
  const showSc = shown.includes('scarce') && sc;
  const showAct = shown.includes('active') && (both || !showSc);
  if (!showSc && !showAct) return null;
  return (
    <View style={style}>
      {showSc ? <ScarcePill sc={sc} /> : null}
      {showAct ? <People n={o.active} /> : null}
    </View>
  );
}

// inVenue — мекеме бетінде: мекеме атауының орнына «30 күн жарамды», филиал шегі мен «N адам алды»; мекеме рейтингі беттің өзінде тұр, қайталанбайды.
// top — «Ең көп алынады» белгісі, branches — пакет жарамды филиал саны (бәрінде жарамды болса — null).
type InVenue = { top: boolean; branches: number | null };
export const OfferCard = memo(function OfferCard({ o, variant = 'row', inVenue, preview }: { o: OfferVM; variant?: 'row' | 'large'; inVenue?: InVenue; preview?: boolean }) {
  const { c, scheme } = useTheme();
  const { t, tt } = useT();
  const S = useS();
  const qc = useQueryClient();
  const box = useRef<ComponentRef<typeof View>>(null);
  const photo = useRef<ComponentRef<typeof View>>(null);
  // 35-құжат 3.9: фотоның экрандағы орнын есте сақтап, ұсыныс бетінде сол жерден «ұшырамыз» (ui/HeroFly)
  const go = () => {
    const n = photo.current;
    if (preview || !o.photo || !n) { open(o); return; }
    n.measureInWindow((x, y, w, h) => { if (w > 0 && o.photo) setHeroSource({ slug: o.slug, uri: o.photo, x, y, w, h, r: large ? [S.photoR, S.photoR, 0, 0] : [S.photoR, 0, 0, S.photoR] }); open(o); });
  };
  const menu = useContextMenu();
  const toggle = useToggleFavorite();
  // 35-құжат 3.3: ұзақ басқанда — iOS контекст мәзірі (карточка көтеріледі, жанында әрекеттер)
  const onLong = preview ? undefined : () => {
    haptic.light(); // iOS мәзіріндегідей жұмсақ «тық» (бұрын medium — тым қатты)
    const fav = Boolean(qc.getQueryData<Set<string>>(['favorites'])?.has(o.slug)); // карточка ♥ күйіне жазылмаймыз — тізім қайта салынбасын
    menu(box.current, <OfferCard o={o} variant={variant} inVenue={inVenue} preview />, [
      { label: t('Ашу'), icon: 'arrow', onPress: () => open(o), testID: 'ctx-open' },
      { label: fav ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу'), icon: fav ? 'heartFill' : 'heart', onPress: () => toggle(o.slug, !fav), testID: 'ctx-fav' },
      { label: t('Бөлісу'), icon: 'share', onPress: () => { void Share.share({ message: `${o.name} — ${o.venueName}, ${money(o.price)}\n${API_BASE}/o/${o.slug}` }).catch(() => undefined); }, testID: 'ctx-share' },
      ...(inVenue ? [] : [{ label: t('Мекеме беті'), icon: 'store' as const, onPress: () => router.push({ pathname: '/venue/[slug]', params: { slug: o.venueSlug } }), testID: 'ctx-venue' }]),
    ]);
  };
  const limit = inVenue?.branches ? (inVenue.branches === 1 ? t('Тек 1 филиалда') : tt('{0} филиалда', [inVenue.branches])) : null;
  const bought = inVenue ? [limit, o.sold > 0 ? tt('{0} адам алды', [o.sold]) : null].filter(Boolean).join(' · ') : '';
  const where = inVenue ? tt('{0} күн жарамды', [o.validDays]) : [o.venueName, o.km !== null ? fmtKm(o.km) : null].filter(Boolean).join(' · ');
  const label = [o.name, o.product, where, bought, money(o.price)].filter(Boolean).join('. ');
  const large = variant === 'large';
  const pk = pickBadges(inVenue ? { ...o, rating: null, active: 0 } : o, large ? BUDGET.large : BUDGET.row);
  const has = (k: BadgeKey) => pk.shown.includes(k);
  const instOn = useFeature('installment'); // «0·0·N» — бөліп төлеу қосулы болса ғана
  const instMonths = instOn && o.installment?.length ? Math.max(...o.installment) : 0;
  const rating = has('rating') && o.rating != null ? <View style={large ? S.photoTLL : S.photoTL}><RatingPill value={o.rating} /></View> : null;
  const unit = tt('{0} / {1}', [money(o.unitPrice), o.unitWord]);
  const pressProps = {
    testID: preview ? undefined : `${inVenue ? 'venue-offer' : 'offer'}-${o.slug}`, accessibilityLabel: label, accessibilityActions: [{ name: 'longpress', label: t('Мәзір') }],
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => { if (e.nativeEvent.actionName === 'longpress') onLong?.(); },
    onPressIn: () => prefetchOffer(qc, o.slug), onPress: go, onLongPress: onLong, delayLongPress: 350, scaleTo: 0.98,
  };
  // Атау + ТОП/Ыстық — белгі әрқашан атаудың ОҢ жағында (Патша 2026-12-11)
  const title = (size: 15 | 17) => (
    <View style={S.nameRow}>
      <Text size={size} weight="semibold" numberOfLines={2} style={[size === 15 ? S.f15 : S.f17, S.shrink]}>{o.name}</Text>
      {has('hero') ? <PromoTag promo={o.promo} /> : null}
    </View>
  );
  if (large) {
    // Үлкен (377×285): фото 188, шетіне дейін → мәтін: [атау + белгі] … −N%; өнім · мекеме · км; баға … бір бірлік
    // Ескі баға көрсетілмейді: жеңілдік % пен бір бірлік бағасы сол ақпаратты береді (Патша, 2026-12-18)
    return (
      <View ref={box} collapsable={false}>
        <Pressable {...pressProps} style={[S.card, { backgroundColor: c.dSurface, boxShadow: cardShadow(scheme) }]}>
          <Photo o={o} style={S.largePhoto} boxRef={photo}>
            {rating}
            <View style={S.heartL}><Heart o={o} photo /></View>
            <PhotoBottom o={o} shown={pk.shown} sc={pk.scarcity} both style={S.photoBottomL} />
          </Photo>
          <View style={S.largeText}>
            <View style={S.largeHead}>
              {title(17)}
              {has('inst') && instMonths ? <InstPill months={instMonths} /> : null}
              {has('discount') ? <DiscountPill pct={o.discount} /> : null}
            </View>
            <Text size={13} color="ink2" numberOfLines={2} style={S.f13}>{`${o.product} · ${where}`}</Text>
            <PlainLine o={o} keys={pk.plain} />
            <View style={S.largePrice}>
              <View style={S.largePrices}>
                <Text size={20} weight="bold" style={S.f20}>{money(o.price)}</Text>
              </View>
              <Text size={12} weight="medium" color="ink2" numberOfLines={2} style={[S.f12, S.unit]}>{unit}</Text>
            </View>
          </View>
        </Pressable>
      </View>
    );
  }
  // Кіші (377×136): фото 128, карточканың бар биіктігінде | мәтін бағаны (екі шетке): жоғарыда атау + ♥, өнім, мекеме; төменде баға … −N%/бір бірлік
  // Ескі баға алынды, карточка 156 → 136 (Патша, 2026-12-18)
  return (
    <View ref={box} collapsable={false}>
      <Pressable {...pressProps} style={[S.card, S.row, { backgroundColor: c.dSurface, boxShadow: cardShadow(scheme) }]}>
        <Photo o={o} style={S.rowPhoto} boxRef={photo}>
          {rating}
          <PhotoBottom o={o} shown={pk.shown} sc={pk.scarcity} both={false} style={S.photoBottom} />
        </Photo>
        <View style={S.rowBody}>
          <View style={S.rowTop}>
            {inVenue?.top ? <View style={[S.tag, S.tagTop, { backgroundColor: c.surface2 }]}><Text size={12} weight="semibold" style={S.f12}>{t('Ең көп алынады')}</Text></View> : null}
            <View style={S.titleLine}>
              {title(15)}
              <Heart o={o} />
            </View>
            <Text size={13} color="ink2" numberOfLines={1} style={S.f13}>{o.product}</Text>
            <Text size={13} color="ink3" numberOfLines={1} style={S.f13}>{where}</Text>
            {bought ? <Text size={12} weight="medium" color="ink3" numberOfLines={2} style={S.f12}>{bought}</Text> : <PlainLine o={o} keys={pk.plain} />}
          </View>
          <View style={S.rowBottom}>
            <View style={S.rowPrices}>
              <Text size={20} weight="bold" style={S.f20}>{money(o.price)}</Text>
            </View>
            {/* Оң баған: −N% үстінде, бір бірлік астында; бір бірлік сыймаса — екі жолға бөлінеді, шетке шықпайды */}
            <View style={S.rowRight}>
              {/* «0·0·N» — жасыл жеңілдік белгісінің сол жағында (Патша, 20.12) */}
              {(has('inst') && instMonths) || has('discount') ? (
                <View style={S.pills}>
                  {has('inst') && instMonths ? <InstPill months={instMonths} /> : null}
                  {has('discount') ? <DiscountPill pct={o.discount} /> : null}
                </View>
              ) : null}
              <Text size={12} weight="medium" color="ink2" numberOfLines={2} style={[S.f12, S.unitR]}>{unit}</Text>
            </View>
          </View>
        </View>
      </Pressable>
    </View>
  );
});

const z = (n: number, k: number) => Math.round(n * k * 2) / 2;
function makeStyles(k: number) {
  const st = StyleSheet.create({
    card: { borderRadius: z(16, k) }, // overflow қойылмайды: көлеңкесі кесілмейді, сыртқы бұрышын фотоның өзі дөңгелектейді
    shrink: { flexShrink: 1 },
    pills: { flexDirection: 'row', alignItems: 'center', gap: z(6, k) },
    nameRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: z(6, k) },
    // Үлкен (377×285): фото үш жағынан шетіне дейін, төменгі бұрыштары тік
    largePhoto: { height: z(188, k), borderTopLeftRadius: z(16, k), borderTopRightRadius: z(16, k) },
    largeText: { paddingHorizontal: z(15, k), paddingVertical: z(12, k), gap: z(4, k) },
    largeHead: { flexDirection: 'row', alignItems: 'center', gap: z(8, k), minHeight: z(21, k) },
    largePrice: { flexDirection: 'row', alignItems: 'flex-end', gap: z(8, k), paddingTop: z(4, k) },
    largePrices: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: z(8, k) },
    unit: { flexShrink: 1, textAlign: 'right' },
    // Жүрек басу аймағының (44) ортасында: көрінетін жүрек ★ белгісімен бір биіктікте, оң шеттен ~13
    heartL: { position: 'absolute', top: 0, right: 0 },
    heartPhoto: { width: z(44, k), height: z(44, k), alignItems: 'center', justifyContent: 'center' },
    photoTLL: { position: 'absolute', left: z(11, k), top: z(11, k) },
    photoBottomL: { position: 'absolute', left: z(11, k), bottom: z(11, k), flexDirection: 'row', alignItems: 'center', gap: z(6, k) },
    // Кіші (377×136): фото сол жақта, үсті-асты шетіне дейін, оң бұрыштары тік
    row: { flexDirection: 'row' },
    rowPhoto: { width: z(128, k), minHeight: z(136, k), alignSelf: 'stretch', borderTopLeftRadius: z(16, k), borderBottomLeftRadius: z(16, k) },
    rowBody: { flex: 1, minHeight: z(136, k), paddingVertical: z(12, k), paddingHorizontal: z(14, k), justifyContent: 'space-between', gap: z(10, k) },
    rowTop: { gap: z(4, k) },
    titleLine: { flexDirection: 'row', alignItems: 'center', gap: z(6, k), minHeight: z(22, k) },
    // 30-дық жүрек атау жолын (22) биіктетпейді, көрінетін шеті −N% белгісімен бір сызықта
    heartRow: { width: z(30, k), height: z(30, k), marginVertical: z(-4, k), marginRight: z(-4, k), alignItems: 'center', justifyContent: 'center' },
    rowBottom: { flexDirection: 'row', alignItems: 'flex-end', gap: z(8, k) },
    rowPrices: { flexShrink: 0 },
    rowRight: { flex: 1, alignItems: 'flex-end', gap: z(4, k) },
    unitR: { textAlign: 'right' },
    photoTL: { position: 'absolute', left: z(8, k), top: z(8, k) },
    photoBottom: { position: 'absolute', left: z(8, k), bottom: z(8, k), flexDirection: 'row', alignItems: 'center', gap: z(6, k) },
    // Белгілер: ТОП/Ыстық — бұрыш 8, 3/8; −N% — бұрыш 11, 3/8; 👥/★ — ақ, бұрыш 12, 4/9/4/7
    tag: { borderRadius: z(8, k), paddingHorizontal: z(8, k), paddingVertical: z(3, k) },
    tagTop: { alignSelf: 'flex-start' },
    disc: { borderRadius: z(11, k), paddingHorizontal: z(8, k), paddingVertical: z(3, k) },
    pill: { borderRadius: z(8, k), paddingHorizontal: z(7, k), paddingVertical: z(3, k) },
    chip: { flexDirection: 'row', alignItems: 'center', gap: z(4, k), borderRadius: z(12, k), paddingLeft: z(7, k), paddingRight: z(9, k), paddingVertical: z(4, k) },
    xPill: { flexDirection: 'row', alignItems: 'center', gap: z(4, k), borderRadius: z(8, k), paddingLeft: z(5, k), paddingRight: z(7, k), paddingVertical: z(3, k) },
  });
  return { ...st, k, photoR: z(16, k), f12: fz(12, k), f13: fz(13, k), f15: fz(15, k), f17: fz(17, k), f20: fz(20, k) };
}

const s = StyleSheet.create({
  tint: { backgroundColor: alpha(fixed.white, 0.08) },
});
