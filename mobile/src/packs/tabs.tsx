// «Пакеттерім» қойындыларының мазмұны (Figma 05 «Тапсырыстар қойындысы», «Тарих қойындысы», «Бос күй»).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Sway } from '@/ui/Sway';
import { Skeleton } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { carryOpen, liveOrder, packState, type HistoryItem, type Order } from './api';
import { SOON_INK, Stars } from './parts';
import { cap, dayWord, hhmm, useNow, when } from './time';
import type { PackVM } from './view';

const GIFT = require('../../assets/tiles/b_gift.webp');

export function Header({ bonus }: { bonus: number | null }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <View style={s.head}>
      <Text size={30} weight="bold" accessibilityRole="header" style={{ flex: 1 }}>{t('Пакеттерім')}</Text>
      {bonus != null && bonus > 0 ? (
        <View style={[s.bonus, { backgroundColor: c.surface }]} testID="packs-bonus">
          <Icon name="coins" size={18} color="yellow" />
          <Text size={13} weight="semibold">{tt('{0} бонус', [money(bonus)])}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function EmptyState({ title, text, cta, onPress }: { title: string; text: string; cta?: string; onPress?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={s.empty} testID="packs-empty">
      <View style={[s.emptyArt, { backgroundColor: c.orangeSoft }]}><Sway><Image source={GIFT} style={{ width: 150, height: 150 }} contentFit="contain" /></Sway></View>
      <Text size={22} weight="bold" align="center">{title}</Text>
      <Text size={14} color="ink2" align="center" style={{ maxWidth: 300 }}>{text}</Text>
      {cta ? (
        <Pressable testID="packs-empty-cta" onPress={onPress} style={[s.cta, { backgroundColor: c.ink }]}>
          <Text size={16} weight="semibold" style={{ color: c.bg }}>{cta}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const OfferThumb = memo(function OfferThumb({ kind, slug, size = 48 }: { kind?: string; slug?: string; size?: number }) {
  const { c } = useTheme();
  const cat = useCatalog();
  const photo = cat.data?.offers.find((o) => o.slug === slug)?.photos?.[0] ?? null;
  const k = (['food', 'coffee', 'hair'].includes(kind ?? '') ? kind : 'food') as Kind;
  return (
    <View style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', backgroundColor: c[photoBg[k]] }}>
      {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={slug} /> : null}
    </View>
  );
});

export function StatusPill({ status }: { status: Order['status'] }) {
  const { c } = useTheme();
  const { t } = useT();
  const ready = status === 'ready';
  return (
    <View style={[s.pill, { backgroundColor: ready ? c.greenSoft : c.yellowSoft }]}>
      <Text size={12} weight="bold" color={ready ? 'greenInk' : 'yellowInk'}>{ready ? t('Дайын') : status === 'accepted' ? t('Дайындалуда') : t('Жіберілді')}</Text>
    </View>
  );
}

const titleOf = (o: Order, lang: string) => (lang === 'ru' && o.titleRu ? o.titleRu : (o.title ?? '')).split(' · ')[0];

export function OrdersTab({ orders, loading, copy }: { orders: Order[] | undefined; loading: boolean; copy: (c: string) => void }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const live = (orders ?? []).filter((o) => liveOrder(o));
  const now = live.filter((o) => o.type === 'now');
  const plans = live.filter((o) => o.type === 'plan').sort((a, b) => Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!));
  if (loading) return <Skeleton height={200} radius={16} />;
  if (!live.length) return <EmptyState title={t('Белсенді тапсырыс жоқ')} text={t('Пакеттен тапсырыс беріңіз не уақыт жоспарлаңыз — осында көрінеді')} />;
  return (
    <>
      {now.map((o) => (
        <Pressable key={o.id} testID={`order-${o.id}`} onPress={() => router.push({ pathname: '/ticket/[id]', params: { id: o.id } })} scaleTo={0.99} style={[s.card, { backgroundColor: c.surface }]}>
          <View style={s.row}>
            <OfferThumb kind={o.kind} slug={o.offerSlug} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={17} weight="semibold" numberOfLines={1}>{`${titleOf(o, lang)} × 1`}</Text>
              <Text size={13} color="ink2" numberOfLines={2}>{[`№ ${o.no}`, o.venue, tt('{0}-ге дайын', [hhmm(new Date(Date.parse(o.createdAt) + 15 * 60_000))])].join(' · ')}</Text>
            </View>
            <StatusPill status={o.status} />
          </View>
          <Pressable testID={`code-${o.id}`} accessibilityLabel={tt('Код {0}. Басып көшіріңіз', [o.code.split('').join(' ')])} onPress={() => copy(o.code)} scaleTo={0.98} style={[s.codeBox, { backgroundColor: c.fill }]}>
            <Text size={13} color="ink2">{t('Кассирге айтатын код')}</Text>
            <Text size={40} weight="bold" lineHeight={48} style={{ letterSpacing: 8 }}>{o.code}</Text>
            <Text size={12} color="ink3">{t('Басып көшіріңіз')}</Text>
          </Pressable>
        </Pressable>
      ))}
      {plans.length ? (
        <View style={[s.card, { backgroundColor: c.surface, gap: 10 }]}>
          <Text size={12} weight="semibold" color="ink2">{t('АЛДАҒЫ ЖАЗЫЛУ')}</Text>
          {plans.map((o) => (
            <Pressable key={o.id} testID={`plan-${o.id}`} onPress={() => router.push({ pathname: '/ticket/[id]', params: { id: o.id } })} scaleTo={0.99} style={s.row}>
              <OfferThumb kind={o.kind} slug={o.offerSlug} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={17} weight="semibold">{`${cap(dayWord(o.scheduledAt!, lang, t))}, ${hhmm(new Date(o.scheduledAt!))}`}</Text>
                <Text size={13} color="ink2" numberOfLines={1}>{[titleOf(o, lang), o.venue].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={[s.pill, { backgroundColor: c.greenSoft }]}><Text size={12} weight="bold" color="greenInk">{t('Расталды')}</Text></View>
            </Pressable>
          ))}
          <Text size={12} color="ink2">{t('Уақытты 2 сағатқа дейін тегін ауыстыруға не бас тартуға болады')}</Text>
        </View>
      ) : null}
    </>
  );
}

type Row = { rc?: string | null; key: string; at: number; vm?: PackVM; title: string; sub: string; right: 'rate' | 'again' | { stars: number } | null; kind?: string; slug?: string };

export function HistoryTab({ all, items, loading, onRate }: { all: PackVM[]; items: HistoryItem[] | undefined; loading: boolean; onRate: (vm: PackVM, n: number) => void }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const cat = useCatalog();
  const [rating, setRating] = useState<string | null>(null);
  const now = useNow();
  const rows: Row[] = [];
  for (const h of items ?? []) {
    if (h.cancelled) continue;
    const off = cat.data?.offers.find((o) => o.title === h.title || o.titleRu === h.title);
    const vm = all.filter((x) => x.pack.offerSlug === off?.slug).sort((a, b) => Date.parse(b.pack.createdAt) - Date.parse(a.pack.createdAt))[0];
    rows.push({ key: h.id, rc: h.receiptNo, at: Date.parse(h.at), vm, kind: h.kind, slug: off?.slug, title: tt('{0} қолданылды', [h.title.split(' · ')[0]]),
      sub: [vm?.name, when(h.at, lang, t)].filter(Boolean).join(' · '), right: vm ? (vm.pack.rated != null ? { stars: vm.pack.rated } : 'rate') : null });
  }
  for (const vm of all) {
    const st = packState(vm.pack);
    if (st !== 'used' && st !== 'expired') continue;
    const end = st === 'used' && vm.pack.usedAt ? Date.parse(vm.pack.usedAt) : Math.min(Date.parse(vm.pack.validUntil), now);
    rows.push({ key: 'p' + vm.pack.id, at: end, vm, kind: vm.kind, slug: vm.pack.offerSlug, title: tt('{0} аяқталды', [vm.name]),
      sub: `${tt('{0} / {1} қолданылды', [vm.pack.unitsTotal - vm.pack.unitsLeft, vm.pack.unitsTotal])} · ${dayWord(new Date(end).toISOString(), lang, t)}`, right: vm.offerActive ? 'again' : null });
  }
  rows.sort((a, b) => b.at - a.at);
  if (loading) return <Skeleton height={260} radius={16} />;
  if (!rows.length) return <EmptyState title={t('Тарих бос')} text={t('Пакетті қолданғанда не тапсырыс бергенде осында сақталады')} />;
  return (
    <View style={[s.list, { backgroundColor: c.surface }]}>
      {rows.map((r, i) => (
        <View key={r.key} style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null}>
          <Pressable testID={`hist-${i}`} disabled={!r.vm && !r.rc} onPress={() => (r.rc ? router.push({ pathname: '/receipt/[no]', params: { no: r.rc } }) : r.vm && router.push({ pathname: '/pack/[id]', params: { id: r.vm.pack.id } }))} scaleTo={0.995} style={s.histRow}>
            <OfferThumb kind={r.kind} slug={r.slug} size={40} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={15} weight="semibold" numberOfLines={1}>{r.title}</Text>
              <Text size={12} color="ink2" numberOfLines={1}>{r.sub}</Text>
            </View>
            {r.right === 'rate' ? (
              <Pressable testID={`hist-rate-${i}`} onPress={() => setRating(rating === r.key ? null : r.key)} style={[s.smallBtn, { backgroundColor: c.fill }]}><Text size={13} weight="semibold">{t('Бағалау')}</Text></Pressable>
            ) : r.right === 'again' ? (
              <Pressable onPress={() => (carryOpen(r.vm!.pack) ? router.push({ pathname: '/rebuy/[pack]', params: { pack: r.vm!.pack.id } }) : router.push({ pathname: '/offer/[slug]', params: { slug: r.vm!.pack.offerSlug } }))} style={[s.smallBtn, { backgroundColor: c.greenInk }]}><Text size={13} weight="semibold" style={{ color: '#FFFFFF' }}>{t('Қайта алу')}</Text></Pressable>
            ) : r.right ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}><Icon name="starFill" size={14} color="yellow" /><Text size={14} weight="semibold" style={{ color: SOON_INK }}>{r.right.stars}</Text></View>
            ) : null}
          </Pressable>
          {rating === r.key && r.vm ? <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}><Stars value={0} onPick={(n) => { setRating(null); onRate(r.vm!, n); }} /></View> : null}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6, paddingLeft: 16, paddingRight: 12 },
  bonus: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, paddingVertical: 7, paddingLeft: 10, paddingRight: 12 },
  card: { borderRadius: 16, padding: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pill: { borderRadius: 12, paddingVertical: 4, paddingHorizontal: 9 },
  codeBox: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', gap: 4 },
  list: { borderRadius: 16, overflow: 'hidden' },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 64 },
  smallBtn: { borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12 },
  empty: { alignItems: 'center', gap: 10, paddingTop: 60, paddingHorizontal: 24 },
  emptyArt: { width: 170, height: 170, borderRadius: 85, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  cta: { height: 48, borderRadius: 16, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
