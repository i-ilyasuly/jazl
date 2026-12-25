// «Пакеттерім» қойындыларының мазмұны — Duet (27-блок, 06 v1-a 832:6762): тақырып H1 + бонус белгісі ($surface, толық дөңгелек, Caption);
// «Тапсырыстар» — Duet 14 «Жіберілді · күту» (834:9267) тілімен: код әр цифры бөлек accentSoft тақтайшада (56×64, бұрыш 14, H1 accentInk),
// күту — accent, дайын — success. «Тарих» — Duet 21 «Сатып алу тарихы» (834:14820) тізімі: $surface, бұрыш 24, жол 12/14, сызық $line.
// Бос күй Duet-те салынбаған — осы беттің тілімен. Барлық өлшем × k (TextScale).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import { nameOf } from '@/catalog/model';
import type { Kind } from '@/catalog/types';
import { money, useT, type Lang } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { sc } from '@/ui/scale';
import { Flower } from '@/ui/Flower';
import { Skeleton } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text, TextScale } from '@/ui/Text';
import { carryOpen, liveOrder, packState, type HistoryItem, type Order } from './api';
import { Stars } from './parts';
import { cap, dayWord, hhmm, useNow, wall, when } from './time';
import { canRebuy, type PackVM } from './view';


export function Header({ bonus }: { bonus: number | null }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = useContext(TextScale);
  return (
    <View style={[s.row, { minHeight: sc(36, k), gap: sc(8, k), paddingHorizontal: sc(16, k) }]}>
      <Text type="h1" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{t('Пакеттерім')}</Text>
      {bonus != null && bonus > 0 ? (
        <View style={[s.row, { backgroundColor: c.dSurface, borderRadius: 999, gap: sc(6, k), paddingVertical: sc(7, k), paddingLeft: sc(10, k), paddingRight: sc(12, k) }]} testID="packs-bonus">
          <Icon name="coins" size={sc(18, k)} color="yellow" />
          <Text type="caption">{tt('{0} бонус', [money(bonus)])}</Text>
        </View>
      ) : null}
    </View>
  );
}

// Бос күй: «орындары дайын» гүлі (төменгі желегі батырмаға нұсқайды), H2, Body ink2, бір негізгі батырма (Duet: бетте бір primary)
export function EmptyState({ title, text, cta, onPress }: { title: string; text: string; cta?: string; onPress?: () => void }) {
  const k = useContext(TextScale);
  const art = sc(170, k);
  return (
    <View style={[s.empty, { gap: sc(10, k), paddingTop: sc(56, k), paddingHorizontal: sc(24, k) }]} testID="packs-empty">
      <Flower scene="empty" size={art} style={{ marginBottom: sc(8, k) }} />
      <Text type="h2" align="center">{title}</Text>
      <Text type="body" color="ink2" align="center" style={{ maxWidth: sc(300, k) }}>{text}</Text>
      {cta ? <View style={{ marginTop: sc(8, k) }}><Button testID="packs-empty-cta" title={cta} onPress={onPress} width="auto" /></View> : null}
    </View>
  );
}

export const OfferThumb = memo(function OfferThumb({ kind, slug, size = 44 }: { kind?: string; slug?: string; size?: number }) {
  const { c } = useTheme();
  const z = useContext(TextScale);
  const cat = useCatalog();
  const photo = cat.data?.offers.find((o) => o.slug === slug)?.photos?.[0] ?? null;
  const k = (['food', 'coffee', 'hair'].includes(kind ?? '') ? kind : 'food') as Kind;
  return (
    <View style={{ width: sc(size, z), height: sc(size, z), borderRadius: sc(12, z), overflow: 'hidden', backgroundColor: c[photoBg[k]] }}>
      {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={slug} /> : null}
    </View>
  );
});

const PILL = { success: ['successSoft', 'success'], accent: ['accentSoft', 'accentInk'], warning: ['warningSoft', 'warning'] } as const;
function Pill({ text, tone }: { text: string; tone: keyof typeof PILL }) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  return (
    <View style={{ borderRadius: 999, paddingVertical: sc(3, k), paddingHorizontal: sc(8, k), backgroundColor: c[PILL[tone][0]] }}>
      <Text type="micro" color={PILL[tone][1]} numberOfLines={1}>{text}</Text>
    </View>
  );
}

// Дайын — жасыл; күтуде (жіберілді / дайындалуда) — көк, Duet 14-тегі «Дайындалып жатыр» сияқты (сары — тек шұғылдыққа)
export function StatusPill({ status }: { status: Order['status'] }) {
  const { t } = useT();
  const ready = status === 'ready';
  return <Pill tone={ready ? 'success' : 'accent'} text={ready ? t('Дайын') : status === 'accepted' ? t('Дайындалуда') : t('Жіберілді')} />;
}

const titleOf = (o: Order, lang: Lang) => nameOf(o, lang).split(' · ')[0];

