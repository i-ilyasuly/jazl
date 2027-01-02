// Санат беті (Патша, 2026-11-30): басты беттегі Тағам / Кофе / Шаштараз ұяшығын басқанда ашылады.
// Тақырып 34 Bold → іздеу өрісі (санат ішінде: атауы, өнімі, мекемесі) → ішкі санаттар (кәдімгі батырма; басқанда сүзеді,
// қайта басқанда — алынады) → «Сүзгі» (баға, қашықтық, үнем — нәтиже саны батырмада) · «Жақын» (қашықтық бойынша) · «Таңдаулы» (♥) →
// D түс шешімі (Патша 2026-12-14, Figma 02 «Санат беті · D»): бет ақ (homeBg), іздеу өрісі homeContainer, ішкі санаттар, чиптер мен
// «Сүзгіні тазалау» ақ + жұқа жиек, карточкалар басты беттегідей (tone="flat").
// «Ұсыныстар» (карточкалар басты беттегідей) → бос күй «Ештеңе табылмады · Сүзгіні тазалау» → төменде оң жақта «Картада».
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogModel } from '@/catalog/api';
import { SUB_KEYS } from '@/catalog/dict';
import { useFavorites } from '@/catalog/favorites';
import { inCity, sortOffers, spacePromos, type OfferVM } from '@/catalog/model';
import { OFFER_CARD_GAP, OFFER_CARD_INSET, OfferCard, offerCardVariant, useCardScale } from '@/catalog/OfferCard';
import { MapFab, useFabScroll } from '@/ui/layout/MapFab';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { useCity } from '@/location/city';
import { useLocation } from '@/location/LocationProvider';
import { Nav } from '@/packs/PackCardParts';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Sway } from '@/ui/motion/Sway';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { SEARCH_FIELD, SEARCH_TEXT } from '@/ui/primitives/SearchField';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';

const SUBS: Record<Kind, { key: string; label: string }[]> = {
  food: [
    { key: SUB_KEYS.food[0], label: 'Бургер' },
    { key: SUB_KEYS.food[1], label: 'Пицца' },
    { key: SUB_KEYS.food[2], label: 'Донер' },
    { key: SUB_KEYS.food[3], label: 'Суши' },
  ],
  coffee: [
    { key: SUB_KEYS.coffee[0], label: 'Американо' },
    { key: SUB_KEYS.coffee[1], label: 'Капучино' },
    { key: SUB_KEYS.coffee[2], label: 'Латте' },
    { key: SUB_KEYS.coffee[3], label: 'Раф' },
  ],
  hair: [
    { key: SUB_KEYS.hair[0], label: 'Ерлерге' },
    { key: SUB_KEYS.hair[1], label: 'Әйелдерге' },
    { key: SUB_KEYS.hair[2], label: 'Балаларға' },
    { key: SUB_KEYS.hair[3], label: 'Сақал' },
  ],
};
const TITLE: Record<Kind, string> = { food: 'Тағамдар', coffee: 'Кофе', hair: 'Шаштараз' };
const HINT: Record<Kind, string> = { food: 'Тағам немесе мекеме іздеу', coffee: 'Кофехана немесе сусын іздеу', hair: 'Салон немесе шебер іздеу' };

type F = { price: number; dist: number; save: number };
const NONE: F = { price: 0, dist: 0, save: 0 };
const PRICES = [0, 5000, 10000, 20000];
const DISTS = [0, 1, 3, 5];
const SAVES = [0, 10, 20];
const count = (f: F) => (f.price ? 1 : 0) + (f.dist ? 1 : 0) + (f.save ? 1 : 0);
const text = (o: OfferVM) => `${o.search.name} ${o.search.title} ${o.search.cat} ${o.search.comp} ${o.search.venue} ${o.product}`.toLowerCase();

