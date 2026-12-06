// Жазылым карточкалары (Figma 03 «Карточкалар», 02 «Басты + Дүкен», 14-B «Іздеу нәтижесі»). 2026-12-01: негізгі — 1Б/2Б «Атауы жоғарыда» (төменде):
// • large — «Үлкен фото»: экран ені − 16 (Басты бетте 377), бұрыш 20, шегініс 12, фото 176 биік (бұрыш 14); фотода: 👥 белсенді пакеттер саны
//   (сол асты; 0 болса жоқ — mini app), ♥ (оң үсті, 36 ақ дөңгелек). Фотоның үстінде ақылы белгі иконкасы жоқ — «Ыстық»/«ТОП» белгісі жеткілікті (Патша, 2026-11-30). Астында: [белгі] атау 18 + жеңілдік; өнім · мекеме · км · Жарнама;
//   баға 20 Bold + ескі баға (сызылған) + бір бірлік бағасы.
// • row — «Көлденең»: 156 биік, бұрыш 20, фото 116×132 (бұрыш 14); оң жақта атау 16 + ♥ (22, 45%), өнім, мекеме · км; астында ескі/жаңа баға және жеңілдік, бір бірлік.
// Фон: қалыпты — surface, «Ыстық» — hotCard (сары), «ТОП» — topCard (көк). Белгі мәтіні: Ыстық — orangeInk, ТОП — promoBlue.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useRef, type ComponentRef } from 'react';
import { Share, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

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
import { fmtKm, type OfferVM } from './model';
import type { Kind } from './types';

export const photoBg: Record<Kind, ColorName> = { food: 'orangeSoft', coffee: 'photoPeach', hair: 'violetSoft' };

function cardBg(o: OfferVM): ColorName { return o.promo === 'hot' ? 'hotCard' : o.promo === 'top' ? 'topCard' : 'surface'; }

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
      {children}
    </View>
  );
}

function Heart({ o, big, small }: { o: OfferVM; big?: boolean; small?: boolean }) {
  const { t } = useT();
  const favs = useFavorites();
  const toggle = useToggleFavorite();
  const on = favs.has(o.slug);
  // Фонсыз, тек белгіше (Патша, 2026-12-02): үлкенірек — 24
  const icon = <HeartPop on={on} size={small ? 24 : 24} offColor={big ? 'ink' : 'ink2'} />;
  return (
    <Pressable
      testID={`fav-${o.slug}`}
      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')}
      feedback="selection" hitSlop={12} onPress={() => toggle(o.slug, !on)}
      style={big ? (small ? s.heartSm : s.heartBig) : { opacity: on ? 1 : 0.45 }}
    >
      <View style={big && !on ? { opacity: 0.6 } : null}>{icon}</View>
    </Pressable>
  );
}

const open = (o: OfferVM) => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } });
// Саусақ тиген сәтте (pressIn) ұсыныс бетінің пікірлерін алдын ала жүктеу — бет ашылғанда дайын тұрады (H11 жылдамдық)
const prefetchOffer = (qc: QueryClient, slug: string) => void qc.prefetchQuery({ queryKey: ['reviews', slug], queryFn: () => api.get(`/v1/catalog/reviews?offer=${encodeURIComponent(slug)}`, { auth: false }), staleTime: 60_000 });

// Тек сервер деректері (limit, rules.installment): үлгі белгілер алынды (Патша, 2026-12-02 — «бэкендке толық қосылу»)
function extras(o: OfferVM): { left: number | null; monthly: number | null; inst: number[] | null } {
  return { left: o.monthly != null ? o.left : null, monthly: o.monthly, inst: o.installment };
}

/** «18 қалды» (үлесіне қарай түсі: көп — жасыл, орташа — сары, аз — қызғылт сары) және «Бөліп · 3–6 ай» (Figma 03 1Б/2Б) */
function Extras({ o }: { o: OfferVM }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const x = extras(o);
  if (x.left == null && !x.inst) return null;
  const share = x.monthly ? (x.left ?? 0) / x.monthly : 0;
  const tone = share > 0.5 ? [c.greenSoft, c.greenInk] : share > 0.2 ? [c.yellowSoft, c.yellowInk] : [c.orangeSoft, c.orangeInk];
  return (
    <View style={s.extras}>
      {x.left != null ? <View style={[s.xPill, { backgroundColor: tone[0] }]}><Text size={11} weight="semibold" style={{ color: tone[1] }}>{x.left > 0 ? tt('{0} қалды', [x.left]) : t('Таусылды')}</Text></View> : null}
      {/* Бөліп төлеу (Патша, 2026-12-01): «0·0·6» — бірінші жарна 0, үстеме 0, N ай; сары белгі */}
      {x.inst ? <View style={[s.xPill, { backgroundColor: c.yellow }]} accessibilityLabel={tt('Бөліп төлеу · {0} ай', [Math.max(...x.inst)])}><Text size={11} weight="bold" style={{ color: '#121211' }}>{`0·0·${Math.max(...x.inst)}`}</Text></View> : null}
    </View>
  );
}

