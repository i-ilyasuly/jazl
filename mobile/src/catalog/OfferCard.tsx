// Жазылым карточкалары (Figma 03 «Карточкалар» 1Г/2Г + «3Д · Белгі ережелері», Патша мақұлдаған 2026-12-06).
// • large — «Тығыз шет»: шегініс 8, бұрыш 16, фото 168 биік (бұрыш 16). Үстінде: атау + [ТОП/Ыстық] ОҢ жағында; фотода: ★ рейтинг (сол үсті),
//   ♥ (оң үсті), «қалды»/👥 (сол асты). Астында: өнім · мекеме · км; баға 20 Bold + ескі баға + −N%; бір бірлік бағасы.
// • Масштаб (Патша 2026-12-11): барлық өлшем × k = экран ені / 393 (≤ 1) — Figma-ны телефон еніне жақындатқандағыдай (useCardScale).
// • row — «Атауы оңда, сурет үлкен»: шегініс 8, бұрыш 16, фото 120 × (дене биіктігі), бұрыш 16 (карточкамен бірдей). Оң жақта: [ТОП/Ыстық] СОЛ жағында + атау, ♥;
//   өнім, мекеме · км; бөліп төлеу; ескі баға + −N%, баға, бір бірлік. Фотода: ★ (сол үсті), «қалды»/👥 (сол асты).
// • Белгі ережелері (catalog/badges.ts): бюджет row 3 / large 4; артығы мәтінге; рейтинг 4,7+ және ≥10 пікір; «қалды» тек ≤30% қалғанда;
//   сары түс — тек «0·0·6»; барлық белгі бұрышы 8.
// Фон: қалыпты және «Ыстық» — surface, «ТОП» — topCard (көк) (Патша 2026-12-11). Белгі мәтіні: Ыстық — orangeInk, ТОП — promoBlue.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useRef, type ComponentRef } from 'react';
import { Share, StyleSheet, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { api, API_BASE } from '@/api';
import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { useContextMenu } from '@/ui/ContextMenu';
import { setHeroSource } from '@/ui/HeroFly';
import { Icon } from '@/ui/Icon';
import { haptic } from '@/lib/haptics';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';
import { useFavorites, useToggleFavorite } from './favorites';
import { HeartPop } from '@/ui/HeartPop';
import { Shine } from '@/ui/Shine';
import { BUDGET, fmtRating, pickBadges, type BadgeKey, type Scarcity } from './badges';
import { fmtKm, type OfferVM } from './model';
import type { Kind } from './types';

export const photoBg: Record<Kind, ColorName> = { food: 'orangeSoft', coffee: 'photoPeach', hair: 'violetSoft' };

// Патша 2026-12-11: түсті фон тек «ТОП»-та; «Ыстық» карточка ақ, тек белгісі түсті — тізім тынышталады
function cardBg(o: OfferVM): ColorName { return o.promo === 'top' ? 'topCard' : 'surface'; }

/** Карточка масштабы (Патша 2026-12-11): Figma 393 ені бойынша салынған — тар экранда бәрі (мәтін, белгі, фото, шегініс)
 *  бірдей пропорциямен кішірейеді: k = экран ені / 393 (≤ 1). 360-тық телефонда k ≈ 0,92 — Figma-ны телефон еніне
 *  жақындатқандағы көрініспен пиксельге дейін бірдей. */
export function useCardScale() {
  const { width } = useWindowDimensions();
  return Math.min(1, width / 393);
}
/** Figma мәтін өлшемі → нақты fontSize/lineHeight (Text компонентінің 6 өлшемді шкаласын айналып өтеміз — масштаб бұзылмасын).
 *  Әріп аралығы 0: Figma 03 «1Д / 2Д / 3Д» карточкаларында барлық мәтін 0% (беттердегі жалпы −0,6% мұнда қолданылмайды). */
const fz = (size: number, k: number): TextStyle => ({ fontSize: size * k, lineHeight: Math.round(size * 1.21) * k, letterSpacing: 0 });

const cache = new Map<number, ReturnType<typeof makeStyles>>();
function useS() {
  const k = useCardScale();
  let v = cache.get(k);
  if (!v) { v = makeStyles(k); cache.set(k, v); }
  return v;
}

export function PromoTag({ promo }: { promo: OfferVM['promo'] }) {
  const { c } = useTheme();
  const { t } = useT();
  const S = useS();
  if (!promo) return null;
  return (
    <View style={[S.tag, { backgroundColor: promo === 'hot' ? c.orangeInk : c.promoBlue }]}>
      <Text size={12} weight="bold" style={[S.f12, { color: c.onAccent }]}>{promo === 'hot' ? t('Ыстық') : t('ТОП')}</Text>
    </View>
  );
}

/** Жеңілдік: «−23%» (төмен жебе «нашарлады» деп оқылатын, Патша 2026-12-02). Figma: 12 Semi Bold, шегініс 3/7, бұрыш 8 */
export function DiscountPill({ pct }: { pct: number }) {
  const { c } = useTheme();
  const S = useS();
  if (pct <= 0) return null;
  return (
    <Shine style={[S.pill, { backgroundColor: c.greenSoft }]}>
      <Text size={12} weight="semibold" color="greenInk" style={S.f12}>{`−${pct}%`}</Text>
    </Shine>
  );
}

function People({ n }: { n: number }) {
  const { c } = useTheme();
  const { tt } = useT();
  const S = useS();
  if (n <= 0) return null;
  return (
    <View style={[S.chip, { backgroundColor: c.surface }]} accessibilityLabel={tt('{0} белсенді пакет', [n])}>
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
  // Кішкентай карточкада: Figma «Жүрек» 29×36, белгіше 30 (сызығы ~19). Фото үстінде (Патша 2026-12-11): ақ жиекті, іші мөлдір қараңғы, 26
  const icon = photo ? <HeartPop on={on} size={26 * S.k} photo /> : <HeartPop on={on} size={30 * S.k} offColor="ink" />;
  return (
    <Pressable
      testID={`fav-${o.slug}`}
      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')}
      feedback="selection" hitSlop={12} onPress={() => toggle(o.slug, !on)}
      style={photo ? S.heartPhoto : S.heartRow}
    >
      {icon}
    </Pressable>
  );
}

const open = (o: OfferVM) => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } });
// Саусақ тиген сәтте (pressIn) ұсыныс бетінің пікірлерін алдын ала жүктеу — бет ашылғанда дайын тұрады (H11 жылдамдық)
const prefetchOffer = (qc: QueryClient, slug: string) => void qc.prefetchQuery({ queryKey: ['reviews', slug], queryFn: () => api.get(`/v1/catalog/reviews?offer=${encodeURIComponent(slug)}`, { auth: false }), staleTime: 60_000 });

