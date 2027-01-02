// Карта (Duet 2 · 19, Figma 883:17360 карта / 883:17456 тізім; қараңғы — 883:17563 / 883:17659).
// Картада: жоғарыда «Артқа» · «Мекеме немесе тағам» іздеуі · «Сүзгі» (сұрыптау); санаттар — Барлығы / Тағам / Кофе / Шаштараз / Қазір ашық
// (ақ қалқыма, көлеңкемен). Белгілер — баға капсуласы («6 000 ₸»; таңдалғаны — көк). Төменде мекеме карточкалары көлденең айналады
// (312 · r20: сурет 56, «Тағам · 1,2 км · ★ 4,8 · Ашық», «3 пакет · 6 000 ₸-дан», «Бағыт» және «Пакеттер»), астында беттер нүктесі;
// үстінде «Тізім · N» және «Менің орным». Карточка ауысса — картадағы белгі де ауысады, белгі басылса — карточка соған келеді.
// Тізімде: сол жоғарғы бөлік (ақ, көлеңкесіз), «10 мекеме · 2 км ішінде» · «Жақыннан ▾», сұр тізім (r20) және ортада «Картада».
// Орналасу рұқсаты болмаса — алдымен түсіндірме (/location, Duet 2 · 30 v3-p). Бас тартса — Duet 2 · 30 v3-r (Figma 916:7232):
// «Алматы · 48 мекеме» · «Танымал ▾», сары ескерту «Орныңыз белгісіз / {қала} бойынша көрсетіп тұрмыз» + «Қосу»,
// тізім рейтинг бойынша, оң жақта қашықтықтың орнына мекеменің мекенжайы (бэкендте аудан жоқ — көшесі).
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogModel } from '@/catalog/api';
import { fmtKm, inCity, norm } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { KIND_LABEL, TILE_ART } from '@/home/CategoryShelf';
import { decimal, money, useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useCity } from '@/location/city';
import { useLocation } from '@/location/LocationProvider';
import { CITIES } from '@/onboarding/cities';
import { MapCanvas, mapAvailable } from '@/map/SafeMap';
import type { MapCanvasHandle, Pin } from '@/map/types';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, alpha, fixed } from '@/theme/tokens';
import { useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';

type Chip = Kind | 'all' | 'open';
const CHIPS: { key: Chip; label: string }[] = [
  { key: 'all', label: 'Барлығы' }, { key: 'food', label: KIND_LABEL.food }, { key: 'coffee', label: KIND_LABEL.coffee }, { key: 'hair', label: KIND_LABEL.hair }, { key: 'open', label: 'Қазір ашық' },
];
const SHADOW = `0 4px 14px ${alpha(fixed.black, 0.12)}`;
const rating = (r: number) => decimal(r);
type Sort = 'near' | 'popular' | 'name';
const SORT_LABEL: Record<Sort, string> = { near: 'Жақыннан', popular: 'Танымал', name: 'А–Я' };
const SORTERS: Record<Sort, (a: Pin, b: Pin) => number> = {
  near: (a, b) => (a.km ?? 99) - (b.km ?? 99),
  popular: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviews - a.reviews || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
};

export default function MapScreen() {
  const { c, scheme } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { width: winW } = useWindowDimensions();
  const { model } = useCatalogModel();
  const { perm, asked, coords, request } = useLocation();
  const [city] = useCity();
  const cityName = t(CITIES.find((x) => x.key === city)?.label ?? 'Қарағанды');
  const canvas = useRef<MapCanvasHandle>(null);
  const cards = useRef<FlatList<Pin>>(null);
  const toast = useToast();
  const [mode, setMode] = useState<'map' | 'list'>(mapAvailable ? 'map' : 'list');
  const [chip, setChip] = useState<Chip>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  // Карточканың нақты биіктігі өлшенеді: жүйеде қаріп үлкен болса, карточка өседі — «Тізім» батырмасы оған тимесін (Патша, 20.12)
  const [blockH, setBlockH] = useState<number | null>(null);
  const [sortPick, setSortPick] = useState<Sort | null>(null);
  const [sortSheet, setSortSheet] = useState(false);

  // Бірінші ашылғанда: рұқсат әлі сұралмаған болса — түсіндірме
  useFocusEffect(useCallback(() => { if (perm === 'undetermined' && !asked) router.push('/location'); }, [perm, asked]));

  // «Мекеме немесе тағам»: мекеме атауы немесе оның ұсынысының атауы сәйкес келсе
  const hit = useMemo(() => {
    const s = norm(q).trim();
    if (!s) return null;
    return new Set(inCity(model?.offers ?? [], city).filter((o) => norm(o.name).includes(s)).map((o) => o.venueSlug));
  }, [model, city, q]);
  // Орын белгісіз болса — «Танымал» (рейтинг), белгілі болса — «Жақыннан»
  const sort: Sort = sortPick === 'name' ? 'name' : sortPick === 'popular' || !coords ? 'popular' : 'near';
  const pins: Pin[] = useMemo(() => inCity(model?.venues ?? [], city)
    .filter((v) => v.branch?.lat != null && v.branch?.lng != null)
    .filter((v) => chip === 'all' || (chip === 'open' ? v.open === true : v.kind === chip))
    .filter((v) => !hit || hit.has(v.slug) || norm(v.name).includes(norm(q).trim()))
    .map((v) => ({ ...v, lat: v.branch!.lat!, lng: v.branch!.lng! }))
    .sort(SORTERS[sort]), [model, city, chip, hit, q, sort]);
  const selIdx = Math.max(0, pins.findIndex((p) => p.slug === sel));
  const current = pins[selIdx] ?? null;

  const directions = (p: Pin) => {
    const ll = `${p.lat},${p.lng}`;
    const url = Platform.OS === 'ios' ? `maps://?daddr=${ll}` : Platform.OS === 'android' ? `geo:0,0?q=${ll}(${encodeURIComponent(p.name)})` : `https://www.google.com/maps/dir/?api=1&destination=${ll}`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${ll}`));
  };
  const openVenue = (p: Pin) => router.push({ pathname: '/venue/[slug]', params: { slug: p.slug } });
  const packsLine = (p: Pin) => (p.fromPrice != null ? tt('{0} пакет · {1}-дан', [p.offers, money(p.fromPrice)]) : tt('{0} пакет', [p.offers]));
  const pickChip = (x: Chip) => { setChip(x); setSel(null); cards.current?.scrollToOffset({ offset: 0, animated: false }); };

  const art = (p: Pin, d: number) => (
    <View style={{ width: z(d), height: z(d), borderRadius: z(14), overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c[photoBg[p.kind]] }}>
      {p.photo ? <Image source={{ uri: p.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Image source={TILE_ART[p.kind]} style={{ width: z(d * 0.7), height: z(d * 0.7) }} contentFit="contain" />}
    </View>
  );

  // Жоғарғы бөлік: картада — ақ қалқыма көлеңкемен, тізімде — ақ, көлеңкесіз (Figma 883:17394 / 883:17460)
  const top = (float: boolean) => {
    const bg = float ? c.elevated : c.dSurface;
    const shadow = float ? { boxShadow: SHADOW } : null;
    return (
      <View style={{ gap: z(12) }} pointerEvents="box-none">
        <View style={[s.row, { gap: z(8), paddingHorizontal: z(16) }]}>
          <Pressable testID="map-back" accessibilityRole="button" accessibilityLabel={t('Артқа')} onPress={goBack} hitSlop={6} scaleTo={0.92}
            style={[s.center, shadow, { width: z(44), height: z(44), borderRadius: 999, backgroundColor: bg }]}>
            <Icon name="back" size={z(24)} />
          </Pressable>
          <View style={[s.row, shadow, { flex: 1, height: z(44), borderRadius: z(22), paddingHorizontal: z(14), gap: z(8), backgroundColor: bg }]}>
            <Icon name="search" size={z(20)} color="ink3" />
            <TextInput testID="map-search" value={q} onChangeText={setQ} placeholder={t('Мекеме немесе тағам')} placeholderTextColor={c.ink3} accessibilityLabel={t('Мекемені іздеу')}
              returnKeyType="search" autoCorrect={false} style={{ flex: 1, padding: 0, color: c.ink, fontFamily: fonts.regular, fontSize: z(15), lineHeight: z(20) }} />
            {q ? <Pressable testID="map-search-clear" accessibilityLabel={t('Тазалау')} onPress={() => setQ('')} hitSlop={8}><Icon name="clear" size={z(18)} color="ink3" /></Pressable> : null}
          </View>
          <Pressable testID="map-sort" accessibilityRole="button" accessibilityLabel={t('Сұрыптау')} onPress={() => setSortSheet(true)} hitSlop={6} scaleTo={0.92}
            style={[s.center, shadow, { width: z(44), height: z(44), borderRadius: 999, backgroundColor: bg }]}>
            <Icon name="filter" size={z(16)} />
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={t('Санаттар')} style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: z(8), paddingHorizontal: z(16), paddingBottom: float ? z(10) : 0 }}>
          {CHIPS.map((x) => {
            const on = chip === x.key;
            return (
              <Pressable key={x.key} testID={`map-kind-${x.key}`} accessibilityRole="radio" aria-checked={on} feedback="selection" onPress={() => pickChip(x.key)}
                style={[shadow, { paddingHorizontal: z(14), paddingVertical: z(8), borderRadius: 999, backgroundColor: on ? c.accent : bg }]}>
                <Text type="caption" style={{ color: on ? c.dOnAccent : c.ink }}>{t(x.label)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  const sortSheetEl = (
    <Sheet open={sortSheet} onClose={() => setSortSheet(false)}>
      <View style={{ paddingHorizontal: 16, gap: 8 }}>
        {([['near', 'Қашықтық бойынша'], ['popular', 'Танымал'], ['name', 'А–Я бойынша']] as const).map(([v, label]) => {
          const on = sort === v;
          const off = v === 'near' && !coords;
          return (
            <Pressable key={label} testID={`map-sort-${v}`} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: off }} disabled={off}
              onPress={() => { setSortPick(v); setSortSheet(false); }} style={[s.sortOpt, { backgroundColor: c.dSurface, opacity: off ? 0.4 : 1 }]}>
              <Text type={on ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>{t(label)}</Text>
              {on ? <Icon name="gCheck" size={18} color="accent" /> : null}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );

  if (mode === 'list' || !MapCanvas) {
    const far = pins.reduce((m, p) => Math.max(m, p.km ?? 0), 0);
    return (
      <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top + z(2) }} testID="map-list">
        {top(false)}
        <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: z(16), marginTop: z(16), marginBottom: z(12) }]}>
          <Text type="caption" color="ink2" testID="map-summary">{coords && far > 0 ? tt('{0} мекеме · {1} км ішінде', [pins.length, Math.max(1, Math.ceil(far))]) : `${cityName} · ${tt('{0} мекеме', [pins.length])}`}</Text>
          <Pressable testID="map-sort-row" accessibilityRole="button" onPress={() => setSortSheet(true)} hitSlop={8}>
            <Text type="caption">{`${t(SORT_LABEL[sort])} ▾`}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: z(16), paddingBottom: ins.bottom + z(80) }} showsVerticalScrollIndicator={false}>
          {perm !== 'granted' && perm !== 'unknown' ? (
            <View testID="map-noloc" style={[s.row, { gap: z(12), paddingLeft: z(14), paddingRight: z(12), paddingVertical: z(12), borderRadius: z(16), backgroundColor: c.warningSoft, marginBottom: z(12) }]}>
              <View style={[s.center, { width: z(36), height: z(36), borderRadius: 999, backgroundColor: c.paper }]}><Icon name="gPin" size={z(20)} color="warning" /></View>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text exact size={14} weight="semibold" tracking={0}>{t('Орныңыз белгісіз')}</Text>
                <Text exact size={13} tracking={0} color="ink2">{tt('{0} бойынша көрсетіп тұрмыз', [cityName])}</Text>
              </View>
              <Pressable testID="map-noloc-on" accessibilityRole="button" hitSlop={6} scaleTo={0.96}
                onPress={() => { if (perm === 'denied') void Linking.openSettings(); else void request(); }}
                style={{ paddingHorizontal: z(14), paddingVertical: z(8), borderRadius: 999, backgroundColor: c.paper }}>
                <Text exact size={13} weight="semibold" tracking={0} color="accent">{t('Қосу')}</Text>
              </Pressable>
            </View>
          ) : null}
          {pins.length ? (
            <View style={{ backgroundColor: c.dSurface, borderRadius: z(20), paddingHorizontal: z(14) }}>
              {pins.map((p, i) => (
                <Pressable key={p.slug} testID={`venue-${p.slug}`} onPress={() => openVenue(p)} scaleTo={0.99}
                  accessibilityLabel={[p.name, t(KIND_LABEL[p.kind]), p.open == null ? null : t(p.open ? 'Ашық' : 'Жабық'), packsLine(p), p.km != null ? fmtKm(p.km) : null].filter(Boolean).join('. ')}
                  style={[s.row, { gap: z(12), paddingVertical: z(12) }, i < pins.length - 1 ? { borderBottomWidth: 1, borderBottomColor: c.line } : null]}>
                  {art(p, 56)}
                  <View style={{ flex: 1, gap: z(3) }}>
                    <Text type="bodyStrong" numberOfLines={1}>{p.name}</Text>
                    <Text type="caption" color="ink2" numberOfLines={1}>
                      {[t(KIND_LABEL[p.kind]), p.rating ? `★ ${rating(p.rating)}` : null].filter(Boolean).join(' · ')}
                      {p.open != null ? <Text type="caption" color={p.open ? 'success' : 'ink3'}>{` · ${t(p.open ? 'Ашық' : 'Жабық')}`}</Text> : null}
                    </Text>
                    <Text type="caption" color="accentInk" numberOfLines={1}>{packsLine(p)}</Text>
                  </View>
                  {p.km != null ? <Text type="bodyStrong">{fmtKm(p.km)}</Text>
                    : p.branch?.address ? <Text exact size={13} lineHeight={22} weight="medium" tracking={0} color="ink2" numberOfLines={1} style={{ maxWidth: z(110) }}>{p.branch.address.split(',')[0].trim()}</Text> : null}
                </Pressable>
              ))}
            </View>
          ) : (
            <Text type="body" color="ink2" align="center" style={{ paddingTop: z(40) }} testID="map-empty">{t('Ештеңе табылмады')}</Text>
          )}
        </ScrollView>
        {/* «Картада» әрқашан көрінеді. Карта кілті жинаққа енбесе — қысқа хабар (кілт: bash ops/eas.sh maps) */}
        <Pressable testID="map-to-map" accessibilityRole="button" onPress={() => (mapAvailable ? setMode('map') : toast(t('Карта келесі жаңартуда қосылады'), 'info'))}
          style={[s.row, s.pill, { bottom: ins.bottom + z(2), alignSelf: 'center', gap: z(8), paddingHorizontal: z(18), paddingVertical: z(12), backgroundColor: c.ink }]}>
          <Icon name="mapLine" size={z(20)} color="bg" />
          <Text type="bodyStrong" style={{ color: c.bg }}>{t('Картада')}</Text>
        </Pressable>
        {sortSheetEl}
      </View>
    );
  }

  // Карточкалар: ені 312 (393-те), арасы 12 — келесісі шетінен көрініп тұрады
  const cardW = Math.min(z(312), winW - z(48));
  const step = cardW + z(12);
  const onCardsEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.max(0, Math.min(pins.length - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
    const p = pins[i];
    if (p && p.slug !== current?.slug) { setSel(p.slug); canvas.current?.focus(p); }
  };
  const pickPin = (slug: string | null) => {
    if (!slug) return;
    setSel(slug);
    const i = pins.findIndex((p) => p.slug === slug);
    if (i >= 0) cards.current?.scrollToOffset({ offset: i * step, animated: true });
  };
  const cardsH = z(14 + 64 + 12 + 40 + 14);
  const dots = pins.length > 1 && pins.length <= 12;
  const bottomBlock = ins.bottom + z(42) + (blockH ?? cardsH + (dots ? z(24) : 0));

  return (
    <View style={{ flex: 1, backgroundColor: c.surface2 }} testID="map">
      <MapCanvas ref={canvas} pins={pins} selected={current?.slug ?? null} onSelect={pickPin} me={coords} dark={scheme === 'dark'} bottomInset={bottomBlock + z(60)} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: ins.top + z(2) }} pointerEvents="box-none">{top(true)}</View>

      <View style={[s.row, { position: 'absolute', left: z(16), right: z(16), bottom: bottomBlock + z(16), justifyContent: 'space-between' }]} pointerEvents="box-none">
        <Pressable testID="map-to-list" accessibilityRole="button" onPress={() => setMode('list')}
          style={[s.row, { gap: z(8), paddingHorizontal: z(16), paddingVertical: z(12), borderRadius: 999, backgroundColor: c.elevated, boxShadow: SHADOW }]}>
          <Icon name="list" size={z(18)} />
          <Text type="bodyStrong">{tt('Тізім · {0}', [pins.length])}</Text>
        </Pressable>
        <Pressable testID="map-locate" accessibilityRole="button" accessibilityLabel={t('Менің орным')} onPress={() => {
            if (coords) canvas.current?.focus(coords, true);
            else if (perm === 'denied') void Linking.openSettings(); // жүйеде тыйым салынған — баптауда ғана қосылады
            else if (perm !== 'granted') router.push('/location');
          }}
          style={[s.center, { width: z(48), height: z(48), borderRadius: 999, backgroundColor: c.elevated, boxShadow: SHADOW }]}>
          <Icon name="locate" size={z(22)} color="accent" />
        </Pressable>
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: ins.bottom + z(42) }} pointerEvents="box-none" onLayout={(e) => setBlockH(e.nativeEvent.layout.height)}>
        {pins.length ? (
          <FlatList
            ref={cards} testID="map-cards" data={pins} keyExtractor={(p) => p.slug} horizontal showsHorizontalScrollIndicator={false}
            snapToInterval={step} decelerationRate="fast" disableIntervalMomentum onMomentumScrollEnd={onCardsEnd}
            getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
            contentContainerStyle={{ paddingHorizontal: z(16), gap: z(12), paddingVertical: z(10) }} style={{ marginVertical: -z(10) }}
            renderItem={({ item: p }) => (
              <View testID={p.slug === current?.slug ? 'map-card' : `map-card-${p.slug}`}
                style={{ width: cardW, padding: z(14), gap: z(12), borderRadius: z(20), backgroundColor: c.elevated, boxShadow: SHADOW }}>
                <Pressable onPress={() => openVenue(p)} scaleTo={0.99} accessibilityRole="button" style={[s.row, { gap: z(12) }]}>
                  {art(p, 56)}
                  <View style={{ flex: 1, gap: z(3) }}>
                    <Text type="bodyStrong" numberOfLines={1}>{p.name}</Text>
                    <Text type="caption" color="ink2" numberOfLines={1}>
                      {[t(KIND_LABEL[p.kind]), p.km != null ? fmtKm(p.km) : null, p.rating ? `★ ${rating(p.rating)}` : null, p.open == null ? null : t(p.open ? 'Ашық' : 'Жабық')].filter(Boolean).join(' · ')}
                    </Text>
                    <Text type="caption" color="accentInk" numberOfLines={1}>{packsLine(p)}</Text>
                  </View>
                </Pressable>
                <View style={[s.row, { gap: z(8) }]}>
                  <CardBtn testID={p.slug === current?.slug ? 'map-directions' : undefined} soft title={t('Бағыт')} onPress={() => directions(p)} />
                  <CardBtn testID={p.slug === current?.slug ? 'map-open-venue' : undefined} title={t('Пакеттер')} onPress={() => openVenue(p)} />
                </View>
              </View>
            )}
          />
        ) : (
          <View style={{ marginHorizontal: z(16), padding: z(16), borderRadius: z(20), backgroundColor: c.elevated, boxShadow: SHADOW }} testID="map-empty">
            <Text type="body" color="ink2" align="center">{t('Ештеңе табылмады')}</Text>
          </View>
        )}
        {dots ? (
          <View style={[s.row, { justifyContent: 'center', gap: z(6), marginTop: z(18) }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {pins.map((p, i) => <View key={p.slug} style={{ width: i === selIdx ? z(16) : z(6), height: z(6), borderRadius: 999, backgroundColor: i === selIdx ? c.accent : c.ink3, opacity: i === selIdx ? 1 : 0.35 }} />)}
          </View>
        ) : null}
      </View>
      {sortSheetEl}
    </View>
  );
}

/** Карточка батырмасы (Патша, 20.12: 52 тым үлкен) — 40 биік пилюля, 15 semibold; «Бағыт» — surface, «Пакеттер» — accent */
function CardBtn({ title, onPress, soft, testID }: { title: string; onPress: () => void; soft?: boolean; testID?: string }) {
  const { c, scheme } = useTheme();
  const k = usePageScale();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} scaleTo={0.97}
      style={{ flex: 1, minHeight: sc(40, k), paddingVertical: sc(8, k), borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: soft ? (scheme === 'dark' ? c.dSurface : c.surface2) : c.accent }}>
      <Text exact size={15} weight="semibold" tracking={0} color={soft ? 'ink' : 'dOnAccent'} numberOfLines={1}>{title}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  pill: { position: 'absolute', borderRadius: 999, boxShadow: SHADOW },
  sortOpt: { minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
});
