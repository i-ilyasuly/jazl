// Жоспарлау — Duet (27-блок, 14 «Жоспарлау», Figma 834:9323). Қаңқа — profile/ui Page: ‹ + «Қашан аласыз?», мазмұн 16 төмен, бөлімдер арасы 20.
// Ай: H3 «Желтоқсан» + Caption ink2 «Пакет 28.12-ге дейін». Күн жолағы: 7 күн бір экранда (аралық 6, сыймағаны көлденең айналады) —
// шегініс 10/0/8, аралық 4, бұрышы 16, surface; Micro апта күні («Бүгін»), Body strong күн саны, 5 нүкте — сол күнгі басқа жоспарларыңыз (accent).
// Таңдалған күн — accent, мәтіні onAccent. Өткен, жабық не пакет мерзімінен кейінгі күн — сөнік (45%).
// Уақыт: H3 «Сейсенбі, 15 желтоқсан» + Caption ink3 «10:00 – 22:00»; топтар Caption ink2 «Таңғы / Түскі / Кешкі», торлар 4 бағанмен
// (аралық 8, биіктігі 40, бұрышы 12): бос — фон + 1 line, Body strong; таңдалғаны — accent; бос емес — surface 45%.
// «Тағы 3 жоспар бар · 16 және 19 желтоқсан · Көру» — surface 16, шегініс 12/14, белгі 36 (accentSoft, бұрышы 10); «Көру» тізімді ашады.
// Төменгі бөлік: «15 желтоқсан, 13:00 · жоспарлау» + Caption ink3. ?move=<orderId> — бұрынғы жоспарды ауыстыру (жаңасы жасалып, ескісі тегін болдырылмайды).
// Ұсыныста таңдау (соус…) болса — тапсырыс бетінен келеді; осы бетте де өзгертуге болады (уақыттан кейін).
// Figma-дағы «30 минут бұрын еске саламыз» орнына шын ереже жазылды: серверде жоспар алдындағы еске салу әлі жоқ.
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';

