// 20-R1 — Қайта алу (Figma 100:64 «1 + 2 = 3», mini app логикасы): пакет басы (фото + атауы · мекеме + сары «Қазіргі пакет · N күн қалды»),
// «Ештеңе жоғалмайды» — сары «1 қалған» + «2 жаңа» = жасыл «3 барлығы», астында бірлік плиткалары, «Қалған 1 рет жаңа пакетке көшеді. Мерзімі — 28.12 дейін.»;
// бағасы, ескертпе + «Көшіру ережесі туралы толығырақ», төменде «Қайта алу · 4 000 ₸» → төлем парағы (fromPackId) → R2.
// Мерзімі өткеніне 3 күннен асса не бірлік қалмаса — көшу жоқ, ұсыныс бетіне апарамыз.
import { Image } from 'expo-image';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { openLegal } from '@/lib/links';
import { sizesOf } from '@/offer/sizes';
import { carryOpen, daysLeft, usePacks } from '@/packs/api';
import { ddmm, useNow } from '@/packs/time';
import { usePackVM } from '@/packs/view';
import { BigButton, Card, Note, Page, StatusTag } from '@/profile/ui';
import { BuySheet } from '@/purchase/BuySheet';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Skeleton } from '@/ui/Feedback';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export default function Rebuy() {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const now = useNow();
  const { pack: id } = useLocalSearchParams<{ pack: string }>();
  const packs = usePacks();
  const pack = packs.data?.find((p) => p.id === id);
  const vm = usePackVM(pack);
  const cat = useCatalog();
  const raw = cat.data?.offers.find((o) => o.slug === pack?.offerSlug);
  const sizes = useMemo(() => sizesOf(raw), [raw]);
  const [buy, setBuy] = useState(false);
  if (packs.isLoading || !cat.data) return <Page title={t('Қайта алу')}><Skeleton height={80} radius={16} /><Skeleton height={260} radius={16} /></Page>;
  if (!pack || !vm || !raw || raw.status !== 'active') return <Redirect href="/packs" />;
  if (!carryOpen(pack, now)) return <Redirect href={{ pathname: '/offer/[slug]', params: { slug: pack.offerSlug } }} />;

  const size = sizes.find((x) => x.units === pack.unitsTotal) ?? sizes[0];
  const left = pack.unitsLeft;
  const all = left + size.units;
  const until = new Date(now + raw.validDays * 86_400_000);
  const d = daysLeft(pack.validUntil);
  const expired = Date.parse(pack.validUntil) < now;
  const word = vm.unitWord(all);
  const box = (n: number, label: string, bg: ColorName, ink: ColorName) => (
    <View style={[s.box, { backgroundColor: c[bg] }]}>
      <Text size={32} weight="bold" color={ink}>{String(n)}</Text>
      <Text size={12} weight="medium" color={ink}>{label}</Text>
    </View>
  );
  return (
    <Page title={t('Қайта алу')} gap={8} testID="rebuy-page" bottom={<BigButton testID="rebuy-submit" title={`${t('Қайта алу')} · ${money(size.price)}`} onPress={() => setBuy(true)} />}>
      <Card style={s.head}>
        <View style={[s.pic, { backgroundColor: c[photoBg[vm.kind]] }]}>{vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text size={16} weight="semibold" numberOfLines={1}>{`${vm.name} · ${vm.venueName}`}</Text>
          <StatusTag tone="yellow" icon="gClock" text={expired ? t('Мерзімі өтті · 3 күн ішінде') : `${t('Қазіргі пакет')} · ${tt('{0} күн қалды', [d])}`} />
        </View>
      </Card>
      <Card style={{ padding: 16, gap: 14, alignItems: 'center' }}>
        <Text size={20} weight="bold">{t('Ештеңе жоғалмайды')}</Text>
        <View style={s.eq} testID="rebuy-sum">
          {box(left, t('қалған'), 'yellowSoft', 'yellowInk')}
          <Text size={22} weight="semibold" color="ink3">+</Text>
          {box(size.units, t('жаңа'), 'fill', 'ink')}
          <Text size={22} weight="semibold" color="ink3">=</Text>
          {box(all, t('барлығы'), 'greenSoft', 'greenInk')}
        </View>
        <View style={s.tiles}>
          {Array.from({ length: Math.min(all, 12) }, (_, i) => (
            <View key={i} style={[s.tile, { borderColor: i < left ? c.yellow : c.green, backgroundColor: c[photoBg[vm.kind]] }]}>
              {vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
            </View>
          ))}
          {all > 12 ? <Text size={13} weight="semibold" color="ink2">{`+${all - 12}`}</Text> : null}
        </View>
        <Text size={14} color="ink2" align="center">{tt('Қалған {0} {1} жаңа пакетке көшеді. Мерзімі — {2} дейін.', [left, vm.unitWord(left), ddmm(until)])}</Text>
      </Card>
      <Card style={{ paddingHorizontal: 16 }}>
        <View style={[s.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
          <Text size={14} color="ink2" style={{ flex: 1 }}>{t('Жаңа пакетте')}</Text>
          <Text size={14} weight="semibold">{`${all} ${word}`}</Text>
        </View>
        <View style={s.row}>
          <Text size={14} color="ink2" style={{ flex: 1 }}>{t('Бағасы')}</Text>
          <Text size={17} weight="bold">{money(size.price)}</Text>
        </View>
      </Card>
      <Note icon="gInfo" bg="bg">{t('Көшкен бірлік жаңа пакеттің мерзімімен бірге жаңарады. Қайта алу бағасы мекеменің ағымдағы бағасымен жүргізіледі.')}</Note>
      <Pressable onPress={() => void openLegal(lang, 'refund')} style={{ paddingLeft: 34 }}><Text size={13} weight="semibold" style={{ textDecorationLine: 'underline' }}>{t('Көшіру ережесі туралы толығырақ')}</Text></Pressable>
      <BuySheet open={buy} onClose={() => setBuy(false)} fromPackId={pack.id}
        offer={{ slug: pack.offerSlug, name: vm.name, venueName: vm.venueName, kind: vm.kind, photo: vm.photo, validDays: raw.validDays, qtyWord: vm.unitWord(size.units), installment: null }}
        size={size} />
    </Page>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  pic: { width: 52, height: 52, borderRadius: 12, overflow: 'hidden' },
  eq: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: { width: 68, height: 76, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', alignItems: 'center' },
  tile: { width: 40, height: 40, borderRadius: 10, borderWidth: 2, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13 },
});
