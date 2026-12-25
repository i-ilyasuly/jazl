// Іздеу — Duet 13 (834:7706, Патша: «түпнұсқа қалды, түстері Duet негізіне ауыстырылды; тек сұрыптау парағы v1-a»). Өлшемдер Figma 393 × k.
// • Бет — $surface (dSurface). Іздеу жолы (қауіпсіз аймақтан 4 төмен, биіктігі 52, шеттері 16, аралығы 12): өріс 47 (бұрыш 12, $elevated,
//   жиегі 1,5 — фокуста ink, әйтпесе line; белгіше 20 ink3; мәтін 15 — бос кезде Regular ink3, жазғанда Medium ink; курсор — success;
//   тазалау — 20-лық ink3 дөңгелек) + «Болдырмау» 15 Semi Bold ink2.
// • Бастапқы (28 төмен, бөлімдер арасы 20, тақырып пен мазмұн арасы 12): «Соңғы іздеулер» 17 Bold + «Өшіру» 13 Semi Bold ink2 → чиптер 36
//   ($elevated, жиегі line, ×); «Санаттар» → 3 тақтайша 115×137 ($elevated, бұрыш 16, сурет 95×70); «Танымал» → тізім ($elevated, бұрыш 16,
//   жолы 43: тренд белгісі success, 15 Medium, › ink3).
// • Нәтиже (12 төмен): чиптер 36 (таңдалғаны ink + сұрыптау белгісі; қалғаны $elevated + line) → 18 → «N ұсыныс · «сұрау»» 13 Medium ink2 →
//   карточкалар (аралығы 12; ақылы — warningSoft/accentSoft, қалғаны $elevated) → «Басқа ұсыныстар» 17 Bold.
// • Ештеңе табылмады: 88-лік $elevated дөңгелек + searchX 40, 20 Bold, 15/21 ink2, «Сүзгіні тазалау» ($elevated, line, бұрыш 16);
//   «Сүйікті орныңыз Medeo-да жоқ па?» блогы ($elevated, бұрыш 16, шеттен 8) + ink «Бізге ұсыныңыз» (44, бұрыш 12).
// • Сұрыптау/сүзгі парағы — catalog/Filters SortFilterSheet (v1-a). Белсенді сүзгілер чип жолының басында «×»-пен көрінеді (бір басумен алынады).
// Басты беттегі іздеу жолағынан «өсіп» ашылу (№13): «Болдырмау» ені 0-ден ашылады, мазмұн жоғары қарай шығады.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useCatalogModel } from '@/catalog/api';
import { DEAL_MIN, NO_FILTER, SearchChip, SORT_LABEL, SortFilterSheet, distLabel, type SearchFilter } from '@/catalog/Filters';
import { inCity, score, sortOffers, type OfferVM, type SortKey } from '@/catalog/model';
import { OfferCard } from '@/catalog/OfferCard';
import { maskPii, track } from '@/lib/track';
import type { Kind } from '@/catalog/types';
import { KIND_LABEL, TILE_ART } from '@/home/parts';
import { useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useCity } from '@/location/city';
import { useLocation } from '@/location/LocationProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Controls';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale, useScaled } from '@/ui/scale';
import { searchHint } from '@/ui/searchHint';
import { Sheet } from '@/ui/Sheet';
import { Text, TextScale } from '@/ui/Text';

const RECENT_KEY = 'medeo.recentSearches';
const CHIPS: SortKey[] = ['relevance', 'near', 'cheap', 'best']; // Figma 13: чип жолы
const SHEET_SORTS: SortKey[] = ['relevance', 'near', 'cheap', 'best', 'rating']; // Figma 13 v1-a: парақтағы тәсілдер
const POPULAR = ['Донер', 'Латте', 'Бургер', 'Пицца', 'Шаш қию'];

/** Бөлім тақырыбы: Figma 17 Bold ink */
function H({ children }: { children: string }) { return <Text exact size={17} weight="bold" accessibilityRole="header">{children}</Text>; }

async function readRecent(): Promise<string[]> { try { return JSON.parse((await AsyncStorage.getItem(RECENT_KEY)) ?? '[]') as string[]; } catch { return []; } }
function writeRecent(v: string[]) { void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(v)).catch(() => undefined); }

