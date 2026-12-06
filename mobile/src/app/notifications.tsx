// 19-B — Хабарландырулар (Figma 98:99): навбар + оң жақта ⚙ (баптаулар), сүзгі чиптері «Барлығы · N / Пакеттер / Ұсыныстар / Бағалау»,
// әр хабар — ақ карточка (бұрыш 18, шегініс 14, аралық 10): белгіше-тақта 36 (soft фон, бұрыш 10.8) + тақырып 15 Bold + уақыт 12 ink3,
// мәтін 14 ink2, төменде бір әрекет батырмасы (қара, 32 биік, бұрыш 12). Оқылмағаны — тақырып жанында көк нүкте.
// Хабар мәтіні сервердегі бот хабарымен бірдей (бір жол): басындағы эмодзи белгішеге айналады, бірінші сөйлем — тақырып.
// Әрекет хабардың start кілтінен: pk_ — пакет, offer_ — ұсыныс, gift_ — сыйлық, p_bonus — бонус, p_savings — үнем, p_packs — пакеттерім.
// 19-D — бос: жасыл қоңырау, «Жаңа хабарлама жоқ». Бет ашылғанда бәрі оқылды деп белгіленеді.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';

import { useT } from '@/i18n';
import { dayWord, hhmm } from '@/packs/time';
import { markRead, hideInbox, useInbox, type InboxItem } from '@/profile/api';
import { Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { PulsingDots } from '@/ui/Motion';
import { Sway } from '@/ui/Sway';
import { Chip } from '@/ui/Controls';
import { Skeleton } from '@/ui/Feedback';
import { prefs } from '@/lib/prefs';
import { SwipeRow } from '@/ui/SwipeRow';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { ErrorBlock } from '@/ui/States';
import { Text } from '@/ui/Text';
import { isSafeUrl } from '@/lib/safeUrl';

type Filter = 'all' | 'packs' | 'offers' | 'rate';
type Look = { icon: IconName; bg: ColorName; fg: ColorName };
const LOOK: Record<string, Look> = {
  '⏰': { icon: 'gClock', bg: 'yellowSoft', fg: 'yellowInk' }, '⏳': { icon: 'gClock', bg: 'yellowSoft', fg: 'yellowInk' },
  '✅': { icon: 'gCheck', bg: 'greenSoft', fg: 'greenInk' }, '💰': { icon: 'gSpark', bg: 'yellowSoft', fg: 'yellowInk' },
  '🎁': { icon: 'gGift', bg: 'orangeSoft', fg: 'orangeInk' }, '⭐': { icon: 'gStar', bg: 'violetSoft', fg: 'violetInk' },
  '🔔': { icon: 'bell', bg: 'blueSoft', fg: 'blue' }, '🆕': { icon: 'gTag', bg: 'greenSoft', fg: 'greenInk' },
};
const DEF: Look = { icon: 'bell', bg: 'fill', fg: 'ink2' };

/** «⏰ Бірінші сөйлем. Қалғаны» → { look, title, body } */
export function parseInbox(text: string) {
  const m = /^(\p{Extended_Pictographic}️?)\s*/u.exec(text);
  const emoji = m?.[1]?.replace('️', '') ?? '';
  const rest = text.slice(m?.[0].length ?? 0).trim();
  const cut = rest.search(/[.!?](\s|$)/);
  const title = cut > 0 && cut < 90 ? rest.slice(0, cut + 1).replace(/[.]$/, '') : rest.length <= 60 ? rest : rest.slice(0, 60).replace(/\s\S*$/, '') + '…';
  const body = cut > 0 && cut < 90 ? rest.slice(cut + 1).trim() : rest.length <= 60 ? '' : rest;
  return { look: LOOK[emoji] ?? (emoji === '⭐' || /баға|оцен/i.test(rest) ? LOOK['⭐'] : DEF), title, body };
}

const kindOf = (x: InboxItem): Filter => (x.start?.startsWith('offer_') || x.start?.startsWith('v_') ? 'offers' : /баға|оцен/i.test(x.text) ? 'rate' : x.start ? 'packs' : 'packs');

function action(x: InboxItem, t: (k: string) => string): { label: string; go: () => void } | null {
  const s = x.start ?? '';
  if (s.startsWith('pk_')) return { label: t('Пакетті ашу'), go: () => router.push({ pathname: '/pack/[id]', params: { id: s.slice(3) } }) };
  if (s.startsWith('offer_')) return { label: t('Ұсынысты көру'), go: () => router.push({ pathname: '/offer/[slug]', params: { slug: s.slice(6) } }) };
  if (s.startsWith('gift_')) return { label: t('Сыйлықты ашу'), go: () => router.push({ pathname: '/gift-open/[code]', params: { code: s.slice(5) } }) };
  if (s.startsWith('rc_')) return { label: t('Чек'), go: () => router.push({ pathname: '/receipt/[no]', params: { no: s.slice(3) } }) };
  if (s === 'p_bonus') return { label: t('Бонусты көру'), go: () => router.push('/bonus') };
  if (s === 'p_savings') return { label: t('Үнемді көру'), go: () => router.push('/savings') };
  if (s === 'p_packs') return { label: t('Пакеттерім'), go: () => router.navigate('/packs') };
  if (x.url && isSafeUrl(x.url)) { const u = x.url; /* H5 · P5 */ return { label: t('Ашу'), go: () => void WebBrowser.openBrowserAsync(u).catch(() => undefined) }; }
  return null;
}

export default function Notifications() {
  const { c } = useTheme();
  const { t } = useT();
  const qc = useQueryClient();
  const q = useInbox();
  const [f, setF] = useState<Filter>('all');
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const unread = q.data?.pages[0]?.unread ?? 0;
  // Солға сырғытып жасыру (анимация №4): серверде жасырылады (POST /v1/me/inbox/hide — барлық құрылғыда);
  // жергілікті тізім — бірден жасыру үшін және ескі сервер/желі жоқ кезде (соңғы 300 id)
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => { void prefs.get('inboxHidden').then((v) => { try { setHidden(v ? (JSON.parse(v) as string[]) : []); } catch { /* бұзылған */ } }); }, []);
  const hide = (id: string) => {
    setHidden((h) => { const n = [id, ...h].slice(0, 300); void prefs.set('inboxHidden', JSON.stringify(n)); return n; });
    void hideInbox([id]).then(() => qc.invalidateQueries({ queryKey: ['inbox'] })).catch(() => undefined);
  };
  const visible = items.filter((x) => !hidden.includes(x.id));
  const shown = f === 'all' ? visible : visible.filter((x) => kindOf(x) === f);
  // Бет ашылғанда — бәрі оқылды (профильдегі қызыл сан өшеді); карточкадағы көк нүкте осы ашылуда көрінеді
  useEffect(() => {
    if (!unread) return;
    const id = setTimeout(() => { void markRead({ all: true }).then(() => qc.invalidateQueries({ queryKey: ['inbox'] })).catch(() => undefined); }, 1500);
    return () => clearTimeout(id);
  }, [unread, qc]);

  const gear = <GlassButton icon="gGear" label={t('Баптаулар')} onPress={() => router.push('/notify-settings')} testID="inbox-settings" />;
  return (
    <Page title={t('Хабарландырулар')} right={gear} gap={10} testID="inbox-page"
      onScroll={(e) => { const n = e.nativeEvent; if (q.hasNextPage && !q.isFetchingNextPage && n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 400) void q.fetchNextPage(); }} scrollEventThrottle={200}>
      {q.isLoading && !q.data ? <><Skeleton height={33} width={200} radius={16} /><Skeleton height={154} radius={18} /><Skeleton height={154} radius={18} /></>
        : q.isError && !q.data ? <ErrorBlock onRetry={() => void q.refetch()} />
          : !items.length ? (
            <View style={s.empty} testID="inbox-empty">
              <Sway style={[s.bell, { backgroundColor: c.greenSoft }]}><Icon name="bell" size={40} color="greenInk" /></Sway>
              <Text size={22} weight="bold" style={{ textAlign: 'center' }}>{t('Жаңа хабарлама жоқ')}</Text>
              <Text size={15} color="ink2" style={{ textAlign: 'center' }}>{t('Мерзім ескертулері мен жаңа ұсыныстар осында көрінеді')}</Text>
            </View>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 8 }} style={{ marginHorizontal: -8 }}>
                <Chip label={`${t('Барлығы')} · ${items.length}`} selected={f === 'all'} onPress={() => setF('all')} />
                <Chip label={t('Пакеттер')} selected={f === 'packs'} onPress={() => setF('packs')} />
                <Chip label={t('Ұсыныстар')} selected={f === 'offers'} onPress={() => setF('offers')} />
                <Chip label={t('Бағалау')} selected={f === 'rate'} onPress={() => setF('rate')} />
              </ScrollView>
              {shown.map((x) => (
                <Animated.View key={x.id} exiting={FadeOut.duration(180)} layout={LinearTransition.duration(240)}>
                  <SwipeRow label={t('Алып тастау')} icon="gTrash" onAction={() => hide(x.id)}><Card x={x} /></SwipeRow>
                </Animated.View>
              ))}
              {q.isFetchingNextPage ? <View style={{ alignItems: 'center', paddingVertical: 8 }}><PulsingDots color={c.ink3} /></View> : null}
            </>
          )}
    </Page>
  );
}

