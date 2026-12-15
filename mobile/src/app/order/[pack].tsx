// Тапсырыс (Figma 16 «O1-A — Тапсырыс · Тізім»): навбар «Тапсырыс» → пакет карточкасы («Шегеріледі: 1 бірлік · Қалады: 2 / 4») →
// «Қайдан аласыз» (филиал: мекенжай, км · Ашық · дейін; бірнеше филиал болса — «N филиал ›» парағы) →
// «Қашан аласыз»: «Қазір · ≈15 мин» (таңдалған — қара жиек + ✓) не «Күнін таңдау ›» (жоспарлау бетіне) → ⓘ түсіндірме → «Тапсырыс беру».
// O2 «Жіберілуде» — батырмадағы жүктеу; сәтті болса — билет (ticket/[id]). E1: мекеме қазір жабық не «қазір» тапсырысын қабылдамайды — «Қазір» сөнік, жоспарлауға жол ашық.
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import { useCatalog } from '@/catalog/api';
import { distanceKm, fmtKm } from '@/catalog/model';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { useLocation } from '@/location/LocationProvider';
import { actionError, newKey, placeOrder, usePackBranches, usePacks, useRefreshPacks, type Branch } from '@/packs/api';
import { ChoicePicker, useOfferChoices } from '@/packs/Choice';
import { Nav, Thumb } from '@/packs/parts';
import { usePinGate } from '@/packs/PinSheet';
import { usePackVM } from '@/packs/view';
import { useTheme } from '@/theme/ThemeProvider';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

