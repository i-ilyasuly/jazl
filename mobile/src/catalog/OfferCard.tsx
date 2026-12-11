// Жазылым карточкалары (Figma 03 «Карточкалар» 1Г/2Г + «3Д · Белгі ережелері», Патша мақұлдаған 2026-12-06).
// • large — «Тығыз шет»: шегініс 8, бұрыш 16, фото 168 биік (бұрыш 16). Үстінде: атау + [ТОП/Ыстық] ОҢ жағында; фотода: ★ рейтинг (сол үсті),
//   ♥ (оң үсті), «қалды»/👥 (сол асты). Астында: өнім · мекеме · км; баға 20 Bold + ескі баға + −N%; бір бірлік бағасы.
// • row — «Атауы оңда, сурет үлкен»: шегініс 8, бұрыш 16, фото 120 × (дене биіктігі), бұрыш 16 (карточкамен бірдей). Оң жақта: [ТОП/Ыстық] СОЛ жағында + атау, ♥;
//   өнім, мекеме · км; бөліп төлеу; ескі баға + −N%, баға, бір бірлік. Фотода: ★ (сол үсті), «қалды»/👥 (сол асты).
// • Белгі ережелері (catalog/badges.ts): бюджет row 3 / large 4; артығы мәтінге; рейтинг 4,7+ және ≥10 пікір; «қалды» тек ≤30% қалғанда;
//   сары түс — тек «0·0·6»; барлық белгі бұрышы 8.
// Фон: қалыпты және «Ыстық» — surface, «ТОП» — topCard (көк) (Патша 2026-12-11). Белгі мәтіні: Ыстық — orangeInk, ТОП — promoBlue.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useRef, type ComponentRef } from 'react';
import { Share, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';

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

export function PromoTag({ promo }: { promo: OfferVM['promo'] }) {
  const { c } = useTheme();
  const { t } = useT();
  if (!promo) return null;
  return (
    <View style={[s.tag, { backgroundColor: promo === 'hot' ? c.orangeInk : c.promoBlue }]}>
      <Text size={12} weight="bold" style={{ color: c.onAccent }}>{promo === 'hot' ? t('Ыстық') : t('ТОП')}</Text>
    </View>
  );
}

/** Жеңілдік: «−23%» (төмен жебе «нашарлады» деп оқылатын, Патша 2026-12-02) */
export function DiscountPill({ pct, radius = 8 }: { pct: number; radius?: number }) {
  const { c } = useTheme();
  if (pct <= 0) return null;
  return (
    <Shine style={[s.pill, { backgroundColor: c.greenSoft, borderRadius: radius }]}>
      <Text size={12} weight="bold" color="greenInk">{`−${pct}%`}</Text>
    </Shine>
  );
}

function People({ n }: { n: number }) {
  const { c } = useTheme();
  const { tt } = useT();
  if (n <= 0) return null;
  return (
    <View style={[s.people, { backgroundColor: c.surface }]} accessibilityLabel={tt('{0} белсенді пакет', [n])}>
      <Icon name="people" size={14} />
      <Text size={12} weight="bold">{n}</Text>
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

function Heart({ o, big, small, photo }: { o: OfferVM; big?: boolean; small?: boolean; photo?: boolean }) {
  const { t } = useT();
  const favs = useFavorites();
  const toggle = useToggleFavorite();
  const on = favs.has(o.slug);
  // Фонсыз, тек белгіше (Патша, 2026-12-02): үлкенірек — 24. Көмескі емес, анық (Патша, 2026-12-10): мөлдірлік жоқ, толық қара түс
  // Фото үстінде (Патша 2026-12-11): ақ дөңгелек емес — ақ жиекті, іші мөлдір қараңғы жүрек (26)
  const icon = photo ? <HeartPop on={on} size={26} photo /> : <HeartPop on={on} size={24} offColor="ink" />;
  return (
    <Pressable
      testID={`fav-${o.slug}`}
      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')}
      feedback="selection" hitSlop={12} onPress={() => toggle(o.slug, !on)}
      style={big ? (small ? s.heartSm : s.heartBig) : undefined}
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
  return (
    <View style={[s.people, { backgroundColor: c.surface }]} accessibilityLabel={`${t('Рейтинг')} ${fmtRating(value)}`}>
      <Icon name="starFill" size={14} />
      <Text size={12} weight="bold">{fmtRating(value)}</Text>
    </View>
  );
}

/** «6 қалды» / «Соңғы 3»: түс + белгіше (сағат) + сан — түс жалғыз белгі емес (WCAG 1.4.1). Азы ≤30% ғана көрінеді (badges.ts) */
function ScarcePill({ sc }: { sc: Scarcity }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const red = sc.tone === 'red';
  const bg = red ? c.redSoft : c.orangeSoft;
  const fg = red ? c.dangerText : c.orangeInk;
  const text = sc.left <= 0 ? t('Таусылды') : red ? tt('Соңғы {0}', [sc.left]) : tt('{0} қалды', [sc.left]);
  return (
    <View style={[s.xPill, { backgroundColor: bg }]}>
      <Icon name="clock" size={14} color={red ? 'dangerText' : 'orangeInk'} />
      <Text size={12} weight="semibold" style={{ color: fg }}>{text}</Text>
    </View>
  );
}

/** «0·0·6» — бірінші жарна 0, үстеме 0, N ай; сары түс тек осы белгі үшін (Патша, 2026-12-01 / 12-06) */
function InstPill({ months }: { months: number }) {
  const { c } = useTheme();
  const { tt } = useT();
  return (
    <View style={[s.xPill, { backgroundColor: c.yellow, alignSelf: 'flex-start' }]} accessibilityLabel={tt('Бөліп төлеу · {0} ай', [months])}>
      <Text size={12} weight="bold" style={{ color: '#121211' }}>{`0·0·${months}`}</Text>
    </View>
  );
}

/** Бюджетке сыймаған белгілер — қарапайым мәтін жолы: «★ 4,8 (96) · 2 белсенді пакет · 0·0·6» */
function PlainLine({ o, keys }: { o: OfferVM; keys: BadgeKey[] }) {
  const { tt } = useT();
  const bits: string[] = [];
  if (keys.includes('rating') && o.rating != null) bits.push(`★ ${fmtRating(o.rating)} (${o.reviews})`);
  if (keys.includes('active')) bits.push(tt('{0} белсенді пакет', [o.active]));
  if (keys.includes('inst') && o.installment?.length) bits.push(`0·0·${Math.max(...o.installment)}`);
  if (!bits.length) return null;
  return <Text size={12} weight="medium" color="ink3">{bits.join(' · ')}</Text>;
}

/** Суреттің сол асты: «қалды» және/немесе 👥 (қолжетімділік аймағы). Кішкентай карточкада орын аз — «қалды» басым */
function PhotoBottom({ o, shown, sc, both }: { o: OfferVM; shown: BadgeKey[]; sc: Scarcity | null; both: boolean }) {
  const showSc = shown.includes('scarce') && sc;
  const showAct = shown.includes('active') && (both || !showSc);
  if (!showSc && !showAct) return null;
  return (
    <View style={s.photoBottom}>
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
  const { width } = useWindowDimensions();
  const narrow = width < 380; // 360-тық Android: фото 104, мәтінге 16 орын қосылады (Figma 03, 2026-12-11)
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
  const rating = has('rating') && o.rating != null ? <View style={s.photoTL}><RatingPill value={o.rating} /></View> : null;
  if (variant === 'large') {
    return (
      <View ref={box} collapsable={false}>
      <Pressable testID={preview ? undefined : `offer-${o.slug}`} accessibilityLabel={label} accessibilityActions={[{ name: 'longpress', label: t('Мәзір') }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'longpress') onLong?.(); }} onPressIn={() => prefetchOffer(qc, o.slug)} onPress={go} onLongPress={onLong} delayLongPress={350} scaleTo={0.98} style={[s.card, s.large, { backgroundColor: c[cardBg(o)] }]}>
        {/* Басты белгі үлкен карточкада атаудың ОҢ жағында (атаулар бірдей жерден басталады, белгі оң-үстіңгі бұрышта) */}
        <View style={[s.rowBetween, { alignItems: 'flex-start', paddingHorizontal: 8, paddingTop: 6 }]}>
          <Text size={18} weight="semibold" numberOfLines={2} style={{ flexShrink: 1 }}>{o.name}</Text>
          {has('hero') ? <PromoTag promo={o.promo} /> : null}
        </View>
        <Photo o={o} style={s.largePhoto} boxRef={photo}>
          {rating}
          <View style={s.heartL}><Heart o={o} big photo /></View>
          <PhotoBottom o={o} shown={pk.shown} sc={pk.scarcity} both />
        </Photo>
        <View style={{ paddingHorizontal: 8, paddingBottom: 4, gap: 6 }}>
          <Text size={13} color="ink2" numberOfLines={2}>{`${o.product} · ${where}`}</Text>
          <PlainLine o={o} keys={pk.plain} />
          {has('inst') && instMonths ? <InstPill months={instMonths} /> : null}
          <View style={[s.rowBetween, { alignItems: 'flex-end', paddingTop: 2 }]}>
            {/* Сызылған баға: baseline емес, төменгі шетпен туралау; жеңілдік — баға қасында */}
            <View style={s.priceRow}>
              <Text size={20} weight="bold">{money(o.price)}</Text>
              {o.oldPrice > o.price ? <View style={{ paddingBottom: 3 }}><Strike size={13}>{money(o.oldPrice)}</Strike></View> : null}
              {has('discount') ? <DiscountPill pct={o.discount} /> : null}
            </View>
            <Text size={12} weight="medium" color="ink2">{tt('{0} / {1}', [money(o.unitPrice), o.unitWord])}</Text>
          </View>
        </View>
      </Pressable>
      </View>
    );
  }
  return (
    <View ref={box} collapsable={false}>
    <Pressable testID={preview ? undefined : `offer-${o.slug}`} accessibilityLabel={label} accessibilityActions={[{ name: 'longpress', label: t('Мәзір') }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'longpress') onLong?.(); }} onPressIn={() => prefetchOffer(qc, o.slug)} onPress={go} onLongPress={onLong} delayLongPress={350} scaleTo={0.98} style={[s.card, s.row, { backgroundColor: c[cardBg(o)] }]}>
      <Photo o={o} style={[s.rowPhoto, narrow && { width: 104 }]} boxRef={photo}>
        {rating}
        <PhotoBottom o={o} shown={pk.shown} sc={pk.scarcity} both={false} />
      </Photo>
      <View style={{ flex: 1, gap: 8 }}>
        {/* Кішкентай карточкада басты белгі атаудың СОЛ жағында; ♥ — карточканың оң-үстінде */}
        <View style={[s.rowBetween, { alignItems: 'flex-start', gap: 6 }]}>
          <View style={s.titleRow}>
            {has('hero') ? <PromoTag promo={o.promo} /> : null}
            <Text size={17} weight="semibold" numberOfLines={3} style={{ flexShrink: 1 }}>{o.name}</Text>
          </View>
          <Heart o={o} big small />
        </View>
        <View style={{ gap: 2 }}>
          <Text size={13} color="ink2" numberOfLines={1}>{o.product}</Text>
          <Text size={13} color="ink3" numberOfLines={1}>{where}</Text>
          <PlainLine o={o} keys={pk.plain} />
        </View>
        {has('inst') && instMonths ? <InstPill months={instMonths} /> : null}
        {/* Бір бірлік бағасы сыймаса — бағаның астына түседі (бұрын карточка шетінен шығып кететін) */}
        <View style={[s.rowBetween, s.priceWrap, { marginTop: 'auto' }]}>
          <View style={{ gap: 2 }}>
            {o.oldPrice > o.price || has('discount') ? (
              <View style={s.priceSmall}>
                {o.oldPrice > o.price ? <Strike size={13}>{money(o.oldPrice)}</Strike> : null}
                {has('discount') ? <DiscountPill pct={o.discount} /> : null}
              </View>
            ) : null}
            <Text size={20} weight="bold">{money(o.price)}</Text>
          </View>
          <Text size={12} weight="medium" color="ink2" numberOfLines={1} style={s.unit}>{tt('{0} / {1}', [money(o.unitPrice), o.unitWord])}</Text>
        </View>
      </View>
    </Pressable>
    </View>
  );
});

const s = StyleSheet.create({
  card: { borderRadius: 16, boxShadow: '0 4px 16px rgba(0,0,0,0.04)' },
  large: { padding: 8, gap: 10 },
  largePhoto: { height: 168, borderRadius: 16 },
  row: { flexDirection: 'row', padding: 8, gap: 12, minHeight: 145 },
  rowPhoto: { width: 120, alignSelf: 'stretch', minHeight: 130, borderRadius: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, flexShrink: 1, flex: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  priceSmall: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tag: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 3 },
  people: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 8, paddingLeft: 7, paddingRight: 8, paddingVertical: 4 },
  heartBig: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  heartSm: { width: 29, height: 32, marginTop: -4, marginRight: -2, alignItems: 'flex-start', justifyContent: 'center' },
  xPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 8, paddingLeft: 5, paddingRight: 7, paddingVertical: 3 },
  photoTL: { position: 'absolute', left: 8, top: 8 },
  photoBottom: { position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  heartL: { position: 'absolute', right: 3, top: 3 },
  tint: { backgroundColor: 'rgba(255,255,255,0.08)' },
  priceWrap: { alignItems: 'flex-end', flexWrap: 'wrap', rowGap: 2 },
  unit: { marginLeft: 'auto', flexShrink: 1 },
});