function Card({ x }: { x: InboxItem }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const p = parseInbox(x.text);
  const a = action(x, t);
  const d = new Date(x.createdAt);
  const time = dayWord(d, lang, t) === t('бүгін') ? hhmm(d) : dayWord(d, lang, t);
  return (
    <View style={[s.card, { backgroundColor: c.surface }]} testID={`inbox-${x.id}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[s.tile, { backgroundColor: c[p.look.bg] }]}><Icon name={p.look.icon} size={18} color={p.look.fg} /></View>
        <Text size={15} weight="bold" style={{ flex: 1 }} numberOfLines={2}>{p.title}</Text>
        {!x.read ? <View style={[s.dot, { backgroundColor: c.blue }]} /> : null}
        <Text size={12} weight="medium" color="ink3">{time}</Text>
      </View>
      {p.body ? <Text size={14} color="ink2" lineHeight={19}>{p.body}</Text> : null}
      {a ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable onPress={a.go} style={[s.btn, { backgroundColor: c.ink }]} accessibilityRole="button">
            <Text size={13} weight="semibold" color="bg">{a.label}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 16, padding: 14, gap: 10 },
  tile: { width: 36, height: 36, borderRadius: 12.8, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  btn: { height: 32, borderRadius: 12, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 10, paddingTop: 120, paddingHorizontal: 32 },
  bell: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
});
