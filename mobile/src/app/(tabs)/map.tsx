// Карта (Figma 21): A — картада (белгілер: сурет + ұсыныс саны, таңдалғаны қара + атауы; санат чиптері; «Менің орным»;
// төменде таңдалған мекеме: сурет, санат · км · ★ · Ашық/Жабық, «N ұсыныс · X ₸-дан», «Бағыт» және «Мекемеге өту»);
// B — тізімде (картаның мәтіндік баламасы: экран оқу құралы үшін; қашықтық не А–Я бойынша, санат түсті нүктемен).
// Іздеу мен санат сүзгісі екеуінде бірдей. Орналасу рұқсаты болмаса — алдымен түсіндірме (21-C), бас тартса — А–Я, қашықтықсыз.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCatalogModel } from '@/catalog/api';
import { ChipRow, FilterChip } from '@/catalog/Filters';
import { closedText, fmtKm, norm } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { KIND_LABEL, TILE_ART } from '@/home/parts';
import { money, useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useLocation } from '@/location/LocationProvider';
import { MapCanvas, mapAvailable } from '@/map/SafeMap';
import type { MapCanvasHandle, Pin } from '@/map/types';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { SearchField } from '@/ui/SearchField';
import { Sheet } from '@/ui/Sheet';
import { SplitPanel } from '@/ui/SplitPanel';
import { TAB_BAR_HEIGHT } from '@/ui/TabBar';
import { Text } from '@/ui/Text';

const KIND_DOT: Record<Kind, ColorName> = { food: 'orange', coffee: 'green', hair: 'violet' };

