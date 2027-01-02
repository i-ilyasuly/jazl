// Duet 2 · 17 «Хабарламалар» (Figma 27-блок, v1-a 15.12: 883:16039 жарық / 883:16259 түнгі; бос күй 883:16219 / 883:16439).
// Бәрі бет масштабымен k (Figma 393 енге салынған). Бет ақ (dBg); навигация — ‹ / «Хабарламалар» (Duet/H3) / ⚙ (44 дөңгелек, белгіше 22) → баптаулар.
// Сүзгі навигациядан 12 төмен: таблеткалар (аралық 8, шегініс 14/8, бұрыш 999, Duet/Caption) — таңдалғаны accent + dOnAccent, қалғаны dSurface + ink:
//   «Барлығы · 3 жаңа» · «Тапсырыстар» · «Пакеттер» · «Ұсыныстар».
// Мазмұн сүзгіден 12 төмен, аралық 8: күн тақырыбы (жоғарғы шегініс 8, Caption ink3 «Бүгін» / «Кеше» / күн; біріншісінің оң жағында «Бәрін оқылды» accentInk),
//   астында бір карточка (dSurface, бұрыш 24): әр хабар — шегініс 14, аралық 12, арасы жіңішке line сызық (соңғысында жоқ).
//   Белгі — 40 тақта (бұрыш 12, белгіше 18): ✅ successSoft/success, 🍽 accentSoft/accentInk, ⏰⏳ warningSoft/warning, қалғаны surface2/ink2.
//   Мәтін бағаны (аралық 3): атау (Body strong) + уақыт (Micro ink3: бүгін — 13:42, әйтпесе «Кеше»/күн) + оқылмаса 8 px accent нүкте;
//   түсінік (Caption ink2); әрекет сілтемесі (Caption accentInk): «Чекті ашу», «Кодты көру», «Қайта алу», «Ұсынысты көру»…
//   Бағалау хабары (⭐ + пакет): 5 жұлдыз-тақта 32 (бұрыш 10, dBg, line жиек, аралық 6, жоғарғы шегініс 4).
// Бос күй (883:16219): 88 successSoft дөңгелек ішінде ✓ 36 (success), «Бәрі оқылды» (Duet/H2), түсінік (Body ink2, ортада),
//   баптаулар карточкасы (dSurface, бұрыш 24; жол 16/14): «Тапсырыс дайын — қосулы», «Пакет мерзімі — 3 күн бұрын», «Жаңа ұсыныстар — қосулы/өшірулі» ›,
//   астында Caption ink3 «Қай хабарды қашан алатыныңызды өзіңіз таңдайсыз».
// Хабар мәтінін сервер жазады (бот хабарымен бірдей, бір жол): басындағы эмодзи белгіге айналады, бірінші сөйлем — атау, қалғаны — түсінік.
// «Бәрін оқылды» басылғанда не беттен шыққанда бәрі оқылды деп белгіленеді (профильдегі қызыл сан өшеді). Солға сырғыту — жасыру (бұрынғыдай).
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';

import { useT, type Lang } from '@/i18n';
import { useAuth } from '@/auth/AuthProvider';
import { useFeature } from '@/lib/features';
import { prefs } from '@/lib/prefs';
import { isSafeUrl } from '@/lib/safeUrl';
import { ratePack } from '@/packs/api';
import { dayMonth, hhmm } from '@/packs/time';
import { hideInbox, markRead, useInbox, type InboxItem } from '@/profile/api';
import { NavCircle, Page, st } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Skeleton } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { PulsingDots } from '@/ui/motion/Motion';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { ErrorBlock } from '@/ui/feedback/States';
import { SwipeRow } from '@/ui/layout/SwipeRow';
import { Text } from '@/ui/primitives/Text';

