// Іздеу (Figma 14): A — бастапқы (соңғы іздеулер ×, санаттар, танымал); B — нәтиже (сұрыптау чиптері, «N ұсыныс · «сұрау»»,
// сәйкестері жоғарыда, астында «Басқа ұсыныстар»); D — ештеңе табылмады («Сүзгіні тазалау», «Бізге ұсыныңыз»); E — сұрыптау парағы.
// Өріс (Патша, C, 2026-12-11): басты беттегі сол сұр өріс — пішіні, түсі, кеңесі өзгермейді, тек курсор пайда болады; «×» тазалау
// (басу аймағы 44), қоңырау орнына «Болдырмау» — артқа. Іздеу каталогтың өзінен, әр әріп басылған сайын.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useCatalogModel } from '@/catalog/api';
import { ChipRow, FilterChip, SORT_LABEL, SortSheet } from '@/catalog/Filters';
import { score, sortOffers, type SortKey } from '@/catalog/model';
import { OfferCard } from '@/catalog/OfferCard';
import { maskPii, track } from '@/lib/track';
import type { Kind } from '@/catalog/types';
import { CategoryTiles, KIND_LABEL } from '@/home/parts';
import { useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useLocation } from '@/location/LocationProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Controls';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { SEARCH_FIELD, SEARCH_TEXT } from '@/ui/SearchField';
import { searchHint } from '@/ui/searchHint';
import { Sheet } from '@/ui/Sheet';
import { Empty } from '@/ui/States';
import { Text } from '@/ui/Text';

const RECENT_KEY = 'medeo.recentSearches';
const SORTS: SortKey[] = ['relevance', 'near', 'cheap', 'best', 'new'];
const POPULAR = ['Донер', 'Латте', 'Бургер', 'Пицца', 'Шаш қию'];

async function readRecent(): Promise<string[]> { try { return JSON.parse((await AsyncStorage.getItem(RECENT_KEY)) ?? '[]') as string[]; } catch { return []; } }
function writeRecent(v: string[]) { void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(v)).catch(() => undefined); }

