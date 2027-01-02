// Duet 2 · 18 «Қайта алу» (Figma 883:16787, түнгі 883:17009): қазіргі пакет (фото 48, «Ұқыпты · Qala Barber», «Ерлер шаш қию», сары «3 күнде бітеді»),
// «Қалған қию жоғалмайды» — ұяшықтар (қалғаны — accent, жаңасы — accentSoft) және түсіндірме; «Пакетті таңдаңыз»: «Сол пакет» / «Үлкенірек · N ₸ үнем»;
// «Төлем тәсілі ›»; төменде «Қайта алу · 4 000 ₸» және «Қалған қию жаңа пакетке бірден қосылады». Төлем парағы (fromPackId) → R2.
// Мерзімі өткеніне 3 күннен асса не бірлік қалмаса — көшу жоқ, ұсыныс бетіне апарамыз.
import { Image } from 'expo-image';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { sizesOf, type OfferSize } from '@/offer/sizes';
import { carryOpen, carryUnits, daysLeft, SOON_DAYS, usePacks } from '@/packs/api';
import { useNow } from '@/packs/time';
import { usePackVM } from '@/packs/view';
import { BigButton, Page } from '@/profile/ui';
import { BuySheet } from '@/purchase/BuySheet';
import { useTheme } from '@/theme/ThemeProvider';
import { Skeleton } from '@/ui/feedback/Feedback';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

/** Ұяшықтар саны 10-нан аспайды: көп бірлікті пакетте үлес сақталады (қалғаны кемінде 1 ұяшық) */
export function cells(left: number, add: number): ('left' | 'new')[] {
  const all = left + add;
  if (all <= 10) return [...Array<'left'>(left).fill('left'), ...Array<'new'>(add).fill('new')];
  const l = Math.min(9, Math.max(left > 0 ? 1 : 0, Math.round((left / all) * 10)));
  return [...Array<'left'>(l).fill('left'), ...Array<'new'>(10 - l).fill('new')];
}