export default function OrderScreen() {
  const { pack: packId } = useLocalSearchParams<{ pack: string }>();
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const { coords } = useLocation();
  const packsQ = usePacks();
  const pack = packsQ.data?.find((p) => p.id === packId);
  const vm = usePackVM(pack);
  const brQ = usePackBranches(packId);
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const choices = useOfferChoices(pack?.offerSlug);
  const branches = useMemo(() => {
    const list = (brQ.data ?? []).map((b) => ({ b, km: coords && b.lat != null && b.lng != null ? distanceKm(coords, { lat: b.lat, lng: b.lng }) : null }));
    // Әдепкі: ең жақын ашығы, сосын ең жақыны
    return list.sort((a, b) => Number(b.b.open) - Number(a.b.open) || (a.km ?? 1e9) - (b.km ?? 1e9));
  }, [brQ.data, coords]);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const cur = branches.find((x) => x.b.id === branchId) ?? branches[0];
  // Мекеме «қазір» тапсырысын қабылдамаса (acceptsPreorder=false) — тек жоспарлау (сервер no_preorder қайтарар еді)
  const cat = useCatalog();
  const vSlug = cat.data?.offers.find((o) => o.slug === pack?.offerSlug)?.venueSlug;
  const preorder = cat.data?.venues.find((v) => v.slug === vSlug)?.acceptsPreorder ?? true;
  const open = (cur?.b.open ?? false) && preorder;

  const submit = () => {
    if (!pack || !cur || !open) return;
    setBusy(true);
    const key = newKey();
    gate(async () => {
      const r = await placeOrder({ packId: pack.id, type: 'now', branchId: cur.b.id, idempotencyKey: key, choice: choices.value });
      haptic.success();
      void refresh();
      router.replace({ pathname: '/ticket/[id]', params: { id: r.order.id, fresh: '1' } });
    }, (e) => { setBusy(false); haptic.error(); toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error'); },
    { title: t('Бірлікті жұмсау'), pill: vm ? { text: `${vm.name} · ${vm.venueName}`, photo: vm.photo } : undefined, onCancel: () => setBusy(false) });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top }} testID="order">
      <Nav title={t('Тапсырыс')} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 120 + ins.bottom, gap: 12 }}>
        {vm && pack ? (
          <View style={[s.card, s.row, { backgroundColor: c.surface }]}>
            <Thumb vm={vm} size={48} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={17} weight="semibold" numberOfLines={1}>{[vm.name, vm.product].filter(Boolean).join(' · ')}</Text>
              <Text size={13} color="ink2">{tt('Шегеріледі: 1 бірлік · Қалады: {0} / {1}', [Math.max(0, pack.unitsLeft - 1), pack.unitsTotal])}</Text>
            </View>
          </View>
        ) : <Skeleton height={80} radius={16} />}

        <ChoicePicker list={choices.list} value={choices.value} onPick={choices.set} />

        <Text size={20} weight="semibold" style={s.h}>{t('Қайдан аласыз')}</Text>
        {cur ? (
          <Pressable testID="order-branch" disabled={branches.length < 2} onPress={() => setPick(true)} scaleTo={0.99} style={[s.card, s.row, { backgroundColor: c.surface }]}>
            <View style={[s.ic, { backgroundColor: c.blueSoft }]}><Icon name="pinLine" size={22} color="blue" /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={17} weight="semibold" numberOfLines={1}>{cur.b.address}</Text>
              <BranchMeta b={cur.b} km={cur.km} />
            </View>
            {branches.length > 1 ? <><Text size={13} weight="semibold" color="ink2">{tt('{0} филиал', [branches.length])}</Text><Icon name="chev" size={18} color="chev" /></> : null}
          </Pressable>
        ) : <Skeleton height={72} radius={16} />}

        <Text size={20} weight="semibold" style={s.h}>{t('Қашан аласыз')}</Text>
        <View style={[s.card, s.row, { backgroundColor: c.surface, borderWidth: 2, borderColor: open ? c.ink : 'transparent', opacity: open ? 1 : 0.5 }]} testID="order-now">
          <View style={[s.ic, { backgroundColor: c.orangeSoft }]}><Icon name="bag" size={22} color="orange" /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={17} weight="semibold">{t('Қазір · ≈15 мин')}</Text>
            <Text size={13} color="ink2">{open ? tt('Дайын болғанда {0} мекенжайынан аласыз', [cur?.b.address ?? '']) : !preorder ? t('Мекеме тек алдын ала жоспарланған тапсырыс қабылдайды — күнін таңдаңыз') : t('Мекеме қазір жабық — күнін таңдап жоспарлаңыз')}</Text>
          </View>
          {open ? <View style={[s.radio, { backgroundColor: c.ink }]}><Icon name="checkBold" size={14} color="bg" /></View> : null}
        </View>
        <Pressable testID="order-plan" onPress={() => router.push({ pathname: '/plan/[pack]', params: { pack: packId, branch: cur?.b.id ?? '', choice: choices.value ? JSON.stringify(choices.value) : '' } })} scaleTo={0.99} style={[s.card, s.row, { backgroundColor: c.surface }]}>
          <View style={[s.ic, { backgroundColor: c.violetSoft }]}><Icon name="calendar" size={22} color="violet" /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={17} weight="semibold">{t('Күнін таңдау')}</Text>
            <Text size={13} color="ink2">{t('Күн мен уақытты белгілеңіз — мекеме дәл сол уақытқа дайындайды')}</Text>
          </View>
          <Icon name="chev" size={20} color="chev" />
        </Pressable>
        <View style={s.note}>
          <Icon name="info" size={16} color="ink3" />
          <Text size={13} color="ink2" style={{ flex: 1 }}>{t('Ақша төленбейді: пакеттен 1 бірлік шегеріледі. Кассирге «Medeo, тапсырыс нөмірі» және 4 таңбалы кодты айтасыз.')}</Text>
        </View>
      </ScrollView>
      <View style={[s.bottom, { paddingBottom: Math.max(ins.bottom, 12) + 22, backgroundColor: c.bg }]}>
        <Pressable testID="order-submit" disabled={!open || busy || !pack} onPress={submit} style={[s.btn, { backgroundColor: c.ink, opacity: !open || !pack ? 0.45 : 1 }]}>
          <Text size={17} weight="semibold" style={{ color: c.bg }}>{busy ? t('Жіберілуде…') : t('Тапсырыс беру')}</Text>
        </Pressable>
      </View>
      <Sheet open={pick} onClose={() => setPick(false)}>
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          <Text size={22} weight="bold">{t('Филиалды таңдаңыз')}</Text>
          {branches.map((x) => (
            <Pressable key={x.b.id} onPress={() => { setBranchId(x.b.id); setPick(false); }} style={[s.card, s.row, { backgroundColor: c.surface, borderWidth: 2, borderColor: x.b.id === cur?.b.id ? c.ink : 'transparent' }]}>
              <View style={{ flex: 1, gap: 2 }}><Text size={16} weight="semibold">{x.b.address}</Text><BranchMeta b={x.b} km={x.km} /></View>
            </Pressable>
          ))}
        </View>
      </Sheet>
      {pinSheet}
    </View>
  );
}

function BranchMeta({ b, km }: { b: Branch; km: number | null }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      {km != null ? <Text size={13} color="ink2">{fmtKm(km)}</Text> : null}
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: b.open ? c.green : c.red }} />
      <Text size={13} weight="semibold" style={{ color: b.open ? c.greenInk : c.red }}>{b.open ? t('Ашық') : t('Жабық')}</Text>
      {b.until ? <Text size={13} color="ink2">{`· ${b.open ? tt('{0}-ге дейін', [b.until]) : tt('{0}-де ашылады', [b.until])}`}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  h: { marginTop: 4, marginLeft: 2 },
  ic: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: 8, paddingHorizontal: 8, paddingTop: 4 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 12, paddingHorizontal: 16 },
  btn: { height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