export function OrdersTab({ orders, loading, copy }: { orders: Order[] | undefined; loading: boolean; copy: (c: string) => void }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = useContext(TextScale);
  const z = (n: number) => sc(n, k);
  const card = [s.card, { backgroundColor: c.dSurface, borderRadius: z(16), padding: z(16), gap: z(14) }];
  const row = [s.row, { gap: z(12) }];
  const clock = useNow();
  const live = (orders ?? []).filter((o) => liveOrder(o));
  const now = live.filter((o) => o.type === 'now');
  const plans = live.filter((o) => o.type === 'plan').sort((a, b) => Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!));
  if (loading) return <Skeleton height={z(200)} radius={z(16)} />;
  if (!live.length) return <EmptyState title={t('Белсенді тапсырыс жоқ')} text={t('Пакеттен тапсырыс беріңіз не уақыт жоспарлаңыз — осында көрінеді')} />;
  return (
    <>
      {now.map((o) => (
        <Pressable key={o.id} testID={`order-${o.id}`} onPress={() => router.push({ pathname: '/ticket/[id]', params: { id: o.id } })} scaleTo={0.99} style={card}>
          <View style={row}>
            <OfferThumb kind={o.kind} slug={o.offerSlug} />
            <View style={{ flex: 1, gap: z(2) }}>
              <Text type="bodyStrong" numberOfLines={1}>{`${titleOf(o, lang)} × 1`}</Text>
              <Text type="caption" color="ink2" numberOfLines={2}>{[`№ ${o.no}`, o.venue, tt('{0}-ге дайын', [hhmm(wall(Date.parse(o.createdAt) + 15 * 60_000))])].join(' · ')}</Text>
            </View>
            <StatusPill status={o.status} />
          </View>
          <Pressable testID={`code-${o.id}`} accessibilityLabel={tt('Код {0}. Басып көшіріңіз', [o.code.split('').join(' ')])} onPress={() => copy(o.code)} scaleTo={0.98}
            style={[s.codeBox, { gap: z(12) }]}>
            <Text type="caption" color="ink2">{t('Кассирге айтатын код')}</Text>
            <View style={[s.row, { gap: z(8) }]}>
              {o.code.split('').map((ch, i) => (
                <View key={i} style={[s.center, { width: z(56), height: z(64), borderRadius: z(14), backgroundColor: c.accentSoft }]}><Text type="h1" color="accentInk">{ch}</Text></View>
              ))}
            </View>
            <Text type="micro" color="ink3">{t('Басып көшіріңіз')}</Text>
          </Pressable>
        </Pressable>
      ))}
      {plans.length ? (
        <View style={[card, { gap: z(12) }]}>
          <Text type="micro" color="ink3">{t('АЛДАҒЫ ЖАЗЫЛУ')}</Text>
          {plans.map((o) => (
            <Pressable key={o.id} testID={`plan-${o.id}`} onPress={() => router.push({ pathname: '/ticket/[id]', params: { id: o.id } })} scaleTo={0.99} style={row}>
              <OfferThumb kind={o.kind} slug={o.offerSlug} />
              <View style={{ flex: 1, gap: z(2) }}>
                <Text type="bodyStrong" numberOfLines={1}>{`${cap(dayWord(o.scheduledAt!, lang, t, clock))}, ${hhmm(wall(o.scheduledAt!))}`}</Text>
                <Text type="caption" color="ink2" numberOfLines={1}>{[titleOf(o, lang), o.venue].filter(Boolean).join(' · ')}</Text>
              </View>
              {o.closed ? <Pill tone="warning" text={t('Мекеме жабық')} /> : <Pill tone="success" text={t('Расталды')} />}
            </Pressable>
          ))}
          <Text type="caption" color="ink2">{t('Уақытты 2 сағатқа дейін тегін ауыстыруға не бас тартуға болады')}</Text>
        </View>
      ) : null}
    </>
  );
}

type Row = { rc?: string | null; key: string; at: number; vm?: PackVM; title: string; sub: string; right: 'rate' | 'again' | { stars: number } | null; kind?: string; slug?: string };