type Filter = 'all' | 'orders' | 'packs' | 'offers';
type Look = { icon: IconName; bg: ColorName; fg: ColorName };
const OK: Look = { icon: 'gCheck', bg: 'successSoft', fg: 'success' };
const ORDER: Look = { icon: 'gBag20', bg: 'accentSoft', fg: 'accentInk' };
const TIME: Look = { icon: 'gClock', bg: 'warningSoft', fg: 'warning' };
const LOOK: Record<string, Look> = {
  '✅': OK, '🍽': ORDER, '🗓': { ...ORDER, icon: 'gCal20' }, '🚪': TIME, '⏰': TIME, '⏳': TIME,
  '⭐': { icon: 'gStar', bg: 'surface2', fg: 'ink2' }, '🔔': { icon: 'gTag', bg: 'surface2', fg: 'ink2' }, '🆕': { icon: 'gTag', bg: 'surface2', fg: 'ink2' },
  '🎁': { icon: 'gGift', bg: 'surface2', fg: 'ink2' }, '💰': { icon: 'gSpark', bg: 'surface2', fg: 'ink2' }, '🔁': { icon: 'gRenew', bg: 'surface2', fg: 'ink2' },
};
const DEF: Look = { icon: 'bell', bg: 'surface2', fg: 'ink2' };