export default function Search() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const S = useScaled(base);
  const z = (n: number) => sc(n, k);
  const reduceMotion = useReducedMotion();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [city] = useCity();
  const { model } = useCatalogModel();
  const { perm, asked, coords } = useLocation();
  // Басты беттен: санат (?kind=food) не «ең тиімділері» (?sort=best) — сұраусыз да тізім көрінеді
  const p = useLocalSearchParams<{ kind?: string; sort?: string }>();
  const [kind, setKind] = useState<Kind | null>(p.kind === 'food' || p.kind === 'coffee' || p.kind === 'hair' ? p.kind : null);
  const [browse, setBrowse] = useState(Boolean(kind) || p.sort === 'best');
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(true);
  const [sort, setSort] = useState<SortKey>(p.sort === 'best' ? 'best' : 'relevance');
  const [filter, setFilter] = useState<SearchFilter>(NO_FILTER);
  // Қашықтық сүзгісі орынсыз жұмыс істемейді (барлық km = null): орын жоқ кезде «500 м» таңдалса — рұқсат беті ашылады, сүзгі күтіп тұрады
  // да, орын анықталған сәтте қосылады. Әйтпесе чип «белсенді» болып көрініп, қаланың бәрі шыға берер еді.
  const [pendingDist, setPendingDist] = useState(0);
  if (coords && pendingDist) { setPendingDist(0); setFilter({ ...filter, dist: pendingDist }); }
  const [sheet, setSheet] = useState(false);
  const [suggest, setSuggest] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { void readRecent().then(setRecent); }, []);

  const offers = useMemo(() => inCity(model?.offers ?? [], city), [model, city]);
  // Мекеме күйі (сүзгі үшін): қазір ашық па, жеткізуі бар ма (ең жақын филиал бойынша — каталог моделі)
  const venue = useMemo(() => new Map((model?.venues ?? []).map((v) => [v.slug, { open: v.open === true, courier: Boolean(v.branch?.allowsCourier) }])), [model]);
  const counts = useMemo(() => { const r: Record<Kind, number> = { food: 0, coffee: 0, hair: 0 }; for (const o of offers) r[o.kind]++; return r; }, [offers]);
  const query = q.trim();
  const base0 = useMemo(() => (kind ? offers.filter((o) => o.kind === kind) : offers), [offers, kind]);
  const matched = useMemo(() => (query ? base0.filter((o) => score(o, query) > 0) : browse ? base0 : []), [base0, query, browse]);
  const pass = useMemo(() => (f: SearchFilter) => (o: OfferVM) => {
    const v = venue.get(o.venueSlug);
    return (!f.open || Boolean(v?.open)) && (!f.deal || o.discount >= DEAL_MIN) && (!f.courier || Boolean(v?.courier)) && (!f.dist || o.km == null || o.km <= f.dist);
  }, [venue]);
  const results = useMemo(() => sortOffers(matched.filter(pass(filter)), sort, query), [matched, pass, filter, sort, query]);
  const others = useMemo(() => (query && results.length ? sortOffers(offers.filter((o) => !results.includes(o)), 'near').slice(0, 4) : []), [offers, results, query]);
  const stats = useMemo(() => {
    const slugs = [...new Set(matched.map((o) => o.venueSlug))];
    return { open: slugs.filter((s2) => venue.get(s2)?.open).length, courier: slugs.filter((s2) => venue.get(s2)?.courier).length };
  }, [matched, venue]);
  const filtered = filter.open || filter.deal || filter.courier || filter.dist > 0;

  // Іздеу сұранысы серверге 1,5 с тоқтағанда, табылған санымен — Басқарудағы «таппады» есебі үшін
  useEffect(() => { if (query.length < 2) return; const id = setTimeout(() => track('search', query.slice(0, 40), { n: matched.length }), 1500); return () => clearTimeout(id); }, [query, matched.length]);

  const remember = (v: string) => {
    const x = v.trim(); if (!x) return;
    const next = [x, ...recent.filter((r) => r.toLowerCase() !== x.toLowerCase())].slice(0, 6);
    setRecent(next); writeRecent(next);
  };
  const run = (v: string) => { setQ(v); remember(v); Keyboard.dismiss(); };
  const needLoc = () => { if (perm !== 'granted' && !asked) router.push('/location'); };
  const pickSort = (key: SortKey) => { if (key === 'near') needLoc(); setSort(key); };
  const apply = (key: SortKey, f: SearchFilter) => {
    if (f.dist && !coords) { setSort(key); setPendingDist(f.dist); setFilter({ ...f, dist: 0 }); router.push('/location'); return; }
    pickSort(key); setPendingDist(0); setFilter(f);
  };
  const reset = () => { if (filtered || sort !== 'relevance') { setFilter(NO_FILTER); setSort('relevance'); setPendingDist(0); } else { setQ(''); input.current?.focus(); } };

  // Басты беттегі іздеу жолағынан «өсіп» ашылу (анимация №13): оң жақта «Болдырмау» ені 0-ден ашылады
  const morph = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => { if (!reduceMotion) morph.set(withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) })); }, [morph, reduceMotion]);
  const cancelSt = useAnimatedStyle(() => ({ maxWidth: 48 + morph.get() * 100, opacity: morph.get() }));

  const chips: SortKey[] = sort === 'rating' || sort === 'new' ? [...CHIPS, sort] : CHIPS;
  const offChip = (testID: string, label: string, off: () => void) => <SearchChip key={testID} testID={testID} role="button" label={`${label}  ×`} on onPress={off} />;

  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="search">
      <View style={[S.bar, { marginTop: ins.top + z(4) }]}>
        <View style={[S.field, { backgroundColor: c.elevated, borderColor: focus ? c.ink : c.line }]}>
          <Icon name="search" size={z(20)} color="ink3" strokePx={1.67} />
          <TextInput
            ref={input} testID="search-input" autoFocus value={q} onChangeText={setQ}
            onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onSubmitEditing={() => remember(q)}
            placeholder={t(searchHint())} placeholderTextColor={c.ink3} returnKeyType="search" autoCorrect={false}
            selectionColor={c.success} cursorColor={c.success} accessibilityLabel={t('Іздеу')}
            style={[S.input, { color: c.ink, fontFamily: q ? fonts.medium : fonts.regular, fontSize: z(15), letterSpacing: -0.09 * k }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
          />
          {q ? (
            <Pressable testID="search-clear" accessibilityLabel={t('Тазалау')} hitSlop={12} onPress={() => { setQ(''); input.current?.focus(); }}>
              <Icon name="clear" size={z(20)} color="ink3" on="elevated" />
            </Pressable>
          ) : null}
        </View>
        <Animated.View style={[{ overflow: 'hidden', alignItems: 'flex-end' }, cancelSt]}>
          <Pressable testID="search-cancel" onPress={goBack} hitSlop={8} scaleTo={0.96}>
            <Text exact size={15} weight="semibold" color="ink2" numberOfLines={1}>{t('Болдырмау')}</Text>
          </Pressable>
        </Animated.View>
      </View>

      <Animated.ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: z(!query && !browse ? 28 : 12), paddingBottom: ins.bottom + z(40) }}>
        {!query && !browse ? (
          <View style={S.page}>
            {recent.length ? (
              <View style={S.section} testID="recent">
                <View style={S.head}>
                  <View style={{ flex: 1 }}><H>{t('Соңғы іздеулер')}</H></View>
                  <Pressable testID="recent-clear" hitSlop={10} onPress={() => { setRecent([]); writeRecent([]); }}>
                    <Text exact size={13} weight="semibold" color="ink2">{t('Өшіру')}</Text>
                  </Pressable>
                </View>
                <View style={S.wrap}>
                  {recent.map((r) => (
                    <View key={r} style={[S.recent, { backgroundColor: c.elevated, borderColor: c.line }]}>
                      <Pressable accessibilityLabel={r} onPress={() => run(r)} scaleTo={0.97}><Text exact size={13} weight="semibold" numberOfLines={1}>{r}</Text></Pressable>
                      <Pressable accessibilityLabel={tt('«{0}» өшіру', [r])} hitSlop={12} onPress={() => { const n = recent.filter((x) => x !== r); setRecent(n); writeRecent(n); }}>
                        <Icon name="x" size={z(14)} color="ink3" strokePx={1.17} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <View style={S.section}>
              <H>{t('Санаттар')}</H>
              <View style={S.tiles}>
                {(['food', 'coffee', 'hair'] as Kind[]).map((kk) => (
                  <Pressable key={kk} testID={`cat-${kk}`} accessibilityRole="button" accessibilityLabel={`${t(KIND_LABEL[kk])}, ${tt('{0} ұсыныс', [counts[kk]])}`}
                    onPress={() => { setKind(kk); setBrowse(true); }} scaleTo={0.97} style={[S.tile, { backgroundColor: c.elevated }]}>
                    <Image source={TILE_ART[kk]} style={S.tileArt} contentFit="contain" />
                    <Text exact size={15} weight="semibold" numberOfLines={1} style={{ marginTop: z(8) }}>{t(KIND_LABEL[kk])}</Text>
                    <Text exact size={12} color="ink2" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{tt('{0} ұсыныс', [counts[kk]])}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            {/* Figma: «Танымал» мен тізім бет деңгейінде (аралық 20), санаттардағыдай 12 емес */}
            <H>{t('Танымал')}</H>
            <View style={[S.popular, { backgroundColor: c.elevated }]}>
              {POPULAR.map((w, i) => (
                <Pressable key={w} testID={`popular-${i}`} onPress={() => run(t(w))} scaleTo={0.99}
                  style={[S.popRow, i < POPULAR.length - 1 ? { borderBottomWidth: 1, borderBottomColor: c.line } : null]}>
                  <Icon name="trend" size={z(18)} color="success" strokePx={1.5} />
                  <Text exact size={15} weight="medium" style={{ flex: 1 }} numberOfLines={1}>{t(w)}</Text>
                  <Icon name="chev" size={z(18)} color="ink3" strokePx={1.5} />
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={t('Сұрыптау')}
              style={{ flexGrow: 0 }} contentContainerStyle={S.chips}>
              {kind ? offChip('search-kind', t(KIND_LABEL[kind]), () => { setKind(null); if (!query) setBrowse(false); }) : null}
              {filter.open ? offChip('search-f-open', t('Қазір ашық'), () => setFilter({ ...filter, open: false })) : null}
              {filter.deal ? offChip('search-f-deal', tt('−{0}% және көп', [DEAL_MIN]), () => setFilter({ ...filter, deal: false })) : null}
              {filter.courier ? offChip('search-f-courier', t('Жеткізу бар'), () => setFilter({ ...filter, courier: false })) : null}
              {filter.dist ? offChip('search-f-dist', tt('{0} дейін', [distLabel(filter.dist)]), () => setFilter({ ...filter, dist: 0 })) : null}
              {chips.map((key) => (
                <SearchChip key={key} testID={`search-sort-${key}`} label={t(SORT_LABEL[key].chip)} on={sort === key} icon={sort === key ? 'sort' : undefined}
                  onPress={() => (sort === key ? setSheet(true) : pickSort(key))} />
              ))}
            </ScrollView>
            {results.length ? (
              <View style={[S.page, { gap: z(12), marginTop: z(18) }]}>
                <Text exact size={13} weight="medium" color="ink2" testID="search-count">{query ? tt('{0} ұсыныс · «{1}»', [results.length, query]) : tt('{0} ұсыныс', [results.length])}</Text>
                {results.map((o) => <OfferCard key={o.slug} o={o} />)}
                {others.length ? (
                  <>
                    <H>{t('Басқа ұсыныстар')}</H>
                    {others.map((o) => <OfferCard key={o.slug} o={o} />)}
                  </>
                ) : null}
              </View>
            ) : (
              <>
                <View style={S.empty} testID="search-empty">
                  <View style={[S.emptyIcon, { backgroundColor: c.elevated }]}>{/* searchX 88-лік viewBox-та салынған (ортасындағы белгі 40): дөңгелекпен бірдей өлшемде береміз */}<Icon name="searchX" size={z(88)} color="ink3" strokePx={3.33} /></View>
                  <Text exact size={20} weight="bold" align="center" accessibilityRole="header">{t('Ештеңе табылмады')}</Text>
                  <Text exact size={15} lineHeight={21} color="ink2" align="center">{t('Емлесін тексеріп, басқа сөзбен іздеп көріңіз немесе сүзгіні тазалаңыз')}</Text>
                  <Pressable testID="search-reset" onPress={reset} scaleTo={0.97} style={[S.reset, { backgroundColor: c.elevated, borderColor: c.line }]}>
                    <Text exact size={15} weight="semibold">{t('Сүзгіні тазалау')}</Text>
                  </Pressable>
                </View>
                <View style={[S.suggest, { backgroundColor: c.elevated }]}>
                  <Text exact size={15} weight="bold">{t('Сүйікті орныңыз Medeo-да жоқ па?')}</Text>
                  <Text exact size={13} color="ink2">{t('Атауын жазыңыз — қосуға тырысамыз.')}</Text>
                  <Pressable testID="suggest-open" accessibilityRole="button" onPress={() => setSuggest(true)} scaleTo={0.98} style={[S.suggestBtn, { backgroundColor: c.ink }]}>
                    <Text exact size={15} weight="semibold" color="elevated">{t('Бізге ұсыныңыз')}</Text>
                  </Pressable>
                </View>
              </>
            )}
          </>
        )}
      </Animated.ScrollView>
      <SortFilterSheet open={sheet} onClose={() => setSheet(false)} keys={SHEET_SORTS} sort={sort} filter={filter} onApply={apply} stats={stats}
        countFor={(_, f) => matched.filter(pass(f)).length} />
      <SuggestSheet open={suggest} onClose={() => setSuggest(false)} initial={query} />
    </View>
    </TextScale.Provider>
  );
}

// «Бізге ұсыныңыз»: клиент жоқ мекеменің атын жазады. Бөлек API жоқ — іздеу оқиғасы ретінде жіберіледі (/v1/events: k=search,
// ref=атауы, m.n=0, m.via=suggest). Басқару → Көрсеткіштер → «Сұраныс: не іздейді, нені таппайды» тізімінде (metrics.ts) нәтижесіз сұрау
// болып көрінеді. Кіру керек (оқиғалар аккаунтқа байланады).
function SuggestSheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: string }) {
  const { t } = useT();
  const toast = useToast();
  const { requireAuth } = useAuth();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(open);
  if (open !== shown) { setShown(open); if (open) setName(initial); }
  const send = async () => {
    const v = name.trim(); if (v.length < 2) return;
    if (!requireAuth()) { onClose(); return; }
    setBusy(true);
    try {
      await api.post('/v1/events', { events: [{ k: 'search', ref: maskPii(v).slice(0, 80), m: { n: 0, via: 'suggest' } }] });
      toast(t('Рақмет! Ұсынысыңызды алдық'));
      onClose();
    } catch { toast(t('Жіберілмеді. Қайталап көріңіз'), 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose}>
      <View style={{ gap: 14, marginTop: 2 }}>
        <Text type="h2" accessibilityRole="header">{t('Бізге ұсыныңыз')}</Text>
        <Text type="body" color="ink2">{t('Атауын жазыңыз — қосуға тырысамыз.')}</Text>
        <Field testID="suggest-input" value={name} onChangeText={setName} placeholder={t('Мекеме атауы')} size={17} autoFocus maxLength={80} returnKeyType="send" onSubmitEditing={() => void send()} />
        <Button title={t('Жіберу')} onPress={() => void send()} loading={busy} disabled={name.trim().length < 2} testID="suggest-send" />
      </View>
    </Sheet>
  );
}

const base = StyleSheet.create({
  bar: { height: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  field: { flex: 1, height: 47, borderRadius: 12, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 12 },
  input: { flex: 1, minWidth: 0, padding: 0, height: 44 },
  page: { paddingHorizontal: 16, gap: 20 },
  section: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  recent: { height: 36, borderRadius: 18, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 14, paddingRight: 10 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, height: 137, borderRadius: 16, paddingTop: 10, paddingHorizontal: 10, paddingBottom: 12, gap: 2 },
  tileArt: { width: '100%', height: 70, borderRadius: 12 },
  popular: { borderRadius: 16, paddingVertical: 6, paddingHorizontal: 16 },
  popRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  chips: { gap: 8, paddingHorizontal: 16, alignItems: 'center' },
  empty: { alignItems: 'center', gap: 10, paddingHorizontal: 32, marginTop: 92 },
  emptyIcon: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  reset: { borderRadius: 16, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 18 },
  suggest: { marginTop: 82, marginHorizontal: 8, borderRadius: 16, padding: 16, gap: 10 },
  suggestBtn: { height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
