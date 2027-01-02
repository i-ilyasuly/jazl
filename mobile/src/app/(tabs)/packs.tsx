// Пакеттерім — Duet 06 v1-a (Figma 832:6762): $bg, шегініс 16; «Пакеттерім» H1 (бонус белгісі алынды — Патша, 2026-12-26) → қойындылар «Белсенді · N / Тапсырыстар /
// Тарих» (сегмент, саусақпен де сырғиды) → Белсенді: пакет карточкалары (мерзімі жақыны бірінші, аралық 16), ең астында ықшам бағалау жолы;
// Тапсырыстар: код + алдағы жазылу; Тарих. Барлық өлшем × k (k = ені / 393 ≤ 1, TextScale + sc) — 360-та Figma-ның дәл кішірейтілгені.
// Бос күй: сыйлық суреті, «Әзірге пакет жоқ», «Ұсыныстарды көру». Бұрын алған, бірақ белсенді пакеті жоқ клиентке — Duet 2 · 29 v3-o (packs/PastPacks.tsx). Мазмұн: packs/tabs.tsx, packs/parts.tsx.
// Жылдамдық: каталог жергілікті кэштен, үш қойынды бірге монтаждалады (ауысу — бірден), бетке оралғанда фонда жаңарады.
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useScrollToTop } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { prefs } from '@/lib/prefs';
import { activePacks, ratePack, useHistory, useOrders, usePacks, useRefreshPacks } from '@/packs/api';
import { PackCard, RateCard } from '@/packs/PackCardParts';
import { PastPacks } from '@/packs/PastPacks';
import { EmptyState, Header, HistoryTab, OrdersTab } from '@/packs/tabs';
import { useNow } from '@/packs/time';
import { useUse } from '@/packs/UseSheet';
import { usePackVMs, type PackVM } from '@/packs/view';
import { useTheme } from '@/theme/ThemeProvider';
import { Segmented } from '@/ui/primitives/Controls';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { ErrorBlock } from '@/ui/feedback/States';
import { sc, usePageScale } from '@/ui/layout/scale';
import { SwipeRow } from '@/ui/layout/SwipeRow';
import { TextScale } from '@/ui/primitives/Text';

type Tab = 'active' | 'orders' | 'history';
const TABS: Tab[] = ['active', 'orders', 'history'];

