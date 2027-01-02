// Тапсырыс — Duet (27-блок, 14 «Тапсырыс», Figma 834:9194). Бет қаңқасы — profile/ui Page (‹ + «Тапсырыс», мазмұн 12 төмен, бөлімдер арасы 20).
// Өнім: surface, бұрышы 16, шегініс 12, сурет 56 (бұрышы 12) + Body strong «Тауық донері» + Caption ink2 «Тойымды пакеті · 2 / 4 қалды».
// «Соус» (ұсыныста таңдау болса) — packs/Choice. «Қайдан аласыз»: H3 + 10 төмен филиал картасы (surface 16, шегініс 12; белгі 40 accentSoft,
// бұрышы 12, белгіше 20 accentInk; Body strong мекенжай + Caption «Ашық · 22:00-ге дейін · 1,2 км» («Ашық» — success); бірнеше филиал болса —
// оң жақта Caption accentInk «Ауыстыру» → филиал парағы). «Қашан аласыз»: екі карта қатар (аралық 8; шегініс 14, аралық 8, бұрышы 16):
// «Қазір · ≈15 минутта дайын» (таңдалған: accentSoft + 1,5 accent, бәрі accentInk) және «Басқа уақыт · күн мен сағат» (surface → жоспарлау беті).
// Қорытынды: surface 16, шегініс 14/16, аралық 8 — «Төлем: ақша төленбейді» (success), «Пакеттен: 1 донер», «Кейін қалады: 1 / 4».
// Төменгі бөлік: «Тапсырыс беру» + Caption ink3 «Кассада нөмір мен кодты айтсаңыз жеткілікті» (аралық 8).
// E1: мекеме қазір жабық не «қазір» тапсырысын қабылдамайды — «Қазір» таңдалмайды, астында себебі; батырма сөнік, «Басқа уақыт» ашық.
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { ApiError } from '@/api';
import { useCatalog } from '@/catalog/api';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { actionError, newKey, placeOrder, usePackBranches, usePacks, useRefreshPacks } from '@/packs/api';
import { BranchPick, useBranchList } from '@/packs/BranchPick';
import { ChoicePicker, SectionHead, useOfferChoices } from '@/packs/Choice';
import { Thumb } from '@/packs/PackCardParts';
import { usePinGate } from '@/packs/PinSheet';
import { usePackVM } from '@/packs/view';
import { BigButton, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

export default function OrderScreen() {
  const { pack: packId } = useLocalSearchParams<{ pack: string }>();
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const toast = useToast();
  const packsQ = usePacks();
  const pack = packsQ.data?.find((p) => p.id === packId);
  const vm = usePackVM(pack);
  const brQ = usePackBranches(packId);
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const choices = useOfferChoices(pack?.offerSlug, undefined, pack?.offer?.choices);
  const branches = useBranchList(brQ.data, true); // әдепкі: ең жақын ашығы
  const [branchId, setBranchId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const idem = useRef<{ sig: string; key: string } | null>(null);
  const cur = branches.find((x) => x.b.id === branchId) ?? branches[0];
  // Мекеме «қазір» тапсырысын қабылдамаса (acceptsPreorder=false) — тек жоспарлау (сервер no_preorder қайтарар еді)
  const cat = useCatalog();
  const vSlug = pack?.offer?.venueSlug ?? cat.data?.offers.find((o) => o.slug === pack?.offerSlug)?.venueSlug;
  const preorder = pack?.offer?.acceptsPreorder ?? cat.data?.venues.find((v) => v.slug === vSlug)?.acceptsPreorder ?? true;
  const closingSoon = Boolean(cur?.b.open && cur?.b.orderOpen === false);
  const open = (cur?.b.open ?? false) && !closingSoon && preorder;

  const submit = () => {
    if (!pack || !cur || !open || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const sig = `${pack.id}|now|${cur.b.id}|${JSON.stringify(choices.value ?? null)}`;
    const key = idem.current?.sig === sig ? idem.current.key : newKey();
    idem.current = { sig, key };
    gate(async () => {
      const r = await placeOrder({ packId: pack.id, type: 'now', branchId: cur.b.id, idempotencyKey: key, choice: choices.value });
      inFlight.current = false;
      idem.current = null;
      haptic.success();
      void refresh();
      router.replace({ pathname: '/ticket/[id]', params: { id: r.order.id, fresh: '1' } });
    }, (e) => {
      inFlight.current = false;
      setBusy(false);
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) idem.current = null;
      haptic.error();
      void refresh();
      toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error');
    },
    { title: t('Бірлікті жұмсау'), pill: vm ? { text: `${vm.name} · ${vm.venueName}`, photo: vm.photo } : undefined, onCancel: () => { inFlight.current = false; setBusy(false); } });
  };
  const toPlan = () => router.push({ pathname: '/plan/[pack]', params: { pack: packId, branch: cur?.b.id ?? '', choice: choices.value ? JSON.stringify(choices.value) : '' } });

  return (
    <Page title={t('Тапсырыс')} gap={20} testID="order" bottomGap={8}
      bottom={<>
        <BigButton testID="order-submit" title={t('Тапсырыс беру')} onPress={submit} disabled={!open || !pack || busy} busy={busy} />
        <Text type="caption" color="ink3" align="center">{t('Кассада нөмір мен кодты айтсаңыз жеткілікті')}</Text>
      </>}>
      {vm && pack ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(12), borderRadius: z(16), backgroundColor: c.dSurface }}>
          <Thumb vm={vm} size={z(56)} r={z(12)} />
          <View style={{ flex: 1, gap: z(2) }}>
            <Text type="bodyStrong" numberOfLines={1}>{vm.product || vm.name}</Text>
            <Text type="caption" color="ink2" numberOfLines={1}>{tt('{0} пакеті · {1} / {2} қалды', [vm.name, pack.unitsLeft, pack.unitsTotal])}</Text>
          </View>
        </View>
      ) : <Skeleton height={z(80)} radius={z(16)} />}

      <ChoicePicker list={choices.list} value={choices.value} onPick={choices.set} />

      <View style={{ gap: z(10) }}>
        <SectionHead title={t('Қайдан аласыз')} />
        {cur ? (
          <BranchPick testID="order-branch" list={branches} cur={cur} onPick={setBranchId} />
        ) : <Skeleton height={z(66)} radius={z(16)} />}
      </View>

      <View style={{ gap: z(10) }}>
        <SectionHead title={t('Қашан аласыз')} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: z(8) }}>
          <When testID="order-now" on={open} icon="gBag20" title={t('Қазір')}
            sub={open ? t('≈15 минутта дайын') : !preorder ? t('Мекеме тек алдын ала жоспарланған тапсырыс қабылдайды — күнін таңдаңыз') : closingSoon ? t('Жабылуға аз қалды — күнін таңдап жоспарлаңыз') : t('Мекеме қазір жабық — күнін таңдап жоспарлаңыз')} />
          <When testID="order-plan" on={false} icon="gCal20" title={t('Басқа уақыт')} sub={t('күн мен сағат')} onPress={toPlan} />
        </View>
      </View>

      {pack && vm ? (
        <View style={{ gap: z(8), paddingVertical: z(14), paddingHorizontal: z(16), borderRadius: z(16), backgroundColor: c.dSurface }} testID="order-sum">
          <SumRow label={t('Төлем')} v={t('ақша төленбейді')} tone="success" />
          <SumRow label={t('Пакеттен')} v={`1 ${vm.unitWord(1)}`} />
          <SumRow label={t('Кейін қалады')} v={`${Math.max(0, pack.unitsLeft - 1)} / ${pack.unitsTotal}`} />
        </View>
      ) : null}

      {pinSheet}
    </Page>
  );
}