export default function Rebuy() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const now = useNow();
  const { pack: id } = useLocalSearchParams<{ pack: string }>();
  const packs = usePacks();
  const pack = packs.data?.find((p) => p.id === id);
  const vm = usePackVM(pack);
  const cat = useCatalog();
  const raw = cat.data?.offers.find((o) => o.slug === pack?.offerSlug);
  const sizes = useMemo(() => sizesOf(raw), [raw]);
  const [pick, setPick] = useState<number | null>(null);
  const [buy, setBuy] = useState(false);
  if (packs.isLoading || !cat.data) return <Page title={t('Қайта алу')}><Skeleton height={76} radius={24} /><Skeleton height={170} radius={24} /><Skeleton height={140} radius={16} /></Page>;
  if (!pack || !vm || !raw || raw.status !== 'active' || pack.rebuyClosed) return <Redirect href="/packs" />;
  if (!carryOpen(pack, now)) return <Redirect href={{ pathname: '/offer/[slug]', params: { slug: pack.offerSlug } }} />;
  const offPeakOk = !pack.offPeak || Boolean(raw.rules?.offPeak && raw.rules?.planOnly);
  if (!offPeakOk) return <Redirect href={{ pathname: '/offer/[slug]', params: { slug: pack.offerSlug } }} />;

  const boughtUnits = Math.max(1, pack.unitsTotal - (pack.carriedIn ?? 0));
  const rawSame = sizes.find((x) => x.units === boughtUnits) ?? sizes[0];
  const offPct = pack.offPeak && raw.rules?.offPeak && raw.rules?.planOnly ? raw.rules.offPeak.pct : 0;
  const adjPrice = (pr: number) => (offPct ? Math.round((pr * (100 - offPct)) / 100 / 10) * 10 : pr);
  const same: OfferSize = { ...rawSame, price: adjPrice(rawSame.price) };
  const rawBigger = sizes.filter((x) => x.units > same.units).sort((a, b) => a.units - b.units)[0];
  const bigger: OfferSize | undefined = rawBigger ? { ...rawBigger, price: adjPrice(rawBigger.price) } : undefined;
  const options: { key: string; title: string; size: OfferSize; save: number }[] = [
    { key: 'same', title: t('Сол пакет'), size: same, save: 0 },
    ...(bigger ? [{ key: 'big', title: t('Үлкенірек'), size: bigger, save: Math.round((same.price / same.units) * bigger.units - bigger.price) }] : []),
  ];
  const opt = options.find((o) => o.size.units === pick) ?? options[0];
  const size = opt.size;
  const left = carryUnits(packs.data, pack.offerSlug, pack.id, now, Boolean(pack.offPeak));
  const all = left + size.units;
  const d = daysLeft(pack.validUntil);
  const expired = Date.parse(pack.validUntil) < now;
  const w1 = vm.unitWord(1);
  return (
    <Page title={t('Қайта алу')} gap={16} testID="rebuy-page" bottom={<>
      <BigButton testID="rebuy-submit" title={`${t('Қайта алу')} · ${money(size.price)}`} onPress={() => setBuy(true)} />
      <Text type="caption" color="ink2" align="center">{tt('Қалған {0} жаңа пакетке бірден қосылады', [w1])}</Text>
    </>}>
      <View style={[s.row, { backgroundColor: c.dSurface, borderRadius: z(24), padding: z(14), gap: z(12) }]} testID="rebuy-head">
        <View style={{ width: z(48), height: z(48), borderRadius: z(12), overflow: 'hidden', backgroundColor: c[photoBg[vm.kind]] }}>{vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="bodyStrong" numberOfLines={1}>{`${vm.name} · ${vm.venueName}`}</Text>
          {vm.product ? <Text type="caption" color="ink2" numberOfLines={1}>{vm.product}</Text> : null}
        </View>
        <View style={{ backgroundColor: d <= SOON_DAYS ? c.dangerSoft : c.warningSoft, borderRadius: 999, paddingHorizontal: z(10), paddingVertical: z(5) }}>
          <Text type="caption" color={d <= SOON_DAYS ? 'dDanger' : 'warning'}>{expired ? t('Мерзімі өтті') : d <= 0 ? t('Бүгін бітеді') : tt('{0} күнде бітеді', [d])}</Text>
        </View>
      </View>
      <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), padding: z(16), gap: z(12) }} testID="rebuy-sum">
        <Text type="h3">{tt('Қалған {0} жоғалмайды', [w1])}</Text>
        <View style={[s.row, { gap: z(6) }]}>
          {cells(left, size.units).map((x, i) => (
            <View key={i} testID={`rebuy-cell-${x}`} style={[s.cell, { height: z(40), borderRadius: z(10), backgroundColor: x === 'left' ? c.accent : c.accentSoft }]}>
              {all <= 6 ? <Text type="caption" color={x === 'left' ? 'dOnAccent' : 'accentInk'} numberOfLines={1}>{x === 'left' ? t('қалған') : t('жаңа')}</Text> : null}
            </View>
          ))}
        </View>
        <Text type="body" color="ink2">{tt('Қалған {0} {1} жаңа пакетке қосылады. Барлығы {2} {3}, бәрінің мерзімі жаңа пакетпен бірге басталады.', [left, vm.unitWord(left), all, vm.unitWord(all)])}</Text>
      </View>
      <View style={{ gap: z(10) }}>
        <Text type="bodyStrong">{t('Пакетті таңдаңыз')}</Text>
        {options.map((o) => {
          const on = o === opt;
          return (
            <Pressable key={o.key} testID={`rebuy-opt-${o.key}`} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setPick(o.size.units)} scaleTo={0.99}
              style={[s.row, { gap: z(12), paddingHorizontal: z(16), paddingVertical: z(14), borderRadius: z(16), borderWidth: 1.5, borderColor: on ? c.accent : 'transparent', backgroundColor: on ? c.picked : c.dSurface }]}>
              <View style={[s.radio, { width: z(20), height: z(20), borderRadius: z(10), borderWidth: on ? z(6) : 1.5, borderColor: on ? c.accent : c.line, backgroundColor: c.elevated }]} />
              <View style={{ flex: 1, gap: z(2) }}>
                <View style={[s.row, { gap: z(6) }]}>
                  <Text type="bodyStrong">{o.title}</Text>
                  {o.save > 0 ? <View style={{ backgroundColor: c.successSoft, borderRadius: 999, paddingHorizontal: z(8), paddingVertical: z(3) }}><Text type="micro" color="success">{tt('{0} үнем', [money(o.save)])}</Text></View> : null}
                </View>
                <Text type="caption" color="ink2">{`${o.size.units} ${vm.unitWord(o.size.units)} · ${tt('{0} күн', [raw.validDays])}`}</Text>
              </View>
              <Text type="bodyStrong">{money(o.size.price)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable testID="rebuy-method" onPress={() => setBuy(true)} accessibilityRole="button"
        style={[s.row, { justifyContent: 'space-between', backgroundColor: c.dSurface, borderRadius: z(16), paddingHorizontal: z(16), paddingVertical: z(14) }]}>
        <Text type="body" color="ink2">{t('Төлем тәсілі')}</Text>
        <Text type="bodyStrong">{`${t('Таңдау')}  ›`}</Text>
      </Pressable>
      <BuySheet open={buy} onClose={() => setBuy(false)} fromPackId={pack.id} offPeak={Boolean(pack.offPeak)} carry={{ n: left, word: vm.unitWord(left) }}
        offer={{ slug: pack.offerSlug, name: vm.name, venueName: vm.venueName, kind: vm.kind, photo: vm.photo, validDays: raw.validDays, qtyWord: vm.unitWord(size.units), installment: null, planOnly: Boolean(vm.planOnly || raw.rules?.planOnly) }}
        size={size} />
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  cell: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  radio: {},
});