export default function CategoryScreen() {
  const { kind: raw } = useLocalSearchParams<{ kind: string }>();
  const kind: Kind = raw === 'coffee' || raw === 'hair' ? raw : 'food';
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const fab = useFabScroll();
  const [city] = useCity();
  const { model } = useCatalogModel();
  const favs = useFavorites();
  const { coords } = useLocation();
  const [q, setQ] = useState('');
  const [sub, setSub] = useState('');
  const [near, setNear] = useState(false);
  const [onlyFav, setOnlyFav] = useState(false);
  const [f, setF] = useState<F>(NONE);
  const [sheet, setSheet] = useState(false);

  const base = useMemo(() => inCity(model?.offers ?? [], city).filter((o) => o.kind === kind), [model, city, kind]);
  const pass = (o: OfferVM, x: F) => (!x.price || o.price <= x.price) && (!x.dist || (o.km != null && o.km <= x.dist)) && o.discount >= x.save;
  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const l = base.filter((o) => (!qq || text(o).includes(qq)) && (!sub || text(o).includes(sub)) && (!onlyFav || favs.has(o.slug)) && pass(o, f));
    return spacePromos(sortOffers(l, near && coords ? 'near' : 'relevance'));
  }, [base, q, sub, onlyFav, favs, f, near, coords]);
  const reset = () => { setQ(''); setSub(''); setOnlyFav(false); setF(NONE); setNear(false); };

  const header = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <Text size={34} weight="bold" accessibilityRole="header" style={{ paddingHorizontal: 8 }}>{t(TITLE[kind])}</Text>
      {/* Бірыңғай өріс (Патша, C, 2026-12-11): басты беттегідей 48, толық дөңгелек, қара белгіше, сұр кеңес. D (2026-12-14): бет ақ —
          өріс басты беттегідей homeContainer. */}
      <View style={[s.search, { backgroundColor: c.dSurface }]}>
        <Icon name="search" size={20} color="ink" />
        <TextInput testID="cat-search" value={q} onChangeText={setQ} placeholder={t(HINT[kind])} placeholderTextColor={c.ink2} returnKeyType="search"
          style={[s.input, { color: c.ink, fontFamily: fonts.regular }]} />
        {q ? <Pressable accessibilityLabel={t('Тазалау')} hitSlop={12} onPress={() => setQ('')}><Icon name="clear" size={20} color="ink3" on="onAccent" /></Pressable> : null}
      </View>
      {/* Ішкі санаттар — кәдімгі батырма, суретсіз (Патша, 2026-12-27; бұрын 84-тік 3D суретті ұяшық еді). Қатарға сыйса — енін толтырады, сыймаса — жылжиды */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -8 }} contentContainerStyle={s.subs}>
        {SUBS[kind].map((x) => <Chip key={x.key} grow label={t(x.label)} on={sub === x.key} onPress={() => setSub(sub === x.key ? '' : x.key)} testID={`sub-${x.key}`} />)}
      </ScrollView>
      <View style={s.chips}>
        <Chip icon="sort" label={count(f) ? `${t('Сүзгі')} · ${count(f)}` : t('Сүзгі')} on={count(f) > 0} onPress={() => setSheet(true)} testID="cat-filter" />
        <Chip icon="locate" label={t('Жақын')} on={near} onPress={() => { if (!coords) router.push('/location'); setNear(!near); }} testID="cat-near" />
        <Chip icon="heart" label={t('Таңдаулы')} on={onlyFav} onPress={() => setOnlyFav(!onlyFav)} testID="cat-fav" />
      </View>
      <Text size={20} weight="semibold" accessibilityRole="header" style={{ paddingHorizontal: 8, marginTop: 4 }}>{t('Ұсыныстар')}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top }} testID="category">
      <Nav title="" />
      <FlatList showsVerticalScrollIndicator={false} onScroll={fab.onScroll} scrollEventThrottle={32}
        data={list}
        keyExtractor={(o) => o.slug}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => <OfferCard o={item} variant={offerCardVariant(index)} />}
        ItemSeparatorComponent={Sep}
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        ListEmptyComponent={model ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40 }} testID="cat-empty">
            <Sway><Icon name="searchX" size={88} color="ink3" /></Sway>
            <Text size={18} weight="semibold">{t('Ештеңе табылмады')}</Text>
            <Pressable onPress={reset} style={[s.reset, { backgroundColor: c.surface, borderWidth: 1, borderColor: c.cellLine }]}><Text size={15} weight="semibold">{t('Сүзгіні тазалау')}</Text></Pressable>
          </View>
        ) : undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: OFFER_CARD_INSET, paddingBottom: ins.bottom + 100 }}
      />
      <MapFab bottom={ins.bottom + 24} testID="cat-map" hide={fab.hide} />
      <FilterSheet open={sheet} value={f} onClose={() => setSheet(false)} onApply={(x) => { setF(x); setSheet(false); }} countFor={(x) => base.filter((o) => pass(o, x)).length} />
    </View>
  );
}