/** «Қашан аласыз» картасы (Figma «Нұсқа · Қазір» / «Нұсқа · Басқа уақыт»). Таңдалғанының 1,5 жиегі сырттан қосылады (Figma: 178 / 175 ен),
 *  сондықтан негізі 3 + бірдей өсу: екеуі де 175, таңдалғанына +3. */
function When({ on, icon, title, sub, onPress, testID }: { on: boolean; icon: IconName; title: string; sub: string; onPress?: () => void; testID: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const style = { flexGrow: 1, flexShrink: 1, flexBasis: on ? 3 : 0, gap: z(8), padding: z(14), borderRadius: z(16), backgroundColor: on ? c.picked : c.dSurface, borderWidth: on ? 1.5 : 0, borderColor: c.accent };
  const body = (
    <>
      <Icon name={icon} size={z(20)} color={on ? 'accentInk' : 'ink2'} strokePx={1.67 * k} />
      <Text type="bodyStrong" color={on ? 'accentInk' : 'ink'}>{title}</Text>
      <Text type="caption" color={on ? 'accentInk' : 'ink2'}>{sub}</Text>
    </>
  );
  return onPress
    ? <Pressable testID={testID} onPress={onPress} scaleTo={0.98} accessibilityRole="button" style={style}>{body}</Pressable>
    : <View testID={testID} accessibilityState={{ selected: on }} style={style}>{body}</View>;
}

function SumRow({ label, v, tone }: { label: string; v: string; tone?: 'success' }) {
  const k = usePageScale();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sc(8, k) }}>
      <Text type="body" color="ink2">{label}</Text>
      <Text type="bodyStrong" color={tone ?? 'ink'} numberOfLines={1} style={{ flexShrink: 1 }}>{v}</Text>
    </View>
  );
}