import { ApiError } from '@/api';
import { WEEK_EN, WEEK_KK, WEEK_RU, WEEKDAY_EN, WEEKDAY_KK, WEEKDAY_RU } from '@/catalog/dict';
import { byLang, useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { actionError, cancelOrder, liveOrder, newKey, placeOrder, usePackBranches, usePacks, useOrders, useRefreshPacks } from '@/packs/api';
import { slotsFor, rangeText, type BranchHours } from '@/packs/hours';
import { ChoicePicker, SectionHead, useOfferChoices } from '@/packs/Choice';
import { usePinGate } from '@/packs/PinSheet';
import { dayMonth, ddmm, hhmm, monthName, monthShort, useNow } from '@/packs/time';
import { usePackVM } from '@/packs/view';
import { BigButton, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

const day0 = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const DAYS_MAX = 62;

export default function PlanScreen() {
  const { pack: packId, branch: branchParam, move, choice: choiceParam } = useLocalSearchParams<{ pack: string; branch?: string; move?: string; choice?: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { width } = useWindowDimensions();
  const toast = useToast();
  const packsQ = usePacks();
  const pack = packsQ.data?.find((p) => p.id === packId);
  const vm = usePackVM(pack);
  const choices = useOfferChoices(pack?.offerSlug, choiceParam);
  const brQ = usePackBranches(packId);
  const ordersQ = useOrders();
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const branch = brQ.data?.find((b) => b.id === branchParam) ?? brQ.data?.find((b) => b.open) ?? brQ.data?.[0];
  const hours = (branch?.hours ?? null) as BranchHours;
  const now = useNow();
  const until = pack ? Date.parse(pack.validUntil) : now;
  const today = day0(new Date());
  const t0 = today.getTime();
  const [day, setDay] = useState<Date>(() => { const d = new Date(today); d.setDate(d.getDate() + 1); return d; });
  const [time, setTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPlans, setShowPlans] = useState(false);

  const plans = useMemo(() => (ordersQ.data ?? []).filter((o) => o.type === 'plan' && liveOrder(o) && o.id !== move).sort((a, b) => Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!)), [ordersQ.data, move]);
  const dots = useMemo(() => { const m = new Map<number, number>(); for (const o of plans) { const key = day0(new Date(o.scheduledAt!)).getTime(); m.set(key, (m.get(key) ?? 0) + 1); } return m; }, [plans]);
  // Күн жолағы: бүгіннен пакет мерзімінің соңғы күніне дейін (кемі 7 күн — жолақ толық тұрсын)
  const days = useMemo(() => {
    const last = Math.max(day0(new Date(until)).getTime(), t0 + 6 * 86_400_000);
    const out: Date[] = [];
    for (let d = new Date(t0); d.getTime() <= last && out.length < DAYS_MAX; d.setDate(d.getDate() + 1)) out.push(new Date(d));
    return out;
  }, [until, t0]);
  const slots = useMemo(() => slotsFor(hours, day, until, now), [hours, day, until, now]);
  const firstOk = slots.find((x) => x.ok)?.time ?? null;
  const sel = time && slots.some((x) => x.ok && x.time === time) ? time : firstOk;
  const at = slots.find((x) => x.time === sel)?.at ?? null;
  const groups = useMemo(() => {
    const g: { label: string; items: typeof slots }[] = [{ label: t('Таңғы'), items: [] }, { label: t('Түскі'), items: [] }, { label: t('Кешкі'), items: [] }];
    for (const x of slots) { const h = x.at.getHours(); g[h < 12 ? 0 : h < 17 ? 1 : 2].items.push(x); }
    return g.filter((x) => x.items.length);
  }, [slots, t]);

  const submit = () => {
    if (!pack || !at || !branch) return;
    setBusy(true);
    const key = newKey();
    gate(async () => {
      const r = await placeOrder({ packId: pack.id, type: 'plan', branchId: branch.id, scheduledAt: at.toISOString(), idempotencyKey: key, choice: choices.value });
      if (move) await cancelOrder(move).catch(() => undefined); // ауыстыру: ескі жоспар тегін болдырылмайды (2 сағат ережесі)
      haptic.success();
      void refresh();
      router.replace({ pathname: '/ticket/[id]', params: { id: r.order.id, fresh: '1' } });
    }, (e) => { setBusy(false); haptic.error(); toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error'); },
    { title: t('Бірлікті жұмсау'), pill: vm ? { text: `${vm.name} · ${vm.venueName}`, photo: vm.photo } : undefined, onCancel: () => setBusy(false) });
  };

  const week = byLang(lang, { kk: WEEK_KK, ru: WEEK_RU, en: WEEK_EN });
  const weekday = byLang(lang, { kk: WEEKDAY_KK, ru: WEEKDAY_RU, en: WEEKDAY_EN });
  const dow = (d: Date) => (d.getDay() + 6) % 7;
  const cw = width - z(32); // мазмұн ені
  const cell = (cw - z(6) * 6) / 7;
  const slotW = (cw - z(8) * 3) / 4;
  const range = rangeText(hours, day);
  const hair = vm?.kind === 'hair';
  // «16 және 19 желтоқсан»: бір айдағы күндер — ай атауы бір рет
  const planDays = [...new Map(plans.map((o) => { const d = day0(new Date(o.scheduledAt!)); return [d.getTime(), d] as const; })).values()].slice(0, 3);
  const sameMonth = planDays.every((d) => d.getMonth() === planDays[0]?.getMonth());
  const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${t('және')} ${xs[xs.length - 1]}` : xs[0] ?? '');
  const planDaysText = sameMonth && planDays.length ? `${join(planDays.map((d) => String(d.getDate())))} ${dayMonth(planDays[0], lang).split(' ')[1]}` : join(planDays.map((d) => dayMonth(d, lang)));

  return (
    <Page title={hair ? t('Қашан келесіз?') : t('Қашан аласыз?')} gap={20} top={16} testID="plan" bottomGap={8}
      bottom={<>
        <BigButton testID="plan-submit" title={at ? `${dayMonth(at, lang)}, ${hhmm(at)} · ${move ? t('ауыстыру') : hair ? t('жазылу') : t('жоспарлау')}` : t('Уақытты таңдаңыз')} onPress={submit} disabled={!at || !pack} busy={busy} />
        <Text type="caption" color="ink3" align="center">{t('2 сағат қалғанша ауыстыру мен бас тарту тегін')}</Text>
      </>}>
      <View style={{ gap: z(20) }}>
        <SectionHead title={monthName(day.getMonth(), lang)} right={pack ? <Text type="caption" color="ink2">{tt('Пакет {0}-ге дейін', [ddmm(new Date(until))])}</Text> : undefined} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -z(16), flexGrow: 0 }} contentContainerStyle={{ gap: z(6), paddingHorizontal: z(16) }}>
          {days.map((d) => {
            const off = d.getTime() > until || !slotsFor(hours, d, until, now).some((x) => x.ok);
            const on = d.getTime() === day0(day).getTime();
            const n = dots.get(d.getTime()) ?? 0;
            const label = d.getTime() === t0 ? t('Бүгін|ctx:day') : week[dow(d)].charAt(0) + week[dow(d)].slice(1).toLowerCase();
            return (
              <Pressable key={d.getTime()} testID={`day-${d.getDate()}`} disabled={off} accessibilityState={{ selected: on, disabled: off }} accessibilityLabel={`${weekday[dow(d)]}, ${dayMonth(d, lang)}`}
                onPress={() => { setDay(d); setTime(null); }} scaleTo={0.94}
                style={{ width: cell, paddingTop: z(10), paddingBottom: z(8), gap: z(4), borderRadius: z(16), alignItems: 'center', backgroundColor: on ? c.accent : c.dSurface }}>
                <Text type="micro" color={on ? 'dOnAccent' : 'ink2'} numberOfLines={1}>{label}</Text>
                <Text type="bodyStrong" color={on ? 'dOnAccent' : 'ink'}>{d.getDate()}</Text>
                <View style={{ flexDirection: 'row', gap: z(3), height: z(5) }}>
                  {Array.from({ length: Math.min(n, 3) }, (_, j) => <View key={j} style={{ width: z(5), height: z(5), borderRadius: 99, backgroundColor: on ? c.dOnAccent : c.accent }} />)}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={{ gap: z(10) }} testID="plan-slots">
        <SectionHead title={`${weekday[dow(day)]}, ${dayMonth(day, lang)}`} hint={range ? range.replace('–', ' – ') : t('Жабық')} />
        {groups.length ? groups.map((g) => (
          <View key={g.label} style={{ gap: z(8) }}>
            <Text type="caption" color="ink2">{g.label}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: z(8) }}>
              {g.items.map((x) => {
                const on = x.time === sel;
                return (
                  <Pressable key={x.time} testID={`slot-${x.time}`} disabled={!x.ok} accessibilityState={{ selected: on, disabled: !x.ok }} onPress={() => setTime(x.time)} scaleTo={0.95}
                    style={{ width: slotW, height: z(40), borderRadius: z(12), alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : x.ok ? c.dBg : c.dSurface, borderWidth: on || !x.ok ? 0 : 1, borderColor: c.line }}>
                    <Text type="bodyStrong" color={on ? 'dOnAccent' : x.ok ? 'ink' : 'ink3'}>{x.time}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )) : <Text type="body" color="ink2">{t('Бұл күні мекеме жұмыс істемейді')}</Text>}
      </View>

      {plans.length ? (
        <View style={{ gap: z(8) }}>
          <Pressable testID="plan-others" onPress={() => setShowPlans((v) => !v)} scaleTo={0.99} accessibilityState={{ expanded: showPlans }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), paddingVertical: z(12), paddingHorizontal: z(14), borderRadius: z(16), backgroundColor: c.dSurface }}>
            <View style={{ width: z(36), height: z(36), borderRadius: z(10), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="gCal20" size={z(20)} color="accentInk" strokePx={1.67 * k} />
            </View>
            <View style={{ flex: 1, gap: z(2) }}>
              <Text type="bodyStrong" numberOfLines={1}>{tt('Тағы {0} жоспар бар', [plans.length])}</Text>
              <Text type="caption" color="ink2" numberOfLines={1}>{planDaysText}</Text>
            </View>
            <Text type="bodyStrong" color="accentInk">{showPlans ? t('Жасыру') : t('Көру')}</Text>
          </Pressable>
          {showPlans ? plans.slice(0, 5).map((o) => {
            const d = new Date(o.scheduledAt!);
            return (
              <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), paddingVertical: z(10), paddingHorizontal: z(14), borderRadius: z(16), backgroundColor: c.dSurface }}>
                <View style={{ width: z(36), height: z(36), borderRadius: z(10), backgroundColor: c.dBg, alignItems: 'center', justifyContent: 'center' }}>
                  <Text type="bodyStrong">{d.getDate()}</Text>
                </View>
                <View style={{ flex: 1, gap: z(2) }}>
                  <Text type="bodyStrong" numberOfLines={1}>{[(o.title ?? '').split(' · ')[0], o.venue].filter(Boolean).join(' · ')}</Text>
                  <Text type="caption" color="ink2">{`${monthShort(d.getMonth(), lang)} · ${hhmm(d)}`}</Text>
                </View>
              </View>
            );
          }) : null}
        </View>
      ) : null}

      <ChoicePicker list={choices.list} value={choices.value} onPick={choices.set} />
      {pinSheet}
    </Page>
  );
}