/** «⏰ Бірінші сөйлем. Қалғаны» → { emoji, look, title, body } */
export function parseInbox(text: string) {
  const m = /^(\p{Extended_Pictographic}️?)\s*/u.exec(text);
  const emoji = m?.[1]?.replace('️', '') ?? '';
  const rest = text.slice(m?.[0].length ?? 0).trim();
  const cut = rest.search(/[.!?](\s|$)/);
  const title = cut > 0 && cut < 90 ? rest.slice(0, cut + 1).replace(/[.]$/, '') : rest.length <= 60 ? rest : rest.slice(0, 60).replace(/\s\S*$/, '') + '…';
  let body = cut > 0 && cut < 90 ? rest.slice(cut + 1).trim() : rest.length <= 60 ? '' : rest;
  // «Чек MD-123.» / «Receipt MD-123.» — сілтемеге айналады («Чекті ашу»), мәтіннен алынады (сервер мәтіні үш тілде)
  const receipt = /(?:Чек|Receipt)\s*(?:№|#)?\s*(MD-\d+)\.?/u.exec(body)?.[1] ?? null;
  if (receipt) body = body.replace(/\s*(?:Чек|Receipt)\s*(?:№|#)?\s*MD-\d+\.?/u, '').trim();
  return { emoji, look: LOOK[emoji] ?? (/баға|оцен|rate/i.test(rest) ? LOOK['⭐'] : DEF), title, body, receipt };
}

const isOrder = (x: InboxItem) => /^🍽\s*(Тапсырыс|Заказ|Order|Your order)/u.test(x.text);
const kindOf = (x: InboxItem): Filter => (isOrder(x) || x.start?.startsWith('or_') ? 'orders' : x.start?.startsWith('offer_') || /^(🔔|🆕)/u.test(x.text) ? 'offers' : 'packs');
const isRateAsk = (x: InboxItem) => /^⭐/u.test(x.text) && Boolean(x.start?.startsWith('pk_'));

function action(x: InboxItem, p: ReturnType<typeof parseInbox>, t: (k: string) => string, canExtend: boolean): { label: string; go: () => void } | null {
  const s = x.start ?? '';
  if (p.receipt) { const no = p.receipt; return { label: t('Чекті ашу'), go: () => router.push({ pathname: '/receipt/[no]', params: { no } }) }; }
  if (s.startsWith('pk_')) {
    const id = s.slice(3);
    const label = isOrder(x) ? t('Кодты көру') : canExtend && p.emoji === '⏳' && /ұзарт|продл|extend/i.test(x.text) ? t('Тегін ұзарту') : t('Пакетті ашу');
    return { label, go: () => router.push({ pathname: '/pack/[id]', params: { id } }) };
  }
  if (s.startsWith('or_')) return { label: isOrder(x) ? t('Кодты көру') : p.emoji === '🚪' ? t('Уақытын ауыстыру') : t('Жоспарды ашу'), go: () => router.push({ pathname: '/ticket/[id]', params: { id: s.slice(3) } }) };
  if (s.startsWith('offer_')) {
    const slug = s.slice(6);
    return { label: p.emoji === '🍽' ? t('Қайта алу') : t('Ұсынысты көру'), go: () => router.push({ pathname: '/offer/[slug]', params: { slug } }) };
  }
  if (s.startsWith('venue_')) return { label: t('Мекемені ашу'), go: () => router.push({ pathname: '/venue/[slug]', params: { slug: s.slice(6) } }) };
  if (s.startsWith('gift_')) return { label: t('Сыйлықты ашу'), go: () => router.push({ pathname: '/gift-open/[code]', params: { code: s.slice(5) } }) };
  if (s.startsWith('rc_')) return { label: t('Чекті ашу'), go: () => router.push({ pathname: '/receipt/[no]', params: { no: s.slice(3) } }) };
  if (s === 'p_bonus') return { label: t('Бонусты көру'), go: () => router.push('/bonus') };
  if (s === 'p_savings') return { label: t('Үнемді көру'), go: () => router.push('/savings') };
  if (s === 'p_packs') return { label: p.emoji === '⏰' ? t('Қайта алу') : t('Пакеттерім'), go: () => router.navigate('/packs') };
  if (x.url && isSafeUrl(x.url)) { const u = x.url; /* H5 · P5 */ return { label: t('Ашу'), go: () => void WebBrowser.openBrowserAsync(u).catch(() => undefined) }; }
  return null;
}

const startOf = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
function dayHead(ms: number, lang: Lang, t: (k: string) => string, now = new Date()) {
  const diff = Math.round((ms - startOf(now)) / 86_400_000);
  return diff === 0 ? t('Бүгін') : diff === -1 ? t('Кеше') : dayMonth(new Date(ms), lang);
}

export default function Notifications() {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const qc = useQueryClient();
  const q = useInbox();
  const [f, setF] = useState<Filter>('all');
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const unread = q.data?.pages[0]?.unread ?? 0;
  // Солға сырғытып жасыру: серверде жасырылады (барлық құрылғыда); жергілікті тізім — бірден жасыру үшін (соңғы 300 id)
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => { void prefs.get('inboxHidden').then((v) => { try { setHidden(v ? (JSON.parse(v) as string[]) : []); } catch { /* бұзылған */ } }); }, []);
  const hide = (id: string) => {
    setHidden((h) => { const n = [id, ...h].slice(0, 300); void prefs.set('inboxHidden', JSON.stringify(n)); return n; });
    void hideInbox([id]).then(() => qc.invalidateQueries({ queryKey: ['inbox'] })).catch(() => undefined);
  };
  const visible = items.filter((x) => !hidden.includes(x.id));
  const shown = f === 'all' ? visible : visible.filter((x) => kindOf(x) === f);
  const groups = useMemo(() => {
    const g: { day: number; list: InboxItem[] }[] = [];
    for (const x of shown) {
      const day = startOf(new Date(x.createdAt));
      const last = g[g.length - 1];
      if (last && last.day === day) last.list.push(x); else g.push({ day, list: [x] });
    }
    return g;
  }, [shown]);

  const readAll = () => { void markRead({ all: true }).then(() => qc.invalidateQueries({ queryKey: ['inbox'] })).catch(() => undefined); };
  // Беттен шыққанда — бәрі оқылды (профильдегі қызыл сан өшеді); ашық тұрғанда нүктелер көрінеді
  const unreadRef = useRef(unread);
  useEffect(() => { unreadRef.current = unread; }, [unread]);
  useEffect(() => () => {
    if (unreadRef.current) void markRead({ all: true }).then(() => qc.invalidateQueries({ queryKey: ['inbox'] })).catch(() => undefined);
  }, [qc]);

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: unread ? tt('Барлығы · {0} жаңа', [unread]) : t('Барлығы') },
    { id: 'orders', label: t('Тапсырыстар') },
    { id: 'packs', label: t('Пакеттер') },
    { id: 'offers', label: t('Ұсыныстар') },
  ];

  return (
    <Page title={t('Хабарламалар')} top={12} gap={12} testID="inbox-page"
      right={<NavCircle icon="gGear" size={22} label={t('Баптаулар')} testID="inbox-settings" onPress={() => router.push('/notify-settings')} />}
      onScroll={(e) => { const n = e.nativeEvent; if (q.hasNextPage && !q.isFetchingNextPage && n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 400) void q.fetchNextPage(); }} scrollEventThrottle={200}>
      {q.isLoading && !q.data ? <><Skeleton height={z(34)} width={z(260)} radius={z(17)} /><Skeleton height={z(260)} radius={z(24)} /><Skeleton height={z(180)} radius={z(24)} /></>
        : q.isError && !q.data ? <ErrorBlock onRetry={() => void q.refetch()} />
          : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: z(8), paddingHorizontal: z(16) }} style={{ marginHorizontal: -z(16), flexGrow: 0 }}>
                {chips.map((x) => {
                  const on = f === x.id;
                  return (
                    <Pressable key={x.id} testID={`inbox-f-${x.id}`} accessibilityRole="button" accessibilityState={{ selected: on }} feedback="selection" onPress={() => setF(x.id)}
                      style={{ paddingHorizontal: z(14), paddingVertical: z(8), borderRadius: 999, backgroundColor: on ? c.accent : c.dSurface }}>
                      <Text type="caption" color={on ? 'dOnAccent' : 'ink'}>{x.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {!shown.length ? (f !== 'all' && visible.length > 0 ? (
                <View testID="inbox-filter-empty" style={{ backgroundColor: c.dSurface, borderRadius: z(24), padding: z(24), alignItems: 'center', gap: z(8) }}>
                  <Icon name="bell" size={z(28)} color="ink3" />
                  <Text type="bodyStrong" style={{ textAlign: 'center' }}>{t('Бұл санатта хабарлама жоқ')}</Text>
                </View>
              ) : <AllRead />) : (
                <View style={{ gap: z(8) }}>
                  {groups.map((g, gi) => (
                    <Fragment key={g.day}>
                      <View style={[s.head, { paddingTop: z(8) }]}>
                        <Text type="caption" color="ink3">{dayHead(g.day, lang, t)}</Text>
                        {gi === 0 && unread ? (
                          <Pressable testID="inbox-read-all" accessibilityRole="button" onPress={readAll} hitSlop={8}><Text type="caption" color="accentInk">{t('Бәрін оқылды')}</Text></Pressable>
                        ) : null}
                      </View>
                      <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), overflow: 'hidden' }}>
                        {g.list.map((x, i) => (
                          <Animated.View key={x.id} exiting={FadeOut.duration(180)} layout={LinearTransition.duration(240)}>
                            <SwipeRow label={t('Алып тастау')} icon="gTrash" onAction={() => hide(x.id)}>
                              <Row x={x} last={i === g.list.length - 1} />
                            </SwipeRow>
                          </Animated.View>
                        ))}
                      </View>
                    </Fragment>
                  ))}
                  {q.isFetchingNextPage ? <View style={{ alignItems: 'center', paddingVertical: 8 }}><PulsingDots color={c.ink3} /></View> : null}
                </View>
              )}
            </>
          )}
    </Page>
  );
}