export default function PacksScreen() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { status, requireAuth } = useAuth();
  const toast = useToast();
  const packsQ = usePacks();
  const ordersQ = useOrders();
  const histQ = useHistory();
  const refresh = useRefreshPacks();
  const all = usePackVMs(packsQ.data);
  const active = useMemo(() => { const ids = new Set(activePacks(packsQ.data).map((p) => p.id)); return all.filter((x) => ids.has(x.pack.id)).sort((a, b) => Date.parse(a.pack.validUntil) - Date.parse(b.pack.validUntil)); }, [all, packsQ.data]);
  const { start, sheet } = useUse();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('active');
  const pager = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  // 3.17: «Пакеттерім» табын қайта басқанда — ашық тұрған бөлімнің тізімі жоғарыға оралады
  const lists = useRef<(ComponentRef<typeof ScrollView> | null)[]>([]);
  const tabRef = useRef(tab);
  useEffect(() => { tabRef.current = tab; }, [tab]);
  useScrollToTop(useRef({ scrollToTop: () => lists.current[TABS.indexOf(tabRef.current)]?.scrollTo({ y: 0, animated: true }) }));
  const [hidden, setHidden] = useState<string[]>([]);
  const [pulling, setPulling] = useState(false);
  useEffect(() => { void prefs.get('rateHidden').then((v) => { if (v) setHidden(v.split(',')); }); }, []);
  useFocusEffect(useCallback(() => { if (status !== 'signedIn') return; const id = setTimeout(() => void refresh(), 400); return () => clearTimeout(id); }, [status])); // eslint-disable-line react-hooks/exhaustive-deps

  const goTab = (k: Tab) => { setTab(k); pager.current?.scrollTo({ x: TABS.indexOf(k) * width, animated: true }); };
  // Жоғарғы қойынды фоны саусақпен бірге жүреді, жазуы жарты жолда ауысады (Патша, 2026-12-01: «свайптан кейін ғана ауысып жатыр»)
  const progress = useSharedValue(0);
  const last = useSharedValue(0);
  const setIdx = (i: number) => { if (TABS[i]) setTab(TABS[i]); };
  const onPage = useAnimatedScrollHandler((e) => {
    const p = e.contentOffset.x / Math.max(1, width);
    progress.set(p);
    const i = Math.round(p);
    if (i !== last.get()) { last.set(i); scheduleOnRN(setIdx, i); }
  });

  // «… қалай болды?» — соңғы 3 күнде қолданылған, бағаланбаған, жабылмаған пакет
  const toRate = useMemo(() => all.filter((x) => x.pack.usedAt && x.pack.rated == null && !hidden.includes(x.pack.id) && now - Date.parse(x.pack.usedAt) < 3 * 86_400_000)
    .sort((a, b) => Date.parse(b.pack.usedAt!) - Date.parse(a.pack.usedAt!))[0], [all, hidden, now]);
  const hide = (id: string) => { const n = [...hidden, id].slice(-30); setHidden(n); void prefs.set('rateHidden', n.join(',')); };
  const rate = async (vm: PackVM, n: number) => {
    hide(vm.pack.id);
    try { await ratePack(vm.pack.id, n); toast(t('Рақмет! Бағаңыз мекемеге жетті')); void refresh(); } catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); }
  };

  if (status !== 'signedIn') {
    return (
      <TextScale.Provider value={k}>
        <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top + z(8) }} testID="packs">
          <Header />
          <EmptyState title={t('Пакеттеріңіз осында')} text={t('Кіріп, сатып алған пакеттеріңізді, тапсырыстарыңызды және тарихты көріңіз')} cta={t('Кіру')} onPress={() => requireAuth('/packs')} />
        </View>
      </TextScale.Provider>
    );
  }

  const loading = packsQ.isLoading && !packsQ.data;
  const noPacks = !loading && (packsQ.data?.length ?? 0) === 0;
  const pad = { paddingHorizontal: z(16), paddingTop: z(16), paddingBottom: ins.bottom + 120, gap: z(16) };
  // Тартып жаңарту (Патша, 2026-12-04: «загрузка белгісі қатып қалады»): бұрын refreshing={isRefetching} еді — ол фондағы жаңартуда да
  // қосылады, ал тез жауапта true болмай қалып, RefreshControl белгіні тоқтатпайтын. Енді белгі тек тартуға бағынады, кемінде 0,6 с.
  const onPull = async () => {
    setPulling(true); const t0 = Date.now();
    try { await refresh(); } catch { /* қате тостпен көрсетілмейді — тізім ескі күйінде қалады */ }
    setTimeout(() => setPulling(false), Math.max(0, 600 - (Date.now() - t0)));
  };
  const refreshCtl = () => <RefreshControl refreshing={pulling} onRefresh={() => void onPull()} tintColor={c.ink3} colors={[c.ink2]} progressBackgroundColor={c.elevated} />;
  // Duet: ықшам бағалау жолы пакеттердің астында; ✕ жоқ — жолды елемеу жеткілікті, 3 күннен кейін өзі жоғалады.
  // Атауында — өнім (Figma: «… шаш қию қалай болды?»), өнім белгісіз болса — пакет атауы.
  const rateCard = toRate ? <RateCard title={tt('{0} қалай болды?', [toRate.product || toRate.name])} sub={[toRate.venueName, t('бағаңыз басқаларға көмектеседі')].filter(Boolean).join(' · ')} onRate={(n) => void rate(toRate, n)} /> : null;

  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top + z(8) }} testID="packs">
      <Header />
      <View style={{ paddingHorizontal: z(16), marginTop: z(16) }}>
        <Segmented<Tab> value={tab} onChange={goTab} progress={progress} items={[
          { key: 'active', label: active.length ? `${t('Белсенді')} · ${active.length}` : t('Белсенді') },
          { key: 'orders', label: t('Тапсырыстар') },
          { key: 'history', label: t('Тарих') },
        ]} />
      </View>
      <Animated.ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={onPage} scrollEventThrottle={16} style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
        <ScrollView showsVerticalScrollIndicator={false} ref={(r) => { lists.current[0] = r; }} style={{ width }} contentContainerStyle={pad} refreshControl={refreshCtl()} testID="packs-active">
          {loading ? <><Skeleton height={z(150)} radius={z(16)} /><Skeleton height={z(150)} radius={z(16)} /><Skeleton height={z(150)} radius={z(16)} /></>
            : packsQ.isError && !packsQ.data ? <ErrorBlock onRetry={() => void packsQ.refetch()} />
              : (
                <>
                  {active.length ? active.map((vm) => (
                    // Сырғытып «Қолдану» (ұсыныс №10): оңға — пейджердің солға сырғытуымен қақтығыспайды
                    <SwipeRow key={vm.pack.id} side="left" buzz={false} radius={z(16)} label={t('Қолдану|ctx:button')} icon="qr" color="accent" onAction={() => start(vm)}><PackCard vm={vm} onUse={start} /></SwipeRow>))
                    : noPacks ? <EmptyState title={t('Әзірге пакет жоқ')} text={t('Сүйікті кофеханаңыз бен донерханаңыздан пакет алыңыз. Бірден алсаңыз, арзанырақ')} cta={t('Ұсыныстарды көру')} onPress={() => router.navigate('/')} />
                      : <PastPacks all={all} />}
                  {rateCard}
                </>
              )}
        </ScrollView>
        <ScrollView showsVerticalScrollIndicator={false} ref={(r) => { lists.current[1] = r; }} style={{ width }} contentContainerStyle={pad} refreshControl={refreshCtl()} testID="packs-orders">
          <OrdersTab orders={ordersQ.data} loading={ordersQ.isLoading && !ordersQ.data} copy={(code) => { void Clipboard.setStringAsync(code); toast(t('Код көшірілді')); }} />
        </ScrollView>
        <ScrollView showsVerticalScrollIndicator={false} ref={(r) => { lists.current[2] = r; }} style={{ width }} contentContainerStyle={pad} refreshControl={refreshCtl()} testID="packs-history">
          <HistoryTab all={all} items={histQ.data} loading={histQ.isLoading && !histQ.data} onRate={(vm, n) => void rate(vm, n)} />
        </ScrollView>
      </Animated.ScrollView>
      {sheet}
    </View>
    </TextScale.Provider>
  );
}