/** ★ 4,8 — мекеме рейтингі (суреттің сол үсті; тек 4,7+ және ≥10 пікір — badges.ts) */
function RatingPill({ value }: { value: number }) {
  const { c } = useTheme();
  const { t } = useT();
  const S = useS();
  return (
    <View style={[S.chip, { backgroundColor: c.surface }]} accessibilityLabel={`${t('Рейтинг')} ${fmtRating(value)}`}>
      <Icon name="starFill" size={S.k * 14} />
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
  const bg = red ? c.redSoft : c.orangeSoft;
  const fg = red ? c.dangerText : c.orangeInk;
  const text = sc.left <= 0 ? t('Таусылды') : red ? tt('Соңғы {0}', [sc.left]) : tt('{0} қалды', [sc.left]);
  return (
    <View style={[S.xPill, { backgroundColor: bg }]}>
      <Icon name="clock" size={S.k * 12} color={red ? 'dangerText' : 'orangeInk'} />
      <Text size={12} weight="semibold" style={[S.f12, { color: fg }]}>{text}</Text>
    </View>
  );
}

/** «0·0·6» — бірінші жарна 0, үстеме 0, N ай; сары түс тек осы белгі үшін (Патша, 2026-12-01 / 12-06). Figma: 12 Semi Bold, 3/7 */
function InstPill({ months }: { months: number }) {
  const { c } = useTheme();
  const { tt } = useT();
  const S = useS();
  return (
    <View style={[S.pill, { backgroundColor: c.yellow, alignSelf: 'flex-start' }]} accessibilityLabel={tt('Бөліп төлеу · {0} ай', [months])}>
      <Text size={12} weight="semibold" style={[S.f12, { color: '#121211' }]}>{`0·0·${months}`}</Text>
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
  if (keys.includes('inst') && o.installment?.length) bits.push(`0·0·${Math.max(...o.installment)}`);
  if (!bits.length) return null;
  return <Text size={12} weight="medium" color="ink3" style={S.f12}>{bits.join(' · ')}</Text>;
}

/** Суреттің сол асты: «қалды» және/немесе 👥 (қолжетімділік аймағы). Кішкентай карточкада орын аз — «қалды» басым */
function PhotoBottom({ o, shown, sc, both }: { o: OfferVM; shown: BadgeKey[]; sc: Scarcity | null; both: boolean }) {
  const S = useS();
  const showSc = shown.includes('scarce') && sc;
  const showAct = shown.includes('active') && (both || !showSc);
  if (!showSc && !showAct) return null;
  return (
    <View style={S.photoBottom}>
      {showSc ? <ScarcePill sc={sc} /> : null}
      {showAct ? <People n={o.active} /> : null}
    </View>
  );
}

// inVenue — мекеме бетінде: мекеме атауының орнына «30 күн жарамды» (Figma 12)
// Патша, 2026-12-01: Figma 03 «1Б / 2Б · Атауы жоғарыда» — негізгі: атау, ТОП/Ыстық белгісі және жеңілдік фотоның үстінде; ♥ фото бұрышында.
export const OfferCard = memo(function OfferCard({ o, variant = 'row', inVenue, preview }: { o: OfferVM; variant?: 'row' | 'large'; inVenue?: boolean; preview?: boolean }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const S = useS();
  const qc = useQueryClient();
  const box = useRef<ComponentRef<typeof View>>(null);
  const photo = useRef<ComponentRef<typeof View>>(null);
  // 35-құжат 3.9: фотоның экрандағы орнын есте сақтап, ұсыныс бетінде сол жерден «ұшырамыз» (ui/HeroFly)
  const go = () => {
    const n = photo.current;
    if (preview || !o.photo || !n) { open(o); return; }
    n.measureInWindow((x, y, w, h) => { if (w > 0 && o.photo) setHeroSource({ slug: o.slug, uri: o.photo, x, y, w, h, r: 16 }); open(o); });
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
  const where = inVenue ? tt('{0} күн жарамды', [o.validDays]) : [o.venueName, o.km !== null ? fmtKm(o.km) : null].filter(Boolean).join(' · ');
  const label = `${o.name}. ${o.product}. ${where}. ${money(o.price)}`;
  const pk = pickBadges(o, variant === 'large' ? BUDGET.large : BUDGET.row);
  const has = (k: BadgeKey) => pk.shown.includes(k);
  const instMonths = o.installment?.length ? Math.max(...o.installment) : 0;
  const rating = has('rating') && o.rating != null ? <View style={S.photoTL}><RatingPill value={o.rating} /></View> : null;
  const unit = tt('{0} / {1}', [money(o.unitPrice), o.unitWord]);
  if (variant === 'large') {
    // Figma 03 «2Д»: шегініс 8, аралық 10; тақырып (6/8/0/8) 17 Semi Bold + [ТОП/Ыстық] оңда; фото 168; мәтін (0/8/4/8, аралық 6):
    // мета 13, қарапайым белгілер 12, 0·0·6, баға жолы — баға 20 Bold + ескі баға 13 + −N% (ортасымен), бір бірлік 12 Medium оң жақта.
    return (
      <View ref={box} collapsable={false}>
      <Pressable testID={preview ? undefined : `offer-${o.slug}`} accessibilityLabel={label} accessibilityActions={[{ name: 'longpress', label: t('Мәзір') }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'longpress') onLong?.(); }} onPressIn={() => prefetchOffer(qc, o.slug)} onPress={go} onLongPress={onLong} delayLongPress={350} scaleTo={0.98} style={[S.card, S.large, { backgroundColor: c[cardBg(o)] }]}>
        <View style={S.largeHead}>
          <Text size={17} weight="semibold" numberOfLines={2} style={[S.f17, { flexShrink: 1 }]}>{o.name}</Text>
          {has('hero') ? <PromoTag promo={o.promo} /> : null}
        </View>
        <Photo o={o} style={S.largePhoto} boxRef={photo}>
          {rating}
          <View style={S.heartL}><Heart o={o} photo /></View>
          <PhotoBottom o={o} shown={pk.shown} sc={pk.scarcity} both />
        </Photo>
        <View style={S.largeText}>
          <Text size={13} color="ink2" numberOfLines={2} style={S.f13}>{`${o.product} · ${where}`}</Text>
          <PlainLine o={o} keys={pk.plain} />
          {has('inst') && instMonths ? <InstPill months={instMonths} /> : null}
          <View style={S.largePrice}>
            <View style={S.priceRow}>
              <Text size={20} weight="bold" style={S.f20}>{money(o.price)}</Text>
              {o.oldPrice > o.price ? <Strike size={13} textStyle={S.f13}>{money(o.oldPrice)}</Strike> : null}
              {has('discount') ? <DiscountPill pct={o.discount} /> : null}
            </View>
            <Text size={12} weight="medium" color="ink2" numberOfLines={1} style={[S.f12, S.unit]}>{unit}</Text>
          </View>
        </View>
      </Pressable>
      </View>
    );
  }
  // Figma 03 «1Д»: шегініс 8, аралық 12; фото 120 × дене биіктігі (бұрыш 16); дене аралығы 8: атау жолы (белгі + 17 Semi Bold, ♥ 29×36) →
  // мәтін (13 + 13, аралық 2, қарапайым белгілер 12) → 0·0·6 → баға жолы (ескі баға + −N%, баға 20 Bold; бір бірлік 12 Medium оң-төменде).
  return (
    <View ref={box} collapsable={false}>
    <Pressable testID={preview ? undefined : `offer-${o.slug}`} accessibilityLabel={label} accessibilityActions={[{ name: 'longpress', label: t('Мәзір') }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'longpress') onLong?.(); }} onPressIn={() => prefetchOffer(qc, o.slug)} onPress={go} onLongPress={onLong} delayLongPress={350} scaleTo={0.98} style={[S.card, S.row, { backgroundColor: c[cardBg(o)] }]}>
      <Photo o={o} style={S.rowPhoto} boxRef={photo}>
        {rating}
        <PhotoBottom o={o} shown={pk.shown} sc={pk.scarcity} both={false} />
      </Photo>
      <View style={S.rowBody}>
        {/* Кішкентай карточкада басты белгі атаудың СОЛ жағында; ♥ — карточканың оң-үстінде */}
        <View style={S.titleLine}>
          <View style={S.titleRow}>
            {has('hero') ? <View style={S.heroBox}><PromoTag promo={o.promo} /></View> : null}
            <Text size={17} weight="semibold" numberOfLines={3} style={[S.f17, { flexShrink: 1 }]}>{o.name}</Text>
          </View>
          <Heart o={o} />
        </View>
        <View style={S.meta}>
          <Text size={13} color="ink2" numberOfLines={1} style={S.f13}>{o.product}</Text>
          <Text size={13} color="ink3" numberOfLines={1} style={S.f13}>{where}</Text>
          <PlainLine o={o} keys={pk.plain} />
        </View>
        {has('inst') && instMonths ? <InstPill months={instMonths} /> : null}
        {/* Бір бірлік бағасы сыймаса — бағаның астына түседі (бұрын карточка шетінен шығып кететін) */}
        <View style={S.rowPrice}>
          <View style={S.prices}>
            {o.oldPrice > o.price || has('discount') ? (
              <View style={S.priceSmall}>
                {o.oldPrice > o.price ? <Strike size={13} textStyle={S.f13}>{money(o.oldPrice)}</Strike> : null}
                {has('discount') ? <DiscountPill pct={o.discount} /> : null}
              </View>
            ) : null}
            <Text size={20} weight="bold" style={S.f20}>{money(o.price)}</Text>
          </View>
          <Text size={12} weight="medium" color="ink2" numberOfLines={1} style={[S.f12, S.unit]}>{unit}</Text>
        </View>
      </View>
    </Pressable>
    </View>
  );
});

const z = (n: number, k: number) => Math.round(n * k * 2) / 2;
function makeStyles(k: number) {
  const st = StyleSheet.create({
    card: { borderRadius: z(16, k), boxShadow: '0 4px 16px rgba(0,0,0,0.04)' },
    large: { padding: z(8, k), gap: z(10, k) },
    largeHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: z(6, k), paddingHorizontal: z(8, k), paddingTop: z(6, k) },
    largePhoto: { height: z(168, k), borderRadius: z(16, k) },
    largeText: { paddingHorizontal: z(8, k), paddingBottom: z(4, k), gap: z(6, k) },
    largePrice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: z(8, k) },
    row: { flexDirection: 'row', padding: z(8, k), gap: z(12, k) },
    rowPhoto: { width: z(120, k), alignSelf: 'stretch', borderRadius: z(16, k) },
    rowBody: { flex: 1, gap: z(8, k) },
    titleLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: z(6, k), minHeight: z(36, k) },
    titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: z(6, k), flexShrink: 1, flex: 1 },
    heroBox: { height: z(21, k), justifyContent: 'center' },
    meta: { gap: z(2, k) },
    rowPrice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', rowGap: z(2, k), columnGap: z(8, k), marginTop: 'auto' },
    prices: { gap: z(2, k) },
    priceRow: { flexDirection: 'row', alignItems: 'center', gap: z(8, k) },
    priceSmall: { flexDirection: 'row', alignItems: 'center', gap: z(6, k) },
    unit: { marginLeft: 'auto', flexShrink: 1 },
    tag: { borderRadius: z(8, k), paddingHorizontal: z(7, k), paddingVertical: z(2, k) },
    pill: { borderRadius: z(8, k), paddingHorizontal: z(7, k), paddingVertical: z(3, k) },
    chip: { flexDirection: 'row', alignItems: 'center', gap: z(4, k), borderRadius: z(8, k), paddingLeft: z(7, k), paddingRight: z(8, k), paddingVertical: z(4, k) },
    xPill: { flexDirection: 'row', alignItems: 'center', gap: z(4, k), borderRadius: z(8, k), paddingLeft: z(5, k), paddingRight: z(7, k), paddingVertical: z(3, k) },
    heartRow: { width: z(29, k), height: z(36, k), marginRight: -z(1, k), alignItems: 'center', justifyContent: 'center' },
    heartPhoto: { width: z(36, k), height: z(36, k), alignItems: 'center', justifyContent: 'center' },
    heartL: { position: 'absolute', right: z(1, k), top: z(3, k) },
    photoTL: { position: 'absolute', left: z(8, k), top: z(8, k) },
    photoBottom: { position: 'absolute', left: z(8, k), bottom: z(8, k), flexDirection: 'row', alignItems: 'center', gap: z(6, k) },
  });
  return { ...st, k, f12: fz(12, k), f13: fz(13, k), f17: fz(17, k), f20: fz(20, k) };
}

const s = StyleSheet.create({
  tint: { backgroundColor: 'rgba(255,255,255,0.08)' },
});