// bg — тізім фоны: Пакеттерімде $surface (Duet); «Сатып алу тарихы» беті әлі ескі ($bg ақ карточкалармен) — сонда 'surface' беріледі (Z4-ке дейін),
// ал ақ тізімде «Бағалау» батырмасы көрінуі үшін $elevated емес, $surface (сұр) алады
export function HistoryTab({ all, items, loading, onRate, bg = 'dSurface' }: { all: PackVM[]; items: HistoryItem[] | undefined; loading: boolean; onRate: (vm: PackVM, n: number) => void; bg?: 'dSurface' | 'surface' }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = useContext(TextScale);
  const z = (n: number) => sc(n, k);
  const small = { borderRadius: 999, paddingVertical: z(7), paddingHorizontal: z(14) };
  const cat = useCatalog();
  const [rating, setRating] = useState<string | null>(null);
  const now = useNow();
  const rows: Row[] = [];
  for (const h of items ?? []) {
    if (h.cancelled) continue;
    const off = h.offerSlug ? cat.data?.offers.find((o) => o.slug === h.offerSlug) : cat.data?.offers.find((o) => o.title === h.title || o.titleRu === h.title || o.titleEn === h.title);
    const vm = (h.packId ? all.find((x) => x.pack.id === h.packId) : undefined)
      ?? all.filter((x) => x.pack.offerSlug === (h.offerSlug ?? off?.slug)).sort((a, b) => Date.parse(b.pack.createdAt) - Date.parse(a.pack.createdAt))[0];
    rows.push({ key: h.id, rc: h.receiptNo, at: Date.parse(h.at), vm, kind: h.kind, slug: h.offerSlug ?? vm?.pack.offerSlug ?? off?.slug, title: tt('{0} қолданылды', [nameOf(h, lang)]),
      sub: [vm?.name, when(h.at, lang, t)].filter(Boolean).join(' · '), right: vm ? (vm.pack.rated != null ? { stars: vm.pack.rated } : 'rate') : null });
  }
  for (const vm of all) {
    const st = packState(vm.pack);
    if (st !== 'used' && st !== 'expired' && st !== 'closed') continue;
    const end = st === 'used' && vm.pack.usedAt ? Date.parse(vm.pack.usedAt) : Math.min(Date.parse(vm.pack.validUntil), now);
    rows.push({ key: 'p' + vm.pack.id, at: end, vm, kind: vm.kind, slug: vm.pack.offerSlug, title: tt('{0} аяқталды', [vm.name]),
      sub: `${tt('{0} / {1} қолданылды', [vm.pack.unitsTotal - vm.pack.unitsLeft - (vm.pack.burned ?? 0), vm.pack.unitsTotal])} · ${dayWord(new Date(end).toISOString(), lang, t)}`, right: canRebuy(vm) ? 'again' : null });
  }
  rows.sort((a, b) => b.at - a.at);
  if (loading) return <Skeleton height={z(260)} radius={z(16)} />;
  if (!rows.length) return <EmptyState title={t('Тарих бос')} text={t('Пакетті қолданғанда не тапсырыс бергенде осында сақталады')} />;
  return (
    <View style={[s.list, { backgroundColor: c[bg], borderRadius: z(24) }]}>
      {rows.map((r, i) => (
        <View key={r.key} style={i ? { borderTopWidth: 1, borderTopColor: c.line } : null}>
          <Pressable testID={`hist-${i}`} disabled={!r.vm && !r.rc} onPress={() => (r.rc ? router.push({ pathname: '/receipt/[no]', params: { no: r.rc } }) : r.vm && router.push({ pathname: '/pack/[id]', params: { id: r.vm.pack.id } }))} scaleTo={0.995}
            style={[s.row, { gap: z(12), paddingVertical: z(12), paddingHorizontal: z(14), minHeight: z(68) }]}>
            <OfferThumb kind={r.kind} slug={r.slug} size={44} />
            <View style={{ flex: 1, gap: z(2) }}>
              <Text type="bodyStrong" numberOfLines={1}>{r.title}</Text>
              <Text type="caption" color="ink2" numberOfLines={1}>{r.sub}</Text>
            </View>
            {r.right === 'rate' ? (
              <Pressable testID={`hist-rate-${i}`} onPress={() => setRating(rating === r.key ? null : r.key)} style={[small, { backgroundColor: c.surface2 }]}><Text type="caption" weight="semibold">{t('Бағалау')}</Text></Pressable>
            ) : r.right === 'again' ? (
              <Pressable onPress={() => (carryOpen(r.vm!.pack) ? router.push({ pathname: '/rebuy/[pack]', params: { pack: r.vm!.pack.id } }) : router.push({ pathname: '/offer/[slug]', params: { slug: r.vm!.pack.offerSlug } }))} style={[small, { backgroundColor: c.accentSoft }]}><Text type="caption" weight="semibold" color="accentInk">{t('Қайта алу')}</Text></Pressable>
            ) : r.right ? (
              <View style={[s.row, { gap: z(3) }]}><Icon name="starFill" size={z(14)} color="warning" /><Text type="bodyStrong" color="warning">{r.right.stars}</Text></View>
            ) : null}
          </Pressable>
          {rating === r.key && r.vm ? <View style={{ paddingHorizontal: z(14), paddingBottom: z(12) }}><Stars value={0} size={z(30)} gap={z(8)} onPick={(n) => { setRating(null); onRate(r.vm!, n); }} /></View> : null}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  codeBox: { alignItems: 'center' },
  list: { overflow: 'hidden' },
  empty: { alignItems: 'center' },
});