export default function MapScreen() {
  const { c, scheme } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { model } = useCatalogModel();
  const { perm, asked, coords } = useLocation();
  const canvas = useRef<MapCanvasHandle>(null);
  const toast = useToast();
  const [mode, setMode] = useState<'map' | 'list'>(mapAvailable ? 'map' : 'list');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [byName, setByName] = useState(false);
  const [sortSheet, setSortSheet] = useState(false);
  const { height: winH } = useWindowDimensions();
  const [panel, setPanel] = useState(0);
  const panelH = useSharedValue(0);
  const fabSt = useAnimatedStyle(() => ({ bottom: Math.min(panelH.get(), winH * 0.55) + 12, opacity: panelH.get() > winH * 0.55 ? 0 : 1 }));

  // Бірінші ашылғанда: рұқсат әлі сұралмаған болса — түсіндірме (Figma 21-C)
  useFocusEffect(useCallback(() => { if (perm === 'undetermined' && !asked) router.push('/location'); }, [perm, asked]));

  const pins: Pin[] = useMemo(() => (model?.venues ?? [])
    .filter((v) => v.branch?.lat != null && v.branch?.lng != null)
    .filter((v) => kind === 'all' || v.kind === kind)
    .filter((v) => !q.trim() || norm(v.name).includes(norm(q).trim()))
    .map((v) => ({ ...v, lat: v.branch!.lat!, lng: v.branch!.lng! })), [model, kind, q]);
  const sortByName = byName || !coords;
  const list = useMemo(() => [...pins].sort((a, b) => (sortByName ? a.name.localeCompare(b.name) : (a.km ?? 99) - (b.km ?? 99))), [pins, sortByName]);
  const picked = pins.find((p) => p.slug === sel) ?? null;
  const tabSpace = ins.bottom + TAB_BAR_HEIGHT + 14;

  const directions = (p: Pin) => {
    const ll = `${p.lat},${p.lng}`;
    const url = Platform.OS === 'ios' ? `maps://?daddr=${ll}` : Platform.OS === 'android' ? `geo:0,0?q=${ll}(${encodeURIComponent(p.name)})` : `https://www.google.com/maps/dir/?api=1&destination=${ll}`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${ll}`));
  };

  const venueRow = (p: Pin) => (
            <Pressable testID={`venue-${p.slug}`} accessibilityLabel={`${p.name}. ${t(KIND_LABEL[p.kind])}. ${tt('{0} ұсыныс', [p.offers])}${p.km != null ? '. ' + fmtKm(p.km) : ''}`}
              onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: p.slug } })} scaleTo={0.99} style={s.vRow}>
              <View style={[s.vArt, { backgroundColor: c[photoBg[p.kind]] }]}>{p.photo ? <Image source={{ uri: p.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Image source={TILE_ART[p.kind]} style={{ width: 36, height: 36 }} contentFit="contain" />}</View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text size={16} weight="semibold" numberOfLines={1}>{p.name}</Text>
                <View style={s.meta}>
                  <View style={[s.dot, { backgroundColor: c[KIND_DOT[p.kind]] }]} />
                  <Text size={13} color="ink2" numberOfLines={1}>{`${t(KIND_LABEL[p.kind])} · ${tt('{0} ұсыныс', [p.offers])}`}</Text>
                  {p.rating ? <><Text size={13} color="ink2"> · </Text><Icon name="star" size={12} /><Text size={13} color="ink2"> {String(p.rating).replace('.', ',')}</Text></> : null}
                </View>
              </View>
              {p.km != null ? <Text size={15} weight="semibold">{fmtKm(p.km)}</Text> : null}
            </Pressable>
  );

  const sortRow = (
    <Pressable testID="map-sort" accessibilityRole="button" onPress={() => setSortSheet(true)} disabled={!coords} feedback="selection" scaleTo={1} style={s.sortRow}>
      <Text size={14} color="ink3">{tt('{0} мекеме', [list.length])} · </Text>
      <Text size={14} weight="semibold">{sortByName ? t('А–Я бойынша') : t('Қашықтық бойынша')}</Text>
      {coords ? <Icon name="chevDown" size={16} /> : null}
    </Pressable>
  );
  const sortSheetEl = (
    <Sheet open={sortSheet} onClose={() => setSortSheet(false)}>
      <View style={{ paddingHorizontal: 16, gap: 8 }}>
        {([[false, 'Қашықтық бойынша'], [true, 'А–Я бойынша']] as const).map(([v, label]) => (
          <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: byName === v }} onPress={() => { setByName(v); setSortSheet(false); }} style={[s.sortOpt, { backgroundColor: c.surface }]}>
            <Text size={16} weight={byName === v ? 'semibold' : 'regular'} style={{ flex: 1 }}>{t(label)}</Text>
            {byName === v ? <Icon name="check" size={18} color="greenInk" /> : null}
          </Pressable>
        ))}
      </View>
    </Sheet>
  );

  const top = (
    <View style={{ gap: 12, paddingHorizontal: 16 }}>
      <View style={s.bar}>
        {router.canGoBack() ? (
          <Pressable testID="map-back" accessibilityLabel={t('Артқа')} onPress={goBack} style={[s.round, { backgroundColor: c.surface }]}><Icon name="back" size={24} /></Pressable>
        ) : null}
        <SearchField testID="map-search" value={q} onChange={setQ} placeholder={t('Іздеу')} label={t('Мекемені іздеу')} />
      </View>
      <ChipRow label={t('Санаттар')}>
        <FilterChip testID="map-kind-all" label={t('Барлығы')} on={kind === 'all'} onPress={() => { setKind('all'); setSel(null); }} />
        {(['food', 'coffee', 'hair'] as Kind[]).map((k) => <FilterChip key={k} testID={`map-kind-${k}`} label={t(KIND_LABEL[k])} on={kind === k} onPress={() => { setKind(k); setSel(null); }} />)}
      </ChipRow>
    </View>
  );

  if (mode === 'list' || !MapCanvas) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top + 6 }} testID="map-list">
        {top}
        {sortRow}
        <FlatList
          data={list} keyExtractor={(p) => p.slug}
          style={[s.listCard, { backgroundColor: c.surface }]}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: tabSpace + 40 }}
          ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />}
          renderItem={({ item: p }) => venueRow(p)}
        />
        {/* «Картада» батырмасы әрқашан көрінеді (Патша, 2026-12-01). Карта кілті жинаққа енбесе — қысқа хабар (кілт: bash ops/eas.sh maps) */}
        <Pressable testID="map-to-map" onPress={() => (mapAvailable ? setMode('map') : toast(t('Карта келесі жаңартуда қосылады'), 'info'))} style={[s.switch, { backgroundColor: c.ink, bottom: tabSpace }]}>
          <Icon name="mapLine" size={18} color="bg" />
          <Text size={15} weight="semibold" style={{ color: c.bg }}>{t('Картада')}</Text>
        </Pressable>
        {sortSheetEl}
      </View>
    );
  }

  const cardH = picked ? 176 : 0;
  // Split View (Патша, 2026-12-04): картаның астында тартылатын тізім панелі — 3 нүкте: тақырып ғана · жартысы · толық (іздеу жолына дейін).
  // Мекеме белгісі басылғанда панель жасырылып, мекеме карточкасы шығады; жабылғанда панель бұрынғы орнына қайтады.
  const snaps = [tabSpace + 58, tabSpace + Math.round((winH - tabSpace) * 0.42), winH - ins.top - 124];
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} testID="map">
      <MapCanvas ref={canvas} pins={pins} selected={sel} onSelect={setSel} me={coords} dark={scheme === 'dark'} bottomInset={picked ? tabSpace + cardH : snaps[panel]} />
      <View style={{ paddingTop: ins.top + 6 }} pointerEvents="box-none">{top}</View>
      <SplitPanel testID="map-panel" snaps={snaps} index={panel} onIndex={setPanel} bottom={0} hidden={Boolean(picked)} height={panelH}
        header={sortRow}>
        <FlatList
          data={list} keyExtractor={(p) => p.slug} scrollEnabled={panel > 0}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: tabSpace + 24 }}
          ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />}
          renderItem={({ item: p }) => venueRow(p)}
        />
      </SplitPanel>
      {sortSheetEl}
      <Animated.View pointerEvents="box-none" style={[s.fabs, picked ? { bottom: tabSpace + cardH + 12 } : fabSt]}>
        <Pressable testID="map-locate" accessibilityLabel={t('Менің орным')} onPress={() => {
            if (coords) canvas.current?.focus(coords, true);
            else if (perm === 'denied') void Linking.openSettings(); // жүйеде тыйым салынған — баптауда ғана қосылады
            else if (perm !== 'granted') router.push('/location');
            // рұқсат бар, координата әлі келмеді — ештеңе (келгенде көк нүкте шығады)
          }}
          style={[s.locate, { backgroundColor: c.surface }]}><Icon name="locate" size={22} color="blue" /></Pressable>
        {!picked && panel < 2 ? (
          <Pressable testID="map-to-list" onPress={() => setPanel(2)} style={[s.switchInline, { backgroundColor: c.ink }]}>
            <Icon name="list" size={18} color="bg" />
            <Text size={15} weight="semibold" style={{ color: c.bg }}>{t('Тізімде')}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
      {picked ? (
        <Animated.View key={picked.slug} entering={reduce ? undefined : FadeInDown.duration(200)} exiting={reduce ? undefined : FadeOutDown.duration(150)}
          style={[s.card, { backgroundColor: c.surface, bottom: tabSpace }]} testID="map-card">
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={[s.cArt, { backgroundColor: c[photoBg[picked.kind]] }]}>{picked.photo ? <Image source={{ uri: picked.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Image source={TILE_ART[picked.kind]} style={{ width: 48, height: 48 }} contentFit="contain" />}</View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text size={18} weight="semibold" numberOfLines={1}>{picked.name}</Text>
              <View style={s.meta}>
                <Text size={13} color="ink2" numberOfLines={1}>{[t(KIND_LABEL[picked.kind]), picked.km != null ? fmtKm(picked.km) : null].filter(Boolean).join(' · ')}</Text>
                {picked.rating ? <><Text size={13} color="ink2"> · </Text><Icon name="star" size={12} /><Text size={13} color="ink2"> {String(picked.rating).replace('.', ',')}</Text></> : null}
                {picked.open != null ? <Text size={13} color={picked.open ? 'greenInk' : 'red'}>{` · ${picked.open ? t('Ашық') : (closedText(picked.branch?.hours ?? null, lang) ?? t('Жабық'))}`}</Text> : null}
              </View>
              <Text size={13} weight="semibold">{picked.fromPrice != null ? tt('{0} ұсыныс · {1}-дан', [picked.offers, money(picked.fromPrice)]) : tt('{0} ұсыныс', [picked.offers])}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable testID="map-directions" onPress={() => directions(picked)} style={[s.btn, { backgroundColor: c.fill }]}>
              <Icon name="locate" size={16} />
              <Text size={15} weight="semibold">{t('Бағыт')}</Text>
            </Pressable>
            <Pressable testID="map-open-venue" onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: picked.slug } })} style={[s.btn, { backgroundColor: c.ink }]}>
              <Text size={15} weight="semibold" style={{ color: c.bg }}>{t('Мекемеге өту')}</Text>
            </Pressable>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  fabs: { position: 'absolute', right: 16, alignItems: 'flex-end', gap: 12 },
  locate: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  switchInline: { height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18 },
  switch: { position: 'absolute', right: 16, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18 },
  card: { position: 'absolute', left: 12, right: 12, borderRadius: 16, padding: 14, gap: 14, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  cArt: { width: 64, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  btn: { flex: 1, height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  listCard: { flex: 1, marginHorizontal: 0, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  vRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  vArt: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  sortOpt: { minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
});