function Row({ x, last }: { x: InboxItem; last: boolean }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const p = parseInbox(x.text);
  const a = action(x, p, t, useFeature('extendFree'));
  const d = new Date(x.createdAt);
  const today = startOf(d) === startOf(new Date());
  const time = today ? hhmm(d) : dayHead(startOf(d), lang, t);
  return (
    <View testID={`inbox-${x.id}`}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: z(12), padding: z(14), backgroundColor: c.dSurface, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <View style={[st.center, { width: z(40), height: z(40), borderRadius: z(12), backgroundColor: c[p.look.bg] }]}><Icon name={p.look.icon} size={z(18)} color={p.look.fg} /></View>
      <View style={{ flex: 1, minWidth: 0, gap: z(3) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
          <Text type="bodyStrong" style={{ flex: 1, minWidth: 0 }} numberOfLines={2}>{p.title}</Text>
          <Text type="micro" color="ink3">{time}</Text>
          {!x.read ? <View testID={`inbox-dot-${x.id}`} style={{ width: z(8), height: z(8), borderRadius: z(4), backgroundColor: c.accent }} /> : null}
        </View>
        {p.body ? <Text type="caption" color="ink2">{p.body}</Text> : null}
        {isRateAsk(x) ? <Stars packId={(x.start ?? '').slice(3)} /> : a ? (
          <Pressable onPress={a.go} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start' }} testID={`inbox-act-${x.id}`}>
            <Text type="caption" color="accentInk">{`${a.label} ›`}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Бағалау хабарындағы 5 жұлдыз: басқанда баға жіберіледі (бір пакетке — бір баға, қайта басса ауысады) */
function Stars({ packId }: { packId: string }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const qc = useQueryClient();
  const [v, setV] = useState(0);
  const rate = (n: number) => {
    setV(n);
    void ratePack(packId, n)
      .then(() => {
        void qc.invalidateQueries({ queryKey: ['packs'] });
        void qc.invalidateQueries({ queryKey: ['catalog'] });
        void qc.invalidateQueries({ queryKey: ['reviews'] });
      })
      .catch(() => setV(0));
  };
  return (
    <View style={{ flexDirection: 'row', gap: z(6), paddingTop: z(4) }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} testID={`inbox-star-${n}`} accessibilityRole="button" accessibilityLabel={tt('{0} жұлдыз', [n])} onPress={() => rate(n)} feedback="selection"
          style={[st.center, { width: z(32), height: z(32), borderRadius: z(10), backgroundColor: c.inset, borderWidth: 1, borderColor: c.line }]}>
          <Icon name={n <= v ? 'starFill' : 'starLine'} size={z(18)} color={n <= v ? 'star' : 'ink3'} />
        </Pressable>
      ))}
      {v ? <Text type="caption" color="ink3" style={{ alignSelf: 'center', marginLeft: z(4) }}>{t('Рақмет!')}</Text> : null}
    </View>
  );
}

/** Бос күй (883:16219): «Бәрі оқылды» + қай хабар қашан келетіні */
function AllRead() {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const n = useAuth().user?.notify;
  const on = (v: boolean | undefined, d: boolean) => (v ?? d);
  const rows = [
    { l: t('Тапсырыс дайын'), v: t('қосулы') },
    { l: t('Пакет мерзімі'), v: on(n?.expiry, true) ? t('қосулы') : t('өшірулі') },
    { l: t('Жаңа ұсыныстар'), v: on(n?.offers, true) ? t('қосулы') : t('өшірулі') },
  ];
  return (
    <View testID="inbox-empty" style={{ paddingTop: z(72) }}>
      <View style={{ alignItems: 'center', gap: z(10) }}>
        <View style={[st.center, { width: z(88), height: z(88), borderRadius: 999, backgroundColor: c.successSoft }]}><Icon name="gCheck" size={z(36)} color="success" /></View>
        <Text type="h2" style={{ textAlign: 'center' }}>{t('Бәрі оқылды')}</Text>
        <Text type="body" color="ink2" style={{ textAlign: 'center' }}>{t('Тапсырыс дайын болғанда немесе пакет бітуге жақындағанда осында көресіз.')}</Text>
      </View>
      <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), overflow: 'hidden', marginTop: z(32) }}>
        {rows.map((r, i) => (
          <Pressable key={r.l} testID={`inbox-pref-${i}`} accessibilityRole="button" onPress={() => router.push('/notify-settings')}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: z(16), paddingVertical: z(14), borderBottomWidth: i < rows.length - 1 ? 1 : 0, borderBottomColor: c.line }}>
            <Text type="body">{r.l}</Text>
            <Text type="body" color="ink2">{`${r.v} ›`}</Text>
          </Pressable>
        ))}
      </View>
      <Text type="caption" color="ink3" style={{ marginTop: z(10) }}>{t('Қай хабарды қашан алатыныңызды өзіңіз таңдайсыз')}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
