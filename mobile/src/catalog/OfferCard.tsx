// Жазылым карточкалары (Figma 03 «Карточкалар», 02 «Басты + Дүкен», 14-B «Іздеу нәтижесі»):
// • large — «Үлкен фото»: экран ені − 16 (Басты бетте 377), бұрыш 20, шегініс 12, фото 176 биік (бұрыш 14); фотода: 👥 белсенді пакеттер саны
//   (сол асты; 0 болса жоқ — mini app), ♥ (оң үсті, 36 ақ дөңгелек). Фотоның үстінде ақылы белгі иконкасы жоқ — «Ыстық»/«ТОП» белгісі жеткілікті (Патша, 2026-11-30). Астында: [белгі] атау 18 + жеңілдік; өнім · мекеме · км · Жарнама;
//   баға 20 Bold + ескі баға (сызылған) + бір бірлік бағасы.
// • row — «Көлденең»: 156 биік, бұрыш 20, фото 116×132 (бұрыш 14); оң жақта атау 16 + ♥ (22, 45%), өнім, мекеме · км; астында ескі/жаңа баға және жеңілдік, бір бірлік.
// Фон: қалыпты — surface, «Ыстық» — hotCard (сары), «ТОП» — topCard (көк). Белгі мәтіні: Ыстық — orangeInk, ТОП — promoBlue.
import { Image } from 'expo-image';
import { router } from 'expo-router';

import { warm } from '@/lib/nav';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { useFavorites, useToggleFavorite } from './favorites';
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

export function DiscountPill({ pct, arrow = true, radius = 10 }: { pct: number; arrow?: boolean; radius?: number }) {
  const { c } = useTheme();
  if (pct <= 0) return null;
  return (
    <View style={[s.pill, { backgroundColor: c.greenSoft, borderRadius: radius }]}>
      <Text size={12} weight={arrow ? 'bold' : 'semibold'} color="greenInk">{arrow ? `▼ ${pct}%` : `−${pct}%`}</Text>
    </View>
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

function Heart({ o, big }: { o: OfferVM; big?: boolean }) {
  const { c } = useTheme();
  const { t } = useT();
  const favs = useFavorites();
  const toggle = useToggleFavorite();
  const on = favs.has(o.slug);
  const icon = <Icon name={on ? 'heartFill' : 'heart'} size={big ? 20 : 22} color={on ? 'red' : big ? 'ink' : 'ink2'} />;
  return (
    <Pressable
      testID={`fav-${o.slug}`}
      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')}
      feedback="selection" hitSlop={12} onPress={() => toggle(o.slug, !on)}
      style={big ? [s.heartBig, { backgroundColor: c.surface }] : { opacity: on ? 1 : 0.45 }}
    >
      <View style={big && !on ? { opacity: 0.6 } : null}>{icon}</View>
    </Pressable>
  );
}

const href = (o: OfferVM) => ({ pathname: '/offer/[slug]' as const, params: { slug: o.slug } });
const open = (o: OfferVM) => router.push(href(o));
const warmUp = (o: OfferVM) => warm(href(o));

// inVenue — мекеме бетінде: мекеме атауының орнына «30 күн жарамды» (Figma 12)
export function OfferCard({ o, variant = 'row', inVenue }: { o: OfferVM; variant?: 'row' | 'large'; inVenue?: boolean }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const where = inVenue ? tt('{0} күн жарамды', [o.validDays]) : [o.venueName, o.km !== null ? fmtKm(o.km) : null, o.promo ? t('Жарнама') : null].filter(Boolean).join(' · ');
  const label = `${o.name}. ${o.product}. ${where}. ${money(o.price)}`;
  if (variant === 'large') {
    return (
      <Pressable testID={`offer-${o.slug}`} accessibilityLabel={label} onPressIn={() => warmUp(o)} onPress={() => open(o)} scaleTo={0.98} style={[s.card, s.large, { backgroundColor: c[cardBg(o)] }]}>
        <Photo o={o} style={s.largePhoto}>
            <View style={s.heartPos}><Heart o={o} big /></View>
          <View style={s.peopleL}><People n={o.active} /></View>
        </Photo>
        <View style={{ paddingHorizontal: 4, gap: 4 }}>
          <View style={s.rowBetween}>
            <View style={s.titleRow}><PromoTag promo={o.promo} /><Text size={18} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{o.name}</Text></View>
            <DiscountPill pct={o.discount} />
          </View>
          <Text size={13} color="ink2" numberOfLines={2}>{`${o.product} · ${where}`}</Text>
          <View style={[s.rowBetween, { alignItems: 'flex-end', paddingTop: 4 }]}>
            <View style={s.priceRow}>
              <Text size={20} weight="bold">{money(o.price)}</Text>
              {o.oldPrice > o.price ? <Text size={13} color="ink3" style={s.strike}>{money(o.oldPrice)}</Text> : null}
            </View>
            <Text size={12} weight="medium" color="ink2">{tt('{0} / {1}', [money(o.unitPrice), o.unitWord])}</Text>
          </View>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable testID={`offer-${o.slug}`} accessibilityLabel={label} onPressIn={() => warmUp(o)} onPress={() => open(o)} scaleTo={0.98} style={[s.card, s.row, { backgroundColor: c[cardBg(o)] }]}>
      <Photo o={o} style={s.rowPhoto}>
        <View style={s.peopleR}><People n={o.active} /></View>
      </Photo>
      <View style={{ flex: 1, justifyContent: 'space-between' }}>
        <View style={{ gap: 4 }}>
          <View style={s.rowBetween}>
            <View style={s.titleRow}><PromoTag promo={o.promo} /><Text size={16} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{o.name}</Text></View>
            <Heart o={o} />
          </View>
          <Text size={13} color="ink2" numberOfLines={1}>{o.product}</Text>
          <Text size={13} color="ink3" numberOfLines={1}>{where}</Text>
        </View>
        <View style={[s.rowBetween, { alignItems: 'flex-end' }]}>
          <View>
            {o.oldPrice > o.price ? <Text size={12} color="ink3" style={s.strike}>{money(o.oldPrice)}</Text> : null}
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

const s = StyleSheet.create({
  card: { borderRadius: 20, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  large: { padding: 12, gap: 12 },
  largePhoto: { height: 176, borderRadius: 14 },
  row: { flexDirection: 'row', paddingTop: 12, paddingBottom: 12, paddingLeft: 12, paddingRight: 14, gap: 14, minHeight: 156 },
  rowPhoto: { width: 116, height: 132, borderRadius: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  strike: { textDecorationLine: 'line-through' },
  tag: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 3 },
  people: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, paddingLeft: 7, paddingRight: 8, paddingVertical: 4 },
  heartBig: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  heartPos: { position: 'absolute', top: 10, right: 10 },
  peopleL: { position: 'absolute', left: 10, bottom: 9 },
  peopleR: { position: 'absolute', left: 8, bottom: 5 },
});