/** grow — ені жазуына қарай (ішкі санаттар); әйтпесе қатардағы батырмалардың ені тең */
function Chip({ icon, label, on, onPress, testID, grow }: { icon?: 'sort' | 'locate' | 'heart'; label: string; on: boolean; onPress: () => void; testID?: string; grow?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} scaleTo={0.95} style={[s.chip, grow ? s.grow : null, { backgroundColor: on ? c.ink : c.surface, borderWidth: 1, borderColor: on ? c.ink : c.cellLine }]}>
      {icon ? <Icon name={icon} size={18} color={on ? 'bg' : 'ink'} /> : null}
      <Text size={14} weight="semibold" style={{ color: on ? c.bg : c.ink }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function OptRow({ title, items, cur, set, fmt }: { title: string; items: number[]; cur: number; set: (n: number) => void; fmt: (n: number) => string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text size={15} weight="semibold">{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {items.map((n) => (
          <Pressable key={n} accessibilityState={{ selected: cur === n }} onPress={() => set(n)} style={[s.opt, { backgroundColor: cur === n ? c.ink : c.surface }]}>
            <Text size={14} weight="semibold" style={{ color: cur === n ? c.bg : c.ink }}>{fmt(n)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function FilterSheet({ open, value, onClose, onApply, countFor }: { open: boolean; value: F; onClose: () => void; onApply: (f: F) => void; countFor: (f: F) => number }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const [x, setX] = useState(value);
  const [shown, setShown] = useState(open);
  if (open !== shown) { setShown(open); if (open) setX(value); }
  return (
    <Sheet open={open} onClose={onClose}>
      <View style={{ paddingHorizontal: 16, gap: 16 }} testID="cat-filter-sheet">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text size={22} weight="bold" style={{ flex: 1 }}>{t('Сүзгі')}</Text>
          <Pressable onPress={() => setX(NONE)} hitSlop={10}><Text size={15} weight="semibold" color="accentInk">{t('Тазалау')}</Text></Pressable>
        </View>
        <OptRow title={t('Баға')} items={PRICES} cur={x.price} set={(n) => setX({ ...x, price: n })} fmt={(n) => (n ? tt('{0} дейін', [money(n)]) : t('Кез келген'))} />
        <OptRow title={t('Қашықтық')} items={DISTS} cur={x.dist} set={(n) => setX({ ...x, dist: n })} fmt={(n) => (n ? `${n} ${t('км')}` : t('Барлығы'))} />
        <OptRow title={t('Үнем')} items={SAVES} cur={x.save} set={(n) => setX({ ...x, save: n })} fmt={(n) => (n ? `${n}%+` : t('Кез келген'))} />
        <Pressable testID="cat-filter-apply" onPress={() => onApply(x)} style={[s.apply, { backgroundColor: c.ink }]}>
          <Text size={17} weight="semibold" style={{ color: c.bg }}>{tt('Көрсету · {0} ұсыныс', [countFor(x)])}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const Sep = () => { const k = useCardScale(); return <View style={{ height: Math.round(OFFER_CARD_GAP * k) }} />; };

const s = StyleSheet.create({
  search: SEARCH_FIELD,
  input: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: SEARCH_TEXT, paddingVertical: 0 },
  subs: { flexGrow: 1, gap: 8, paddingHorizontal: 8 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, height: 42, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
  grow: { flexGrow: 1, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 12 },
  reset: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 16 },
  opt: { borderRadius: 12, paddingVertical: 9, paddingHorizontal: 14 },
  apply: { height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
});
