// Жазылым карточкалары (Figma 03 «Карточкалар», 02 «Басты + Дүкен», 14-B «Іздеу нәтижесі»). 2026-12-01: негізгі — 1Б/2Б «Атауы жоғарыда» (төменде):
// • large — «Үлкен фото»: экран ені − 16 (Басты бетте 377), бұрыш 20, шегініс 12, фото 176 биік (бұрыш 14); фотода: 👥 белсенді пакеттер саны
//   (сол асты; 0 болса жоқ — mini app), ♥ (оң үсті, 36 ақ дөңгелек). Фотоның үстінде ақылы белгі иконкасы жоқ — «Ыстық»/«ТОП» белгісі жеткілікті (Патша, 2026-11-30). Астында: [белгі] атау 18 + жеңілдік; өнім · мекеме · км · Жарнама;
//   баға 20 Bold + ескі баға (сызылған) + бір бірлік бағасы.
// • row — «Көлденең»: 156 биік, бұрыш 20, фото 116×132 (бұрыш 14); оң жақта атау 16 + ♥ (22, 45%), өнім, мекеме · км; астында ескі/жаңа баға және жеңілдік, бір бірлік.
// Фон: қалыпты — surface, «Ыстық» — hotCard (сары), «ТОП» — topCard (көк). Белгі мәтіні: Ыстық — orangeInk, ТОП — promoBlue.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';
import { useFavorites, useToggleFavorite } from './favorites';
import { HeartPop } from '@/ui/HeartPop';
import { Shine } from '@/ui/Shine';
import { fmtKm, type OfferVM } from './model';
import { DEMO } from '@/offer/sizes';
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

export function DiscountPill({ pct, arrow = true, radius = 10 }: { pct: number; arrow?: boolean; radius?: number }) {
  const { c } = useTheme();
  if (pct <= 0) return null;
  return (
    <Shine style={[s.pill, { backgroundColor: c.greenSoft, borderRadius: radius }]}>
      <Text size={12} weight={arrow ? 'bold' : 'semibold'} color="greenInk">{arrow ? `▼ ${pct}%` : `−${pct}%`}</Text>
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

function Photo({ o, style, children }: { o: OfferVM; style: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={[style, { backgroundColor: c[photoBg[o.kind]], overflow: 'hidden' }]}>
      {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} recyclingKey={o.slug} accessibilityIgnoresInvertColors /> : null}
      {children}
    </View>
  );
}

function Heart({ o, big, small }: { o: OfferVM; big?: boolean; small?: boolean }) {
  const { c } = useTheme();
  const { t } = useT();
  const favs = useFavorites();
  const toggle = useToggleFavorite();
  const on = favs.has(o.slug);
  const icon = <HeartPop on={on} size={small ? 20 : big ? 22 : 22} offColor={big ? 'ink' : 'ink2'} />;
  return (
    <Pressable
      testID={`fav-${o.slug}`}
      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')}
      feedback="selection" hitSlop={12} onPress={() => toggle(o.slug, !on)}
      style={big ? [small ? s.heartSm : s.heartBig, { backgroundColor: c.surface }] : { opacity: on ? 1 : 0.45 }}
    >
      <View style={big && !on ? { opacity: 0.6 } : null}>{icon}</View>
    </Pressable>
  );
}

const open = (o: OfferVM) => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } });

// Үлгі белгілер (тек сынақ жинағында, нақты лимит/бөліп төлеу жоқ ұсынысқа): тұрақты — слаг бойынша
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
function extras(o: OfferVM): { left: number | null; monthly: number | null; inst: number[] | null } {
  if (o.monthly != null || o.installment) return { left: o.left, monthly: o.monthly, inst: o.installment };
  if (!DEMO) return { left: null, monthly: null, inst: null };
  const h = hash(o.slug);
  return { left: h % 3 === 0 ? 4 + (h % 30) : null, monthly: h % 3 === 0 ? 50 : null, inst: o.price >= 8000 ? [3, 6] : null };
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
export const OfferCard = memo(function OfferCard({ o, variant = 'row', inVenue }: { o: OfferVM; variant?: 'row' | 'rowB' | 'large'; inVenue?: boolean }) {
  const { c } = useTheme();
  const { tt } = useT();
  const where = inVenue ? tt('{0} күн жарамды', [o.validDays]) : [o.venueName, o.km !== null ? fmtKm(o.km) : null].filter(Boolean).join(' · ');
  const label = `${o.name}. ${o.product}. ${where}. ${money(o.price)}`;
  if (variant === 'large') {
    return (
      <Pressable testID={`offer-${o.slug}`} accessibilityLabel={label} onPress={() => open(o)} scaleTo={0.98} style={[s.card, s.large, { backgroundColor: c[cardBg(o)] }]}>
        <Head o={o} size={18} />
        <Photo o={o} style={s.largePhoto}>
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
    );
  }
  // СЫНАҚ · 1В (Figma 331:2282, Патша 2026-12-01): фото 132 (үстінде жазу жоқ), оң жағында: мекеме · қашықтық → [ТОП] атауы ♥ → өнім → белгілер;
  // төменде баға (сол) және жеңілдік + бірлік бағасы (оң). Басты бетте салыстыру үшін әр 3-карточка.
  if (variant === 'rowB') {
    const top = inVenue ? where : [o.venueName, o.km !== null ? fmtKm(o.km) : null].filter(Boolean).join(' · ');
    return (
      <Pressable testID={`offer-${o.slug}`} accessibilityLabel={label} onPress={() => open(o)} scaleTo={0.98} style={[s.card, s.rowB, { backgroundColor: c[cardBg(o)] }]}>
        <Photo o={o} style={s.rowBPhoto}>
          <View style={s.peopleR}><People n={o.active} /></View>
        </Photo>
        <View style={{ flex: 1, justifyContent: 'space-between', gap: 6 }}>
          <View style={{ gap: 3 }}>
            <Text size={12} color="ink3" numberOfLines={1}>{top}</Text>
            <View style={s.rowBetween}>
              <View style={s.titleRow}>
                <PromoTag promo={o.promo} />
                <Text size={17} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{o.name}</Text>
              </View>
              <Heart o={o} big small />
            </View>
            <Text size={13} color="ink2" numberOfLines={1}>{o.product}</Text>
            <Extras o={o} />
          </View>
          <View style={[s.rowBetween, { alignItems: 'flex-end' }]}>
            <View>
              {o.oldPrice > o.price ? <Strike size={12}>{money(o.oldPrice)}</Strike> : null}
              <Text size={20} weight="bold">{money(o.price)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <DiscountPill pct={o.discount} />
              <Text size={12} weight="medium" color="ink2">{tt('{0} / {1}', [money(o.unitPrice), o.unitWord])}</Text>
            </View>
          </View>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable testID={`offer-${o.slug}`} accessibilityLabel={label} onPress={() => open(o)} scaleTo={0.98} style={[s.card, s.row, { backgroundColor: c[cardBg(o)] }]}>
      <Head o={o} size={17} />
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Photo o={o} style={s.rowPhoto}>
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
  );
});

const s = StyleSheet.create({
  card: { borderRadius: 20, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  large: { padding: 12, gap: 12 },
  largePhoto: { height: 176, borderRadius: 14 },
  row: { padding: 12, gap: 10 },
  rowPhoto: { width: 116, height: 116, borderRadius: 14 },
  rowB: { padding: 12, flexDirection: 'row', gap: 14 },
  rowBPhoto: { width: 132, height: 132, borderRadius: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  tag: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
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