export default function Search() {
  const { c, scheme } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { model } = useCatalogModel();
  const { perm, asked } = useLocation();
  // Басты беттен: санат (?kind=food) не «ең тиімділері» (?sort=best) — сұраусыз да тізім көрінеді
  const p = useLocalSearchParams<{ kind?: string; sort?: string }>();
  const [kind, setKind] = useState<Kind | null>(p.kind === 'food' || p.kind === 'coffee' || p.kind === 'hair' ? p.kind : null);
  const [browse, setBrowse] = useState(Boolean(kind) || p.sort === 'best');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>(p.sort === 'best' ? 'best' : 'relevance');
  const [sheet, setSheet] = useState(false);
  const [suggest, setSuggest] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { void readRecent().then(setRecent); }, []);

  const offers = useMemo(() => model?.offers ?? [], [model]);
  const counts = useMemo(() => { const r: Record<Kind, number> = { food: 0, coffee: 0, hair: 0 }; for (const o of offers) r[o.kind]++; return r; }, [offers]);
  const query = q.trim();
  const base = useMemo(() => (kind ? offers.filter((o) => o.kind === kind) : offers), [offers, kind]);
  const matched = useMemo(() => (query ? base.filter((o) => score(o, query) > 0) : browse ? base : []), [base, query, browse]);
  const results = useMemo(() => sortOffers(matched, sort, query), [matched, sort, query]);
  const others = useMemo(() => (query && matched.length ? sortOffers(offers.filter((o) => !matched.includes(o)), 'near').slice(0, 4) : []), [offers, matched, query]);

  // Іздеу сұранысы серверге (мини-қосымшадағыдай): 1,5 с тоқтағанда, табылған санымен — Басқарудағы «таппады» есебі үшін
  useEffect(() => { if (query.length < 2) return; const id = setTimeout(() => track('search', query.slice(0, 40), { n: matched.length }), 1500); return () => clearTimeout(id); }, [query, matched.length]);

  const remember = (v: string) => {
    const x = v.trim(); if (!x) return;
    const next = [x, ...recent.filter((r) => r.toLowerCase() !== x.toLowerCase())].slice(0, 6);
    setRecent(next); writeRecent(next);
  };
  const run = (v: string) => { setQ(v); remember(v); Keyboard.dismiss(); };
  const pickSort = (k: SortKey) => {
    if (k === 'near' && perm !== 'granted' && !asked) router.push('/location');
    setSort(k);
  };

  // Басты беттегі іздеу жолағынан «өсіп» ашылу (анимация №13, Патша 2026-12-01): өріс басты беттегідей дөңгелек (26) күйден
  // 16 радиусқа ауысады, оң жақта «Болдырмау» ені 0-ден ашылады (басты беттегі қоңырау орны), төмендегі мазмұн жоғары қарай шығады.
  const morph = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => { if (!reduceMotion) morph.set(withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) })); }, [morph, reduceMotion]);
  const cancelSt = useAnimatedStyle(() => ({ maxWidth: 48 + morph.get() * 100, opacity: morph.get() }));
  return (
    // D түс шешімі (Патша 2026-12-14, Figma 14 «· D»): бет ақ (homeBg); өріс, санат тақтайшалары, «Танымал», ұсыныс блогы — homeContainer;
    // чиптер мен «Сүзгіні тазалау» ақ + жұқа жиек; карточкалар tone="flat". Қараңғыда өріс бұрынғыдай searchFill (жолақ #1C1C1E-мен қосылмасын).
    <View style={{ flex: 1, backgroundColor: c.homeBg }}>
      {/* Басты беттегідей ақ тақта: өріс сол орында, сол түсте қалады — «басқа өріске түстім» деген сезім болмайды */}
      <View style={[s.bar, { paddingTop: ins.top + 6, backgroundColor: c.surface, shadowColor: c.shadow, shadowOpacity: scheme === 'dark' ? 0.4 : 0.08 }]}>
        <View style={[s.field, { backgroundColor: scheme === 'dark' ? c.searchFill : c.homeContainer }]}>
          <Icon name="search" size={20} color="ink" />
          <TextInput
            ref={input} testID="search-input" autoFocus value={q} onChangeText={setQ}
            onSubmitEditing={() => remember(q)}
            placeholder={t(searchHint())} placeholderTextColor={c.ink2} returnKeyType="search" autoCorrect={false}
            selectionColor={c.green} cursorColor={c.green} accessibilityLabel={t('Іздеу')}
            style={[s.input, { color: c.ink, fontFamily: fonts.regular }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
          />
          {q ? (
            <Pressable testID="search-clear" accessibilityLabel={t('Тазалау')} hitSlop={12} onPress={() => { setQ(''); input.current?.focus(); }}>
              <Icon name="clear" size={20} color="ink3" on="onAccent" />
            </Pressable>
          ) : null}
        </View>
        <Animated.View style={[{ overflow: 'hidden', alignItems: 'flex-end' }, cancelSt]}>
          <Pressable testID="search-cancel" onPress={goBack} hitSlop={8} scaleTo={0.96}>
            <Text size={15} weight="semibold" color="ink2" numberOfLines={1}>{t('Болдырмау')}</Text>
          </Pressable>
        </Animated.View>
      </View>

      <Animated.ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: ins.bottom + 32, gap: 16, paddingTop: 18 }}>
        {!query && !browse ? (
          <>
            {recent.length ? (
              <View style={{ gap: 12 }} testID="recent">
                <View style={s.head}>
                  <Text size={17} weight="semibold" accessibilityRole="header" style={{ flex: 1 }}>{t('Соңғы іздеулер')}</Text>
                  <Pressable testID="recent-clear" hitSlop={10} onPress={() => { setRecent([]); writeRecent([]); }}><Text size={15} color="ink2">{t('Өшіру')}</Text></Pressable>
                </View>
                <View style={s.wrap}>
                  {recent.map((r) => (
                    <View key={r} style={[s.recent, { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }]}>
                      <Pressable accessibilityLabel={r} onPress={() => run(r)} scaleTo={0.97}><Text size={14} weight="medium">{r}</Text></Pressable>
                      <Pressable accessibilityLabel={tt('«{0}» өшіру', [r])} hitSlop={12} onPress={() => { const n = recent.filter((x) => x !== r); setRecent(n); writeRecent(n); }}>
                        <Icon name="x" size={14} color="ink3" />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <Text size={17} weight="semibold" accessibilityRole="header">{t('Санаттар')}</Text>
            <View style={{ marginTop: -4 }}><CategoryTiles bg="homeContainer" counts={counts} onPick={(k) => { setKind(k); setBrowse(true); }} /></View>
            <Text size={17} weight="semibold" accessibilityRole="header">{t('Танымал')}</Text>
            <View style={[s.popular, { backgroundColor: c.homeContainer }]}>
              {POPULAR.map((p, i) => (
                <Pressable key={p} testID={`popular-${i}`} onPress={() => run(t(p))} scaleTo={0.99} style={[s.popRow, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null]}>
                  <Icon name="trend" size={18} color="green" />
                  <Text size={16} style={{ flex: 1 }}>{t(p)}</Text>
                  <Icon name="chev" size={18} color="ink2" />
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          <>
            <ChipRow label={t('Сұрыптау')}>
              {kind ? <FilterChip outline testID="search-kind" label={`${t(KIND_LABEL[kind])}  ×`} on onPress={() => { setKind(null); if (!query) setBrowse(false); }} /> : null}
              {SORTS.map((k) => (
                <FilterChip outline key={k} testID={`search-sort-${k}`} label={t(SORT_LABEL[k].chip)} on={sort === k} icon={sort === k ? 'sort' : undefined}
                  onPress={() => (sort === k ? setSheet(true) : pickSort(k))} />
              ))}
            </ChipRow>
            {results.length ? (
              <>
                <Text size={14} color="ink3" testID="search-count">{query ? tt('{0} ұсыныс · «{1}»', [results.length, query]) : tt('{0} ұсыныс', [results.length])}</Text>
                <View style={{ gap: 12, marginTop: -4 }}>{results.map((o) => <OfferCard key={o.slug} o={o} tone="flat" />)}</View>
                {others.length ? (
                  <>
                    <Text size={20} weight="semibold" accessibilityRole="header" style={{ marginTop: 6 }}>{t('Басқа ұсыныстар')}</Text>
                    <View style={{ gap: 12, marginTop: -4 }}>{others.map((o) => <OfferCard key={o.slug} o={o} tone="flat" />)}</View>
                  </>
                ) : null}
              </>
            ) : (
              <>
                <Empty bg="homeContainer" title={t('Ештеңе табылмады')} text={t('Емлесін тексеріп, басқа сөзбен іздеп көріңіз немесе сүзгіні тазалаңыз')}>
                  <Pressable testID="search-reset" onPress={() => { setQ(''); setSort('relevance'); input.current?.focus(); }} style={[s.reset, { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }]}>
                    <Text size={15} weight="semibold">{t('Сүзгіні тазалау')}</Text>
                  </Pressable>
                </Empty>
                <View style={[s.suggest, { backgroundColor: c.homeContainer }]}>
                  <Text size={17} weight="semibold">{t('Сүйікті орныңыз Medeo-да жоқ па?')}</Text>
                  <Text size={14} color="ink2">{t('Атауын жазыңыз — қосуға тырысамыз.')}</Text>
                  <Button title={t('Бізге ұсыныңыз')} onPress={() => setSuggest(true)} testID="suggest-open" style={{ marginTop: 8, height: 44, borderRadius: 12 }} />
                </View>
              </>
            )}
          </>
        )}
      </Animated.ScrollView>
      <SortSheet open={sheet} onClose={() => setSheet(false)} keys={SORTS} value={sort} onApply={pickSort} countFor={() => results.length} />
      <SuggestSheet open={suggest} onClose={() => setSuggest(false)} initial={query} />
    </View>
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
      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        <Text size={22} weight="bold" accessibilityRole="header">{t('Бізге ұсыныңыз')}</Text>
        <Text size={15} color="ink2">{t('Атауын жазыңыз — қосуға тырысамыз.')}</Text>
        <Field testID="suggest-input" value={name} onChangeText={setName} placeholder={t('Мекеме атауы')} size={17} autoFocus maxLength={80} returnKeyType="send" onSubmitEditing={() => void send()} />
        <Button title={t('Жіберу')} onPress={() => void send()} loading={busy} disabled={name.trim().length < 2} testID="suggest-send" />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 12, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4, zIndex: 1 },
  field: { flex: 1, ...SEARCH_FIELD },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: SEARCH_TEXT, padding: 0 },
  head: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  recent: { height: 35, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 12 },
  popular: { borderRadius: 16, paddingHorizontal: 16 },
  popRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 14 },
  reset: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 12, marginTop: 6 },
  suggest: { borderRadius: 16, padding: 16, gap: 6, marginTop: 24 },
});