/** Атау жолы (1Б/2Б): [ТОП/Ыстық] атауы (Жарнама) … жеңілдік */
function Head({ o, size }: { o: OfferVM; size: 17 | 18 }) {
  return (
    <View style={[s.rowBetween, { paddingHorizontal: 2 }]}>
      <View style={s.titleRow}>
        <PromoTag promo={o.promo} />
        <Text size={size} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{o.name}</Text>
      </View>
      {/* Патша, 2026-12-01: ♥ — карточканың оң жақ жоғарғы шетінде, жеңілдік — оның сол жағында */}
      <View style={s.headRight}>
        <DiscountPill pct={o.discount} />
        <Heart o={o} big small />
      </View>
    </View>
  );
}

// inVenue — мекеме бетінде: мекеме атауының орнына «30 күн жарамды» (Figma 12)
// Патша, 2026-12-01: Figma 03 «1Б / 2Б · Атауы жоғарыда» — негізгі: атау, ТОП/Ыстық белгісі және жеңілдік фотоның үстінде; ♥ фото бұрышында.
export const OfferCard = memo(function OfferCard({ o, variant = 'row', inVenue, preview }: { o: OfferVM; variant?: 'row' | 'large'; inVenue?: boolean; preview?: boolean }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const qc = useQueryClient();
  const box = useRef<ComponentRef<typeof View>>(null);
  const photo = useRef<ComponentRef<typeof View>>(null);
  // 35-құжат 3.9: фотоның экрандағы орнын есте сақтап, ұсыныс бетінде сол жерден «ұшырамыз» (ui/HeroFly)
  const go = () => {
    const n = photo.current;
    if (preview || !o.photo || !n) { open(o); return; }
    n.measureInWindow((x, y, w, h) => { if (w > 0 && o.photo) setHeroSource({ slug: o.slug, uri: o.photo, x, y, w, h, r: 12 }); open(o); });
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
  if (variant === 'large') {
    return (
      <View ref={box} collapsable={false}>
      <Pressable testID={preview ? undefined : `offer-${o.slug}`} accessibilityLabel={label} accessibilityActions={[{ name: 'longpress', label: t('Мәзір') }]} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'longpress') onLong?.(); }} onPressIn={() => prefetchOffer(qc, o.slug)} onPress={go} onLongPress={onLong} delayLongPress={350} scaleTo={0.98} style={[s.card, s.large, { backgroundColor: c[cardBg(o)] }]}>
        <Head o={o} size={18} />
        <Photo o={o} style={s.largePhoto} boxRef={photo}>
          <View style={s.peopleL}><People n={o.active} /></View>
        </Photo>
        <View style={{ paddingHorizontal: 4, gap: 4 }}>
          <Text size={13} color="ink2" numberOfLines={2}>{`${o.product} · ${where}`}</Text>
          <Extras o={o} />
          <View style={[s.rowBetween, { alignItems: 'flex-end', paddingTop: 2 }]}>
            {/* Сызылған баға (Патша, 2026-12-01: «сызық бағаның астына түсіп кетіпті»): baseline емес, төменгі шетпен туралау */}
            <View style={s.priceRow}>
              <Text size={20} weight="bold">{money(o.price)}</Text>
              {o.oldPrice > o.price ? <View style={{ paddingBottom: 3 }}><Strike size={13}>{money(o.oldPrice)}</Strike></View> : null}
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
      <Head o={o} size={17} />
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Photo o={o} style={s.rowPhoto} boxRef={photo}>
          <View style={s.peopleR}><People n={o.active} /></View>
        </Photo>
        <View style={{ flex: 1, justifyContent: 'space-between' }}>
          <View style={{ gap: 4 }}>
            <Text size={13} color="ink2" numberOfLines={1}>{o.product}</Text>
            <Text size={13} color="ink3" numberOfLines={1}>{where}</Text>
            <Extras o={o} />
          </View>
          <View style={[s.rowBetween, { alignItems: 'flex-end' }]}>
            <View>
              {o.oldPrice > o.price ? <Strike size={12}>{money(o.oldPrice)}</Strike> : null}
              <Text size={20} weight="bold">{money(o.price)}</Text>
            </View>
            <Text size={12} weight="medium" color="ink2">{tt('{0} / {1}', [money(o.unitPrice), o.unitWord])}</Text>
          </View>
        </View>
      </View>
    </Pressable>
    </View>
  );
});

const s = StyleSheet.create({
  card: { borderRadius: 16, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  large: { padding: 12, gap: 12 },
  largePhoto: { height: 176, borderRadius: 12 },
  row: { padding: 12, gap: 10 },
  rowPhoto: { width: 116, height: 116, borderRadius: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  tag: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 3 },
  people: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, paddingLeft: 7, paddingRight: 8, paddingVertical: 4 },
  heartBig: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heartSm: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  extras: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  xPill: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  peopleL: { position: 'absolute', left: 10, bottom: 9 },
  peopleR: { position: 'absolute', left: 8, bottom: 5 },
});
